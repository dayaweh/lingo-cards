use super::{
    cards::{delete_orphan_tags, NOW},
    settings, Db,
};
use crate::{
    error::{AppError, ErrorCode, Result},
    model::{Deck, DeckInput, DeckKind, Mode},
};
use rusqlite::{params, Connection, Row};
use serde_json::{json, Value};
use tauri::State;

const COLORS: [&str; 5] = ["blue", "sun", "coral", "navy", "mint"];

const SELECT: &str = "SELECT id, name, kind, locale, voice_id, cover_word, cover_color, autoplay, new_per_day, modes, created_at,
    (SELECT count(*) FROM cards WHERE deck_id = decks.id) FROM decks";

fn from_row(r: &Row) -> rusqlite::Result<Deck> {
    let modes: String = r.get(9)?;
    Ok(Deck {
        id: r.get(0)?,
        input: DeckInput {
            name: r.get(1)?,
            kind: r.get(2)?,
            locale: r.get(3)?,
            voice_id: r.get(4)?,
            cover_word: r.get(5)?,
            cover_color: r.get(6)?,
            autoplay: r.get(7)?,
            new_per_day: r.get(8)?,
            modes: serde_json::from_str(&modes)
                .map_err(|e| rusqlite::Error::FromSqlConversionFailure(9, rusqlite::types::Type::Text, e.into()))?,
        },
        created_at: r.get(10)?,
        card_count: r.get(11)?,
    })
}

fn invalid(message: &str) -> AppError {
    AppError::new(ErrorCode::Invalid, message)
}

fn normalize(mut input: DeckInput) -> Result<DeckInput> {
    let filled = |s: Option<String>| s.map(|s| s.trim().to_owned()).filter(|s| !s.is_empty());
    input.name = input.name.trim().to_owned();
    input.cover_word = input.cover_word.trim().to_owned();
    if input.name.is_empty() {
        return Err(invalid("Dê um nome ao baralho."));
    }
    if !COLORS.contains(&input.cover_color.as_str()) {
        return Err(invalid("Escolha uma das cores da capa."));
    }
    match input.kind {
        DeckKind::General => {
            input.locale = None;
            input.voice_id = None;
            input.modes = vec![Mode::Read];
            input.autoplay = false;
        }
        DeckKind::Language => {
            input.locale = filled(input.locale);
            input.voice_id = filled(input.voice_id);
            if input.locale.is_none() {
                return Err(invalid("Escolha o idioma do baralho."));
            }
            let mut modes = Vec::new();
            for mode in input.modes {
                if !modes.contains(&mode) {
                    modes.push(mode);
                }
            }
            if modes.is_empty() {
                return Err(invalid("Ligue pelo menos um modo de estudo."));
            }
            input.modes = modes;
        }
    }
    Ok(input)
}

fn list(conn: &Connection) -> Result<Vec<Deck>> {
    let mut stmt = conn.prepare(&format!("{SELECT} ORDER BY id"))?;
    let decks = stmt.query_map([], from_row)?.collect::<rusqlite::Result<_>>()?;
    Ok(decks)
}

fn get(conn: &Connection, id: i64) -> Result<Deck> {
    Ok(conn.query_row(&format!("{SELECT} WHERE id = ?1"), [id], from_row)?)
}

fn create(conn: &Connection, input: DeckInput) -> Result<Deck> {
    let d = normalize(input)?;
    conn.execute(
        &format!(
            "INSERT INTO decks (name, kind, locale, voice_id, cover_word, cover_color, autoplay, new_per_day, modes, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, {NOW})"
        ),
        params![
            d.name,
            d.kind,
            d.locale,
            d.voice_id,
            d.cover_word,
            d.cover_color,
            d.autoplay,
            d.new_per_day,
            serde_json::to_string(&d.modes)?
        ],
    )?;
    get(conn, conn.last_insert_rowid())
}

fn update(conn: &mut Connection, id: i64, input: DeckInput) -> Result<Deck> {
    let d = normalize(input)?;
    let tx = conn.transaction()?;
    let current = get(&tx, id)?;
    if current.card_count > 0 && current.input.kind != d.kind {
        return Err(invalid("O tipo não pode mudar depois que o baralho tem cartões."));
    }
    tx.execute(
        "UPDATE decks SET name = ?2, kind = ?3, locale = ?4, voice_id = ?5, cover_word = ?6, cover_color = ?7,
         autoplay = ?8, new_per_day = ?9, modes = ?10 WHERE id = ?1",
        params![
            id,
            d.name,
            d.kind,
            d.locale,
            d.voice_id,
            d.cover_word,
            d.cover_color,
            d.autoplay,
            d.new_per_day,
            serde_json::to_string(&d.modes)?
        ],
    )?;
    let deck = get(&tx, id)?;
    tx.commit()?;
    Ok(deck)
}

