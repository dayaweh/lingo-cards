//! O sistema (launchd no Mac, systemd no Linux) abre o app sem janela na hora marcada, com `--remind` e o
//! arquivo dos avisos. O texto muda a cada cartão estudado, mas a agenda do sistema só é refeita quando muda um horário.
use super::{Reminder, HOUR};
use crate::error::{AppError, ErrorCode, Result};
use std::{
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

fn failed(message: impl Into<String>) -> AppError {
    AppError::new(ErrorCode::Internal, message.into())
}

pub fn sync(id: &str, reminders: &[Reminder], plan: &Path) -> Result<()> {
    if reminders.is_empty() {
        agenda::remove(id)?;
        return delete(plan);
    }
    save(plan, reminders)?;
    let times: Vec<i64> = reminders.iter().map(|r| r.at).collect();
    agenda::install(id, &times, &program()?, plan)
}

/// Mostra o aviso da vez e o tira do arquivo. Depois de 8 horas ele falaria de "hoje" no dia seguinte.
pub fn show_due(plan: &Path) {
    let Some(mut reminders) = fs::read(plan).ok().and_then(|b| serde_json::from_slice(&b).ok()) else {
        return;
    };
    let due = take_due(&mut reminders, super::now());
    if save(plan, &reminders).is_ok() {
        if let Some(reminder) = due {
            agenda::notify(&reminder);
        }
    }
}

fn take_due(reminders: &mut Vec<Reminder>, now: i64) -> Option<Reminder> {
    // O sistema pode chamar alguns segundos antes.
    let (past, future): (Vec<_>, _) = reminders.drain(..).partition(|r| r.at <= now + 30_000);
    *reminders = future;
    past.into_iter().filter(|r| now - r.at < 8 * HOUR).max_by_key(|r| r.at)
}

fn save(plan: &Path, reminders: &[Reminder]) -> Result<()> {
    let part = plan.with_extension("part");
    fs::write(&part, serde_json::to_vec(reminders)?)?;
    Ok(fs::rename(part, plan)?)
}

fn delete(file: &Path) -> Result<()> {
    match fs::remove_file(file) {
        Err(e) if e.kind() != ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    }
}

/// O endereço que continua valendo com o app fechado.
fn program() -> Result<PathBuf> {
    // O AppImage roda de uma pasta temporária; esta variável aponta para o arquivo de verdade.
    if let Some(image) = std::env::var_os("APPIMAGE") {
        return Ok(image.into());
    }
    let program = std::env::current_exe()?;
    if cfg!(target_os = "macos") && (program.starts_with("/Volumes") || program.to_string_lossy().contains("/AppTranslocation/")) {
        return Err(failed(
            "Mova o Lingo Cards para a pasta Aplicativos e abra de novo para receber lembretes.",
        ));
    }
    Ok(program)
}

/// Programa do sistema, sem as bibliotecas que o AppImage carrega para si.
fn tool(name: &str) -> Command {
    let mut command = Command::new(name);
    command.env_remove("LD_LIBRARY_PATH").stdin(Stdio::null());
    command
}

fn run(command: &mut Command) -> Result<()> {
    let output = command.output()?;
    if output.status.success() {
        return Ok(());
    }
    Err(failed(String::from_utf8_lossy(&output.stderr).trim()))
}

/// Grava só se mudou. Devolve se gravou.
fn write_if_new(file: &Path, content: &str) -> Result<bool> {
    if fs::read_to_string(file).is_ok_and(|old| old == content) {
        return Ok(false);
    }
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir)?;
    }
    fs::write(file, content)?;
    Ok(true)
}

fn home() -> Result<PathBuf> {
    std::env::home_dir().ok_or_else(|| failed("O sistema não informou a sua pasta pessoal."))
}

#[cfg(target_os = "macos")]
mod agenda {
    use super::*;
    use std::{thread, time::Duration};

    fn file(id: &str) -> Result<PathBuf> {
        Ok(home()?.join(format!("Library/LaunchAgents/{id}.reminder.plist")))
    }

    fn domain() -> String {
        format!("gui/{}", unsafe { libc::getuid() })
    }

    fn unload(id: &str) {
        let _ = run(tool("launchctl").args(["bootout", &format!("{}/{id}.reminder", domain())]));
    }

