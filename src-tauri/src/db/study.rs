use super::Db;
use crate::{
    error::Result,
    model::{DayRange, ReviewInput, ReviewLogEntry, StudyCount, StudyFilter, StudyItem},
};
use rusqlite::Connection;
use tauri::State;

/// O que estudar hoje, na ordem de apresentação.
#[tauri::command]
pub fn study_queue(_db: State<Db>, _filter: StudyFilter, _day: DayRange) -> Result<Vec<StudyItem>> {
    todo!("parte C")
}

/// Quantos itens `study_queue` traria, por baralho e modo. Zeros podem ser omitidos.
#[tauri::command]
pub fn study_counts(_db: State<Db>, _day: DayRange) -> Result<Vec<StudyCount>> {
    todo!("parte C")
}

/// Grava a revisão e a nova agenda na mesma transação. Se `before` não for o estado atual, devolve `conflict`.
#[tauri::command]
pub fn record_review(_db: State<Db>, _review: ReviewInput) -> Result<()> {
    todo!("parte C")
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
