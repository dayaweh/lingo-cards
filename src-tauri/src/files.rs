//! Arquivos escolhidos pela pessoa. A janela de escolha abre aqui no Rust: a interface nunca lê nem grava caminhos livres.
use crate::{
    db::{self, Db},
    error::{AppError, ErrorCode, Result},
};
use rusqlite::{
    backup::{Backup, StepResult},
    types::ValueRef,
    Connection, OpenFlags,
};
use serde::Serialize;
use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    time::UNIX_EPOCH,
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder};

const MAX_CSV: u64 = 5_000_000;
const MAX_BACKUP: u64 = 1_000_000_000;
/// Cópias de segurança mantidas em `COPIES_DIR`.
const KEEP_COPIES: usize = 5;
const COPIES_DIR: &str = "copias";
const COPY_PREFIX: &str = "antes-de-restaurar-";
/// Data do backup, gravada nele porque a data do arquivo muda ao baixar ou enviar.
const SAVED_AT: &str = "backup_saved_at";

#[derive(Serialize)]
pub struct PickedText {
    pub name: String,
    pub content: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    /// Identifica o arquivo já conferido para `restore_backup`.
    pub token: String,
    pub saved_at: i64,
    pub decks: u32,
    pub cards: u32,
}

/// `None` se a pessoa cancelar.
#[tauri::command]
pub async fn pick_csv(app: AppHandle) -> Result<Option<PickedText>> {
    blocking(move || {
        let Some(path) = choose_open(&app, "Arquivo CSV", &["csv", "txt", "tsv"]) else {
            return Ok(None);
        };
        let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
        Ok(Some(PickedText {
            name,
            content: read_csv(&path)?,
        }))
    })
    .await
}

