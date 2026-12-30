use super::{catalog, catalog::VoiceStatus, clean_text, piper::Piper, TtsProvider, SYSTEM_PREFIX};
use crate::error::{AppError, ErrorCode, Result};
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

#[cfg(windows)]
fn system() -> Option<super::system::SystemVoices> {
    Some(super::system::SystemVoices)
}
#[cfg(not(windows))]
fn system() -> Option<Piper> {
    None
}

/// As do sistema vêm depois: a primeira de cada variante é a sugerida para um baralho novo.
#[tauri::command]
pub async fn list_voices(piper: State<'_, Piper>) -> Result<Vec<VoiceStatus>> {
    let piper = piper.inner().clone();
    blocking(move || Ok([piper.list(), system().map_or_else(Vec::new, |s| s.list())].concat())).await
}

/// Avisa o andamento pelo evento `voice-progress`. `conflict` se a voz já estiver sendo baixada.
#[tauri::command]
pub async fn download_voice(app: AppHandle, piper: State<'_, Piper>, voice_id: String) -> Result<()> {
    let piper = piper.inner().clone();
    blocking(move || {
        let voice = catalog::find(&voice_id)?;
        piper.download(voice, |received| {
            let progress = VoiceProgress {
                voice_id: voice_id.clone(),
                received,
                total: voice.size_bytes,
            };
            let _ = app.emit("voice-progress", progress);
        })
    })
    .await
}

/// O pedido de download em andamento termina com `cancelled`.
#[tauri::command]
pub fn cancel_download(piper: State<Piper>, voice_id: String) -> Result<()> {
    piper.cancel_download(&voice_id);
    Ok(())
}

/// Os áudios já gerados continuam no cache e tocam sem a voz.
#[tauri::command]
pub async fn delete_voice(piper: State<'_, Piper>, voice_id: String) -> Result<()> {
    let piper = piper.inner().clone();
    blocking(move || piper.delete(catalog::find(&voice_id)?)).await
}

/// WAV pronto para tocar. `no_voice` se a voz não estiver instalada.
#[tauri::command]
pub async fn synthesize(piper: State<'_, Piper>, voice_id: String, text: String, slow: bool) -> Result<Response> {
    let piper = piper.inner().clone();
    blocking(move || {
        let text = clean_text(&text)?;
        if !voice_id.starts_with(SYSTEM_PREFIX) {
            return piper.synthesize(&voice_id, &text, slow);
        }
        // Um backup feito no Windows pode trazer uma voz que só existe lá.
        let missing = || AppError::new(ErrorCode::NoVoice, "Esta voz não existe neste computador.");
        system().ok_or_else(missing)?.synthesize(&voice_id, &text, slow)
    })
    .await
    .map(Response::new)
}

#[tauri::command]
pub async fn audio_cache_size(piper: State<'_, Piper>) -> Result<u64> {
    let piper = piper.inner().clone();
    blocking(move || Ok(piper.cache.size())).await
}

#[tauri::command]
pub async fn clear_audio_cache(piper: State<'_, Piper>) -> Result<()> {
    let piper = piper.inner().clone();
    blocking(move || piper.cache.clear()).await
}
