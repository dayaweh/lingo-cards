use serde::{Deserialize, Serialize};

/// Revisão fixa do repositório de vozes: o arquivo baixado é sempre o que foi conferido.
const BASE: &str = "https://huggingface.co/rhasspy/piper-voices/resolve/b35e8d70c72a6e090b48d2886a80bce91d8a9593";

#[derive(Clone, Deserialize, Serialize)]
pub struct VoiceFile {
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

#[derive(Serialize)]
pub struct VoiceStatus {
    #[serde(flatten)]
    pub voice: Voice,
    pub installed: bool,
}

impl VoiceFile {
    pub fn url(&self) -> String {
        format!("{BASE}/{}", self.path)
    }
}

pub fn voices() -> Vec<Voice> {
    serde_json::from_str(include_str!("../../resources/voices.json")).expect("catálogo de vozes inválido")
}

pub fn find(id: &str) -> Result<Voice, String> {
    voices()
        .into_iter()
        .find(|v| v.id == id)
        .ok_or_else(|| "Esta voz não está no catálogo.".into())
}
