use crate::{
    db::{settings, Db},
    error::{AppError, ErrorCode, Result},
};
use rusqlite::Connection;
use serde::Serialize;
use serde_json::{json, Value};
use std::{sync::LazyLock, time::Duration};
use tauri::{AppHandle, Manager, State};

const TARGET: &str = "pt-BR";
/// Fica fora da chave `app`, que a interface regrava inteira.
const USAGE_KEY: &str = "translation_usage";

trait TranslationProvider {
    const MAX_BYTES: usize;
    const DAILY_CHARS: u32;
    /// `text` já vem aparado e dentro de `MAX_BYTES`. Devolve texto puro, nunca um aviso do serviço.
    fn translate(&self, text: &str, from: &str) -> Result<String>;
}

/// https://mymemory.translated.net/doc/spec.php e /doc/usagelimits.php
///
/// Sem cadastro, são 5.000 caracteres por dia, contados pelo endereço de internet. O parâmetro `de` (e-mail)
/// aumentaria o limite, mas identificaria a pessoa: não é enviado.
///
/// A documentação não diz quando a cota renova. O aviso do serviço traz "NEXT AVAILABLE IN x HOURS", e os
/// relatos públicos não coincidem. Por isso a contagem daqui segue o dia do calendário da pessoa, e a cota
/// informada pelo serviço vale mesmo quando a daqui ainda tem saldo.
struct MyMemory {
    url: String,
    agent: ureq::Agent,
}

static MY_MEMORY: LazyLock<MyMemory> = LazyLock::new(|| MyMemory::new("https://api.mymemory.translated.net/get", Duration::from_secs(20)));

impl MyMemory {
    fn new(url: &str, timeout: Duration) -> Self {
        let agent = ureq::Agent::config_builder()
            .timeout_global(Some(timeout))
            .https_only(url.starts_with("https:"))
            // O motivo da recusa vem no corpo da resposta.
            .http_status_as_error(false)
            .build()
            .into();
        Self { url: url.into(), agent }
    }
}

impl TranslationProvider for MyMemory {
    const MAX_BYTES: usize = 500;
    const DAILY_CHARS: u32 = 5000;

    fn translate(&self, text: &str, from: &str) -> Result<String> {
        let mut response = self
            .agent
            .get(&self.url)
            .query("q", text)
            .query("langpair", format!("{from}|{TARGET}"))
            .call()
            .map_err(request_error)?;
        let status = response.status().as_u16();
        let body = response.body_mut().read_to_string().map_err(request_error)?;
        read_answer(text, status, &body)
    }
}

fn request_error(e: ureq::Error) -> AppError {
    use ureq::Error::{ConnectionFailed, HostNotFound, Io, Timeout};
    match e {
        Io(_) | Timeout(_) | HostNotFound | ConnectionFailed => AppError::new(ErrorCode::Offline, "Sem conexão com o serviço de tradução."),
        e => AppError::new(ErrorCode::Internal, format!("Não foi possível traduzir: {e}")),
    }
}

/// O serviço manda avisos de cota e de erro no lugar da tradução, às vezes com HTTP 200.
fn read_answer(source: &str, http_status: u16, body: &str) -> Result<String> {
    let quota = || AppError::new(ErrorCode::Quota, "O limite de tradução de hoje foi atingido.");
    if http_status == 429 {
        return Err(quota());
    }
    let refused = |status: &str| {
        AppError::new(
            ErrorCode::Internal,
            format!("O serviço de tradução respondeu com erro {status}. Tente mais tarde."),
        )
    };
    let Ok(answer) = serde_json::from_str::<Value>(body) else {
        return Err(refused(&http_status.to_string()));
    };
    let text = answer["responseData"]["translatedText"].as_str().unwrap_or_default();
    let details = answer["responseDetails"].as_str().unwrap_or_default();
    // Vem como número ou como texto.
    let status = match &answer["responseStatus"] {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        _ => http_status.to_string(),
    };
    let says = |notice: &str| text.contains(notice) || details.contains(notice);
    if status == "429" || answer["quotaFinished"] == true || says("MYMEMORY WARNING") {
        return Err(quota());
    }
    if says("QUERY LENGTH LIMIT") {
        return Err(too_long());
    }
    if http_status != 200 || status != "200" {
        return Err(refused(&status));
    }
    match pick_translation(source, text, &answer["matches"]).as_str() {
        "" => Err(AppError::new(
            ErrorCode::Internal,
            "O serviço não encontrou uma tradução para esta frase.",
        )),
        text => Ok(text.into()),
    }
}

