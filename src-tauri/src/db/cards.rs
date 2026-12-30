use super::Db;
use crate::{
    error::{AppError, ErrorCode, Result},
    model::{Card, CardInput, CreateCardsResult},
};
use rusqlite::{params, Connection, Row};
use std::collections::{HashMap, HashSet};
use tauri::State;

/// Agora, em milissegundos UTC.
pub(super) const NOW: &str = "CAST(unixepoch('subsec') * 1000 AS INTEGER)";

const SELECT: &str = "SELECT c.id, c.deck_id, c.front, c.back, c.example, c.example_translation, c.notes, c.created_at,
    (SELECT json_group_array(t.name) FROM card_tags ct JOIN tags t ON t.id = ct.tag_id WHERE ct.card_id = c.id),
    (SELECT min(s.due) FROM schedules s WHERE s.card_id = c.id AND s.mode IN (SELECT value FROM json_each(d.modes)))
    FROM cards c JOIN decks d ON d.id = c.deck_id";

fn from_row(r: &Row) -> rusqlite::Result<Card> {
    let tags: String = r.get(8)?;
    let mut tags: Vec<String> =
        serde_json::from_str(&tags).map_err(|e| rusqlite::Error::FromSqlConversionFailure(8, rusqlite::types::Type::Text, e.into()))?;
    tags.sort_by_key(|t| t.to_lowercase());
    Ok(Card {
        id: r.get(0)?,
        deck_id: r.get(1)?,
        input: CardInput {
            front: r.get(2)?,
            back: r.get(3)?,
            example: r.get(4)?,
            example_translation: r.get(5)?,
            notes: r.get(6)?,
            tags,
        },
        created_at: r.get(7)?,
        next_due: r.get(9)?,
    })
}

/// Duas frentes com a mesma chave são o mesmo cartão. Espelhada em `src/features/cards/pasteList.ts`.
fn front_key(front: &str) -> String {
    front.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

fn normalize(input: CardInput) -> CardInput {
    let trim = |s: String| s.trim().to_owned();
    let mut seen = HashSet::new();
    CardInput {
        front: trim(input.front),
        back: trim(input.back),
        example: trim(input.example),
        example_translation: trim(input.example_translation),
        notes: trim(input.notes),
        tags: input
            .tags
            .into_iter()
            .map(trim)
            .filter(|t| !t.is_empty() && seen.insert(t.to_lowercase()))
            .collect(),
    }
}

fn check_deck(conn: &Connection, id: i64) -> Result<()> {
    Ok(conn.query_row("SELECT 1 FROM decks WHERE id = ?1", [id], |_| Ok(()))?)
}

pub(super) fn delete_orphan_tags(conn: &Connection) -> Result<()> {
    conn.execute("DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM card_tags)", [])?;
    Ok(())
}

/// Tags existentes pelo nome em minúsculas: o NOCASE do SQLite não reconhece É e é como iguais.
fn tag_ids(conn: &Connection) -> Result<HashMap<String, i64>> {
    let mut stmt = conn.prepare("SELECT name, id FROM tags")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?.to_lowercase(), r.get(1)?)))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

fn add_tags(conn: &Connection, ids: &mut HashMap<String, i64>, card: i64, tags: &[String]) -> Result<()> {
    for tag in tags {
        let key = tag.to_lowercase();
        let id = match ids.get(&key) {
            Some(id) => *id,
            None => {
                conn.prepare_cached("INSERT INTO tags (name) VALUES (?1)")?.execute([tag])?;
                let id = conn.last_insert_rowid();
                ids.insert(key, id);
                id
            }
        };
        conn.prepare_cached("INSERT INTO card_tags VALUES (?1, ?2)")?.execute([card, id])?;
    }
    Ok(())
}

