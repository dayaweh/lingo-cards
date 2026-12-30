use crate::error::Result;
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Condvar, Mutex,
    },
    time::SystemTime,
};

const LIMIT: u64 = 200_000_000;

/// Apaga o arquivo temporário se a operação parar no meio.
pub struct Partial(pub PathBuf);
impl Drop for Partial {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

/// Restos de quando o app foi encerrado no meio de um download ou de um áudio.
pub fn remove_partials(dir: &Path) {
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        if entry.path().extension().is_some_and(|e| e == "part") {
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// Áudios já gerados. Passando do limite, saem os que não são ouvidos há mais tempo.
#[derive(Clone)]
pub struct AudioCache {
    dir: PathBuf,
    limit: u64,
    making: Arc<Making>,
}

#[derive(Default)]
struct Making {
    names: Mutex<HashSet<String>>,
    done: Condvar,
}

/// Enquanto existir, os outros pedidos do mesmo áudio esperam.
struct Turn<'a>(&'a Making, &'a str);
impl<'a> Turn<'a> {
    fn wait(making: &'a Making, name: &'a str) -> Self {
        let names = making.names.lock().unwrap();
        let mut names = making.done.wait_while(names, |n| n.contains(name)).unwrap();
        names.insert(name.into());
        Self(making, name)
    }
}
impl Drop for Turn<'_> {
    fn drop(&mut self) {
        self.0.names.lock().unwrap().remove(self.1);
        self.0.done.notify_all();
    }
}

impl AudioCache {
    pub fn new(dir: PathBuf) -> Self {
        Self {
            dir,
            limit: LIMIT,
            making: Arc::default(),
        }
    }

    /// Devolve o áudio guardado ou gera e guarda. Pedidos iguais ao mesmo tempo geram uma vez só.
    pub fn get_or_make(&self, name: &str, make: impl FnOnce() -> Result<Vec<u8>>) -> Result<Vec<u8>> {
        let _turn = Turn::wait(&self.making, name);
        let target = self.dir.join(name);
        if let Ok(bytes) = fs::read(&target) {
            // A data do arquivo diz quando ele foi ouvido pela última vez.
            let _ = fs::File::options()
                .write(true)
                .open(&target)
                .and_then(|f| f.set_modified(SystemTime::now()));
            return Ok(bytes);
        }
        fs::create_dir_all(&self.dir)?;
        let bytes = make()?;
        let part = self.temp();
        fs::write(&part.0, &bytes)?;
        fs::rename(&part.0, &target)?;
        self.trim();
        Ok(bytes)
    }

    /// Arquivo temporário que não se repete, nem entre duas cópias do app.
    pub fn temp(&self) -> Partial {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let n = NEXT.fetch_add(1, Ordering::Relaxed);
        Partial(self.dir.join(format!("{}-{n}.part", std::process::id())))
    }

    pub fn size(&self) -> u64 {
        self.files().iter().map(|f| f.size).sum()
    }

    /// Apaga só os áudios que o cache criou.
    pub fn clear(&self) -> Result<()> {
        for file in self.files() {
            fs::remove_file(file.path)?;
        }
        Ok(())
    }

    fn trim(&self) {
        let mut files = self.files();
        let mut total: u64 = files.iter().map(|f| f.size).sum();
        files.sort_by_key(|f| f.used);
        for file in files {
            if total <= self.limit {
                break;
            }
            if fs::remove_file(file.path).is_ok() {
                total -= file.size;
            }
        }
    }

    fn files(&self) -> Vec<CachedFile> {
        let entries = fs::read_dir(&self.dir).into_iter().flatten().flatten();
        entries
            .filter(|e| is_cache_name(&e.file_name().to_string_lossy()))
            .filter_map(|e| {
                let info = e.metadata().ok()?;
                Some(CachedFile {
                    path: e.path(),
                    size: info.len(),
                    used: info.modified().ok()?,
                })
            })
            .collect()
    }
}

struct CachedFile {
    path: PathBuf,
    size: u64,
    used: SystemTime,
}

/// MD5 em hexadecimal mais ".wav", como em `piper::cache_name`.
fn is_cache_name(name: &str) -> bool {
    name.strip_suffix(".wav")
        .is_some_and(|n| n.len() == 32 && n.bytes().all(|b| b.is_ascii_hexdigit()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::{AppError, ErrorCode};
    use std::{sync::atomic::AtomicU32, thread, time::Duration};

    fn cache(limit: u64) -> (tempfile::TempDir, AudioCache) {
        let dir = tempfile::tempdir().unwrap();
        let mut cache = AudioCache::new(dir.path().join("audio"));
        cache.limit = limit;
        (dir, cache)
    }
    fn name(n: u8) -> String {
        format!("{n:032x}.wav")
    }
    fn age(cache: &AudioCache, name: &str, seconds: u64) {
        let file = fs::File::options().write(true).open(cache.dir.join(name)).unwrap();
        file.set_modified(SystemTime::now() - Duration::from_secs(seconds)).unwrap();
    }

    #[test]
    fn pedidos_iguais_ao_mesmo_tempo_geram_uma_vez() {
        let (_dir, cache) = cache(LIMIT);
        let made = AtomicU32::new(0);
        thread::scope(|s| {
            for _ in 0..8 {
                s.spawn(|| {
                    let audio = cache.get_or_make(&name(1), || {
                        made.fetch_add(1, Ordering::Relaxed);
                        thread::sleep(Duration::from_millis(50));
                        Ok(vec![7; 10])
                    });
                    assert_eq!(audio.unwrap(), [7; 10]);
                });
            }
        });
        assert_eq!(made.into_inner(), 1);
        assert_eq!(fs::read_dir(&cache.dir).unwrap().count(), 1, "sem temporários");
    }

    #[test]
    fn falha_nao_fica_guardada_nem_trava_o_proximo() {
        let (_dir, cache) = cache(LIMIT);
        let failed = cache.get_or_make(&name(1), || Err(AppError::new(ErrorCode::NoVoice, "")));
        assert_eq!(failed.unwrap_err().code, ErrorCode::NoVoice);
        assert_eq!(cache.get_or_make(&name(1), || Ok(vec![1])).unwrap(), [1]);
    }

    #[test]
    fn tira_os_menos_ouvidos_ao_passar_do_limite() {
        let (_dir, cache) = cache(25);
        for n in 1..=2 {
            cache.get_or_make(&name(n), || Ok(vec![n; 10])).unwrap();
        }
        age(&cache, &name(1), 200);
        age(&cache, &name(2), 100);
        // Ouvir de novo o mais antigo o protege.
        cache.get_or_make(&name(1), || panic!("já existe")).unwrap();
        cache.get_or_make(&name(3), || Ok(vec![3; 10])).unwrap();
        assert!(cache.dir.join(name(1)).exists());
        assert!(!cache.dir.join(name(2)).exists());
        assert!(cache.dir.join(name(3)).exists());
        assert_eq!(cache.size(), 20);
    }

    #[test]
    fn limpar_so_apaga_o_que_e_do_cache() {
        let (_dir, cache) = cache(LIMIT);
        assert_eq!(cache.size(), 0, "pasta ainda não existe");
        cache.clear().unwrap();
        cache.get_or_make(&name(1), || Ok(vec![1; 10])).unwrap();
        fs::write(cache.dir.join("minha música.wav"), "x").unwrap();
        fs::write(cache.dir.join("1-1.part"), "x").unwrap();
        assert_eq!(cache.size(), 10);
        cache.clear().unwrap();
        assert_eq!(cache.size(), 0);
        assert!(cache.dir.join("minha música.wav").exists());
        assert!(cache.dir.join("1-1.part").exists(), "pode ser de um áudio em andamento");
        remove_partials(&cache.dir);
        assert!(!cache.dir.join("1-1.part").exists());
        assert!(cache.dir.join("minha música.wav").exists());
    }
}