/// As traduções vêm de colaboradores: às vezes a primeira é a própria frase, sem traduzir, ou traz um hífen
/// de legenda. No primeiro caso vale a próxima opção para a mesma frase, se houver.
fn pick_translation(source: &str, first: &str, matches: &Value) -> String {
    let clean = |text: &str| {
        let text = decode_entities(text);
        let text = text.trim();
        let unmarked = text.strip_prefix("- ").filter(|_| !source.starts_with('-'));
        unmarked.unwrap_or(text).trim_start().to_string()
    };
    let same = |a: &str, b: &str| {
        let key = |t: &str| t.trim().trim_end_matches(['.', '!']).to_lowercase();
        key(a) == key(b)
    };
    let first = clean(first);
    if !same(&first, source) {
        return first;
    }
    matches
        .as_array()
        .into_iter()
        .flatten()
        .filter(|m| m["segment"].as_str().is_some_and(|s| same(s, source)))
        .filter_map(|m| m["translation"].as_str().map(clean))
        .find(|t| !t.is_empty() && !same(t, source))
        .unwrap_or(first)
}

fn too_long() -> AppError {
    AppError::new(ErrorCode::TooLong, "Frase longa demais para traduzir.")
}

/// Uma passada só: `&amp;lt;` vira `&lt;`, não `<`. O que não for reconhecido fica como veio.
fn decode_entities(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = rest.find('&') {
        out.push_str(&rest[..start]);
        rest = &rest[start..];
        let entity = rest.find(';').and_then(|end| Some((entity_char(&rest[1..end])?, end)));
        let (c, end) = entity.unwrap_or(('&', 0));
        out.push(c);
        rest = &rest[end + 1..];
    }
    out + rest
}

fn entity_char(name: &str) -> Option<char> {
    Some(match name {
        "amp" => '&',
        "lt" => '<',
        "gt" => '>',
        "quot" => '"',
        "apos" => '\'',
        "nbsp" => ' ',
        _ => {
            let number = name.strip_prefix('#')?;
            let code = match number.strip_prefix(['x', 'X']) {
                Some(hex) => u32::from_str_radix(hex, 16).ok()?,
                None => number.parse().ok()?,
            };
            char::from_u32(code).filter(|c| !c.is_control())?
        }
    })
}

fn today(conn: &Connection) -> Result<String> {
    Ok(conn.query_row("SELECT date('now', 'localtime')", [], |r| r.get(0))?)
}

fn used_on(conn: &Connection, day: &str) -> Result<u32> {
    let saved = settings::get(conn, USAGE_KEY)?.unwrap_or_default();
    Ok(if saved["day"] == day {
        saved["used"].as_u64().unwrap_or(0) as u32
    } else {
        0
    })
}

fn set_used(conn: &Connection, day: &str, used: u32) -> Result<()> {
    settings::set(conn, USAGE_KEY, &json!({ "day": day, "used": used }))
}

/// Conta antes de enviar: pedidos simultâneos não passam juntos do limite.
fn reserve(conn: &Connection, day: &str, chars: u32, limit: u32) -> Result<()> {
    let used = used_on(conn, day)?.saturating_add(chars);
    if used > limit {
        return Err(AppError::new(ErrorCode::Quota, "Esta frase passa do limite de tradução de hoje."));
    }
    set_used(conn, day, used)
}

