mod reminders;
pub mod tts;

use std::path::PathBuf;
use tauri::{ipc::Response, AppHandle, Emitter, Manager};
use tts::{catalog, piper::Piper};

fn piper(app: &AppHandle) -> Result<Piper, String> {
    let path = app.path();
    let resources: PathBuf = path.resource_dir().map_err(|e| e.to_string())?;
    let data = path.app_local_data_dir().map_err(|e| e.to_string())?;
    Ok(Piper::new(resources.join("piper"), data))
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn list_voices(app: AppHandle) -> Result<Vec<catalog::VoiceStatus>, String> {
    let piper = piper(&app)?;
    Ok(catalog::voices().into_iter().map(|v| catalog::VoiceStatus { installed: piper.is_installed(&v), voice: v }).collect())
}

#[tauri::command]
async fn download_voice(app: AppHandle, voice_id: String) -> Result<(), String> {
    let piper = piper(&app)?;
    blocking(move || {
        let voice = catalog::find(&voice_id)?;
        piper.download(&voice, |percent| {
            let _ = app.emit("voice-progress", serde_json::json!({ "id": voice.id, "percent": percent }));
        })
    })
    .await
}

#[tauri::command]
async fn synthesize(app: AppHandle, voice_id: String, text: String, slow: bool) -> Result<Response, String> {
    let piper = piper(&app)?;
    blocking(move || piper.synthesize(&catalog::find(&voice_id)?, &text, slow)).await.map(Response::new)
}

#[tauri::command]
fn test_reminder() -> Result<(), String> {
    reminders::schedule(60, "Vamos estudar?", "Este é o teste do lembrete do Lingo Cards.")
}

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![list_voices, download_voice, synthesize, test_reminder])
        .run(tauri::generate_context!())
        .expect("erro ao abrir o Lingo Cards");
}