fn delete(conn: &mut Connection, id: i64) -> Result<()> {
    let tx = conn.transaction()?;
    if tx.execute("DELETE FROM decks WHERE id = ?1", [id])? == 0 {
        return Err(rusqlite::Error::QueryReturnedNoRows.into());
    }
    delete_orphan_tags(&tx)?;
    Ok(tx.commit()?)
}

/// A preferência fica em `defaultVoices`, dentro dos ajustes. Sem voz, só esquece a escolha.
fn choose_voice(conn: &mut Connection, locale: &str, voice_id: Option<&str>) -> Result<usize> {
    let tx = conn.transaction()?;
    let mut app = settings::get(&tx, "app")?.filter(Value::is_object).unwrap_or_else(|| json!({}));
    if !app["defaultVoices"].is_object() {
        app["defaultVoices"] = json!({});
    }
    let mut changed = 0;
    if let Some(voice) = voice_id {
        app["defaultVoices"][locale] = voice.into();
        changed = tx.execute(
            "UPDATE decks SET voice_id = ?2 WHERE locale = ?1 AND voice_id IS NOT ?2",
            [locale, voice],
        )?;
    } else if let Some(voices) = app["defaultVoices"].as_object_mut() {
        voices.remove(locale);
    }
    settings::set(&tx, "app", &app)?;
    tx.commit()?;
    Ok(changed)
}

/// Define a voz padrão de um sotaque e a usa em todos os baralhos dele. Devolve quantos mudaram.
#[tauri::command]
pub fn set_default_voice(db: State<Db>, locale: String, voice_id: Option<String>) -> Result<usize> {
    choose_voice(&mut db.conn(), &locale, voice_id.as_deref())
}

#[tauri::command]
pub fn list_decks(db: State<Db>) -> Result<Vec<Deck>> {
    list(&db.conn())
}

#[tauri::command]
pub fn create_deck(db: State<Db>, input: DeckInput) -> Result<Deck> {
    create(&db.conn(), input)
}

/// O tipo do baralho não muda depois que há cartões (erro `invalid`).
#[tauri::command]
pub fn update_deck(db: State<Db>, id: i64, input: DeckInput) -> Result<Deck> {
    update(&mut db.conn(), id, input)
}