/// Desfaz a reserva do que não foi traduzido, a não ser que o dia já tenha virado.
fn give_back(conn: &Connection, day: &str, chars: u32) -> Result<()> {
    match used_on(conn, day)? {
        0 => Ok(()),
        used => set_used(conn, day, used.saturating_sub(chars)),
    }
}

fn translate_with<P: TranslationProvider>(provider: &P, db: &Db, text: &str, from: &str) -> Result<String> {
    let text = text.trim();
    if text.is_empty() {
        return Err(AppError::new(ErrorCode::Invalid, "Escreva uma frase para traduzir."));
    }
    if from == TARGET {
        return Err(AppError::new(ErrorCode::Invalid, "Este baralho já está em português do Brasil."));
    }
    if text.len() > P::MAX_BYTES {
        return Err(too_long());
    }
    let chars = text.chars().count() as u32;
    // Cada bloco solta o banco: a rede nunca espera com ele preso.
    let day = {
        let conn = db.conn();
        let day = today(&conn)?;
        reserve(&conn, &day, chars, P::DAILY_CHARS)?;
        day
    };
    let result = provider.translate(text, from);
    if result.is_err() {
        // O motivo da falha importa mais do que um erro ao corrigir a contagem.
        let _ = give_back(&db.conn(), &day, chars);
    }
    result
}

#[derive(Serialize)]
pub struct TranslationUsage {
    pub used: u32,
    pub limit: u32,
}

/// `from` é a variante do baralho ("en-US"); o destino é sempre pt-BR. Erros: `offline`, `quota`, `too_long`.
#[tauri::command]
pub async fn translate(app: AppHandle, text: String, from: String) -> Result<String> {
    tauri::async_runtime::spawn_blocking(move || translate_with(&*MY_MEMORY, &app.state::<Db>(), &text, &from))
        .await
        .map_err(|e| e.to_string())?
}

