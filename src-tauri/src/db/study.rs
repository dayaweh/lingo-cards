use super::Db;
use crate::{
    error::{AppError, ErrorCode, Result},
    model::{Card, CardInput, DayRange, DeckKind, Mode, ReviewInput, ReviewLogEntry, Schedule, StudyCount, StudyFilter, StudyItem},
};
use rusqlite::{Connection, OptionalExtension, Row};
use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use tauri::State;

/// Ordem em que os modos de um cartão são apresentados pela primeira vez.
const MODES: [Mode; 4] = [Mode::Read, Mode::Listen, Mode::Produce, Mode::Dictation];
const LEARNING: u8 = 1;
const RELEARNING: u8 = 3;
const SCHEDULE_COLUMNS: &str =
    "s.due, s.stability, s.difficulty, s.scheduled_days, s.learning_steps, s.reps, s.lapses, s.state, s.last_review";

/// Um cartão em um modo, escolhido para hoje. Sem os textos, para a contagem ser leve.
struct Pick {
    card_id: i64,
    deck_id: i64,
    mode: Mode,
    schedule: Option<Schedule>,
}

struct StudyDeck {
    id: i64,
    modes: Vec<Mode>,
    new_per_day: usize,
}

fn read_schedule(r: &Row, first: usize) -> rusqlite::Result<Schedule> {
    Ok(Schedule {
        due: r.get(first)?,
        stability: r.get(first + 1)?,
        difficulty: r.get(first + 2)?,
        scheduled_days: r.get(first + 3)?,
        learning_steps: r.get(first + 4)?,
        reps: r.get(first + 5)?,
        lapses: r.get(first + 6)?,
        state: r.get(first + 7)?,
        last_review: r.get(first + 8)?,
    })
}

/// Baralhos e modos que o filtro permite.
fn study_decks(conn: &Connection, filter: &StudyFilter) -> Result<Vec<StudyDeck>> {
    let mut stmt = conn.prepare("SELECT id, kind, modes, new_per_day FROM decks WHERE ?1 IS NULL OR id = ?1 ORDER BY id")?;
    let rows = stmt.query_map([filter.deck_id], |r| {
        Ok((r.get::<_, i64>(0)?, r.get::<_, DeckKind>(1)?, r.get::<_, String>(2)?, r.get(3)?))
    })?;
    let mut decks = Vec::new();
    for row in rows {
        let (id, kind, modes, new_per_day) = row?;
        let enabled = match kind {
            DeckKind::Language => serde_json::from_str::<Vec<Mode>>(&modes)?,
            DeckKind::General => vec![Mode::Read],
        };
        let allowed = |m: &Mode| enabled.contains(m) && filter.mode.is_none_or(|only| only == *m);
        decks.push(StudyDeck {
            id,
            modes: MODES.into_iter().filter(allowed).collect(),
            new_per_day,
        });
    }
    Ok(decks)
}

/// Em Produção a frente é a tradução; sem ela não há o que mostrar.
fn can_study(mode: Mode, back: &str) -> bool {
    mode != Mode::Produce || !back.trim().is_empty()
}

fn due_picks(conn: &Connection, decks: &[StudyDeck], day: DayRange) -> Result<Vec<Pick>> {
    let modes: HashMap<i64, &[Mode]> = decks.iter().map(|d| (d.id, d.modes.as_slice())).collect();
    let mut stmt = conn.prepare(&format!(
        "SELECT c.id, c.deck_id, s.mode, c.back, {SCHEDULE_COLUMNS}
         FROM schedules s JOIN cards c ON c.id = s.card_id
         WHERE s.due < ?1
         ORDER BY s.state NOT IN ({LEARNING}, {RELEARNING}), s.due, c.id, s.mode"
    ))?;
    let mut rows = stmt.query([day.end])?;
    let mut picks = Vec::new();
    while let Some(r) = rows.next()? {
        let (deck_id, mode) = (r.get(1)?, r.get(2)?);
        let enabled = modes.get(&deck_id).is_some_and(|m| m.contains(&mode));
        if enabled && can_study(mode, r.get_ref(3)?.as_str().map_err(rusqlite::Error::from)?) {
            picks.push(Pick {
                card_id: r.get(0)?,
                deck_id,
                mode,
                schedule: Some(read_schedule(r, 4)?),
            });
        }
    }
    Ok(picks)
}

