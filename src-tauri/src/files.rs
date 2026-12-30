//! Arquivos escolhidos pela pessoa. A janela de escolha abre aqui no Rust: a interface nunca lê nem grava caminhos livres.
use crate::{db::Db, error::Result};
use serde::Serialize;
use tauri::{AppHandle, State};

#[derive(Serialize)]
pub struct PickedText {
    pub name: String,
    pub content: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    /// Identifica o arquivo já conferido para `restore_backup`.
    pub token: String,
    pub saved_at: i64,
    pub decks: u32,
    pub cards: u32,
}

/// `None` se a pessoa cancelar.
#[tauri::command]
pub async fn pick_csv(_app: AppHandle) -> Result<Option<PickedText>> {
    todo!("parte F")
}

/// Devolve o caminho salvo, ou `None` se a pessoa cancelar.
#[tauri::command]
pub async fn save_csv(_app: AppHandle, _suggested_name: String, _content: String) -> Result<Option<String>> {
    todo!("parte F")
}

#[tauri::command]
pub async fn create_backup(_app: AppHandle, _db: State<'_, Db>) -> Result<Option<String>> {
    todo!("parte F")
}

/// Escolhe e confere o arquivo, sem alterar nada. Erro `corrupt` se não for um backup válido.
#[tauri::command]
pub async fn pick_backup(_app: AppHandle) -> Result<Option<BackupInfo>> {
    todo!("parte F")
}

/// Guarda uma cópia do estado atual e só então troca os dados.
#[tauri::command]
pub async fn restore_backup(_app: AppHandle, _db: State<'_, Db>, _token: String) -> Result<()> {
    todo!("parte F")
}
