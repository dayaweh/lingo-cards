use super::Db;
use crate::{
    error::Result,
    model::{Deck, DeckInput},
};
use tauri::State;

#[tauri::command]
pub fn list_decks(_db: State<Db>) -> Result<Vec<Deck>> {
    todo!("parte A")
}

#[tauri::command]
pub fn create_deck(_db: State<Db>, _input: DeckInput) -> Result<Deck> {
    todo!("parte A")
}

/// O tipo do baralho não muda depois que há cartões (erro `invalid`).
#[tauri::command]
pub fn update_deck(_db: State<Db>, _id: i64, _input: DeckInput) -> Result<Deck> {
    todo!("parte A")
}

#[tauri::command]
pub fn delete_deck(_db: State<Db>, _id: i64) -> Result<()> {
    todo!("parte A")
}
