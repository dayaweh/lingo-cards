use super::catalog::Voice;
use md5::{Digest, Md5};
use std::{
    fs,
    io::{Read, Write},
    path::{Component, Path, PathBuf},
    process::{Command, Stdio},
};

/// Entra no nome do cache: mudar o motor ou o formato gera os áudios de novo.
const ENGINE: &str = "piper-1.9.3-pcm16";
const SLOW: f64 = 1.4;

#[derive(Clone)]
pub struct Piper {
    engine: PathBuf,
    voices: PathBuf,
    cache: PathBuf,
}

/// Apaga o arquivo temporário se a operação parar no meio.
struct Partial(PathBuf);
impl Drop for Partial {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

impl Piper {
    pub fn new(engine: PathBuf, data: PathBuf) -> Self {
        Self {
            engine,
            voices: data.join("voices"),
            cache: data.join("audio"),
        }
    }

    /// Nome local: "voz.onnx", "voz.onnx.json" e "voz.MODEL_CARD.txt" (a licença acompanha a voz).
    fn local(&self, voice: &Voice, remote: &str) -> PathBuf {
        let name = remote.rsplit('/').next().unwrap_or(remote);
        if name == "MODEL_CARD" {
            self.voices.join(format!("{}.MODEL_CARD.txt", voice.id))
        } else {
            self.voices.join(name)
        }
    }

    pub fn is_installed(&self, voice: &Voice) -> bool {
        voice
            .files
            .iter()
            .all(|f| fs::metadata(self.local(voice, &f.path)).is_ok_and(|m| m.len() == f.size))
    }

    pub fn download(&self, voice: &Voice, mut progress: impl FnMut(u64)) -> Result<(), String> {
        fs::create_dir_all(&self.voices).map_err(io)?;
        let total: u64 = voice.files.iter().map(|f| f.size).sum();
        let (mut done, mut last) = (0u64, u64::MAX);
        for file in &voice.files {
            let mut response = ureq::get(file.url())
                .call()
                .map_err(|e| format!("Não foi possível baixar a voz: {e}"))?;
            let part = Partial(self.local(voice, &file.path).with_extension("part"));
            save_checked(response.body_mut().as_reader(), &part.0, file.size, &file.md5, |n| {
                done += n;
                let percent = done * 100 / total;
                if percent != last {
                    last = percent;
                    progress(percent);
                }
            })?;
            fs::rename(&part.0, self.local(voice, &file.path)).map_err(io)?;
        }
        Ok(())
    }