    pub fn install(id: &str, times: &[i64], program: &Path, plan: &Path) -> Result<()> {
        let file = file(id)?;
        if !write_if_new(&file, &plist(id, times, program, plan))? {
            return Ok(());
        }
        unload(id);
        let mut result = Ok(());
        // O launchd leva um instante para soltar a agenda anterior e, até lá, recusa a nova.
        for _ in 0..10 {
            result = run(tool("launchctl").args(["bootstrap", &domain()]).arg(&file));
            if result.is_ok() {
                return result;
            }
            thread::sleep(Duration::from_millis(200));
        }
        delete(&file)?; // na próxima vez, tenta de novo
        result.map_err(|e| failed(format!("O Mac não aceitou o agendamento: {}", e.message)))
    }

    pub fn remove(id: &str) -> Result<()> {
        let file = file(id)?;
        if file.exists() {
            unload(id);
        }
        delete(&file)
    }

    pub fn notify(reminder: &Reminder) {
        // O texto vai como argumento: nada nele é lido como comando.
        let script = "on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv)\nend run";
        let _ = run(tool("osascript").args(["-e", script, "--", &reminder.title, &reminder.body]));
    }

    fn escape(path: &Path) -> String {
        let text = path.to_string_lossy();
        text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
    }

    /// O launchd conta em hora local.
    fn local(ms: i64) -> libc::tm {
        let seconds = (ms / 1000) as libc::time_t;
        let mut tm = unsafe { std::mem::zeroed() };
        unsafe { libc::localtime_r(&seconds, &mut tm) };
        tm
    }

    /// `RunAtLoad` recupera, ao ligar o Mac, o aviso que ele perdeu desligado há pouco.
    fn plist(id: &str, times: &[i64], program: &Path, plan: &Path) -> String {
        let times: String = times
            .iter()
            .map(|&at| {
                let t = local(at);
                let fields = [
                    ("Month", t.tm_mon + 1),
                    ("Day", t.tm_mday),
                    ("Hour", t.tm_hour),
                    ("Minute", t.tm_min),
                ];
                let fields = fields.map(|(k, v)| format!("<key>{k}</key><integer>{v}</integer>"));
                format!("    <dict>{}</dict>\n", fields.concat())
            })
            .collect();
        format!(
            r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>{id}.reminder</string>
  <key>ProgramArguments</key>
  <array><string>{}</string><string>--remind</string><string>{}</string></array>
  <key>RunAtLoad</key><true/>
  <key>StartCalendarInterval</key>
  <array>
{times}  </array>
</dict>
</plist>
"#,
            escape(program),
            escape(plan)
        )
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn o_mac_aceita_o_arquivo_da_agenda() {
            let dir = tempfile::tempdir().unwrap();
            let file = dir.path().join("a.plist");
            let text = plist(
                "teste",
                &[1_798_000_000_000],
                Path::new("/Apps/A & B/app"),
                Path::new("/João/r.json"),
            );
            assert!(text.contains("A &amp; B") && text.contains("<key>Hour</key>"));
            fs::write(&file, text).unwrap();
            run(tool("plutil").arg("-lint").arg(&file)).unwrap();
        }
    }
}

#[cfg(not(target_os = "macos"))]
mod agenda {
    use super::*;

