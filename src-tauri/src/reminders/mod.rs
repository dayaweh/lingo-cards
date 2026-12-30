//! Avisos de estudo que chegam mesmo com o app fechado. Quem os entrega é o próprio sistema.
use std::sync::{Mutex, PoisonError};
use tauri::{AppHandle, Manager};

#[cfg(windows)]
#[path = "windows.rs"]
mod system;
#[cfg(unix)]
#[path = "unix.rs"]
mod system;

const APP_ID: &str = "io.github.dayaweh.lingocards";
const TEST_APP_ID: &str = "io.github.dayaweh.lingocards.teste";
const HOUR: i64 = 3_600_000;

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
pub struct Reminder {
    /// Milissegundos UTC.
    pub at: i64,
    pub title: String,
    pub body: String,
}

fn now() -> i64 {
    let since = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH);
    since.unwrap_or_default().as_millis() as i64
}

/// Com pasta de dados de teste, os lembretes reais ficam intocados. E, como um aviso agendado chega mesmo
/// depois de o teste acabar, só o teste que pede com `LINGO_TEST_REMINDERS` agenda, e ele limpa no fim.
fn app_id() -> Option<&'static str> {
    if !cfg!(debug_assertions) || std::env::var_os("LINGO_DATA_DIR").is_none() {
        return Some(APP_ID);
    }
    std::env::var_os("LINGO_TEST_REMINDERS").map(|_| TEST_APP_ID)
}

/// Troca os lembretes agendados pelos recebidos. Pode ser chamado à vontade: o que não mudou fica como está.
#[tauri::command(async)]
pub fn sync_reminders(app: AppHandle, reminders: Vec<Reminder>) -> crate::error::Result<()> {
    static TURN: Mutex<()> = Mutex::new(());
    let _turn = TURN.lock().unwrap_or_else(PoisonError::into_inner);
    let Some(id) = app_id() else { return Ok(()) };
    system::sync(id, &reminders, &app.state::<crate::DataDir>().0.join("reminders.json"))
}

/// Usado pelo desinstalador: sem isto, os avisos já agendados continuariam chegando.
pub fn clear() {
    if let Some(id) = app_id() {
        let _ = system::sync(id, &[], std::path::Path::new(""));
    }
}

/// No Mac e no Linux, é o app, aberto pelo sistema e sem janela, que mostra o aviso da vez.
#[cfg(unix)]
pub use system::show_due;
