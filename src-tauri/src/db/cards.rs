use super::Db;
use crate::{
    error::Result,
    model::{Card, CardInput, CreateCardsResult},
};
use tauri::State;

/// `search` olha frente, verso e exemplo; `tag` é o nome exato.
#[tauri::command]
pub fn list_cards(_db: State<Db>, _deck_id: i64, _search: String, _tag: Option<String>) -> Result<Vec<Card>> {
    todo!("parte A")
}

#[tauri::command]
pub fn get_card(_db: State<Db>, _id: i64) -> Result<Card> {
    todo!("parte A")
}

/// Tudo ou nada: um cartão sem frente recusa a lista inteira (`invalid`). Repetidos são pulados e informados.
#[tauri::command]
pub fn create_cards(_db: State<Db>, _deck_id: i64, _cards: Vec<CardInput>) -> Result<CreateCardsResult> {
    todo!("parte A")
}

#[tauri::command]
pub fn update_card(_db: State<Db>, _id: i64, _input: CardInput) -> Result<Card> {
    todo!("parte A")
}

#[tauri::command]
pub fn delete_card(_db: State<Db>, _id: i64) -> Result<()> {
    todo!("parte A")
}

/// Tags usadas no baralho, em ordem alfabética.
#[tauri::command]
pub fn list_tags(_db: State<Db>, _deck_id: i64) -> Result<Vec<String>> {
    todo!("parte A")
}
