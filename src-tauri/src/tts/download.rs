use super::catalog::VoiceFile;
use crate::error::{AppError, ErrorCode, Result};
use md5::{Digest, Md5};
use std::{
    collections::HashMap,
    fs,
    io::{ErrorKind, Read, Write},
    path::Path,
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc::{sync_channel, Receiver, RecvTimeoutError},
        Arc, LazyLock, Mutex,
    },
    thread,
    time::Duration,
};

/// Limita a espera por cada pedaço, não o download inteiro: conexão lenta pode demorar o que precisar.
static AGENT: LazyLock<ureq::Agent> = LazyLock::new(|| {
    let wait = Some(Duration::from_secs(20));
    crate::net::config()
        .timeout_resolve(wait)
        .timeout_connect(wait)
        .timeout_per_read(wait)
        .build()
        .into()
});

/// Downloads em andamento, cada um com o seu sinal de cancelamento.
#[derive(Clone, Default)]
pub struct Downloads(Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>);

pub struct Running {
    all: Downloads,
    voice_id: String,
    cancelled: Arc<AtomicBool>,
}
impl Drop for Running {
    fn drop(&mut self) {
        self.all.0.lock().unwrap().remove(&self.voice_id);
    }
}

impl Downloads {
    pub fn start(&self, voice_id: &str) -> Result<Running> {
        let mut all = self.0.lock().unwrap();
        if all.contains_key(voice_id) {
            return Err(AppError::new(ErrorCode::Conflict, "Esta voz já está sendo baixada."));
        }
        let cancelled = Arc::<AtomicBool>::default();
        all.insert(voice_id.into(), cancelled.clone());
        Ok(Running {
            all: self.clone(),
            voice_id: voice_id.into(),
            cancelled,
        })
    }

    pub fn cancel(&self, voice_id: &str) {
        if let Some(cancelled) = self.0.lock().unwrap().get(voice_id) {
            cancelled.store(true, Ordering::Relaxed);
        }
    }
}

impl Running {
    /// Baixa `url` em `target` e confere tamanho e MD5. `progress` recebe os bytes de cada pedaço.
    pub fn save(&self, url: String, target: &Path, expected: &VoiceFile, mut progress: impl FnMut(u64)) -> Result<()> {
        let mut file = fs::File::create(target).map_err(write_error)?;
        let (mut hash, mut total) = (Md5::new(), 0);
        let chunks = stream(url);
        loop {
            if self.cancelled.load(Ordering::Relaxed) {
                return Err(AppError::new(ErrorCode::Cancelled, "Download cancelado."));
            }
            let chunk = match chunks.recv_timeout(Duration::from_millis(100)) {
                Ok(chunk) => chunk?,
                Err(RecvTimeoutError::Timeout) => continue,
                Err(RecvTimeoutError::Disconnected) => break,
            };
            total += chunk.len() as u64;
            if total > expected.size {
                break;
            }
            hash.update(&chunk);
            file.write_all(&chunk).map_err(write_error)?;
            progress(chunk.len() as u64);
        }
        if total != expected.size || super::piper::hex(hash.finalize()) != expected.md5 {
            return Err(corrupt());
        }
        file.sync_all().map_err(write_error)
    }
}

/// Lê em outra thread: assim o cancelamento não espera por uma conexão parada.
/// Ela termina sozinha quando ninguém mais recebe ou quando o limite de espera passa.
fn stream(url: String) -> Receiver<Result<Vec<u8>>> {
    let (sender, receiver) = sync_channel(8);
    thread::spawn(move || {
        let read = || -> Result<()> {
            let mut response = AGENT.get(&url).call().map_err(request_error)?;
            let mut body = response.body_mut().as_reader();
            loop {
                let mut chunk = vec![0; 64 * 1024];
                let n = body.read(&mut chunk).map_err(|e| match e.kind() {
                    ErrorKind::UnexpectedEof => corrupt(),
                    _ => AppError::new(ErrorCode::Offline, "A conexão caiu durante o download."),
                })?;
                chunk.truncate(n);
                if n == 0 || sender.send(Ok(chunk)).is_err() {
                    return Ok(());
                }
            }
        };
        if let Err(e) = read() {
            let _ = sender.send(Err(e));
        }
    });
    receiver
}

fn request_error(e: ureq::Error) -> AppError {
    match e {
        ureq::Error::StatusCode(status) => AppError::new(
            ErrorCode::Internal,
            format!("O servidor de vozes recusou o download (erro {status}). Tente mais tarde."),
        ),
        ureq::Error::Io(_) | ureq::Error::Timeout(_) | ureq::Error::HostNotFound | ureq::Error::ConnectionFailed => {
            AppError::new(ErrorCode::Offline, "Sem conexão com o servidor de vozes.")
        }
        e => AppError::new(ErrorCode::Internal, format!("Não foi possível baixar a voz: {e}")),
    }
}

fn corrupt() -> AppError {
    AppError::new(ErrorCode::Corrupt, "O arquivo chegou com defeito e foi descartado.")
}

fn write_error(e: std::io::Error) -> AppError {
    match e.kind() {
        ErrorKind::StorageFull => AppError::new(ErrorCode::Internal, "O disco encheu durante o download."),
        ErrorKind::PermissionDenied => AppError::new(ErrorCode::Internal, "O sistema não deixou gravar na pasta de vozes."),
        _ => e.into(),
    }
}

#[cfg(windows)]
fn free_space(dir: &Path) -> Option<u64> {
    use windows::{core::HSTRING, Win32::Storage::FileSystem::GetDiskFreeSpaceExW};
    let mut free = 0;
    unsafe { GetDiskFreeSpaceExW(&HSTRING::from(dir), Some(&mut free), None, None) }.ok()?;
    Some(free)
}

#[cfg(unix)]
#[allow(clippy::unnecessary_cast)] // o tamanho dos campos muda entre o Mac e o Linux
fn free_space(dir: &Path) -> Option<u64> {
    use std::os::unix::ffi::OsStrExt;
    let dir = std::ffi::CString::new(dir.as_os_str().as_bytes()).ok()?;
    let mut stat: libc::statvfs = unsafe { std::mem::zeroed() };
    (unsafe { libc::statvfs(dir.as_ptr(), &mut stat) } == 0).then(|| stat.f_bavail as u64 * stat.f_frsize as u64)
}

pub fn check_space(dir: &Path, needed: u64) -> Result<()> {
    // Se o sistema não souber dizer, a gravação acusa a falta de espaço.
    if free_space(dir).is_some_and(|free| free < needed) {
        let megabytes = needed.div_ceil(1_000_000);
        return Err(AppError::new(
            ErrorCode::Internal,
            format!("Falta espaço no disco. Esta voz precisa de {megabytes} MB livres."),
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn traduz_os_erros() {
        assert_eq!(request_error(ureq::Error::HostNotFound).code, ErrorCode::Offline);
        assert_eq!(request_error(ureq::Error::ConnectionFailed).code, ErrorCode::Offline);
        assert_eq!(request_error(ureq::Error::StatusCode(503)).code, ErrorCode::Internal);
        assert!(write_error(ErrorKind::StorageFull.into()).message.contains("disco encheu"));
    }

    #[test]
    fn confere_o_espaco_antes_de_baixar() {
        let dir = tempfile::tempdir().unwrap();
        assert!(check_space(dir.path(), 1).is_ok());
        let error = check_space(dir.path(), u64::MAX).unwrap_err();
        assert!(error.message.starts_with("Falta espaço no disco"), "{error}");
    }
}