    fn dir() -> Result<PathBuf> {
        let config = std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).filter(|p| p.is_absolute());
        Ok(config.map_or_else(|| home().map(|h| h.join(".config")), Ok)?.join("systemd/user"))
    }

    fn systemctl(args: &[&str]) -> Result<()> {
        run(tool("systemctl").arg("--user").args(args))
    }

    pub fn install(id: &str, times: &[i64], program: &Path, plan: &Path) -> Result<()> {
        if tool("notify-send").arg("--version").output().is_err() {
            return Err(failed("Falta o programa que mostra avisos. Instale o pacote libnotify."));
        }
        let (dir, unit) = (dir()?, format!("{id}.reminder"));
        let (service, timer) = (dir.join(format!("{unit}.service")), dir.join(format!("{unit}.timer")));
        let changed = [
            write_if_new(&service, &service_text(program, plan))?,
            write_if_new(&timer, &timer_text(times))?,
        ];
        if !changed.contains(&true) {
            return Ok(());
        }
        let timer_name = format!("{unit}.timer");
        let result = systemctl(&["daemon-reload"])
            .and_then(|()| systemctl(&["enable", &timer_name]))
            .and_then(|()| systemctl(&["restart", &timer_name]));
        result.map_err(|e| {
            eprintln!("systemd: {}", e.message);
            let _ = remove(id); // na próxima vez, tenta de novo
            failed("Este Linux não tem o agendador que o app usa (systemd). Os outros recursos funcionam normalmente.")
        })
    }

    pub fn remove(id: &str) -> Result<()> {
        let (dir, unit) = (dir()?, format!("{id}.reminder"));
        let timer = dir.join(format!("{unit}.timer"));
        if timer.exists() {
            let _ = systemctl(&["disable", "--now", &format!("{unit}.timer")]);
        }
        delete(&timer)?;
        delete(&dir.join(format!("{unit}.service")))
    }

    pub fn notify(reminder: &Reminder) {
        let _ = run(tool("notify-send").args([
            "--app-name=Lingo Cards",
            "--icon=lingo-cards",
            "--",
            &reminder.title,
            &reminder.body,
        ]));
    }

    /// Dentro de aspas, estes são os caracteres que o systemd interpretaria.
    fn quote(path: &Path) -> String {
        let text = path.to_string_lossy();
        let text = text
            .replace('\\', r"\\")
            .replace('"', r#"\""#)
            .replace('%', "%%")
            .replace('$', "$$");
        format!("\"{text}\"")
    }

    fn service_text(program: &Path, plan: &Path) -> String {
        let (program, plan) = (quote(program), quote(plan));
        format!("[Unit]\nDescription=Lembrete do Lingo Cards\n\n[Service]\nType=oneshot\nExecStart={program} --remind {plan}\n")
    }

    /// `Persistent` recupera, ao ligar o computador, o aviso que ele perdeu desligado.
    fn timer_text(times: &[i64]) -> String {
        let times: String = times.iter().map(|at| format!("OnCalendar=@{}\n", at / 1000)).collect();
        format!(
            "[Unit]\nDescription=Lembretes do Lingo Cards\n\n[Timer]\n{times}AccuracySec=5s\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n"
        )
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn caminhos_com_espacos_e_simbolos() {
            let text = service_text(Path::new("/opt/Lingo Cards/100% $app"), Path::new("/home/João/r.json"));
            assert!(
                text.contains(r#"ExecStart="/opt/Lingo Cards/100%% $$app" --remind "/home/João/r.json""#),
                "{text}"
            );
            assert!(timer_text(&[1_798_000_000_000, 1_798_086_400_000]).contains("@1798000000\nOnCalendar=@1798086400\n"));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mostra_so_o_aviso_da_vez() {
        let reminder = |at: i64| Reminder {
            at,
            title: "Vamos estudar?".into(),
            body: at.to_string(),
        };
        let now = 100 * HOUR;
        let mut plan = vec![reminder(now - 24 * HOUR), reminder(now - 1000), reminder(now + 24 * HOUR)];
        assert_eq!(take_due(&mut plan, now), Some(reminder(now - 1000)));
        assert_eq!(plan, [reminder(now + 24 * HOUR)]);
        assert_eq!(take_due(&mut plan, now), None);

        let mut expired = vec![reminder(now - 9 * HOUR)];
        assert_eq!(take_due(&mut expired, now), None);
        assert!(expired.is_empty());
    }

    /// Agenda no sistema de verdade e espera ele abrir o programa na hora. Leva até 2 minutos.
    #[test]
    #[ignore]
    fn agenda_do_sistema() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let (program, log) = (dir.path().join("abrir o app"), dir.path().join("log"));
        fs::write(&program, format!("#!/bin/sh\necho \"$(date +%s) $1 $2\" >> '{}'\n", log.display())).unwrap();
        fs::set_permissions(&program, fs::Permissions::from_mode(0o755)).unwrap();
        let id = super::super::TEST_APP_ID;
        // O launchd só conhece minutos inteiros.
        let at = (super::super::now() / 60_000 + 1) * 60_000 + if cfg!(target_os = "macos") { 60_000 } else { 0 };
        agenda::install(id, &[at, at + 24 * HOUR], &program, Path::new("/tmp/plano x.json")).unwrap();
        let ran = || {
            let text = fs::read_to_string(&log).unwrap_or_default();
            text.lines()
                .any(|l| l.ends_with("--remind /tmp/plano x.json") && l[..10].parse::<i64>().unwrap() * 1000 >= at)
        };
        while !ran() && super::super::now() < at + 30_000 {
            std::thread::sleep(std::time::Duration::from_secs(1));
        }
        let (ok, text) = (ran(), fs::read_to_string(&log));
        agenda::remove(id).unwrap();
        println!("agendado para {}: {text:?}", at / 1000);
        assert!(ok);
    }

    #[test]
    fn o_arquivo_perde_o_aviso_vencido() {
        let dir = tempfile::tempdir().unwrap();
        let plan = dir.path().join("reminders.json");
        let old = Reminder {
            at: 0,
            title: "a".into(),
            body: "b".into(),
        };
        save(&plan, &[old]).unwrap();
        show_due(&plan);
        assert_eq!(fs::read_to_string(&plan).unwrap(), "[]");
        show_due(&dir.path().join("nada.json"));
    }
}
