use super::{
    cache::{remove_partials, AudioCache, Partial},
    catalog::{self, Voice, VoiceFile, VoiceStatus},
    download::{check_space, Downloads},
    TtsProvider, SLOW,
};
use crate::error::{AppError, ErrorCode, Result};
use md5::{Digest, Md5};
use std::{
    fs,
    io::{ErrorKind, Read, Write},
    path::{Component, Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

/// Entra no nome do cache: mudar o motor ou o formato gera os áudios de novo.
const ENGINE: &str = "piper-1.9.3-pcm16";
/// Gerar leva poucos segundos; passar disso é travamento.
const TIMEOUT: Duration = Duration::from_secs(60);
const PROGRESS_INTERVAL: Duration = Duration::from_millis(100);

#[derive(Clone)]
pub struct Piper {
    engine: PathBuf,
    voices: PathBuf,
    base_url: String,
    downloads: Downloads,
    pub cache: AudioCache,
}

impl Piper {
    /// Abre as pastas do app e apaga o que ficou pela metade na última vez.
    pub fn new(engine: PathBuf, data: PathBuf) -> Self {
        // Um caminho pode vir com o nome curto do Windows (JOAO~1), e aí `relative` não veria a parte em comum.
        let full = |dir: PathBuf| dunce::canonicalize(&dir).unwrap_or(dir);
        let _ = fs::create_dir_all(&data);
        let (engine, data) = (full(engine), full(data));
        let (voices, audio) = (data.join("voices"), data.join("audio"));
        remove_partials(&voices);
        remove_partials(&audio);
        Self::at(engine, voices, audio)
    }

    fn at(engine: PathBuf, voices: PathBuf, audio: PathBuf) -> Self {
        Self {
            engine,
            voices,
            base_url: catalog::BASE.into(),
            downloads: Downloads::default(),
            cache: AudioCache::new(audio),
        }
    }

    /// Nome local: "voz.onnx", "voz.onnx.json" e "voz.MODEL_CARD.txt" (a licença acompanha a voz).
    fn local(&self, voice: &Voice, file: &VoiceFile) -> PathBuf {
        let name = file.path.rsplit('/').next().unwrap_or(&file.path);
        let end = match name.find(".onnx") {
            Some(at) => &name[at..],
            None => ".MODEL_CARD.txt",
        };
        self.voices.join(format!("{}{end}", voice.id))
    }

    pub fn is_installed(&self, voice: &Voice) -> bool {
        voice
            .files
            .iter()
            .all(|f| fs::metadata(self.local(voice, f)).is_ok_and(|m| m.len() == f.size))
    }

    /// `progress` recebe o total de bytes já baixados, no máximo dez vezes por segundo e sempre no fim.
    pub fn download(&self, voice: &Voice, mut progress: impl FnMut(u64)) -> Result<()> {
        let running = self.downloads.start(&voice.id)?;
        if self.is_installed(voice) {
            return Ok(());
        }
        fs::create_dir_all(&self.voices)?;
        check_space(&self.voices, voice.size_bytes)?;
        let (mut received, mut last) = (0, None::<Instant>);
        let mut parts = vec![];
        for file in &voice.files {
            let target = self.local(voice, file);
            let mut part = target.clone().into_os_string();
            part.push(".part");
            let part = Partial(part.into());
            running.save(format!("{}/{}", self.base_url, file.path), &part.0, file, |n| {
                received += n;
                if received == voice.size_bytes || last.is_none_or(|t| t.elapsed() >= PROGRESS_INTERVAL) {
                    last = Some(Instant::now());
                    progress(received);
                }
            })?;
            parts.push((part, target));
        }
        // Só com os três conferidos a voz passa a existir.
        for (part, target) in &parts {
            fs::rename(&part.0, target)?;
        }
        Ok(())
    }

    pub fn cancel_download(&self, voice_id: &str) {
        self.downloads.cancel(voice_id);
    }

    /// Os áudios já gerados com a voz ficam no cache: continuam certos e tocam sem ela.
    pub fn delete(&self, voice: &Voice) -> Result<()> {
        // Reserva a voz: apagar no meio de um download deixaria só uma parte dos arquivos.
        let _running = self.downloads.start(&voice.id)?;
        for file in &voice.files {
            match fs::remove_file(self.local(voice, file)) {
                Err(e) if e.kind() != ErrorKind::NotFound => {
                    let message = format!("A voz não pôde ser apagada. Se ela estiver em uso, tente de novo em instantes. ({e})");
                    return Err(AppError::new(ErrorCode::Internal, message));
                }
                _ => {}
            }
        }
        Ok(())
    }

    fn generate(&self, voice: &Voice, text: &str, slow: bool) -> Result<Vec<u8>> {
        if !self.is_installed(voice) {
            let message = format!("A voz {} ainda não foi baixada.", voice.name);
            return Err(AppError::new(ErrorCode::NoVoice, message));
        }
        let model = self.voices.join(format!("{}.onnx", voice.id));
        let config: serde_json::Value = serde_json::from_slice(&fs::read(self.voices.join(format!("{}.onnx.json", voice.id)))?)?;
        // O programa usa valores genéricos se não receber os que foram ajustados para cada voz.
        let tuned = |key: &str, fallback: f64| config["inference"][key].as_f64().unwrap_or(fallback);
        let length = tuned("length_scale", 1.0) * if slow { SLOW } else { 1.0 };

        let part = self.cache.temp();
        let mut command = Command::new(self.engine.join(format!("piper_exe{}", std::env::consts::EXE_SUFFIX)));
        command
            // Na pasta das vozes: com o app em outro disco, só o caminho dele fica inteiro.
            .current_dir(&self.voices)
            .arg("--espeak_data")
            .arg(relative(&self.voices, &self.engine.join("espeak-ng-data")))
            .arg("--model")
            .arg(relative(&self.voices, &model))
            .arg("--output_file")
            .arg(relative(&self.voices, &part.0))
            .arg("--length_scale")
            .arg(length.to_string())
            .arg("--noise_scale")
            .arg(tuned("noise_scale", 0.667).to_string())
            .arg("--noise_w")
            .arg(tuned("noise_w", 0.8).to_string());
        let errors = run(command, &format!("{text}\n"), TIMEOUT)?;
        fs::read(&part.0).ok().and_then(|b| to_pcm16(&b)).ok_or_else(|| {
            eprintln!("piper: {errors}");
            AppError::new(ErrorCode::Internal, "O motor de voz não gerou áudio para este texto.")
        })
    }
}

impl TtsProvider for Piper {
    fn list(&self) -> Vec<VoiceStatus> {
        let status = |v: &Voice| VoiceStatus {
            installed: self.is_installed(v),
            voice: v.clone(),
        };
        catalog::voices().iter().map(status).collect()
    }

    fn synthesize(&self, voice_id: &str, text: &str, slow: bool) -> Result<Vec<u8>> {
        let voice = catalog::find(voice_id)?;
        self.cache
            .get_or_make(&cache_name(voice_id, text, slow), || self.generate(voice, text, slow))
    }
}

/// Roda o motor com `input` na entrada e devolve o que ele escreveu em stderr. Encerra se passar do tempo.
fn run(mut command: Command, input: &str, timeout: Duration) -> Result<String> {
    let failed = |message: String| AppError::new(ErrorCode::Internal, message);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut command, 0x0800_0000); // sem janela de console
                                                                                      // As bibliotecas do motor ficam ao lado dele; as do AppImage são só para a janela.
    #[cfg(target_os = "linux")]
    command.env_remove("LD_LIBRARY_PATH");
    let mut child = command
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| failed(format!("O motor de voz não abriu: {e}")))?;
    // Se ele fechar antes de ler, o motivo está no código de saída e em stderr.
    let _ = child.stdin.take().expect("stdin").write_all(input.as_bytes());
    let mut stderr = child.stderr.take().expect("stderr");
    let errors = thread::spawn(move || {
        let mut bytes = vec![];
        let _ = stderr.read_to_end(&mut bytes);
        String::from_utf8_lossy(&bytes).trim().to_string()
    });
    let start = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait()? {
            break status;
        }
        if start.elapsed() > timeout {
            let _ = child.kill();
            let _ = child.wait();
            return Err(failed("O motor de voz demorou demais e foi encerrado.".into()));
        }
        thread::sleep(Duration::from_millis(5));
    };
    let errors = errors.join().unwrap_or_default();
    if !status.success() {
        eprintln!("piper: {errors}"); // traz caminhos do computador; não vai para a tela
        return Err(failed("O motor de voz falhou. Tente de novo ou baixe a voz outra vez.".into()));
    }
    Ok(errors)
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