/// Devolve o caminho salvo, ou `None` se a pessoa cancelar.
#[tauri::command]
pub async fn save_csv(app: AppHandle, suggested_name: String, content: String) -> Result<Option<String>> {
    blocking(move || {
        let Some(path) = choose_save(&app, &csv_name(&suggested_name), "Arquivo CSV", "csv") else {
            return Ok(None);
        };
        write_whole(&path, content.as_bytes())?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
}

#[tauri::command]
pub async fn create_backup(app: AppHandle, _db: State<'_, Db>) -> Result<Option<String>> {
    blocking(move || {
        let db = app.state::<Db>();
        let name = format!("lingo-cards-{}.db", local_time(&db.conn(), "%Y-%m-%d")?);
        let Some(path) = choose_save(&app, &name, "Backup do Lingo Cards", "db") else {
            return Ok(None);
        };
        write_backup(&db.conn(), &path)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
}

/// O backup conferido fica na memória: o arquivo pode mudar no disco, e o que se restaura é o que foi conferido.
struct Checked {
    token: String,
    conn: Connection,
}
static CHECKED: Mutex<Option<Checked>> = Mutex::new(None);

/// Escolhe e confere o arquivo, sem alterar nada. Erro `corrupt` se não for um backup válido.
#[tauri::command]
pub async fn pick_backup(app: AppHandle) -> Result<Option<BackupInfo>> {
    blocking(move || {
        let Some(path) = choose_open(&app, "Backup do Lingo Cards", &["db"]) else {
            return Ok(None);
        };
        static NEXT: AtomicU64 = AtomicU64::new(1);
        let token = NEXT.fetch_add(1, Ordering::Relaxed).to_string();
        let (conn, info) = check_backup(&path, token.clone(), db::MIGRATIONS)?;
        *CHECKED.lock().unwrap_or_else(|e| e.into_inner()) = Some(Checked { token, conn });
        Ok(Some(info))
    })
    .await
}

/// Guarda uma cópia do estado atual e só então troca os dados.
#[tauri::command]
pub async fn restore_backup(app: AppHandle, _db: State<'_, Db>, token: String) -> Result<()> {
    blocking(move || {
        let mut checked = CHECKED.lock().unwrap_or_else(|e| e.into_inner());
        let Some(backup) = checked.as_ref().filter(|c| c.token == token) else {
            return Err(AppError::new(ErrorCode::NotFound, "Escolha o arquivo de backup de novo."));
        };
        let copies = crate::data_dir(&app).map_err(|e| e.to_string())?.join(COPIES_DIR);
        // A trava do banco vale do começo ao fim: nada é gravado entre a cópia e a troca.
        restore(&mut app.state::<Db>().conn(), &backup.conn, &copies)?;
        *checked = None;
        Ok(())
    })
    .await
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

fn dialog(app: &AppHandle, label: &str, extensions: &[&str]) -> FileDialogBuilder<tauri::Wry> {
    let dialog = app.dialog().file().add_filter(label, extensions);
    match app.get_webview_window("main") {
        Some(window) => dialog.set_parent(&window),
        None => dialog,
    }
}

/// Em desenvolvimento, `LINGO_PICK_DIR` responde às janelas: abre `abrir.<extensão>` e salva com o nome sugerido.
#[cfg(debug_assertions)]
fn test_dir() -> Option<PathBuf> {
    std::env::var_os("LINGO_PICK_DIR").map(PathBuf::from)
}

fn choose_open(app: &AppHandle, label: &str, extensions: &[&str]) -> Option<PathBuf> {
    #[cfg(debug_assertions)]
    if let Some(dir) = test_dir() {
        return Some(dir.join("abrir").with_extension(extensions[0])).filter(|p| p.exists());
    }
    dialog(app, label, extensions).blocking_pick_file()?.into_path().ok()
}

fn choose_save(app: &AppHandle, name: &str, label: &str, extension: &str) -> Option<PathBuf> {
    #[cfg(debug_assertions)]
    if let Some(dir) = test_dir() {
        return dir.exists().then(|| dir.join(name));
    }
    let path = dialog(app, label, &[extension])
        .set_file_name(name)
        .blocking_save_file()?
        .into_path()
        .ok()?;
    Some(with_extension(path, extension))
}

/// No Linux a janela não põe a extensão, e sem ela o arquivo não apareceria na hora de abrir.
/// A janela só perguntou sobre o nome digitado, então o novo nome nunca troca um arquivo que já existe.
fn with_extension(path: PathBuf, extension: &str) -> PathBuf {
    if path.extension().is_some_and(|e| e.eq_ignore_ascii_case(extension)) {
        return path;
    }
    let named = |end: &str| {
        let mut name = path.clone().into_os_string();
        name.push(format!("{end}.{extension}"));
        PathBuf::from(name)
    };
    let mut numbered = (2..).map(|n| named(&format!(" ({n})")));
    Some(named(""))
        .filter(|p| !p.exists())
        .or_else(|| numbered.find(|p| !p.exists()))
        .unwrap_or(path)
}

fn invalid(message: &str) -> AppError {
    AppError::new(ErrorCode::Invalid, message)
}
fn corrupt(message: &str) -> AppError {
    AppError::new(ErrorCode::Corrupt, message)
}

// ---- CSV

/// O nome do baralho pode ter caracteres que o Windows não aceita em arquivos.
fn csv_name(suggested: &str) -> String {
    let stem: String = suggested
        .strip_suffix(".csv")
        .unwrap_or(suggested)
        .chars()
        .map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { ' ' } else { c })
        .take(100)
        .collect();
    let stem = stem.split_whitespace().collect::<Vec<_>>().join(" ");
    let stem = stem.trim_matches(['.', ' ']);
    format!("{}.csv", if stem.is_empty() { "baralho" } else { stem })
}

fn read_csv(path: &Path) -> Result<String> {
    let mut bytes = Vec::new();
    fs::File::open(path)?.take(MAX_CSV + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_CSV {
        return Err(invalid("O arquivo passa de 5 MB. Divida em arquivos menores."));
    }
    decode(&bytes)
}

/// UTF-8, UTF-16 com marca (o "Texto Unicode" do Excel) ou Windows-1252 (o CSV comum do Excel brasileiro).
fn decode(bytes: &[u8]) -> Result<String> {
    let unreadable = || corrupt("O texto do arquivo não pôde ser lido. Salve a planilha como CSV UTF-8 e tente de novo.");
    let utf16 = |rest: &[u8], unit: fn([u8; 2]) -> u16| {
        let (pairs, odd) = rest.as_chunks::<2>();
        let units: Vec<u16> = pairs.iter().map(|b| unit(*b)).collect();
        String::from_utf16(&units).ok().filter(|_| odd.is_empty())
    };
    let text = match bytes {
        [0xEF, 0xBB, 0xBF, rest @ ..] => std::str::from_utf8(rest).ok().map(str::to_owned),
        [0xFF, 0xFE, rest @ ..] => utf16(rest, u16::from_le_bytes),
        [0xFE, 0xFF, rest @ ..] => utf16(rest, u16::from_be_bytes),
        _ => match std::str::from_utf8(bytes) {
            Ok(text) => Some(text.to_owned()),
            Err(_) if is_damaged_utf8(bytes) => None,
            Err(_) => bytes.iter().map(|&b| windows_1252(b)).collect(),
        },
    };
    text.filter(|t| !t.contains('\0')).ok_or_else(unreadable)
}

/// Letras acentuadas em UTF-8 quase nunca aparecem por acaso em Windows-1252: se forem maioria, o arquivo é UTF-8 com defeito.
fn is_damaged_utf8(bytes: &[u8]) -> bool {
    let (mut good, mut bad) = (0, 0);
    for chunk in bytes.utf8_chunks() {
        good += chunk.valid().chars().filter(|c| !c.is_ascii()).count();
        bad += chunk.invalid().len();
    }
    good > bad
}

fn windows_1252(byte: u8) -> Option<char> {
    const HIGH: [char; 32] = [
        '€', '\0', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', '\0', 'Ž', '\0', '\0', '‘', '’', '“', '”', '•', '–', '—', '˜',
        '™', 'š', '›', 'œ', '\0', 'ž', 'Ÿ',
    ];
    match byte {
        0x80..=0x9F => Some(HIGH[byte as usize - 0x80]).filter(|c| *c != '\0'),
        _ => Some(byte as char),
    }
}

// ---- Gravação sem arquivo pela metade

/// Arquivo temporário ao lado do destino. Some se a gravação parar no meio.
struct Partial(PathBuf);
impl Partial {
    fn beside(target: &Path) -> Self {
        let name = target.file_name().unwrap_or_default().to_string_lossy();
        let part = Self(target.with_file_name(format!("{name}.{}.part", std::process::id())));
        let _ = fs::remove_file(&part.0);
        part
    }
    fn finish(self, target: &Path) -> Result<()> {
        Ok(fs::rename(&self.0, target)?)
    }
}
impl Drop for Partial {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

fn write_whole(target: &Path, bytes: &[u8]) -> Result<()> {
    let part = Partial::beside(target);
    let mut file = fs::File::create(&part.0)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    part.finish(target)
}

// ---- Backup

fn local_time(conn: &Connection, format: &str) -> Result<String> {
    Ok(conn.query_row("SELECT strftime(?1, 'now', 'localtime')", [format], |r| r.get(0))?)
}

/// Copia tudo em uma só transação. Se falhar em qualquer ponto, o SQLite desfaz e `to` continua como estava.
fn copy_database(from: &Connection, to: &mut Connection) -> Result<()> {
    match Backup::new(from, to)?.step(-1)? {
        StepResult::Done => Ok(()),
        _ => Err(AppError::new(
            ErrorCode::Conflict,
            "O banco de dados está em uso. Tente de novo em instantes.",
        )),
    }
}

fn write_backup(conn: &Connection, target: &Path) -> Result<()> {
    let part = Partial::beside(target);
    let mut copy = Connection::open(&part.0)?;
    copy_database(conn, &mut copy)?;
    // Sai do modo WAL, que precisaria de arquivos ao lado.
    copy.pragma_update_and_check(None, "journal_mode", "DELETE", |_| Ok(()))?;
    copy.execute(
        &format!("INSERT OR REPLACE INTO settings VALUES ('{SAVED_AT}', CAST(unixepoch('subsec') * 1000 AS INTEGER))"),
        [],
    )?;
    copy.close().map_err(|(_, e)| e)?;
    part.finish(target)
}

/// Copia o arquivo para a memória e confere a cópia. O arquivo não é confiável: nada dele é executado antes de
/// a estrutura ser idêntica à que o app cria.
fn check_backup(path: &Path, token: String, migrations: &[&str]) -> Result<(Connection, BackupInfo)> {
    let file = fs::metadata(path)?;
    if file.len() > MAX_BACKUP {
        return Err(invalid("O arquivo passa de 1 GB, grande demais para um backup do Lingo Cards."));
    }
    let modified = file.modified()?.duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as i64;
    let mut conn = load(path)?;
    let saved_at = check_content(&mut conn, migrations).map_err(|e| match e.code {
        ErrorCode::Internal | ErrorCode::NotFound => corrupt("Este backup está danificado."),
        _ => e,
    })?;
    let count = |table: &str| conn.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0));
    let info = BackupInfo {
        token,
        saved_at: saved_at.unwrap_or(modified),
        decks: count("decks")?,
        cards: count("cards")?,
    };
    Ok((conn, info))
}

fn load(path: &Path) -> Result<Connection> {
    // `immutable` ignora diários ao lado do arquivo e garante que nada seja criado na pasta.
    let text = path.to_string_lossy().replace('\\', "/");
    let text = text.replace('%', "%25").replace('?', "%3f").replace('#', "%23");
    let uri = format!("file://{}{text}?immutable=1", if text.starts_with('/') { "" } else { "/" });
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_URI | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let file = Connection::open_with_flags(uri, flags).map_err(|_| invalid("O arquivo não pôde ser aberto."))?;
    let mut conn = Connection::open_in_memory()?;
    conn.execute_batch("PRAGMA trusted_schema = OFF; PRAGMA cell_size_check = ON;")?;
    copy_database(&file, &mut conn).map_err(|_| not_a_backup())?;
    Ok(conn)
}

fn not_a_backup() -> AppError {
    corrupt("Este arquivo não é um backup do Lingo Cards.")
}

/// Confere, leva à versão atual e devolve a data guardada no backup.
fn check_content(conn: &mut Connection, migrations: &[&str]) -> Result<Option<i64>> {
    let pragma = |conn: &Connection, name: &str| conn.pragma_query_value(None, name, |r| r.get::<_, i64>(0));
    if pragma(conn, "application_id")? != i64::from(db::APPLICATION_ID) {
        return Err(not_a_backup());
    }
    let version = usize::try_from(pragma(conn, "user_version")?).unwrap_or(0);
    if version > migrations.len() {
        return Err(invalid("Ele é de uma versão mais nova do Lingo Cards. Atualize o app."));
    }
    let mut expected = Connection::open_in_memory()?;
    db::apply(&mut expected, &migrations[..version])?;
    if version == 0 || schema(conn)? != schema(&expected)? {
        return Err(not_a_backup());
    }
    let damaged = || corrupt("Este backup está danificado.");
    let integrity: String = conn.query_row("PRAGMA integrity_check(1)", [], |r| r.get(0))?;
    if integrity != "ok" || conn.prepare("PRAGMA foreign_key_check")?.exists([])? {
        return Err(damaged());
    }
    db::apply(conn, migrations)?;
    if !readable(conn)? {
        return Err(damaged());
    }
    let saved_at = db::settings::get(conn, SAVED_AT)?.and_then(|v| v.as_i64());
    conn.execute("DELETE FROM settings WHERE key = ?1", [SAVED_AT])?;
    // Limite do `Date` do JavaScript.
    Ok(saved_at.filter(|ms| (0..=8_640_000_000_000_000).contains(ms)))
}

/// Tudo o que existe no banco, inclusive gatilhos e visões.
fn schema(conn: &Connection) -> Result<Vec<[Option<String>; 4]>> {
    let mut stmt = conn.prepare("SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY type, name")?;
    let rows = stmt.query_map([], |r| Ok([r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?]))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// O SQLite aceita texto em coluna de número. Um valor que o app não consegue ler travaria todas as telas.
fn readable(conn: &Connection) -> Result<bool> {
    let tables: Vec<String> = conn
        .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")?
        .query_map([], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    for table in tables {
        let types: Vec<String> = conn
            .prepare("SELECT type FROM pragma_table_info(?1) ORDER BY cid")?
            .query_map([&table], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        let mut stmt = conn.prepare(&format!("SELECT * FROM {table}"))?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            for (i, kind) in types.iter().enumerate() {
                let ok = match row.get_ref(i)? {
                    ValueRef::Null => true,
                    ValueRef::Text(text) => kind == "TEXT" && std::str::from_utf8(text).is_ok(),
                    ValueRef::Integer(_) => kind == "INTEGER",
                    ValueRef::Real(_) => kind == "REAL",
                    ValueRef::Blob(_) => kind == "BLOB",
                };
                if !ok {
                    return Ok(false);
                }
            }
        }
    }
    const MODES: &str = "('read', 'listen', 'produce', 'dictation')";
    const U32: &str = "BETWEEN 0 AND 4294967295";
    let wrong = [
        "decks WHERE NOT json_valid(modes)".to_owned(),
        format!("decks WHERE json_type(modes) <> 'array' OR json_array_length(modes) = 0 OR new_per_day NOT {U32}"),
        format!("decks WHERE EXISTS (SELECT 1 FROM json_each(modes) WHERE value NOT IN {MODES})"),
        format!("schedules WHERE learning_steps NOT {U32} OR reps NOT {U32} OR lapses NOT {U32}"),
        format!("reviews WHERE mode NOT IN {MODES} OR duration_ms NOT {U32}"),
        "settings WHERE NOT json_valid(value)".to_owned(),
    ];
    for rows in wrong {
        if conn.prepare(&format!("SELECT 1 FROM {rows}"))?.exists([])? {
            return Ok(false);
        }
    }
    Ok(true)
}

fn restore(current: &mut Connection, backup: &Connection, copies: &Path) -> Result<()> {
    fs::create_dir_all(copies)?;
    let name = format!("{COPY_PREFIX}{}.db", local_time(current, "%Y-%m-%d-%H%M%f")?);
    write_backup(current, &copies.join(name))?;
    copy_database(backup, current)?;
    remove_old_copies(copies);
    Ok(())
}

/// O nome tem a data, então a ordem alfabética é a ordem de criação.
fn remove_old_copies(dir: &Path) {
    let mut copies: Vec<PathBuf> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            let name = p.file_name().unwrap_or_default().to_string_lossy();
            name.starts_with(COPY_PREFIX) && name.ends_with(".db")
        })
        .collect();
    copies.sort();
    for old in copies.iter().rev().skip(KEEP_COPIES) {
        let _ = fs::remove_file(old);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use db::MIGRATIONS;

    /// Banco em arquivo, como no app, com um baralho e `cards` cartões.
    fn live(dir: &Path, cards: usize) -> Connection {
        let path = dir.join("lingo-cards.db");
        drop(Db::open(&path).unwrap());
        let conn = Connection::open(path).unwrap();
        fill(&conn, "Original", cards);
        conn
    }
    fn fill(conn: &Connection, deck: &str, cards: usize) {
        conn.execute(
            "INSERT INTO decks (name, kind, locale, cover_color, modes, created_at) VALUES (?1, 'language', 'en-US', 'blue', '[\"read\"]', 0)",
            [deck],
        )
        .unwrap();
        let deck = conn.last_insert_rowid();
        conn.execute_batch("BEGIN").unwrap();
        for i in 0..cards {
            conn.execute(
                "INSERT INTO cards (deck_id, front, front_key, notes, created_at) VALUES (?1, ?2, ?2, ?3, 0)",
                (deck, format!("ação {i}"), "x".repeat(300)),
            )
            .unwrap();
        }
        conn.execute_batch("COMMIT").unwrap();
    }
    fn state(conn: &Connection) -> (Vec<String>, i64) {
        let decks = conn
            .prepare("SELECT name FROM decks ORDER BY id")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        (decks, conn.query_row("SELECT count(*) FROM cards", [], |r| r.get(0)).unwrap())
    }
    fn check(path: &Path) -> Result<(Connection, BackupInfo)> {
        check_backup(path, "t".into(), MIGRATIONS)
    }
    fn files(dir: &Path) -> Vec<String> {
        let mut names: Vec<_> = fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    }
    /// Backup válido com uma mudança feita por fora.
    fn tampered(dir: &Path, sql: &str) -> PathBuf {
        let path = dir.join("mexido.db");
        write_backup(&live(dir, 3), &path).unwrap();
        let conn = Connection::open(&path).unwrap();
        conn.execute_batch(&format!("PRAGMA foreign_keys = OFF; PRAGMA ignore_check_constraints = ON; {sql}"))
            .unwrap();
        path
    }
    fn code(path: &Path) -> ErrorCode {
        check(path).map(|_| ()).unwrap_err().code
    }

    #[test]
    fn backup_volta_igual_e_guarda_o_estado_anterior() {
        let dir = tempfile::tempdir().unwrap();
        let out = dir.path().join("sai da#qui 100%.db");
        let mut conn = live(dir.path(), 3);
        write_backup(&conn, &out).unwrap();
        let bytes = fs::read(&out).unwrap();
        fill(&conn, "Depois", 2);

        let (backup, info) = check(&out).unwrap();
        assert_eq!((info.decks, info.cards), (1, 3));
        assert!(info.saved_at > 1_700_000_000_000);
        assert_eq!(state(&conn), (vec!["Original".into(), "Depois".into()], 5));

        let copies = dir.path().join("copias");
        restore(&mut conn, &backup, &copies).unwrap();
        assert_eq!(state(&conn), (vec!["Original".into()], 3));
        assert_eq!(db::settings::get(&conn, SAVED_AT).unwrap(), None);
        // A conexão segue gravando e tudo continua lá ao reabrir.
        fill(&conn, "Novo", 1);
        drop(conn);
        let reopened = Db::open(&dir.path().join("lingo-cards.db")).unwrap();
        assert_eq!(state(&reopened.conn()), (vec!["Original".into(), "Novo".into()], 4));

        let [copy] = &files(&copies)[..] else { panic!("uma cópia") };
        let (before, _) = check(&copies.join(copy)).unwrap();
        assert_eq!(state(&before), (vec!["Original".into(), "Depois".into()], 5));
        assert_eq!(fs::read(&out).unwrap(), bytes, "o arquivo escolhido não muda");
        assert!(files(dir.path()).iter().all(|n| !n.contains(".part")));
    }

    #[test]
    fn vale_o_conteudo_conferido_mesmo_que_o_arquivo_mude() {
        let dir = tempfile::tempdir().unwrap();
        let out = dir.path().join("b.db");
        let mut conn = live(dir.path(), 3);
        write_backup(&conn, &out).unwrap();
        let (backup, _) = check(&out).unwrap();
        fs::write(&out, "outra coisa").unwrap();
        restore(&mut conn, &backup, &dir.path().join("copias")).unwrap();
        assert_eq!(state(&conn), (vec!["Original".into()], 3));
    }

    #[test]
    fn falha_no_meio_da_troca_nao_muda_nada() {
        let dir = tempfile::tempdir().unwrap();
        let big = tempfile::tempdir().unwrap();
        let out = dir.path().join("grande.db");
        write_backup(&live(big.path(), 2000), &out).unwrap();
        let (backup, _) = check(&out).unwrap();

        let mut conn = live(dir.path(), 3);
        let pages: i64 = conn.pragma_query_value(None, "page_count", |r| r.get(0)).unwrap();
        // O disco "enche" depois de algumas páginas já trocadas.
        conn.pragma_update_and_check(None, "max_page_count", pages + 5, |_| Ok(())).unwrap();
        let copies = dir.path().join("copias");
        restore(&mut conn, &backup, &copies).unwrap_err();
        assert_eq!(files(&copies).len(), 1, "falhou na troca, depois da cópia");
        assert_eq!(state(&conn), (vec!["Original".into()], 3));
        fill(&conn, "Segue", 0);
        drop(conn);
        let reopened = Db::open(&dir.path().join("lingo-cards.db")).unwrap();
        assert_eq!(state(&reopened.conn()).1, 3);
        let ok: String = reopened.conn().query_row("PRAGMA integrity_check", [], |r| r.get(0)).unwrap();
        assert_eq!(ok, "ok");
    }

    #[test]
    fn sem_a_copia_do_atual_nao_restaura() {
        let dir = tempfile::tempdir().unwrap();
        let out = dir.path().join("b.db");
        let mut conn = live(dir.path(), 3);
        write_backup(&conn, &out).unwrap();
        fill(&conn, "Depois", 1);
        let (backup, _) = check(&out).unwrap();
        let blocked = dir.path().join("copias");
        fs::write(&blocked, "um arquivo no lugar da pasta").unwrap();
        restore(&mut conn, &backup, &blocked).unwrap_err();
        assert_eq!(state(&conn).1, 4);
    }

    #[test]
    fn falha_ao_salvar_mantem_o_arquivo_antigo() {
        let dir = tempfile::tempdir().unwrap();
        let out = dir.path().join("b.db");
        fs::write(&out, "antigo").unwrap();
        // Uma conexão sem as tabelas falha depois de a cópia já ter sido escrita.
        write_backup(&Connection::open_in_memory().unwrap(), &out).unwrap_err();
        assert_eq!(fs::read_to_string(&out).unwrap(), "antigo");
        assert_eq!(files(dir.path()), ["b.db"]);
    }

    #[test]
    fn recusa_o_que_nao_e_backup() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("x.db");
        for bytes in [&b""[..], b"oi", &[b'x'; 5000]] {
            fs::write(&path, bytes).unwrap();
            assert_eq!(code(&path), ErrorCode::Corrupt);
        }
        fs::remove_file(&path).unwrap();
        Connection::open(&path).unwrap().execute_batch("CREATE TABLE decks (id)").unwrap();
        assert_eq!(code(&path), ErrorCode::Corrupt);
    }

    #[test]
    fn recusa_versao_mais_nova_com_mensagem_propria() {
        let dir = tempfile::tempdir().unwrap();
        let path = tampered(dir.path(), "PRAGMA user_version = 999;");
        let error = check(&path).map(|_| ()).unwrap_err();
        assert_eq!(error.code, ErrorCode::Invalid);
        assert!(error.message.contains("mais nova"));
    }

    #[test]
    fn recusa_estrutura_ou_dados_mexidos() {
        for sql in [
            "PRAGMA user_version = 0;",
            "CREATE TRIGGER t AFTER INSERT ON cards BEGIN DELETE FROM decks; END;",
            "CREATE VIEW v AS SELECT 1;",
            "CREATE TABLE extra (a);",
            "DROP TABLE reviews;",
            "DROP TABLE settings; CREATE TABLE settings (key TEXT, value TEXT);",
            "UPDATE decks SET modes = 'x';",
            "UPDATE decks SET modes = '[]';",
            "UPDATE decks SET modes = '[\"voar\"]';",
            "UPDATE decks SET new_per_day = 99999999999;",
            "UPDATE decks SET kind = 'outro';",
            "UPDATE cards SET back = x'00ff';",
            "UPDATE cards SET back = CAST(x'ff' AS TEXT);",
            "UPDATE cards SET created_at = 'ontem';",
            "UPDATE cards SET deck_id = 77;",
            "INSERT INTO settings VALUES ('app', '{');",
        ] {
            let dir = tempfile::tempdir().unwrap();
            assert_eq!(code(&tampered(dir.path(), sql)), ErrorCode::Corrupt, "{sql}");
        }
    }

    #[test]
    fn recusa_arquivo_danificado() {
        let dir = tempfile::tempdir().unwrap();
        let out = dir.path().join("b.db");
        write_backup(&live(dir.path(), 500), &out).unwrap();
        let bytes = fs::read(&out).unwrap();
        fs::write(&out, &bytes[..bytes.len() / 2]).unwrap();
        assert_eq!(code(&out), ErrorCode::Corrupt);
        let mut holes = bytes.clone();
        let middle = bytes.len() / 2;
        holes[middle..middle + 4096].fill(0xAA);
        fs::write(&out, holes).unwrap();
        assert_eq!(code(&out), ErrorCode::Corrupt);
    }

    #[test]
    fn data_impossivel_nao_chega_na_tela() {
        let dir = tempfile::tempdir().unwrap();
        let path = tampered(
            dir.path(),
            "UPDATE settings SET value = '9000000000000000000' WHERE key = 'backup_saved_at';",
        );
        let (_, info) = check(&path).unwrap();
        assert!(info.saved_at < 8_640_000_000_000_000);
    }

    #[test]
    fn backup_antigo_e_levado_para_a_versao_atual() {
        let dir = tempfile::tempdir().unwrap();
        let out = dir.path().join("b.db");
        write_backup(&live(dir.path(), 3), &out).unwrap();
        let next = [MIGRATIONS[0], "ALTER TABLE cards ADD COLUMN extra TEXT NOT NULL DEFAULT 'novo'"];
        let (conn, info) = check_backup(&out, "t".into(), &next).unwrap();
        assert_eq!(info.cards, 3);
        assert_eq!(
            conn.query_row("SELECT extra FROM cards", [], |r| r.get::<_, String>(0)).unwrap(),
            "novo"
        );
        let broken = [MIGRATIONS[0], "ALTER TABLE nada ADD COLUMN x"];
        assert!(check_backup(&out, "t".into(), &broken).is_err());
    }

    #[test]
    fn guarda_poucas_copias_e_so_mexe_nas_suas() {
        let dir = tempfile::tempdir().unwrap();
        for i in 0..8 {
            fs::write(dir.path().join(format!("{COPY_PREFIX}{i}.db")), "").unwrap();
        }
        fs::write(dir.path().join("a minha.db"), "").unwrap();
        remove_old_copies(dir.path());
        let left = files(dir.path());
        assert_eq!(left.len(), KEEP_COPIES + 1);
        assert_eq!(left[0], "a minha.db");
        assert_eq!(left[1], format!("{COPY_PREFIX}3.db"));
    }

    #[test]
    fn le_as_codificacoes_do_excel() {
        let text = "ação;“olá” – €5";
        let utf16 = |unit: fn(u16) -> [u8; 2]| "\u{feff}ação;“olá” – €5".encode_utf16().flat_map(unit).collect::<Vec<_>>();
        let latin = b"a\xe7\xe3o;\x93ol\xe1\x94 \x96 \x805".to_vec();
        for bytes in [
            text.as_bytes().to_vec(),
            [b"\xef\xbb\xbf", text.as_bytes()].concat(),
            utf16(u16::to_le_bytes),
            utf16(u16::to_be_bytes),
            latin,
        ] {
            assert_eq!(decode(&bytes).unwrap(), text);
        }
        assert_eq!(decode(b"").unwrap(), "");
    }

    #[test]
    fn recusa_texto_que_sairia_estragado() {
        let cut = &"ação e reação".as_bytes()[..2];
        for bytes in [
            &["ação, emoção ".as_bytes(), b"\xff"].concat()[..],
            &[b"\xef\xbb\xbf", cut].concat(),
            b"PK\x03\x04\x00\x00",
            b"a\x81b",
            b"\xff\xfea",
        ] {
            assert_eq!(decode(bytes).unwrap_err().code, ErrorCode::Corrupt, "{bytes:?}");
        }
    }

    #[test]
    fn limita_o_tamanho_do_csv() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.csv");
        fs::write(&path, vec![b'a'; MAX_CSV as usize]).unwrap();
        assert!(read_csv(&path).is_ok());
        fs::write(&path, vec![b'a'; MAX_CSV as usize + 1]).unwrap();
        assert_eq!(read_csv(&path).unwrap_err().code, ErrorCode::Invalid);
    }

    #[test]
    fn completa_a_extensao_sem_trocar_outro_arquivo() {
        let dir = tempfile::tempdir().unwrap();
        let at = |name: &str| dir.path().join(name);
        assert_eq!(with_extension(at("a.DB"), "db"), at("a.DB"));
        assert_eq!(with_extension(at("meu backup 1.2"), "db"), at("meu backup 1.2.db"));
        fs::write(at("b.db"), "").unwrap();
        assert_eq!(with_extension(at("b"), "db"), at("b (2).db"));
    }

    #[test]
    fn nome_de_arquivo_aceito_pelo_windows() {
        assert_eq!(csv_name("Inglês: dia a dia?.csv"), "Inglês dia a dia.csv");
        assert_eq!(csv_name("..\\..\\x.csv"), "x.csv");
        assert_eq!(csv_name("???.csv"), "baralho.csv");
    }
}
