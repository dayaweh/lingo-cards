use crate::error::{AppError, ErrorCode, Result};
use serde::{Deserialize, Serialize};
use std::sync::LazyLock;

/// Revisão fixa do repositório de vozes: o arquivo baixado é sempre o que foi conferido.
pub const BASE: &str = "https://huggingface.co/rhasspy/piper-voices/resolve/b35e8d70c72a6e090b48d2886a80bce91d8a9593";

#[derive(Clone, Deserialize, Serialize)]
pub struct VoiceFile {
    /// Já codificado para URL.
    pub path: String,
    pub size: u64,
    pub md5: String,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Voice {
    pub id: String,
    pub name: String,
    pub locale: String,
    pub label: String,
    pub license: String,
    pub size_bytes: u64,
    #[serde(skip_serializing)]
    pub files: Vec<VoiceFile>,
}

#[derive(Clone, Serialize)]
pub struct VoiceStatus {
    #[serde(flatten)]
    pub voice: Voice,
    pub installed: bool,
}

/// Gerado por `scripts/gerar-vozes.py`.
static VOICES: LazyLock<Vec<Voice>> =
    LazyLock::new(|| serde_json::from_str(include_str!("../../resources/voices.json")).expect("catálogo de vozes inválido"));

pub fn voices() -> &'static [Voice] {
    &VOICES
}

pub fn find(id: &str) -> Result<&'static Voice> {
    voices()
        .iter()
        .find(|v| v.id == id)
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "Esta voz não está no catálogo."))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn catalogo_e_valido() {
        let mut ids = HashSet::new();
        for v in voices() {
            assert!(ids.insert(&v.id), "repetida: {}", v.id);
            assert!(v.id.is_ascii(), "o id vira nome de arquivo, e o Piper não abre acentos: {}", v.id);
            assert!(v.id.replace('_', "-").starts_with(&v.locale), "{}", v.id);
            assert!(!["ja", "zh"].contains(&&v.locale[..2]), "{}", v.id);
            assert_eq!(v.size_bytes, v.files.iter().map(|f| f.size).sum::<u64>(), "{}", v.id);
            assert!(v.size_bytes <= 130_000_000, "{}", v.id);
            for (file, end) in v.files.iter().zip([".onnx", ".onnx.json", "/MODEL_CARD"]) {
                assert!(file.path.is_ascii() && file.path.ends_with(end), "{}", file.path);
                assert_eq!(file.md5.len(), 32);
            }
            assert_eq!(v.files.len(), 3, "{}", v.id);
            assert!(!v.name.is_empty() && !v.label.is_empty() && !v.license.is_empty());
        }
    }

    #[test]
    fn vozes_padrao_abrem_a_sua_variante() {
        let first = |locale| voices().iter().find(|v| v.locale == locale).unwrap().id.as_str();
        assert_eq!(first("en-US"), "en_US-kristin-medium");
        assert_eq!(first("en-GB"), "en_GB-cori-medium");
        assert_eq!(first("es-MX"), "es_MX-ald-medium");
        assert_eq!(first("es-ES"), "es_ES-davefx-medium");
        assert!(find("fr_FR-gilles-medium").is_ok());
        assert_eq!(find("nada").err().unwrap().code, ErrorCode::NotFound);
    }
}
