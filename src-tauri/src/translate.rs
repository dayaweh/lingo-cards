use crate::{db::Db, error::Result};
use serde::Serialize;
use tauri::State;

#[derive(Serialize)]
pub struct TranslationUsage {
    pub used: u32,
    pub limit: u32,
}

/// `from` é a variante do baralho ("en-US"); o destino é sempre pt-BR. Erros: `offline`, `quota`, `too_long`.
#[tauri::command]
pub async fn translate(_db: State<'_, Db>, _text: String, _from: String) -> Result<String> {
    todo!("parte D")
}

/// Caracteres enviados no dia.
#[tauri::command]
pub fn translation_usage(_db: State<Db>) -> Result<TranslationUsage> {
    todo!("parte D")
}