/// Até `limit` cartões do baralho com algum modo ainda não estudado, no máximo um modo por cartão.
fn new_picks(conn: &Connection, deck: &StudyDeck, limit: usize, skip: &HashSet<i64>) -> Result<VecDeque<Pick>> {
    let mut picks = VecDeque::new();
    if limit == 0 {
        return Ok(picks);
    }
    let mut stmt = conn.prepare_cached(
        "SELECT c.id, c.back, (SELECT group_concat(mode) FROM schedules WHERE card_id = c.id)
         FROM cards c WHERE c.deck_id = ?1 ORDER BY c.created_at, c.id",
    )?;
    let mut rows = stmt.query([deck.id])?;
    while let Some(r) = rows.next()? {
        let card_id = r.get(0)?;
        if skip.contains(&card_id) {
            continue;
        }
        let back: String = r.get(1)?;
        let started: Option<String> = r.get(2)?;
        let is_new = |m: &Mode| !started.iter().flat_map(|s| s.split(',')).any(|s| s == m.as_str());
        if let Some(mode) = deck.modes.iter().copied().find(|m| is_new(m) && can_study(*m, &back)) {
            picks.push_back(Pick {
                card_id,
                deck_id: deck.id,
                mode,
                schedule: None,
            });
            if picks.len() == limit {
                break;
            }
        }
    }
    Ok(picks)
}

