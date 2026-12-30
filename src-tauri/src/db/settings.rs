use super::Db;
use crate::error::Result;
use rusqlite::{Connection, OptionalExtension};
use serde_json::Value;
use tauri::State;

pub fn get(conn: &Connection, key: &str) -> Result<Option<Value>> {
    let text: Option<String> = conn
        .query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get(0))
        .optional()?;
    Ok(text.map(|t| serde_json::from_str(&t)).transpose()?)
}

pub fn set(conn: &Connection, key: &str, value: &Value) -> Result<()> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        (key, value.to_string()),
    )?;
    Ok(())
}

/// Preferências salvas; a interface completa o que faltar com os valores padrão.
#[tauri::command]
pub fn get_settings(db: State<Db>) -> Result<Value> {
    Ok(get(&db.conn(), "app")?.unwrap_or_else(|| Value::Object(Default::default())))
}

#[tauri::command]
pub fn save_settings(db: State<Db>, settings: Value) -> Result<()> {
    set(&db.conn(), "app", &settings)
}

#[cfg(test)]
mod tests {
    #[test]
    fn salva_e_substitui() {
        let conn = crate::db::test_conn();
        assert_eq!(super::get(&conn, "x").unwrap(), None);
        for v in [serde_json::json!({"a": 1}), serde_json::json!({"a": "ção"})] {
            super::set(&conn, "x", &v).unwrap();
            assert_eq!(super::get(&conn, "x").unwrap(), Some(v));
        }
    }
}
