mod db;
mod error;
mod files;
mod model;
mod net;
mod reminders;
mod translate;
mod tts;

use std::path::PathBuf;
use tauri::{AppHandle, Manager};

/// Pasta dos dados. Em desenvolvimento, `LINGO_DATA_DIR` evita mexer nos dados reais.
fn data_dir(app: &AppHandle) -> tauri::Result<PathBuf> {
    #[cfg(debug_assertions)]
    if let Some(dir) = std::env::var_os("LINGO_DATA_DIR") {
        return Ok(dir.into());
    }
    app.path().app_local_data_dir()
}

pub struct DataDir(PathBuf);

pub fn run() {
    let mut args = std::env::args_os().skip(1);
    match args.next().as_deref().and_then(|a| a.to_str()) {
        Some("--clear-reminders") => return reminders::clear(),
        #[cfg(unix)]
        Some("--remind") => return args.next().iter().for_each(|plan| reminders::show_due(plan.as_ref())),
        _ => {}
    }
    let mut builder = tauri::Builder::default();
    // Uma janela por vez, exceto nos testes, que rodam com pasta própria.
    if !cfg!(debug_assertions) || std::env::var_os("LINGO_DATA_DIR").is_none() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data = data_dir(app.handle())?;
            std::fs::create_dir_all(&data)?;
            let db = db::Db::open(&data.join("lingo-cards.db")).map_err(|e| e.message)?;
            app.manage(db);
            app.manage(DataDir(data.clone()));
            app.manage(tts::piper::Piper::new(app.path().resource_dir()?.join("piper"), data));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db::settings::get_settings,
            db::settings::save_settings,
            db::decks::list_decks,
            db::decks::create_deck,
            db::decks::update_deck,
            db::decks::delete_deck,
            db::decks::set_default_voice,
            db::cards::list_cards,
            db::cards::get_card,
            db::cards::create_cards,
            db::cards::update_card,
            db::cards::delete_card,
            db::cards::list_tags,
            db::study::study_queue,
            db::study::study_counts,
            db::study::record_review,
            db::study::review_log,
            tts::commands::list_voices,
            tts::commands::download_voice,
            tts::commands::cancel_download,
            tts::commands::delete_voice,
            tts::commands::synthesize,
            tts::commands::audio_cache_size,
            tts::commands::clear_audio_cache,
            translate::translate,
            translate::translation_usage,
            reminders::sync_reminders,
            files::pick_csv,
            files::save_csv,
            files::create_backup,
            files::pick_backup,
            files::restore_backup,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao abrir o Lingo Cards");
}