/// A fila de hoje, na ordem de apresentação. `study_queue` e `study_counts` saem daqui para nunca divergirem.
fn pick(conn: &Connection, filter: &StudyFilter, day: DayRange) -> Result<Vec<Pick>> {
    let decks = study_decks(conn, filter)?;
    let mut picks = due_picks(conn, &decks, day)?;

    // Ver o cartão em um modo entrega a resposta dos outros: os modos novos dele esperam outro dia.
    let mut seen: HashSet<i64> = conn
        .prepare("SELECT DISTINCT card_id FROM reviews WHERE reviewed_at >= ?1 AND reviewed_at < ?2")?
        .query_map([day.start, day.end], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    seen.extend(picks.iter().map(|p| p.card_id));
    let started: HashMap<i64, usize> = conn
        .prepare(
            "SELECT deck_id, count(DISTINCT card_id || mode) FROM reviews
             WHERE before IS NULL AND reviewed_at >= ?1 AND reviewed_at < ?2 GROUP BY deck_id",
        )?
        .query_map([day.start, day.end], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;

    let mut extra = filter.extra_new as usize;
    let mut pending = Vec::new();
    for deck in &decks {
        let limit = deck.new_per_day.saturating_sub(started.get(&deck.id).copied().unwrap_or(0));
        pending.push((limit, new_picks(conn, deck, limit.saturating_add(extra), &seen)?));
    }
    // Um de cada baralho por vez. Quem passa do próprio limite gasta os extras, que são da sessão toda.
    while pending.iter().any(|(_, cards)| !cards.is_empty()) {
        for (limit, cards) in &mut pending {
            let budget = if *limit > 0 { &mut *limit } else { &mut extra };
            if *budget == 0 {
                cards.clear();
            } else if let Some(card) = cards.pop_front() {
                *budget -= 1;
                picks.push(card);
            }
        }
    }
    Ok(picks)
}

fn load_cards(conn: &Connection, picks: &[Pick]) -> Result<HashMap<i64, Card>> {
    let ids: Vec<i64> = picks.iter().map(|p| p.card_id).collect();
    let mut stmt = conn.prepare(
        "SELECT c.id, c.deck_id, c.front, c.back, c.example, c.example_translation, c.notes, c.created_at,
           (SELECT json_group_array(name) FROM
             (SELECT t.name FROM card_tags ct JOIN tags t ON t.id = ct.tag_id WHERE ct.card_id = c.id ORDER BY t.name)),
           (SELECT min(due) FROM schedules
             WHERE card_id = c.id AND mode IN (SELECT value FROM json_each(d.modes)))
         FROM cards c JOIN decks d ON d.id = c.deck_id
         WHERE c.id IN (SELECT value FROM json_each(?1))",
    )?;
    let mut rows = stmt.query([serde_json::to_string(&ids)?])?;
    let mut cards = HashMap::new();
    while let Some(r) = rows.next()? {
        let id = r.get(0)?;
        let input = CardInput {
            front: r.get(2)?,
            back: r.get(3)?,
            example: r.get(4)?,
            example_translation: r.get(5)?,
            notes: r.get(6)?,
            tags: serde_json::from_str(&r.get::<_, String>(8)?)?,
        };
        cards.insert(
            id,
            Card {
                id,
                deck_id: r.get(1)?,
                input,
                next_due: r.get(9)?,
                created_at: r.get(7)?,
            },
        );
    }
    Ok(cards)
}

fn queue(conn: &Connection, filter: &StudyFilter, day: DayRange) -> Result<Vec<StudyItem>> {
    let picks = pick(conn, filter, day)?;
    let cards = load_cards(conn, &picks)?;
    Ok(picks
        .into_iter()
        .filter_map(|p| {
            Some(StudyItem {
                card: cards.get(&p.card_id)?.clone(),
                mode: p.mode,
                schedule: p.schedule,
            })
        })
        .collect())
}

fn counts(conn: &Connection, mode: Option<Mode>, day: DayRange) -> Result<Vec<StudyCount>> {
    let mut totals = BTreeMap::new();
    let filter = StudyFilter {
        mode,
        ..Default::default()
    };
    for p in pick(conn, &filter, day)? {
        *totals.entry((p.deck_id, p.mode as u8)).or_insert(0) += 1;
    }
    Ok(totals
        .into_iter()
        .map(|((deck_id, mode), count)| StudyCount {
            deck_id,
            mode: MODES[mode as usize],
            count,
        })
        .collect())
}

/// Os números passam por JSON na ida e na volta, o que pode mudar a última casa.
fn same(a: &Schedule, b: &Schedule) -> bool {
    let close = |x: f64, y: f64| (x - y).abs() <= 1e-9 * x.abs().max(y.abs()).max(1.0);
    close(a.stability, b.stability)
        && close(a.difficulty, b.difficulty)
        && close(a.scheduled_days, b.scheduled_days)
        && (a.due, a.learning_steps, a.reps, a.lapses, a.state, a.last_review)
            == (b.due, b.learning_steps, b.reps, b.lapses, b.state, b.last_review)
}

fn record(conn: &mut Connection, review: &ReviewInput) -> Result<()> {
    if !(1..=4).contains(&review.rating) || review.after.state > RELEARNING {
        return Err(AppError::new(ErrorCode::Invalid, "Avaliação inválida."));
    }
    let tx = conn.transaction()?;
    let deck_id: i64 = tx
        .query_row("SELECT deck_id FROM cards WHERE id = ?1", [review.card_id], |r| r.get(0))
        .optional()?
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "Este cartão não existe mais."))?;
    let stored = tx
        .query_row(
            &format!("SELECT {SCHEDULE_COLUMNS} FROM schedules s WHERE s.card_id = ?1 AND s.mode = ?2"),
            (review.card_id, review.mode),
            |r| read_schedule(r, 0),
        )
        .optional()?;
    let unchanged = match (&stored, &review.before) {
        (None, None) => true,
        (Some(a), Some(b)) => same(a, b),
        _ => false,
    };
    if !unchanged {
        return Err(AppError::new(ErrorCode::Conflict, "Este cartão já foi avaliado em outro momento."));
    }
    let after = &review.after;
    tx.execute(
        "INSERT OR REPLACE INTO schedules (card_id, mode, due, stability, difficulty, scheduled_days, learning_steps,
           reps, lapses, state, last_review) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        (
            review.card_id,
            review.mode,
            after.due,
            after.stability,
            after.difficulty,
            after.scheduled_days,
            after.learning_steps,
            after.reps,
            after.lapses,
            after.state,
            after.last_review,
        ),
    )?;
    tx.execute(
        "INSERT INTO reviews (card_id, deck_id, mode, rating, reviewed_at, duration_ms, before, after)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        (
            review.card_id,
            deck_id,
            review.mode,
            review.rating,
            review.reviewed_at,
            review.duration_ms,
            stored.map(|s| serde_json::to_string(&s)).transpose()?,
            serde_json::to_string(after)?,
        ),
    )?;
    Ok(tx.commit()?)
}