/// Caracteres enviados no dia.
#[tauri::command]
pub fn translation_usage(db: State<Db>) -> Result<TranslationUsage> {
    let conn = db.conn();
    Ok(TranslationUsage {
        used: used_on(&conn, &today(&conn)?)?,
        limit: MyMemory::DAILY_CHARS,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::test_conn;
    use std::{
        io::{Read, Write},
        net::TcpListener,
        sync::mpsc,
        thread,
    };

    const WARNING: &str =
        "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY. NEXT AVAILABLE IN  13 HOURS 31 MINUTES 45 SECONDS";

    fn answer(text: &str, status: Value) -> String {
        json!({ "responseData": { "translatedText": text }, "quotaFinished": false, "responseDetails": "", "responseStatus": status })
            .to_string()
    }

    fn code(result: Result<String>) -> ErrorCode {
        result.unwrap_err().code
    }

    fn open_db() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = Db::open(&dir.path().join("t.db")).unwrap();
        (dir, db)
    }

    fn used(db: &Db) -> u32 {
        let conn = db.conn();
        used_on(&conn, &today(&conn).unwrap()).unwrap()
    }

    /// Responde uma vez e devolve o que recebeu.
    fn serve(status: &str, body: String) -> (MyMemory, mpsc::Receiver<String>) {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/get", server.local_addr().unwrap());
        let (sender, requests) = mpsc::channel();
        let head = format!("HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
        thread::spawn(move || {
            let (mut stream, _) = server.accept().unwrap();
            let (mut request, mut chunk) = (Vec::new(), [0; 1024]);
            while !request.ends_with(b"\r\n\r\n") {
                let n = stream.read(&mut chunk).unwrap();
                request.extend_from_slice(&chunk[..n]);
            }
            stream.write_all((head + &body).as_bytes()).unwrap();
            sender.send(String::from_utf8(request).unwrap()).unwrap();
        });
        (MyMemory::new(&url, Duration::from_secs(5)), requests)
    }

    /// Falha o teste se o app tentar enviar.
    struct NeverCalled;
    impl TranslationProvider for NeverCalled {
        const MAX_BYTES: usize = 500;
        const DAILY_CHARS: u32 = 5000;
        fn translate(&self, _: &str, _: &str) -> Result<String> {
            panic!("não deveria enviar");
        }
    }

    #[test]
    fn traduz_e_conta_sem_enviar_nada_que_identifique() {
        let (_dir, db) = open_db();
        let (service, requests) = serve("200 OK", answer("Até amanhã", json!(200)));
        assert_eq!(translate_with(&service, &db, "  À demain & merci ", "fr-FR").unwrap(), "Até amanhã");
        assert_eq!(used(&db), 16);
        let request = requests.recv().unwrap();
        let line = request.lines().next().unwrap();
        let query = line.split(['?', ' ']).nth(2).unwrap();
        let names: Vec<_> = query.split('&').map(|p| p.split('=').next().unwrap()).collect();
        assert_eq!(names, ["q", "langpair"], "{line}");
        assert!(query.contains("%C3%80%20demain%20%26%20merci"), "{line}");
        assert!(query.contains("fr-FR%7Cpt-BR"), "{line}");
    }

    #[test]
    fn aviso_de_cota_nunca_vira_traducao() {
        let finished = json!({ "responseData": { "translatedText": "Oi" }, "quotaFinished": true, "responseStatus": 200 });
        for (http, body) in [
            (200, answer(WARNING, json!(200))),
            (200, answer("Oi", json!("429"))),
            (200, finished.to_string()),
            (429, answer(WARNING, json!(429))),
            (429, "<html></html>".into()),
        ] {
            assert_eq!(code(read_answer("Hi", http, &body)), ErrorCode::Quota, "{http} {body}");
        }
    }

    #[test]
    fn erros_do_servico_nao_viram_traducao() {
        let refused = answer("'XX' IS AN INVALID SOURCE LANGUAGE", json!("403"));
        assert_eq!(code(read_answer("Hi", 200, &refused)), ErrorCode::Internal);
        assert_eq!(code(read_answer("Hi", 503, "fora do ar")), ErrorCode::Internal);
        assert_eq!(code(read_answer("Hi", 200, "<html></html>")), ErrorCode::Internal);
        assert_eq!(code(read_answer("Hi", 200, &answer(" ", json!(200)))), ErrorCode::Internal);
        assert_eq!(code(read_answer("Hi", 200, "{}")), ErrorCode::Internal);
        let long = answer("QUERY LENGTH LIMIT EXCEEDED. MAX ALLOWED QUERY : 500 CHARS", json!("403"));
        assert_eq!(code(read_answer("Hi", 200, &long)), ErrorCode::TooLong);
    }

    #[test]
    fn frase_devolvida_sem_traduzir_usa_a_proxima_opcao() {
        let reply = |text: &str, matches: Value| {
            json!({ "responseData": { "translatedText": text }, "responseStatus": 200, "matches": matches }).to_string()
        };
        let matches = json!([
            { "segment": "Good night", "translation": "Good night" },
            { "segment": "Good night, all", "translation": "Boa noite a todos" },
            { "segment": "Good night.", "translation": "Boa noite." },
        ]);
        let body = reply("Good night", matches);
        assert_eq!(read_answer("Good night", 200, &body).unwrap(), "Boa noite.");
        // Nomes e palavras iguais nos dois idiomas continuam valendo.
        assert_eq!(read_answer("Hotel", 200, &reply("Hotel", json!([]))).unwrap(), "Hotel");

        let body = reply("- Muito obrigado.", Value::Null);
        assert_eq!(read_answer("Thank you", 200, &body).unwrap(), "Muito obrigado.");
        assert_eq!(read_answer("- Thank you", 200, &body).unwrap(), "- Muito obrigado.");
    }

    #[test]
    fn falha_devolve_os_caracteres() {
        let (_dir, db) = open_db();
        let (service, _requests) = serve("429 Too Many Requests", answer(WARNING, json!(429)));
        assert_eq!(code(translate_with(&service, &db, "Hello", "en-US")), ErrorCode::Quota);
        assert_eq!(used(&db), 0);

        let closed = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap();
        let service = MyMemory::new(&format!("http://{closed}/get"), Duration::from_secs(5));
        assert_eq!(code(translate_with(&service, &db, "Hello", "en-US")), ErrorCode::Offline);
        assert_eq!(used(&db), 0);
    }

    #[test]
    fn servico_que_nao_responde_conta_como_sem_conexao() {
        let (_dir, db) = open_db();
        let silent = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/get", silent.local_addr().unwrap());
        let service = MyMemory::new(&url, Duration::from_millis(200));
        assert_eq!(code(translate_with(&service, &db, "Hello", "en-US")), ErrorCode::Offline);
    }

    #[test]
    fn decodifica_entidades_uma_vez() {
        for (raw, text) in [
            ("D&#39;água &quot;fria&quot;", "D'água \"fria\""),
            ("pão &amp; caf&#xE9;", "pão & café"),
            ("&amp;lt;", "&lt;"),
            ("P&D; R&B & cia", "P&D; R&B & cia"),
            ("&#0; &#xZZ; &", "&#0; &#xZZ; &"),
        ] {
            assert_eq!(decode_entities(raw), text);
        }
        assert_eq!(read_answer("Hi", 200, &answer("&nbsp;D&#39;água", json!(200))).unwrap(), "D'água");
    }

    #[test]
    fn confere_o_tamanho_em_bytes_antes_de_enviar() {
        let (_dir, db) = open_db();
        assert_eq!(
            code(translate_with(&NeverCalled, &db, &"é".repeat(251), "fr-FR")),
            ErrorCode::TooLong
        );
        assert_eq!(code(translate_with(&NeverCalled, &db, " \n", "fr-FR")), ErrorCode::Invalid);
        assert_eq!(code(translate_with(&NeverCalled, &db, "Olá", "pt-BR")), ErrorCode::Invalid);
        assert_eq!(used(&db), 0);

        let (service, _requests) = serve("200 OK", answer("ok", json!(200)));
        translate_with(&service, &db, &"é".repeat(250), "fr-FR").unwrap();
        assert_eq!(used(&db), 250, "o limite por frase é em bytes; o do dia, em caracteres");
    }

    #[test]
    fn limite_do_dia_e_virada() {
        let conn = test_conn();
        reserve(&conn, "2026-12-30", 4990, 5000).unwrap();
        assert_eq!(reserve(&conn, "2026-12-30", 11, 5000).unwrap_err().code, ErrorCode::Quota);
        reserve(&conn, "2026-12-30", 10, 5000).unwrap();
        assert_eq!(used_on(&conn, "2026-12-30").unwrap(), 5000);

        assert_eq!(used_on(&conn, "2026-12-31").unwrap(), 0);
        reserve(&conn, "2026-12-31", 7, 5000).unwrap();
        give_back(&conn, "2026-12-30", 10).unwrap();
        assert_eq!(used_on(&conn, "2026-12-31").unwrap(), 7, "falha de ontem não mexe na conta de hoje");
    }

    #[test]
    fn pedidos_simultaneos_contam_todos_e_nao_prendem_o_banco() {
        struct NeedsDb<'a>(&'a Db);
        impl TranslationProvider for NeedsDb<'_> {
            const MAX_BYTES: usize = 500;
            const DAILY_CHARS: u32 = 100;
            fn translate(&self, _: &str, _: &str) -> Result<String> {
                drop(self.0.conn());
                Ok("ok".into())
            }
        }
        let (_dir, db) = open_db();
        let done = thread::scope(|s| {
            let jobs: Vec<_> = (0..12)
                .map(|_| s.spawn(|| translate_with(&NeedsDb(&db), &db, "0123456789", "en-US").is_ok()))
                .collect();
            jobs.into_iter().map(|j| j.join().unwrap()).filter(|ok| *ok).count()
        });
        assert_eq!((done, used(&db)), (10, 100));
    }
}