pub fn hex(digest: impl AsRef<[u8]>) -> String {
    digest.as_ref().iter().map(|b| format!("{b:02x}")).collect()
}

fn cache_name(voice: &str, text: &str, slow: bool) -> String {
    format!("{}.wav", hex(Md5::digest(format!("{ENGINE}\0{voice}\0{slow}\0{text}"))))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        net::{Shutdown, TcpListener, TcpStream},
        sync::{
            atomic::{AtomicUsize, Ordering},
            Arc,
        },
    };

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
        let engine = Path::new(r"C:\Users\João Иван\AppData\Local\Lingo Cards\piper");
        let voice = Path::new(r"C:\Users\João Иван\AppData\Local\dados\voices\a.onnx");
        assert_eq!(relative(engine, voice), Path::new(r"..\..\dados\voices\a.onnx"));
        let verbatim = Path::new(r"\\?\C:\Users\João Иван\AppData\Local\Lingo Cards\piper");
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

    /// O que o servidor de teste faz com o modelo; os outros dois arquivos chegam sempre certos.
    #[derive(Clone, Copy, PartialEq)]
    enum Model {
        Complete,
        Damaged,
        Cut,
        /// Manda metade e para, sem fechar a conexão.
        Stalled,
        Missing,
    }

    const MODEL_SIZE: usize = 3_000_000;

    fn content(path: &str) -> Vec<u8> {
        match path.ends_with(".onnx") {
            true => (0..MODEL_SIZE).map(|i| (i % 251) as u8).collect(),
            false => path.as_bytes().to_vec(),
        }
    }

    /// Voz de mentira servida por um HTTP local, com contagem de pedidos.
    fn served(model: Model) -> (tempfile::TempDir, Piper, Voice, Arc<AtomicUsize>) {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let base_url = format!("http://{}", server.local_addr().unwrap());
        let requests = Arc::<AtomicUsize>::default();
        let count = requests.clone();
        thread::spawn(move || {
            for connection in server.incoming().flatten() {
                count.fetch_add(1, Ordering::Relaxed);
                thread::spawn(move || answer(connection, model));
            }
        });
        let files = ["a/x.onnx", "a/x.onnx.json", "a/MODEL_CARD"].map(|path| VoiceFile {
            path: path.into(),
            size: content(path).len() as u64,
            md5: hex(Md5::digest(content(path))),
        });
        let voice = Voice {
            id: "teste".into(),
            name: "Teste".into(),
            locale: "en-US".into(),
            label: "Estados Unidos".into(),
            license: "CC0".into(),
            size_bytes: files.iter().map(|f| f.size).sum(),
            files: files.into(),
        };
        let dir = tempfile::tempdir().unwrap();
        let mut piper = Piper::new(dir.path().join("piper"), dir.path().into());
        piper.base_url = base_url;
        (dir, piper, voice, requests)
    }

    fn answer(mut connection: TcpStream, model: Model) {
        let mut request = vec![0; 4096];
        let n = connection.read(&mut request).unwrap_or(0);
        let request = String::from_utf8_lossy(&request[..n]).to_string();
        let path = request.split(' ').nth(1).unwrap_or_default().to_string();
        let mut body = content(path.trim_start_matches('/'));
        let model = if path.ends_with(".onnx") { model } else { Model::Complete };
        if model == Model::Missing {
            let _ = connection.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
            return;
        }
        let head = format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
        match model {
            Model::Damaged => body[1000] ^= 1,
            Model::Cut | Model::Stalled => body.truncate(MODEL_SIZE / 2),
            _ => {}
        }
        let _ = connection.write_all(head.as_bytes());
        let _ = connection.write_all(&body);
        if model == Model::Stalled {
            thread::sleep(Duration::from_secs(30));
        }
        let _ = connection.shutdown(Shutdown::Write);
    }

    fn files_in(piper: &Piper) -> usize {
        fs::read_dir(&piper.voices).map_or(0, |d| d.count())
    }

    #[test]
    fn baixa_avisa_o_progresso_e_apaga() {
        let (_dir, piper, voice, requests) = served(Model::Complete);
        let mut progress = vec![];
        let start = Instant::now();
        piper.download(&voice, |n| progress.push(n)).unwrap();
        let most = start.elapsed().as_millis() / PROGRESS_INTERVAL.as_millis() + 2;
        assert!(piper.is_installed(&voice));
        assert_eq!(files_in(&piper), 3, "sem temporários");
        assert_eq!(progress.last(), Some(&voice.size_bytes));
        assert!(progress.is_sorted() && progress.len() as u128 <= most, "{} avisos", progress.len());

        piper.download(&voice, |_| ()).unwrap();
        assert_eq!(requests.load(Ordering::Relaxed), 3, "a voz instalada não é baixada de novo");
        piper.delete(&voice).unwrap();
        piper.delete(&voice).unwrap();
        assert_eq!(files_in(&piper), 0);
    }

    #[test]
    fn download_com_problema_nao_deixa_restos() {
        for (model, code) in [
            (Model::Damaged, ErrorCode::Corrupt),
            (Model::Cut, ErrorCode::Corrupt),
            (Model::Missing, ErrorCode::Internal),
        ] {
            let (_dir, piper, voice, _) = served(model);
            assert_eq!(piper.download(&voice, |_| ()).unwrap_err().code, code);
            assert!(!piper.is_installed(&voice));
            assert_eq!(files_in(&piper), 0);
        }
    }

    #[test]
    fn sem_servidor_e_offline() {
        let (_dir, mut piper, voice, _) = served(Model::Complete);
        let closed = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap();
        piper.base_url = format!("http://{closed}");
        assert_eq!(piper.download(&voice, |_| ()).unwrap_err().code, ErrorCode::Offline);
        assert_eq!(files_in(&piper), 0);
    }

    #[test]
    fn cancela_na_hora_mesmo_com_a_conexao_parada() {
        let (_dir, piper, voice, _) = served(Model::Stalled);
        piper.cancel_download(&voice.id); // sem download, não faz nada
        let start = Instant::now();
        thread::scope(|s| {
            let first = s.spawn(|| piper.download(&voice, |_| ()));
            while files_in(&piper) == 0 {
                thread::sleep(Duration::from_millis(5));
            }
            // O segundo pedido e o de apagar são recusados sem estragar o primeiro.
            assert_eq!(piper.download(&voice, |_| ()).unwrap_err().code, ErrorCode::Conflict);
            assert_eq!(piper.delete(&voice).unwrap_err().code, ErrorCode::Conflict);
            assert_eq!(files_in(&piper), 1);
            piper.cancel_download(&voice.id);
            assert_eq!(first.join().unwrap().unwrap_err().code, ErrorCode::Cancelled);
        });
        assert!(start.elapsed() < Duration::from_secs(5));
        assert_eq!(files_in(&piper), 0);
    }

    #[test]
    fn abrir_o_app_apaga_o_que_ficou_pela_metade() {
        let dir = tempfile::tempdir().unwrap();
        for sub in ["voices", "audio"] {
            fs::create_dir(dir.path().join(sub)).unwrap();
            fs::write(dir.path().join(sub).join("x.part"), "x").unwrap();
        }
        fs::write(dir.path().join("voices/x.onnx"), "x").unwrap();
        let piper = Piper::new(PathBuf::new(), dir.path().into());
        assert_eq!(files_in(&piper), 1);
        assert_eq!(fs::read_dir(dir.path().join("audio")).unwrap().count(), 0);
    }

    #[test]
    fn sem_a_voz_avisa_mas_o_audio_guardado_toca() {
        let dir = tempfile::tempdir().unwrap();
        let piper = Piper::new(PathBuf::new(), dir.path().into());
        let voice = "en_US-joe-medium";
        assert_eq!(piper.synthesize(voice, "hi", false).unwrap_err().code, ErrorCode::NoVoice);
        fs::write(dir.path().join("audio").join(cache_name(voice, "hi", false)), "wav").unwrap();
        assert_eq!(piper.synthesize(voice, "hi", false).unwrap(), b"wav");
    }

    #[test]
    fn encerra_o_motor_travado() {
        let shell = |windows: &[&str], unix: &str| {
            let mut command = Command::new(if cfg!(windows) { windows[0] } else { "sh" });
            if cfg!(windows) {
                command.args(&windows[1..]);
            } else {
                command.args(["-c", unix]);
            }
            command
        };
        let stuck = shell(&["ping", "-n", "30", "127.0.0.1"], "exec sleep 30");
        let start = Instant::now();
        let error = run(stuck, "", Duration::from_millis(200)).unwrap_err();
        assert!(error.message.contains("demorou demais"));
        assert!(start.elapsed() < Duration::from_secs(5));
        let failing = shell(&["cmd", "/c", "echo motivo 1>&2 & exit 3"], "echo motivo >&2; exit 3");
        let message = run(failing, "", TIMEOUT).unwrap_err().message;
        assert!(message.contains("falhou") && !message.contains("motivo"), "{message}");
    }

    /// Baixa uma voz de verdade e fala, numa pasta com acento e espaço. Precisa de internet e do motor compilado.
    ///   cargo test --lib -- --ignored fala_de_verdade
    #[test]
    #[ignore]
    fn fala_de_verdade() {
        let base = tempfile::tempdir().unwrap();
        let dir = base.path().join("João e Zoë");
        let piper = Piper::new(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("piper"), dir);
        let voice = catalog::find("en_US-kristin-medium").unwrap();
        piper.download(voice, |_| ()).unwrap();
        let normal = piper.synthesize(&voice.id, "Hello, how are you today?", false).unwrap();
        let slow = piper.synthesize(&voice.id, "Hello, how are you today?", true).unwrap();
        println!("normal {} bytes, devagar {} bytes", normal.len(), slow.len());
        assert!(normal.len() > 50_000 && slow.len() > normal.len());
    }

    /// As nove vozes da prova original, lidas da pasta do app (baixa as que faltarem). Os áudios vão para uma
    /// pasta temporária. `cargo test -- --ignored prova_de_voz --nocapture`
    #[test]
    #[ignore]
    fn prova_de_voz() {
        let data = PathBuf::from(std::env::var("LOCALAPPDATA").unwrap()).join("io.github.dayaweh.lingocards");
        let audio = tempfile::tempdir().unwrap();
        let engine = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("piper");
        let piper = Piper::at(engine, data.join("voices"), audio.path().into());
        let voices = [
            "en_US-kristin-medium",
            "en_US-joe-medium",
            "en_US-hfc_female-medium",
            "en_GB-cori-medium",
            "es_MX-ald-medium",
            "es_MX-claude-high",
            "es_ES-davefx-medium",
            "fr_FR-siwis-medium",
            "fr_FR-gilles-medium",
        ]
        .map(|id| catalog::find(id).unwrap());
        thread::scope(|s| {
            for v in voices {
                let piper = &piper;
                s.spawn(move || piper.download(v, |_| ()).unwrap());
            }
        });
        for v in voices {
            let text = match &v.locale[..2] {
                "es" => "¿Podría repetirlo, por favor?",
                "fr" => "Pouvez-vous répéter, s'il vous plaît ?",
                _ => "Could you say that again, please?",
            };
            let start = Instant::now();
            let normal = piper.synthesize(&v.id, text, false).unwrap();
            let first = start.elapsed();
            let slow = piper.synthesize(&v.id, text, true).unwrap();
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
        for text in [
            "...",
            "👋",
            "你好 Привет مرحبا",
            "<b>&amp;</b> \"x\" \\ %s [[ a ]]",
            &"Long sentence here. ".repeat(50),
        ] {
            let start = Instant::now();
            let result = piper.synthesize(&voices[0].id, text, false).map(|b| b.len());
            println!("{:.20}: {result:?} em {:?}", text, start.elapsed());
        }
    }
}