/// O que estudar hoje, na ordem de apresentação.
#[tauri::command]
pub fn study_queue(db: State<Db>, filter: StudyFilter, day: DayRange) -> Result<Vec<StudyItem>> {
    queue(&db.conn(), &filter, day)
}

/// Quantos itens `study_queue` traria com o mesmo `mode`, por baralho e modo. Zeros são omitidos.
/// Um modo sozinho pode ter mais do que a sua parte no total: nele, os cartões novos começam por esse modo.
#[tauri::command]
pub fn study_counts(db: State<Db>, day: DayRange, mode: Option<Mode>) -> Result<Vec<StudyCount>> {
    counts(&db.conn(), mode, day)
}

/// Grava a revisão e a nova agenda na mesma transação. Se `before` não for o estado atual, devolve `conflict`.
#[tauri::command]
pub fn record_review(db: State<Db>, review: ReviewInput) -> Result<()> {
    record(&mut db.conn(), &review)
}

pub fn log_since(conn: &Connection, since: i64) -> Result<Vec<ReviewLogEntry>> {
    let mut stmt = conn
        .prepare("SELECT card_id, mode, rating, reviewed_at, duration_ms FROM reviews WHERE reviewed_at >= ?1 ORDER BY reviewed_at, id")?;
    let rows = stmt.query_map([since], |r| {
        Ok(ReviewLogEntry {
            card_id: r.get(0)?,
            mode: r.get(1)?,
            rating: r.get(2)?,
            reviewed_at: r.get(3)?,
            duration_ms: r.get(4)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Histórico para meta, sequência e estatísticas, do mais antigo ao mais novo.
#[tauri::command]
pub fn review_log(db: State<Db>, since: i64) -> Result<Vec<ReviewLogEntry>> {
    log_since(&db.conn(), since)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::test_conn;
    use Mode::*;

    const DAY: i64 = 86_400_000;
    const TODAY: DayRange = DayRange {
        start: 100 * DAY,
        end: 101 * DAY,
    };
    const TOMORROW: DayRange = DayRange {
        start: 101 * DAY,
        end: 102 * DAY,
    };
    const NOW: i64 = TODAY.start + 1000;

    fn deck(conn: &Connection, id: i64, modes: &[Mode], new_per_day: u32) {
        conn.execute(
            "INSERT INTO decks (id, name, kind, locale, cover_color, modes, new_per_day, created_at)
             VALUES (?1, 'd', 'language', 'en-US', 'blue', ?2, ?3, 0)",
            (id, serde_json::to_string(modes).unwrap(), new_per_day),
        )
        .unwrap();
    }

    /// Cartões `ids`, criados nessa ordem.
    fn cards(conn: &Connection, deck_id: i64, ids: std::ops::RangeInclusive<i64>) {
        for id in ids {
            conn.execute(
                "INSERT INTO cards (id, deck_id, front, front_key, back, created_at) VALUES (?1, ?2, 'f', 'f', 'v', ?1)",
                (id, deck_id),
            )
            .unwrap();
        }
    }

    fn state(state: u8, due: i64) -> Schedule {
        Schedule {
            due,
            stability: 2.306_5,
            difficulty: 2.118_103_970_459_015_4,
            scheduled_days: 1.0,
            learning_steps: 0,
            reps: 1,
            lapses: 0,
            state,
            last_review: Some(NOW),
        }
    }

    fn review(card_id: i64, mode: Mode, at: i64, before: Option<Schedule>, after: Schedule) -> ReviewInput {
        ReviewInput {
            card_id,
            mode,
            rating: 3,
            reviewed_at: at,
            duration_ms: 1500,
            before,
            after,
        }
    }

    /// Primeira revisão bem antes de hoje, com a próxima em `due`.
    fn schedule(conn: &mut Connection, card_id: i64, mode: Mode, state_: u8, due: i64) {
        record(conn, &review(card_id, mode, 0, None, state(state_, due))).unwrap();
    }

    fn ids(conn: &Connection, filter: StudyFilter, day: DayRange) -> Vec<(i64, Mode)> {
        queue(conn, &filter, day).unwrap().iter().map(|i| (i.card.id, i.mode)).collect()
    }
    fn all(conn: &Connection) -> Vec<(i64, Mode)> {
        ids(conn, StudyFilter::default(), TODAY)
    }
    fn extra(n: u32) -> StudyFilter {
        StudyFilter {
            extra_new: n,
            ..Default::default()
        }
    }

    #[test]
    fn aprendendo_depois_revisoes_depois_novos() {
        let mut conn = test_conn();
        deck(&conn, 1, &[Read], 10);
        cards(&conn, 1, 1..=7);
        schedule(&mut conn, 1, Read, 2, NOW);
        schedule(&mut conn, 2, Read, 2, NOW - DAY);
        schedule(&mut conn, 3, Read, 3, NOW);
        schedule(&mut conn, 4, Read, 1, NOW - 5);
        schedule(&mut conn, 5, Read, 2, TODAY.end);
        assert_eq!(all(&conn), [4, 3, 2, 1, 6, 7].map(|id| (id, Read)));
    }

    #[test]
    fn novos_intercalam_os_baralhos() {
        let conn = test_conn();
        deck(&conn, 1, &[Read], 3);
        deck(&conn, 2, &[Read], 2);
        cards(&conn, 1, 1..=5);
        cards(&conn, 2, 11..=15);
        assert_eq!(all(&conn), [1, 11, 2, 12, 3].map(|id| (id, Read)));
    }

    #[test]
    fn extras_valem_para_a_sessao_e_nao_por_baralho() {
        let mut conn = test_conn();
        deck(&conn, 1, &[Read], 1);
        deck(&conn, 2, &[Read], 0);
        cards(&conn, 1, 1..=9);
        cards(&conn, 2, 11..=19);
        assert_eq!(all(&conn).len(), 1);
        assert_eq!(ids(&conn, extra(5), TODAY).len(), 6);
        // Já passou do limite do dia: "mais 5" continua sendo 5.
        for id in 1..=4 {
            record(&mut conn, &review(id, Read, NOW, None, state(2, TODAY.end))).unwrap();
        }
        assert_eq!(all(&conn), []);
        assert_eq!(ids(&conn, extra(5), TODAY).len(), 5);
        // Sobra de um baralho sem novos vai para o outro.
        conn.execute("DELETE FROM cards WHERE deck_id = 1", []).unwrap();
        assert_eq!(ids(&conn, extra(5), TODAY).len(), 5);
    }

    #[test]
    fn limite_conta_so_a_primeira_revisao_de_hoje_e_renova_na_virada() {
        let mut conn = test_conn();
        deck(&conn, 1, &[Read], 2);
        cards(&conn, 1, 1..=6);
        schedule(&mut conn, 1, Read, 2, NOW);
        // Revisão de um cartão antigo não gasta o limite.
        let before = Some(state(2, NOW));
        record(&mut conn, &review(1, Read, NOW, before, state(2, TOMORROW.end))).unwrap();
        assert_eq!(all(&conn).len(), 2);
        // Novo na véspera, 1 ms antes da virada, também não.
        record(&mut conn, &review(2, Read, TODAY.start - 1, None, state(2, TOMORROW.end))).unwrap();
        assert_eq!(all(&conn).len(), 2);
        record(&mut conn, &review(3, Read, TODAY.start, None, state(2, TOMORROW.end))).unwrap();
        assert_eq!(all(&conn), [(4, Read)]);
        assert_eq!(ids(&conn, extra(0), TOMORROW), [(4, Read), (5, Read)]);
    }

    #[test]
    fn modos_novos_do_mesmo_cartao_nao_se_encontram() {
        let mut conn = test_conn();
        deck(&conn, 1, &[Dictation, Listen, Read], 10);
        cards(&conn, 1, 1..=2);
        assert_eq!(all(&conn), [(1, Read), (2, Read)]);
        record(&mut conn, &review(1, Read, NOW, None, state(2, TOMORROW.end))).unwrap();
        assert_eq!(all(&conn), [(2, Read)]);
        assert_eq!(ids(&conn, extra(9), TODAY), [(2, Read)]);
        assert_eq!(ids(&conn, extra(0), TOMORROW), [(1, Listen), (2, Read)]);
        // Vencido em um modo: os modos novos esperam, a não ser que só eles tenham sido pedidos.
        schedule(&mut conn, 2, Read, 2, NOW);
        assert_eq!(all(&conn), [(2, Read)]);
        let listen = StudyFilter {
            mode: Some(Listen),
            ..Default::default()
        };
        assert_eq!(ids(&conn, listen, TODAY), [(2, Listen)]);
        // A contagem de um modo é a do que ele abre, não a sua parte no total.
        let total = |mode| {
            counts(&conn, mode, TODAY)
                .unwrap()
                .iter()
                .map(|c| (c.mode, c.count))
                .collect::<Vec<_>>()
        };
        assert_eq!(total(None), [(Read, 1)]);
        assert_eq!(total(Some(Listen)), [(Listen, 1)]);
    }

    #[test]
    fn respeita_modos_ligados_e_filtros() {
        let mut conn = test_conn();
        deck(&conn, 1, &[Read, Produce], 10);
        deck(&conn, 2, &[Read], 10);
        cards(&conn, 1, 1..=1);
        cards(&conn, 2, 2..=2);
        conn.execute(
            "INSERT INTO decks (id, name, kind, cover_color, modes, created_at) VALUES (3, 'g', 'general', 'navy', '[\"read\",\"listen\"]', 0)",
            [],
        )
        .unwrap();
        cards(&conn, 3, 3..=3);
        schedule(&mut conn, 1, Listen, 2, NOW);
        schedule(&mut conn, 3, Listen, 2, NOW);
        let filter = |deck_id, mode| StudyFilter {
            deck_id,
            mode,
            extra_new: 0,
        };
        assert_eq!(all(&conn), [(1, Read), (2, Read), (3, Read)]);
        assert_eq!(ids(&conn, filter(None, Some(Produce)), TODAY), [(1, Produce)]);
        assert_eq!(ids(&conn, filter(None, Some(Listen)), TODAY), []);
        assert_eq!(ids(&conn, filter(Some(2), None), TODAY), [(2, Read)]);
        assert_eq!(ids(&conn, filter(Some(99), None), TODAY), []);
    }

    #[test]
    fn sem_verso_nao_entra_em_producao() {
        let mut conn = test_conn();
        deck(&conn, 1, &[Produce, Dictation], 10);
        cards(&conn, 1, 1..=2);
        schedule(&mut conn, 2, Produce, 2, NOW);
        conn.execute("UPDATE cards SET back = ' \n'", []).unwrap();
        assert_eq!(all(&conn), [(1, Dictation), (2, Dictation)]);
    }

    #[test]
    fn traz_o_cartao_completo() {
        let mut conn = test_conn();
        deck(&conn, 1, &[Read], 10);
        cards(&conn, 1, 1..=1);
        conn.execute_batch("INSERT INTO tags VALUES (1, 'viagem'), (2, 'a, \"b\"'); INSERT INTO card_tags VALUES (1, 1), (1, 2);")
            .unwrap();
        schedule(&mut conn, 1, Read, 2, NOW);
        // Modo desligado não conta para a próxima revisão.
        schedule(&mut conn, 1, Listen, 2, NOW - 1);
        let items = queue(&conn, &StudyFilter::default(), TODAY).unwrap();
        assert_eq!(items[0].card.input.tags, ["a, \"b\"", "viagem"]);
        assert_eq!(items[0].card.next_due, Some(NOW));
        assert_eq!(items[0].schedule, Some(state(2, NOW)));
    }

    #[test]
    fn grava_a_revisao_com_antes_e_depois() {
        let mut conn = test_conn();
        deck(&conn, 7, &[Read], 10);
        cards(&conn, 7, 1..=1);
        record(&mut conn, &review(1, Read, NOW, None, state(1, NOW + 5))).unwrap();
        record(
            &mut conn,
            &review(1, Read, NOW + 9, Some(state(1, NOW + 5)), state(2, TOMORROW.end)),
        )
        .unwrap();
        let (deck_id, before, after): (i64, String, String) = conn
            .query_row("SELECT deck_id, before, after FROM reviews WHERE id = 2", [], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })
            .unwrap();
        assert_eq!(deck_id, 7);
        let same_json = |text: &str, s: &Schedule| same(&serde_json::from_str(text).unwrap(), s);
        assert!(same_json(&before, &state(1, NOW + 5)));
        assert!(same_json(&after, &state(2, TOMORROW.end)));
        assert_eq!(log_since(&conn, NOW + 1).unwrap().len(), 1);
    }

    #[test]
    fn recusa_sem_gravar_nada() {
        let mut conn = test_conn();
        deck(&conn, 1, &[Read], 10);
        cards(&conn, 1, 1..=2);
        schedule(&mut conn, 1, Read, 2, NOW);
        let mut fails = |r: ReviewInput| record(&mut conn, &r).unwrap_err().code;
        let current = Some(state(2, NOW));
        let after = || state(2, TOMORROW.end);
        assert_eq!(fails(review(99, Read, NOW, None, after())), ErrorCode::NotFound);
        assert_eq!(fails(review(1, Read, NOW, None, after())), ErrorCode::Conflict);
        assert_eq!(fails(review(2, Read, NOW, current.clone(), after())), ErrorCode::Conflict);
        assert_eq!(fails(review(1, Read, NOW, Some(state(2, NOW + 1)), after())), ErrorCode::Conflict);
        for rating in [0, 5] {
            let mut bad = review(1, Read, NOW, current.clone(), after());
            bad.rating = rating;
            assert_eq!(fails(bad), ErrorCode::Invalid);
        }
        assert_eq!(log_since(&conn, 0).unwrap().len(), 1);
    }

    #[test]
    fn diferenca_so_na_ultima_casa_nao_e_conflito() {
        let mut conn = test_conn();
        deck(&conn, 1, &[Read], 10);
        cards(&conn, 1, 1..=1);
        schedule(&mut conn, 1, Read, 2, NOW);
        let mut before = state(2, NOW);
        before.difficulty = before.difficulty.next_up();
        record(&mut conn, &review(1, Read, NOW, Some(before), state(2, TOMORROW.end))).unwrap();
    }

    #[test]
    fn dez_mil_cartoes_em_pouco_tempo_e_contagem_igual_a_fila() {
        let mut conn = test_conn();
        let tx = conn.transaction().unwrap();
        for id in 1..=4 {
            deck(&tx, id, &MODES, 20);
            cards(&tx, id, id * 10_000..=id * 10_000 + 2_499);
        }
        tx.execute(
            "INSERT INTO schedules SELECT id, 'read', ?1 + id % 4 * ?2, 1.5, 5, 1, 0, 1, 0, 1 + id % 3, 0 FROM cards WHERE id % 5 > 0",
            [NOW - DAY, DAY],
        )
        .unwrap();
        tx.execute_batch("INSERT INTO tags VALUES (1, 'x'); INSERT INTO card_tags SELECT id, 1 FROM cards;")
            .unwrap();
        tx.commit().unwrap();

        let started = std::time::Instant::now();
        let items = queue(&conn, &StudyFilter::default(), TODAY).unwrap();
        let counted = counts(&conn, None, TODAY).unwrap();
        let elapsed = started.elapsed();
        println!("{} itens em {elapsed:?}", items.len());
        assert_eq!(items.len(), 4_080);
        // Folga grande: aqui é a compilação sem otimização, com outras tarefas na máquina.
        assert!(elapsed.as_secs() < 3, "{elapsed:?}");
        for c in &counted {
            let same = |i: &&StudyItem| (i.card.deck_id, i.mode) == (c.deck_id, c.mode);
            assert_eq!(items.iter().filter(same).count(), c.count as usize);
        }
        assert_eq!(counted.iter().map(|c| c.count as usize).sum::<usize>(), items.len());
    }
}
