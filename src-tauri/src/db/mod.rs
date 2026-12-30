pub mod cards;
pub mod decks;
pub mod settings;
pub mod study;

use crate::error::{AppError, ErrorCode, Result};
use rusqlite::Connection;
use std::{
    path::Path,
    sync::{Mutex, MutexGuard},
    time::Duration,
};

/// Marca do arquivo ("LnGo"), para reconhecer um backup do app.
pub const APPLICATION_ID: i32 = 0x4C6E_476F;

/// Cada item leva o banco da versão `índice` para a seguinte. Só acrescentar no fim, nunca editar os antigos.
pub const MIGRATIONS: &[&str] = &[include_str!("schema_v1.sql")];

pub struct Db(Mutex<Connection>);

impl Db {
    pub fn open(path: &Path) -> Result<Self> {
        Ok(Self(Mutex::new(prepare(Connection::open(path)?)?)))
    }

    pub fn conn(&self) -> MutexGuard<'_, Connection> {
        // Um pânico no meio de uma transação já a desfaz; a conexão continua válida.
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

fn prepare(mut conn: Connection) -> Result<Connection> {
    conn.busy_timeout(Duration::from_secs(5))?;
    conn.pragma_update(None, "foreign_keys", true)?;
    conn.pragma_update(None, "journal_mode", "WAL")?;
    migrate(&mut conn)?;
    Ok(conn)
}

pub fn migrate(conn: &mut Connection) -> Result<()> {
    apply(conn, MIGRATIONS)
}

/// `migrations` separado para conferir um backup na versão em que foi feito.
pub fn apply(conn: &mut Connection, migrations: &[&str]) -> Result<()> {
    let version: usize = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
    if version > migrations.len() {
        return Err(AppError::new(
            ErrorCode::Invalid,
            "Estes dados são de uma versão mais nova do Lingo Cards. Atualize o app.",
        ));
    }
    for (i, sql) in migrations.iter().enumerate().skip(version) {
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "application_id", APPLICATION_ID)?;
        tx.pragma_update(None, "user_version", i + 1)?;
        tx.commit()?;
    }
    Ok(())
}

/// Banco vazio em memória, para testes.
#[cfg(test)]
pub fn test_conn() -> Connection {
    prepare(Connection::open_in_memory().unwrap()).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrar_de_novo_nao_muda_nada() {
        let mut conn = test_conn();
        conn.execute("INSERT INTO settings VALUES ('a', '1')", []).unwrap();
        migrate(&mut conn).unwrap();
        assert_eq!(
            conn.query_row("SELECT count(*) FROM settings", [], |r| r.get::<_, i64>(0)).unwrap(),
            1
        );
    }

    #[test]
    fn recusa_banco_de_versao_mais_nova() {
        let mut conn = test_conn();
        conn.pragma_update(None, "user_version", 999).unwrap();
        assert_eq!(migrate(&mut conn).unwrap_err().code, ErrorCode::Invalid);
    }

    #[test]
    fn apagar_baralho_leva_cartoes_e_mantem_historico() {
        let conn = test_conn();
        conn.execute_batch(
            "INSERT INTO decks (id, name, kind, locale, cover_color, modes, created_at) VALUES (1, 'a', 'language', 'en-US', 'blue', '[\"read\"]', 0);
             INSERT INTO cards (id, deck_id, front, front_key, created_at) VALUES (1, 1, 'hi', 'hi', 0);
             INSERT INTO schedules VALUES (1, 'read', 0, 1, 1, 0, 0, 1, 0, 1, 0);
             INSERT INTO reviews (card_id, deck_id, mode, rating, reviewed_at, duration_ms, after) VALUES (1, 1, 'read', 3, 0, 0, '{}');
             DELETE FROM decks WHERE id = 1;",
        )
        .unwrap();
        let count = |t: &str| {
            conn.query_row(&format!("SELECT count(*) FROM {t}"), [], |r| r.get::<_, i64>(0))
                .unwrap()
        };
        assert_eq!((count("cards"), count("schedules"), count("reviews")), (0, 0, 1));
    }
}