fn list(conn: &Connection, deck_id: i64, search: &str, tag: Option<&str>) -> Result<Vec<Card>> {
    check_deck(conn, deck_id)?;
    // A busca é feita aqui porque o LIKE do SQLite só ignora maiúsculas sem acento.
    let search = search.trim().to_lowercase();
    let mut stmt = conn.prepare(&format!("{SELECT} WHERE c.deck_id = ?1 ORDER BY c.id DESC"))?;
    let cards = stmt.query_map([deck_id], from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(cards
        .into_iter()
        .filter(|c| tag.is_none_or(|tag| c.input.tags.iter().any(|t| t == tag)))
        .filter(|c| {
            search.is_empty()
                || [&c.input.front, &c.input.back, &c.input.example]
                    .iter()
                    .any(|text| text.to_lowercase().contains(&search))
        })
        .collect())
}

fn get(conn: &Connection, id: i64) -> Result<Card> {
    Ok(conn.query_row(&format!("{SELECT} WHERE c.id = ?1"), [id], from_row)?)
}

fn create(conn: &mut Connection, deck_id: i64, cards: Vec<CardInput>) -> Result<CreateCardsResult> {
    let tx = conn.transaction()?;
    check_deck(&tx, deck_id)?;
    let single = cards.len() == 1;
    let mut keys: HashSet<String> = tx
        .prepare("SELECT front_key FROM cards WHERE deck_id = ?1")?
        .query_map([deck_id], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    let mut tags = tag_ids(&tx)?;
    let mut result = CreateCardsResult {
        created: vec![],
        duplicates: vec![],
    };
    for (i, input) in cards.into_iter().enumerate() {
        let c = normalize(input);
        if c.front.is_empty() {
            let message = if single {
                "Escreva a frente do cartão.".to_owned()
            } else {
                format!("O cartão {} está sem a frente. Nenhum foi criado.", i + 1)
            };
            return Err(AppError::new(ErrorCode::Invalid, message));
        }
        let key = front_key(&c.front);
        if keys.contains(&key) {
            result.duplicates.push(i);
            continue;
        }
        tx.prepare_cached(&format!(
            "INSERT INTO cards (deck_id, front, front_key, back, example, example_translation, notes, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, {NOW})"
        ))?
        .execute(params![deck_id, c.front, key, c.back, c.example, c.example_translation, c.notes])?;
        let id = tx.last_insert_rowid();
        add_tags(&tx, &mut tags, id, &c.tags)?;
        keys.insert(key);
        result.created.push(id);
    }
    tx.commit()?;
    Ok(result)
}

fn update(conn: &mut Connection, id: i64, input: CardInput) -> Result<Card> {
    let c = normalize(input);
    if c.front.is_empty() {
        return Err(AppError::new(ErrorCode::Invalid, "Escreva a frente do cartão."));
    }
    let key = front_key(&c.front);
    let tx = conn.transaction()?;
    let deck_id = get(&tx, id)?.deck_id;
    let taken: bool = tx.query_row(
        "SELECT EXISTS (SELECT 1 FROM cards WHERE deck_id = ?1 AND front_key = ?2 AND id <> ?3)",
        params![deck_id, key, id],
        |r| r.get(0),
    )?;
    if taken {
        return Err(AppError::new(ErrorCode::Invalid, "Já existe um cartão com esta frente no baralho."));
    }
    tx.execute(
        "UPDATE cards SET front = ?2, front_key = ?3, back = ?4, example = ?5, example_translation = ?6, notes = ?7 WHERE id = ?1",
        params![id, c.front, key, c.back, c.example, c.example_translation, c.notes],
    )?;
    // Limpar antes de gravar permite trocar só as maiúsculas de uma tag usada apenas aqui.
    tx.execute("DELETE FROM card_tags WHERE card_id = ?1", [id])?;
    delete_orphan_tags(&tx)?;
    add_tags(&tx, &mut tag_ids(&tx)?, id, &c.tags)?;
    let card = get(&tx, id)?;
    tx.commit()?;
    Ok(card)
}

fn delete(conn: &mut Connection, id: i64) -> Result<()> {
    let tx = conn.transaction()?;
    if tx.execute("DELETE FROM cards WHERE id = ?1", [id])? == 0 {
        return Err(rusqlite::Error::QueryReturnedNoRows.into());
    }
    delete_orphan_tags(&tx)?;
    Ok(tx.commit()?)
}

fn tags_of(conn: &Connection, deck_id: i64) -> Result<Vec<String>> {
    check_deck(conn, deck_id)?;
    let mut stmt = conn.prepare(
        "SELECT name FROM tags WHERE id IN (SELECT ct.tag_id FROM card_tags ct JOIN cards c ON c.id = ct.card_id WHERE c.deck_id = ?1)",
    )?;
    let mut tags = stmt
        .query_map([deck_id], |r| r.get(0))?
        .collect::<rusqlite::Result<Vec<String>>>()?;
    tags.sort_by_key(|t| t.to_lowercase());
    Ok(tags)
}

/// `search` olha frente, verso e exemplo; `tag` é o nome exato.
#[tauri::command]
pub fn list_cards(db: State<Db>, deck_id: i64, search: String, tag: Option<String>) -> Result<Vec<Card>> {
    list(&db.conn(), deck_id, &search, tag.as_deref())
}

#[tauri::command]
pub fn get_card(db: State<Db>, id: i64) -> Result<Card> {
    get(&db.conn(), id)
}

/// Tudo ou nada: um cartão sem frente recusa a lista inteira (`invalid`). Repetidos são pulados e informados.
#[tauri::command]
pub fn create_cards(db: State<Db>, deck_id: i64, cards: Vec<CardInput>) -> Result<CreateCardsResult> {
    create(&mut db.conn(), deck_id, cards)
}

#[tauri::command]
pub fn update_card(db: State<Db>, id: i64, input: CardInput) -> Result<Card> {
    update(&mut db.conn(), id, input)
}

#[tauri::command]
pub fn delete_card(db: State<Db>, id: i64) -> Result<()> {
    delete(&mut db.conn(), id)
}

/// Tags usadas no baralho, em ordem alfabética.
#[tauri::command]
pub fn list_tags(db: State<Db>, deck_id: i64) -> Result<Vec<String>> {
    tags_of(&db.conn(), deck_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{decks::tests::new_deck, test_conn};

    fn card(front: &str, tags: &[&str]) -> CardInput {
        CardInput {
            front: front.into(),
            tags: tags.iter().map(|t| t.to_string()).collect(),
            ..Default::default()
        }
    }

    fn fronts(conn: &Connection, deck: i64, search: &str, tag: Option<&str>) -> Vec<String> {
        list(conn, deck, search, tag).unwrap().into_iter().map(|c| c.input.front).collect()
    }

    fn all_tags(conn: &Connection) -> Vec<String> {
        let mut stmt = conn.prepare("SELECT name FROM tags ORDER BY name").unwrap();
        let rows = stmt.query_map([], |r| r.get(0)).unwrap();
        rows.map(|r| r.unwrap()).collect()
    }

    #[test]
    fn cria_pulando_repetidos_e_informa_posicoes() {
        let mut conn = test_conn();
        let deck = new_deck(&conn);
        create(&mut conn, deck, vec![card("École", &[])]).unwrap();
        let list = [" ÉCOLE ", "I'm  lost.", "i'm lost.", "Hi"].map(|f| card(f, &[]));
        let result = create(&mut conn, deck, list.to_vec()).unwrap();
        assert_eq!((result.created.len(), result.duplicates), (2, vec![0, 2]));
        assert_eq!(fronts(&conn, deck, "", None), ["Hi", "I'm  lost.", "École"]);

        let other = new_deck(&conn);
        assert_eq!(create(&mut conn, other, vec![card("Hi", &[])]).unwrap().created.len(), 1);
    }

    #[test]
    fn lista_com_cartao_sem_frente_nao_cria_nada() {
        let mut conn = test_conn();
        let deck = new_deck(&conn);
        let error = create(&mut conn, deck, vec![card("a", &["x"]), card("  ", &[])]).unwrap_err();
        assert_eq!(error.code, ErrorCode::Invalid);
        assert!(error.message.contains("cartão 2"));
        assert!(fronts(&conn, deck, "", None).is_empty());
        assert!(all_tags(&conn).is_empty());
    }

    #[test]
    fn edita_todos_os_campos() {
        let mut conn = test_conn();
        let deck = new_deck(&conn);
        let ids = create(&mut conn, deck, vec![card("a", &[]), card("b", &[])]).unwrap().created;
        let input = CardInput {
            front: " A ".into(),
            back: "verso ".into(),
            example: "ex".into(),
            example_translation: "tr".into(),
            notes: "n".into(),
            tags: vec!["t".into()],
        };
        let saved = update(&mut conn, ids[0], input).unwrap();
        assert_eq!((saved.input.front.as_str(), saved.input.back.as_str()), ("A", "verso"));
        assert_eq!(saved, get(&conn, ids[0]).unwrap());

        for front in ["B", " "] {
            let error = update(&mut conn, ids[0], card(front, &[])).unwrap_err();
            assert_eq!(error.code, ErrorCode::Invalid);
        }
        assert_eq!(get(&conn, ids[0]).unwrap(), saved);
    }

    #[test]
    fn tags_sem_repeticao_e_sem_sobras() {
        let mut conn = test_conn();
        let deck = new_deck(&conn);
        let list = vec![card("a", &[" Éxito ", "éxito", "", "viagem"]), card("b", &["ÉXITO", "Comida"])];
        let ids = create(&mut conn, deck, list).unwrap().created;
        assert_eq!(get(&conn, ids[0]).unwrap().input.tags, ["viagem", "Éxito"]);
        assert_eq!(tags_of(&conn, deck).unwrap(), ["Comida", "viagem", "Éxito"]);
        assert_eq!(fronts(&conn, deck, "", Some("Éxito")), ["b", "a"]);
        assert_eq!(fronts(&conn, deck, "", Some("viagem")), ["a"]);
        let other = new_deck(&conn);
        assert!(tags_of(&conn, other).unwrap().is_empty());

        update(&mut conn, ids[0], card("a", &["Viagem"])).unwrap();
        assert_eq!(all_tags(&conn), ["Comida", "Viagem", "Éxito"]);
        delete(&mut conn, ids[1]).unwrap();
        assert_eq!(all_tags(&conn), ["Viagem"]);
    }

    #[test]
    fn busca_ignora_maiusculas_com_acento_e_trata_curingas_como_texto() {
        let mut conn = test_conn();
        let deck = new_deck(&conn);
        let list = vec![
            card("École", &["x"]),
            CardInput {
                back: "100% certo".into(),
                ..card("sure", &[])
            },
            CardInput {
                example: "snake_case".into(),
                ..card("name", &[])
            },
        ];
        create(&mut conn, deck, list).unwrap();
        assert_eq!(fronts(&conn, deck, " éco ", None), ["École"]);
        assert_eq!(fronts(&conn, deck, "%", None), ["sure"]);
        assert_eq!(fronts(&conn, deck, "_", None), ["name"]);
        assert!(fronts(&conn, deck, "sure", Some("x")).is_empty());
    }

    #[test]
    fn proxima_revisao_so_conta_modos_ligados() {
        let mut conn = test_conn();
        let deck = new_deck(&conn);
        let id = create(&mut conn, deck, vec![card("a", &[])]).unwrap().created[0];
        assert_eq!(get(&conn, id).unwrap().next_due, None);
        for (mode, due) in [("read", 30), ("listen", 20), ("dictation", 10)] {
            conn.execute(
                "INSERT INTO schedules VALUES (?1, ?2, ?3, 1, 1, 0, 0, 1, 0, 1, 0)",
                params![id, mode, due],
            )
            .unwrap();
        }
        assert_eq!(get(&conn, id).unwrap().next_due, Some(20));
    }

    #[test]
    fn id_inexistente() {
        let mut conn = test_conn();
        let errors = [
            get(&conn, 9).unwrap_err(),
            update(&mut conn, 9, card("a", &[])).unwrap_err(),
            delete(&mut conn, 9).unwrap_err(),
            create(&mut conn, 9, vec![card("a", &[])]).unwrap_err(),
            list(&conn, 9, "", None).unwrap_err(),
            tags_of(&conn, 9).unwrap_err(),
        ];
        assert!(errors.iter().all(|e| e.code == ErrorCode::NotFound));
    }
}
