//! Avisos agendados no próprio Windows: chegam mesmo com o app fechado.
use std::time::{SystemTime, UNIX_EPOCH};
use windows::{
    core::HSTRING,
    Data::Xml::Dom::XmlDocument,
    Foundation::DateTime,
    UI::Notifications::{ScheduledToastNotification, ToastNotification, ToastNotificationManager, ToastNotifier},
};

const APP_ID: &str = "io.github.dayaweh.lingocards";

fn notifier() -> windows::core::Result<ToastNotifier> {
    windows_registry::CURRENT_USER
        .create(format!(r"Software\Classes\AppUserModelId\{APP_ID}"))?
        .set_string("DisplayName", "Lingo Cards")?;
    ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID))
}

fn toast_xml(title: &str, body: &str) -> windows::core::Result<XmlDocument> {
    let xml = XmlDocument::new()?;
    xml.LoadXml(&HSTRING::from(
        "<toast><visual><binding template='ToastGeneric'><text/><text/></binding></visual></toast>",
    ))?;
    let nodes = xml.GetElementsByTagName(&HSTRING::from("text"))?;
    for (i, value) in [title, body].into_iter().enumerate() {
        nodes.Item(i as u32)?.SetInnerText(&HSTRING::from(value))?;
    }
    Ok(xml)
}

/// Refaz os avisos dos próximos 14 dias. Chamado ao abrir o app, ao mudar os ajustes e ao fim de cada sessão.
#[tauri::command]
pub fn sync_reminders(_reminders: Vec<Reminder>) -> crate::error::Result<()> {
    todo!("parte E")
}

#[derive(serde::Deserialize)]
pub struct Reminder {
    pub at: i64,
    pub title: String,
    pub body: String,
}

pub fn schedule(seconds: u64, title: &str, body: &str) -> Result<(), String> {
    let run = || -> windows::core::Result<()> {
        let notifier = notifier()?;
        // Sem um primeiro aviso, o Windows 11 pode descartar os agendados. Este não aparece na tela.
        let primer = ToastNotification::CreateToastNotification(&toast_xml(title, body)?)?;
        primer.SetSuppressPopup(true)?;
        primer.SetTag(&HSTRING::from("primer"))?;
        primer.SetGroup(&HSTRING::from("primer"))?;
        notifier.Show(&primer)?;
        ToastNotificationManager::History()?.RemoveGroupedTagWithId(
            &HSTRING::from("primer"),
            &HSTRING::from("primer"),
            &HSTRING::from(APP_ID),
        )?;
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
        // Datas do Windows contam blocos de 100 ns desde 1601.
        let when = DateTime {
            UniversalTime: ((now + seconds + 11_644_473_600) * 10_000_000) as i64,
        };
        notifier.AddToSchedule(&ScheduledToastNotification::CreateScheduledToastNotification(
            &toast_xml(title, body)?,
            when,
        )?)
    };
    run().map_err(|e| format!("Não foi possível agendar o lembrete: {e}"))
}