    pub fn synthesize(&self, voice: &Voice, text: &str, slow: bool) -> Result<Vec<u8>, String> {
        // O Piper trata cada linha como uma frase separada; aqui o texto é uma só.
        let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
        if text.is_empty() {
            return Err("Escreva uma frase para ouvir.".into());
        }
        let name = cache_name(&voice.id, &text, slow);
        let target = self.cache.join(&name);
        if let Ok(bytes) = fs::read(&target) {
            return Ok(bytes);
        }
        if !self.is_installed(voice) {
            return Err(format!("A voz {} ainda não foi baixada.", voice.name));
        }
        fs::create_dir_all(&self.cache).map_err(io)?;

        let config: serde_json::Value = serde_json::from_slice(&fs::read(self.voices.join(format!("{}.onnx.json", voice.id))).map_err(io)?)
            .map_err(|e| e.to_string())?;
        // O programa usa valores genéricos se não receber os que foram ajustados para cada voz.
        let tuned = |key: &str, fallback: f64| config["inference"][key].as_f64().unwrap_or(fallback);
        let length = tuned("length_scale", 1.0) * if slow { SLOW } else { 1.0 };

        let part = Partial(self.cache.join(format!("{name}.{}.part", std::process::id())));
        let mut command = Command::new(self.engine.join("piper_exe.exe"));
        command
            .current_dir(&self.engine)
            .arg("--espeak_data")
            .arg("espeak-ng-data")
            .arg("--model")
            .arg(relative(&self.engine, &self.voices.join(format!("{}.onnx", voice.id))))
            .arg("--output_file")
            .arg(relative(&self.engine, &part.0))
            .arg("--length_scale")
            .arg(length.to_string())
            .arg("--noise_scale")
            .arg(tuned("noise_scale", 0.667).to_string())
            .arg("--noise_w")
            .arg(tuned("noise_w", 0.8).to_string())
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        std::os::windows::process::CommandExt::creation_flags(&mut command, 0x0800_0000); // sem janela de console
        let mut child = command.spawn().map_err(|e| format!("O motor de voz não abriu: {e}"))?;
        child
            .stdin
            .take()
            .expect("stdin")
            .write_all(format!("{text}\n").as_bytes())
            .map_err(io)?;
        let output = child.wait_with_output().map_err(io)?;
        let bytes = fs::read(&part.0)
            .ok()
            .filter(|_| output.status.success())
            .and_then(|b| to_pcm16(&b));
        let Some(bytes) = bytes else {
            return Err(format!("O motor de voz falhou: {}", String::from_utf8_lossy(&output.stderr).trim()));
        };
        fs::write(&part.0, &bytes).map_err(io)?;
        fs::rename(&part.0, &target).map_err(io)?;
        Ok(bytes)
    }
}

/// O Piper grava WAV mono em 32 bits (float); em 16 bits soa igual e ocupa metade do disco.
fn to_pcm16(wav: &[u8]) -> Option<Vec<u8>> {
    if wav.get(..4)? != b"RIFF" || wav.get(8..12)? != b"WAVE" {
        return None;
    }
    let u16_at = |b: &[u8], i: usize| Some(u16::from_le_bytes(b.get(i..i + 2)?.try_into().ok()?));
    let u32_at = |b: &[u8], i: usize| Some(u32::from_le_bytes(b.get(i..i + 4)?.try_into().ok()?));
    let (mut at, mut rate) = (12, None);
    loop {
        let size = u32_at(wav, at + 4)? as usize;
        let body = wav.get(at + 8..)?;
        match wav.get(at..at + 4)? {
            b"fmt " => {
                if (u16_at(body, 0)?, u16_at(body, 2)?, u16_at(body, 14)?) != (3, 1, 32) {
                    return None;
                }
                rate = Some(u32_at(body, 4)?);
            }
            b"data" => {
                let samples: Vec<u8> = body
                    .get(..size)?
                    .as_chunks::<4>()
                    .0
                    .iter()
                    .flat_map(|c| ((f32::from_le_bytes(*c).clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes())
                    .collect();
                if samples.is_empty() {
                    return None;
                }
                let (rate, len) = (rate?, samples.len() as u32);
                let mut out = Vec::with_capacity(44 + samples.len());
                out.extend(b"RIFF");
                out.extend((36 + len).to_le_bytes());
                out.extend(b"WAVEfmt ");
                out.extend(16u32.to_le_bytes());
                out.extend([1, 0, 1, 0]); // PCM, mono
                out.extend(rate.to_le_bytes());
                out.extend((rate * 2).to_le_bytes());
                out.extend([2, 0, 16, 0]);
                out.extend(b"data");
                out.extend(len.to_le_bytes());
                out.extend(samples);
                return Some(out);
            }
            _ => {}
        }
        at += 8 + size + size % 2;
    }
}

/// Caminho de `to` visto a partir de `from`. O Piper não abre pastas com certos caracteres
/// (como o "ã" de um nome de usuário); no caminho relativo essa parte não aparece.
fn relative(from: &Path, to: &Path) -> PathBuf {
    // O Tauri devolve a pasta do app como `\\?\C:\...`; sem isso ela pareceria outro disco.
    let (from, to) = (dunce::simplified(from), dunce::simplified(to));
    let common = from.components().zip(to.components()).take_while(|(a, b)| a == b).count();
    if common == 0 {
        return to.to_path_buf(); // outra unidade de disco
    }
    let up = from.components().skip(common).map(|_| Component::ParentDir);
    up.chain(to.components().skip(common)).collect()
}

fn io(e: std::io::Error) -> String {
    format!("Erro ao acessar arquivos: {e}")
}

fn hex(digest: impl AsRef<[u8]>) -> String {
    digest.as_ref().iter().map(|b| format!("{b:02x}")).collect()
}

fn cache_name(voice: &str, text: &str, slow: bool) -> String {
    format!("{}.wav", hex(Md5::digest(format!("{ENGINE}\0{voice}\0{slow}\0{text}"))))
}

fn save_checked(mut source: impl Read, target: &Path, size: u64, md5: &str, mut progress: impl FnMut(u64)) -> Result<(), String> {
    let mut file = fs::File::create(target).map_err(io)?;
    let (mut hash, mut total, mut buffer) = (Md5::new(), 0u64, vec![0u8; 64 * 1024]);
    loop {
        let n = source
            .read(&mut buffer)
            .map_err(|_| "A conexão caiu durante o download.".to_string())?;
        if n == 0 {
            break;
        }
        total += n as u64;
        if total > size {
            break;
        }
        hash.update(&buffer[..n]);
        file.write_all(&buffer[..n]).map_err(io)?;
        progress(n as u64);
    }
    if total != size || hex(hash.finalize()) != md5 {
        return Err("O arquivo da voz chegou com defeito e foi descartado.".into());
    }
    file.sync_all().map_err(io)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tts::catalog;

    #[test]
    fn recusa_download_corrompido() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("x");
        let good = "5d41402abc4b2a76b9719d911017c592"; // md5 de "hello"
        assert!(save_checked(&b"hello"[..], &path, 5, good, |_| ()).is_ok());
        assert!(save_checked(&b"hellO"[..], &path, 5, good, |_| ()).is_err());
        assert!(save_checked(&b"hell"[..], &path, 5, good, |_| ()).is_err());
        assert!(save_checked(&b"hello!"[..], &path, 5, good, |_| ()).is_err());
    }

    #[test]
    fn cache_separa_voz_velocidade_e_texto() {
        let base = cache_name("a", "hi", false);
        assert_ne!(base, cache_name("b", "hi", false));
        assert_ne!(base, cache_name("a", "hi", true));
        assert_ne!(base, cache_name("a", "ho", false));
    }

    #[test]
    #[cfg(windows)]
    fn caminho_relativo_esconde_o_nome_do_usuario() {
        let engine = Path::new(r"C:\Users\Dã Иван\AppData\Local\Lingo Cards\piper");
        let voice = Path::new(r"C:\Users\Dã Иван\AppData\Local\dados\voices\a.onnx");
        assert_eq!(relative(engine, voice), Path::new(r"..\..\dados\voices\a.onnx"));
        let verbatim = Path::new(r"\\?\C:\Users\Dã Иван\AppData\Local\Lingo Cards\piper");
        assert_eq!(relative(verbatim, voice), Path::new(r"..\..\dados\voices\a.onnx"));
        assert_eq!(relative(engine, Path::new(r"D:\a.onnx")), Path::new(r"D:\a.onnx"));
    }

    #[test]
    fn converte_audio_para_16_bits() {
        let mut wav = b"RIFF\0\0\0\0WAVEfmt \x10\0\0\0\x03\0\x01\0".to_vec();
        wav.extend(22050u32.to_le_bytes());
        wav.extend(88200u32.to_le_bytes());
        wav.extend([4, 0, 32, 0]);
        wav.extend(b"fact\x04\0\0\0\x03\0\0\0data\x0c\0\0\0");
        for s in [0.0f32, 1.0, -2.0] {
            wav.extend(s.to_le_bytes());
        }
        let out = to_pcm16(&wav).unwrap();
        assert_eq!(out.len(), 44 + 6);
        assert_eq!(out[44..], [0, 0, 0xff, 0x7f, 0x01, 0x80]);
        assert!(to_pcm16(&wav[..60]).is_none(), "arquivo cortado");
        assert!(to_pcm16(b"").is_none());
    }

    #[test]
    fn catalogo_e_valido() {
        for v in catalog::voices() {
            assert_eq!(v.files.len(), 3, "{}", v.id);
            assert!(v.id.replace('_', "-").starts_with(&v.locale));
        }
    }

    /// Baixa todas as vozes da prova na pasta do app e gera áudio normal e lento.
    /// Usa internet: `cargo test -- --ignored prova_de_voz --nocapture`
    #[test]
    #[ignore]
    fn prova_de_voz() {
        let data = PathBuf::from(std::env::var("LOCALAPPDATA").unwrap()).join("io.github.dayaweh.lingocards");
        let piper = Piper::new(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("piper"), data);
        std::thread::scope(|s| {
            for v in catalog::voices().into_iter().filter(|v| !piper.is_installed(v)) {
                let piper = &piper;
                s.spawn(move || piper.download(&v, |_| ()).unwrap());
            }
        });
        for v in catalog::voices() {
            let text = match &v.locale[..2] {
                "es" => "¿Podría repetirlo, por favor?",
                "fr" => "Pouvez-vous répéter, s'il vous plaît ?",
                _ => "Could you say that again, please?",
            };
            let start = std::time::Instant::now();
            let normal = piper.synthesize(&v, text, false).unwrap();
            let first = start.elapsed();
            let slow = piper.synthesize(&v, text, true).unwrap();
            let seconds = |b: &[u8]| (b.len() - 44) as f64 / 2.0 / 22050.0;
            println!(
                "{:26} gerou em {:4} ms | normal {:.2} s | devagar {:.2} s",
                v.id,
                first.as_millis(),
                seconds(&normal),
                seconds(&slow)
            );
            assert!(seconds(&slow) > seconds(&normal) * 1.15);
        }
    }
}
