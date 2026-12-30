mod cache;
pub mod catalog;
pub mod commands;
mod download;
pub mod piper;
#[cfg(windows)]
mod system;

use crate::error::{AppError, ErrorCode, Result};
use catalog::VoiceStatus;

/// As vozes do sistema só existem no Windows; no Mac e no Linux, todas são do Piper.
const SYSTEM_PREFIX: &str = "system:";
/// Quanto a fala fica mais longa no "Devagar".
const SLOW: f64 = 1.4;
const MAX_CHARS: usize = 1000;

/// De onde vêm as vozes: o Piper (baixadas) e o Windows (reserva).
pub trait TtsProvider {
    fn list(&self) -> Vec<VoiceStatus>;
    /// WAV pronto para tocar. `text` já passou por `clean_text`.
    fn synthesize(&self, voice_id: &str, text: &str, slow: bool) -> Result<Vec<u8>>;
}

/// Uma linha só: o Piper trata cada linha como uma frase separada e para em caracteres nulos.
fn clean_text(text: &str) -> Result<String> {
    let words = text.split(|c: char| c.is_whitespace() || c.is_control());
    let text = words.filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ");
    if text.is_empty() {
        return Err(AppError::new(ErrorCode::Invalid, "Escreva uma frase para ouvir."));
    }
    if text.chars().count() > MAX_CHARS {
        return Err(AppError::new(
            ErrorCode::TooLong,
            "Texto longo demais para ouvir. O limite é de 1.000 caracteres.",
        ));
    }
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn limpa_e_limita_o_texto() {
        assert_eq!(clean_text("  Olá,\r\n\tmundo\0 👋 ").unwrap(), "Olá, mundo 👋");
        assert_eq!(clean_text(" \n\0").unwrap_err().code, ErrorCode::Invalid);
        assert!(clean_text(&"ã".repeat(MAX_CHARS)).is_ok(), "conta letras, não bytes");
        assert_eq!(clean_text(&"a".repeat(MAX_CHARS + 1)).unwrap_err().code, ErrorCode::TooLong);
    }
}
