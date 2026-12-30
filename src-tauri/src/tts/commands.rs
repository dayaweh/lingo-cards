use super::{
    catalog::{self, VoiceStatus},
    piper::Piper,
};
use crate::error::Result;
use serde::Serialize;
use tauri::{ipc::Response, AppHandle, Emitter, State};

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct VoiceProgress {
    voice_id: String,
    received: u64,
    total: u64,
}

#[tauri::command]
pub fn list_voices(piper: State<Piper>) -> Vec<VoiceStatus> {
    catalog::voices()
        .into_iter()
        .map(|v| VoiceStatus {
            installed: piper.is_installed(&v),
            voice: v,
        })
        .collect()
}

/// Avisa o andamento pelo evento `voice-progress`.
#[tauri::command]
pub async fn download_voice(app: AppHandle, piper: State<'_, Piper>, voice_id: String) -> Result<()> {
    let piper = piper.inner().clone();
    blocking(move || {
        let voice = catalog::find(&voice_id)?;
        let total = voice.size_bytes;
        Ok(piper.download(&voice, |percent| {
            let _ = app.emit(
                "voice-progress",
                VoiceProgress {
                    voice_id: voice.id.clone(),
                    received: total * percent / 100,
                    total,
                },
            );
        })?)
    })
    .await
}

#[tauri::command]
pub fn cancel_download(_voice_id: String) -> Result<()> {
    todo!("parte B")
}

#[tauri::command]
pub fn delete_voice(_piper: State<Piper>, _voice_id: String) -> Result<()> {
    todo!("parte B")
}

/// WAV pronto para tocar. `no_voice` se a voz não estiver instalada.
#[tauri::command]
pub async fn synthesize(piper: State<'_, Piper>, voice_id: String, text: String, slow: bool) -> Result<Response> {
    let piper = piper.inner().clone();
    blocking(move || Ok(piper.synthesize(&catalog::find(&voice_id)?, &text, slow)?))
        .await
        .map(Response::new)
}

#[tauri::command]
pub fn audio_cache_size() -> Result<u64> {
    todo!("parte B")
}

#[tauri::command]
pub fn clear_audio_cache() -> Result<()> {
    todo!("parte B")
}
