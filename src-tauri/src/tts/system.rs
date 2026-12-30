use super::{
    catalog::{self, Voice, VoiceStatus},
    TtsProvider, SLOW,
};
use crate::error::{AppError, ErrorCode, Result};
use windows::{
    core::HSTRING,
    Globalization::GeographicRegion,
    Media::SpeechSynthesis::{SpeechSynthesizer, VoiceInformation},
    Storage::Streams::DataReader,
};

pub const PREFIX: &str = "system:";

/// Vozes que já vêm com o Windows. Reserva para quem não baixou uma do Piper.
/// Não passam pelo cache de áudio: o Windows gera na hora.
pub struct SystemVoices;

impl TtsProvider for SystemVoices {
    fn list(&self) -> Vec<VoiceStatus> {
        // Sem o serviço de fala do Windows, o app segue só com as do Piper.
        let voices = installed().unwrap_or_default();
        voices.iter().filter_map(|v| describe(v).ok()).collect()
    }

    fn synthesize(&self, voice_id: &str, text: &str, slow: bool) -> Result<Vec<u8>> {
        let voice = installed()
            .map_err(failed)?
            .into_iter()
            .find(|v| id(v).is_ok_and(|id| id == voice_id))
            .ok_or_else(|| AppError::new(ErrorCode::NoVoice, "Esta voz não está mais no Windows."))?;
        speak(&voice, text, slow).map_err(failed)
    }
}

fn failed(e: windows::core::Error) -> AppError {
    AppError::new(ErrorCode::Internal, format!("A voz do Windows falhou: {}", e.message()))
}

fn installed() -> windows::core::Result<Vec<VoiceInformation>> {
    Ok(SpeechSynthesizer::AllVoices()?.into_iter().collect())
}

fn id(voice: &VoiceInformation) -> windows::core::Result<String> {
    Ok(format!("{PREFIX}{}", voice.Id()?))
}

fn describe(voice: &VoiceInformation) -> windows::core::Result<VoiceStatus> {
    let locale = voice.Language()?.to_string();
    let region = locale.rsplit('-').next().unwrap_or_default();
    // O catálogo já tem os países em português; o Windows responde no idioma dele.
    let known = catalog::voices().iter().find(|v| v.locale.ends_with(&format!("-{region}")));
    let label = match known {
        Some(v) => v.label.clone(),
        None => GeographicRegion::CreateGeographicRegion(&HSTRING::from(region))?
            .DisplayName()?
            .to_string(),
    };
    Ok(VoiceStatus {
        installed: true,
        voice: Voice {
            id: id(voice)?,
            name: voice.DisplayName()?.to_string().trim_start_matches("Microsoft ").into(),
            locale,
            label,
            license: "Do Windows".into(),
            size_bytes: 0,
            files: vec![],
        },
    })
}

fn speak(voice: &VoiceInformation, text: &str, slow: bool) -> windows::core::Result<Vec<u8>> {
    let synthesizer = SpeechSynthesizer::new()?;
    synthesizer.SetVoice(voice)?;
    if slow {
        synthesizer.Options()?.SetSpeakingRate(1.0 / SLOW)?;
    }
    let stream = synthesizer.SynthesizeTextToStreamAsync(&HSTRING::from(text))?.join()?;
    let size = stream.Size()? as u32;
    let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
    reader.LoadAsync(size)?.join()?;
    let mut wav = vec![0; size as usize];
    reader.ReadBytes(&mut wav)?;
    Ok(wav)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn voz_desconhecida_e_falta_de_voz() {
        let error = SystemVoices.synthesize("system:nenhuma", "oi", false).unwrap_err();
        assert!(matches!(error.code, ErrorCode::NoVoice | ErrorCode::Internal), "{error}");
    }

    /// Passa por todas as vozes deste Windows; sem nenhuma, não há o que conferir.
    #[test]
    fn fala_com_as_vozes_do_windows() {
        for v in SystemVoices.list() {
            let start = std::time::Instant::now();
            let normal = SystemVoices.synthesize(&v.voice.id, "Olá, 你好 & <b> 👋", false).unwrap();
            let elapsed = start.elapsed();
            let slow = SystemVoices.synthesize(&v.voice.id, "Olá, 你好 & <b> 👋", true).unwrap();
            println!("{} {} ({}) em {elapsed:?}", v.voice.name, v.voice.locale, v.voice.label);
            assert_eq!(&normal[..4], b"RIFF");
            assert!(slow.len() > normal.len());
            assert!(v.installed && v.voice.id.starts_with(PREFIX) && !v.voice.name.starts_with("Microsoft"));
        }
    }
}