#[tauri::command]
pub fn delete_deck(db: State<Db>, id: i64) -> Result<()> {
    delete(&mut db.conn(), id)
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::db::test_conn;

    pub fn language() -> DeckInput {
        DeckInput {
            name: "Inglês".into(),
            kind: DeckKind::Language,
            locale: Some("en-US".into()),
            voice_id: Some("en_US-kristin-medium".into()),
            cover_word: "hello".into(),
            cover_color: "blue".into(),
            autoplay: true,
            new_per_day: 10,
            modes: vec![Mode::Read, Mode::Listen],
        }
    }

    pub fn new_deck(conn: &Connection) -> i64 {
        create(conn, language()).unwrap().id
    }

    #[test]
    fn voz_padrao_muda_so_o_mesmo_sotaque() {
        let mut conn = test_conn();
        let american = new_deck(&conn);
        let british = DeckInput {
            locale: Some("en-GB".into()),
            voice_id: Some("en_GB-cori-medium".into()),
            ..language()
        };
        let british = create(&conn, british).unwrap().id;
        let general = DeckInput {
            kind: DeckKind::General,
            ..language()
        };
        let general = create(&conn, general).unwrap().id;
        settings::set(&conn, "app", &json!({ "dailyGoal": 30 })).unwrap();

        let voice = |conn: &Connection, id| get(conn, id).unwrap().input.voice_id;
        assert_eq!(choose_voice(&mut conn, "en-US", Some("en_US-joe-medium")).unwrap(), 1);
        assert_eq!(choose_voice(&mut conn, "en-US", Some("en_US-joe-medium")).unwrap(), 0);
        assert_eq!(voice(&conn, american).as_deref(), Some("en_US-joe-medium"));
        assert_eq!(voice(&conn, british).as_deref(), Some("en_GB-cori-medium"));
        assert_eq!(voice(&conn, general), None);
        let saved = settings::get(&conn, "app").unwrap().unwrap();
        assert_eq!(saved, json!({ "dailyGoal": 30, "defaultVoices": { "en-US": "en_US-joe-medium" } }));

        assert_eq!(choose_voice(&mut conn, "en-US", None).unwrap(), 0);
        assert_eq!(voice(&conn, american).as_deref(), Some("en_US-joe-medium"));
        assert_eq!(settings::get(&conn, "app").unwrap().unwrap()["defaultVoices"], json!({}));
    }

    fn add_card(conn: &Connection, deck: i64) {
        conn.execute(
            "INSERT INTO cards (deck_id, front, front_key, created_at) VALUES (?1, 'a', 'a', 0)",
            [deck],
        )
        .unwrap();
    }

    #[test]
    fn cria_e_lista_na_ordem_de_criacao() {
        let conn = test_conn();
        let input = DeckInput {
            name: "  Viagem ao México ".into(),
            modes: vec![Mode::Dictation, Mode::Read, Mode::Dictation],
            ..language()
        };
        let first = create(&conn, input).unwrap();
        assert_eq!(first.input.name, "Viagem ao México");
        assert_eq!(first.input.modes, [Mode::Dictation, Mode::Read]);
        assert!(first.created_at > 0);
        let second = new_deck(&conn);
        add_card(&conn, second);
        let decks = list(&conn).unwrap();
        assert_eq!(
            decks.iter().map(|d| (d.id, d.card_count)).collect::<Vec<_>>(),
            [(first.id, 0), (second, 1)]
        );
        assert_eq!(decks[0], first);
    }

    #[test]
    fn baralho_geral_fica_sem_voz_nem_modos() {
        let general = DeckInput {
            kind: DeckKind::General,
            ..language()
        };
        let deck = create(&test_conn(), general).unwrap().input;
        assert_eq!((deck.locale, deck.voice_id, deck.autoplay), (None, None, false));
        assert_eq!(deck.modes, [Mode::Read]);
    }

    #[test]
    fn recusa_dados_invalidos() {
        let mut conn = test_conn();
        let id = new_deck(&conn);
        let bad = [
            DeckInput {
                name: " \t".into(),
                ..language()
            },
            DeckInput {
                locale: None,
                ..language()
            },
            DeckInput {
                locale: Some(" ".into()),
                ..language()
            },
            DeckInput {
                modes: vec![],
                ..language()
            },
            DeckInput {
                cover_color: "pink".into(),
                ..language()
            },
        ];
        for input in bad {
            assert_eq!(create(&conn, input.clone()).unwrap_err().code, ErrorCode::Invalid);
            assert_eq!(update(&mut conn, id, input).unwrap_err().code, ErrorCode::Invalid);
        }
        assert_eq!(list(&conn).unwrap().len(), 1);
    }

    #[test]
    fn tipo_trava_quando_ha_cartoes() {
        let mut conn = test_conn();
        let id = new_deck(&conn);
        let general = DeckInput {
            kind: DeckKind::General,
            ..language()
        };
        assert_eq!(update(&mut conn, id, general.clone()).unwrap().input.kind, DeckKind::General);
        update(&mut conn, id, language()).unwrap();
        add_card(&conn, id);
        assert_eq!(update(&mut conn, id, general).unwrap_err().code, ErrorCode::Invalid);
        let renamed = DeckInput {
            name: "Outro".into(),
            ..language()
        };
        assert_eq!(update(&mut conn, id, renamed).unwrap().input.name, "Outro");
    }

    #[test]
    fn id_inexistente() {
        let mut conn = test_conn();
        assert_eq!(update(&mut conn, 9, language()).unwrap_err().code, ErrorCode::NotFound);
        assert_eq!(delete(&mut conn, 9).unwrap_err().code, ErrorCode::NotFound);
    }

    #[test]
    fn apagar_leva_as_tags_que_sobraram() {
        let mut conn = test_conn();
        let id = new_deck(&conn);
        add_card(&conn, id);
        conn.execute_batch("INSERT INTO tags VALUES (1, 'viagem'); INSERT INTO card_tags VALUES (1, 1);")
            .unwrap();
        delete(&mut conn, id).unwrap();
        assert!(list(&conn).unwrap().is_empty());
        assert_eq!(conn.query_row("SELECT count(*) FROM tags", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
    }
}
