//! Avisos agendados no próprio Windows: chegam mesmo com o app fechado.
use crate::error::{AppError, ErrorCode};
use std::sync::{Mutex, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};
use windows::core::Interface;
use windows::{
    core::{Result, HSTRING},
    Data::Xml::Dom::XmlDocument,
    Foundation::{DateTime, IReference, PropertyValue},
    UI::Notifications::{NotificationSetting, ScheduledToastNotification, ToastNotification, ToastNotificationManager, ToastNotifier},
};

const APP_ID: &str = "io.github.dayaweh.lingocards";
const TEST_APP_ID: &str = "io.github.dayaweh.lingocards.teste";
const HOUR: i64 = 3_600_000;

#[derive(serde::Deserialize)]
pub struct Reminder {
    /// Milissegundos UTC.
    pub at: i64,
    pub title: String,
    pub body: String,
}

/// Com pasta de dados de teste, os lembretes reais ficam intocados. E, como um aviso agendado chega mesmo
/// depois de o teste acabar, só o teste que pede com `LINGO_TEST_REMINDERS` agenda, e ele limpa no fim.
fn app_id() -> Option<HSTRING> {
    if !cfg!(debug_assertions) || std::env::var_os("LINGO_DATA_DIR").is_none() {
        return Some(APP_ID.into());
    }
    std::env::var_os("LINGO_TEST_REMINDERS").map(|_| TEST_APP_ID.into())
}

fn notifier(app_id: &HSTRING) -> Result<ToastNotifier> {
    windows_registry::CURRENT_USER
        .create(format!(r"Software\Classes\AppUserModelId\{app_id}"))?
        .set_string("DisplayName", "Lingo Cards")?;
    ToastNotificationManager::CreateToastNotifierWithId(app_id)
}

fn toast_xml(title: &str, body: &str) -> Result<XmlDocument> {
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

/// Datas do Windows contam blocos de 100 ns desde 1601.
fn windows_time(ms: i64) -> DateTime {
    DateTime {
        UniversalTime: (ms + 11_644_473_600_000) * 10_000,
    }
}

fn scheduled(reminder: &Reminder) -> Result<ScheduledToastNotification> {
    let toast = ScheduledToastNotification::CreateScheduledToastNotification(
        &toast_xml(&reminder.title, &reminder.body)?,
        windows_time(reminder.at),
    )?;
    // Um aviso esquecido na central do Windows falaria de "hoje" no dia seguinte.
    let expires: IReference<DateTime> = PropertyValue::CreateDateTime(windows_time(reminder.at + 8 * HOUR))?.cast()?;
    toast.SetExpirationTime(&expires)?;
    Ok(toast)
}

fn is_same(toast: &ScheduledToastNotification, reminder: &Reminder) -> Result<bool> {
    Ok(toast.DeliveryTime()? == windows_time(reminder.at)
        && toast.Content()?.GetXml()? == toast_xml(&reminder.title, &reminder.body)?.GetXml()?)
}

/// Sem um primeiro aviso, o Windows 11 pode descartar os agendados. Este não aparece na tela.
fn show_primer(notifier: &ToastNotifier, app_id: &HSTRING, reminder: &Reminder) -> Result<()> {
    let primer = ToastNotification::CreateToastNotification(&toast_xml(&reminder.title, &reminder.body)?)?;
    let tag = HSTRING::from("primer");
    primer.SetSuppressPopup(true)?;
    primer.SetTag(&tag)?;
    primer.SetGroup(&tag)?;
    notifier.Show(&primer)?;
    ToastNotificationManager::History()?.RemoveGroupedTagWithId(&tag, &tag, app_id)
}

/// Mantém os iguais, agenda os que faltam e só então remove os que sobraram: uma falha no meio
/// deixa os lembretes como estavam.
fn apply(notifier: &ToastNotifier, app_id: &HSTRING, reminders: &[Reminder]) -> Result<()> {
    let mut leftover: Vec<_> = notifier.GetScheduledToastNotifications()?.into_iter().collect();
    // Com algum aviso já na agenda, o Windows conhece o app e o primer é desnecessário.
    let first_time = leftover.is_empty();
    let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as i64;
    let mut missing = Vec::new();
    for reminder in reminders {
        match leftover.iter().position(|t| is_same(t, reminder).unwrap_or(false)) {
            Some(i) => drop(leftover.swap_remove(i)),
            // O Windows recusa horário passado, e o de agora pode ter passado no caminho até aqui.
            None if reminder.at > now + 1000 => missing.push(reminder),
            None => {}
        }
    }
    if let (true, Some(reminder)) = (first_time, missing.first()) {
        show_primer(notifier, app_id, reminder)?;
    }
    let mut added = Vec::new();
    for reminder in missing {
        match scheduled(reminder).and_then(|t| notifier.AddToSchedule(&t).map(|()| t)) {
            Ok(toast) => added.push(toast),
            Err(e) => {
                for toast in &added {
                    let _ = notifier.RemoveFromSchedule(toast);
                }
                return Err(e);
            }
        }
    }
    let removed: Vec<_> = leftover.iter().map(|t| notifier.RemoveFromSchedule(t)).collect();
    removed.into_iter().collect()
}

/// Troca os lembretes agendados pelos recebidos. Pode ser chamado à vontade: o que não mudou fica como está.
#[tauri::command(async)]
pub fn sync_reminders(reminders: Vec<Reminder>) -> crate::error::Result<()> {
    static TURN: Mutex<()> = Mutex::new(());
    let _turn = TURN.lock().unwrap_or_else(PoisonError::into_inner);
    let Some(app_id) = app_id() else { return Ok(()) };
    let fail = |e| AppError::from(format!("O Windows não aceitou o agendamento: {e}"));

    let notifier = notifier(&app_id).map_err(fail)?;
    let result = apply(&notifier, &app_id, &reminders);
    // Lida depois: um app que nunca avisou ainda não tem essa configuração.
    let blocked = notifier.Setting().is_ok_and(|s| s != NotificationSetting::Enabled);
    if blocked && !reminders.is_empty() {
        return Err(AppError::new(
            ErrorCode::Internal,
            "Os avisos do Lingo Cards estão desligados no Windows. Ligue em Configurações, Sistema, Notificações.",
        ));
    }
    result.map_err(fail)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reminder(at: i64, body: &str) -> Reminder {
        Reminder {
            at,
            title: "Vamos estudar?".into(),
            body: body.into(),
        }
    }

    #[test]
    fn converte_a_data_para_o_windows() {
        assert_eq!(windows_time(0).UniversalTime, 116_444_736_000_000_000);
    }

    #[test]
    fn reconhece_o_que_ja_esta_agendado() {
        let at = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_millis() as i64 + HOUR;
        let toast = scheduled(&reminder(at, "12 cartões & <sequência>")).unwrap();
        assert!(is_same(&toast, &reminder(at, "12 cartões & <sequência>")).unwrap());
        assert!(!is_same(&toast, &reminder(at, "11 cartões")).unwrap());
        assert!(!is_same(&toast, &reminder(at + 60_000, "12 cartões & <sequência>")).unwrap());
    }
}
