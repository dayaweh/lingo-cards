//! Tipos trocados com a interface. Espelhados em `src/api/types.ts`.
//! Datas são milissegundos desde 1970, em UTC.
use rusqlite::types::{FromSql, FromSqlError, FromSqlResult, ToSql, ToSqlOutput, ValueRef};
use serde::{Deserialize, Serialize};

macro_rules! text_enum {
    ($name:ident { $($variant:ident = $text:literal),+ $(,)? }) => {
        #[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
        pub enum $name { $(#[serde(rename = $text)] $variant),+ }
        impl $name {
            pub fn as_str(self) -> &'static str { match self { $(Self::$variant => $text),+ } }
        }
        impl ToSql for $name {
            fn to_sql(&self) -> rusqlite::Result<ToSqlOutput<'_>> { Ok(self.as_str().into()) }
        }
        impl FromSql for $name {
            fn column_result(v: ValueRef<'_>) -> FromSqlResult<Self> {
                match v.as_str()? { $($text => Ok(Self::$variant),)+ _ => Err(FromSqlError::InvalidType) }
            }
        }
    };
}

text_enum!(DeckKind { Language = "language", General = "general" });
// Baralhos gerais usam só `Read`, sem áudio.
text_enum!(Mode { Read = "read", Listen = "listen", Produce = "produce", Dictation = "dictation" });

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeckInput {
    pub name: String,
    pub kind: DeckKind,
    /// Ex.: "en-US". Vazio nos baralhos gerais.
    pub locale: Option<String>,
    pub voice_id: Option<String>,
    pub cover_word: String,
    pub cover_color: String,
    pub autoplay: bool,
    pub new_per_day: u32,
    pub modes: Vec<Mode>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Deck {
    pub id: i64,
    #[serde(flatten)]
    pub input: DeckInput,
    pub card_count: u32,
    pub created_at: i64,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CardInput {
    pub front: String,
    pub back: String,
    pub example: String,
    pub example_translation: String,
    pub notes: String,
    pub tags: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Card {
    pub id: i64,
    pub deck_id: i64,
    #[serde(flatten)]
    pub input: CardInput,
    /// Próxima revisão entre os modos ligados; vazio se nunca foi estudado.
    pub next_due: Option<i64>,
    pub created_at: i64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCardsResult {
    pub created: Vec<i64>,
    /// Posições (a partir de 0) das entradas ignoradas por já existirem no baralho ou se repetirem na lista.
    pub duplicates: Vec<usize>,
}

/// Estado do FSRS para um cartão em um modo.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    pub due: i64,
    pub stability: f64,
    pub difficulty: f64,
    pub scheduled_days: f64,
    pub learning_steps: u32,
    pub reps: u32,
    pub lapses: u32,
    /// 0 novo, 1 aprendendo, 2 em revisão, 3 reaprendendo.
    pub state: u8,
    pub last_review: Option<i64>,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct StudyFilter {
    pub deck_id: Option<i64>,
    pub mode: Option<Mode>,
    /// Cartões novos além do limite do dia ("Aprender mais 5", "Adiantar cartões novos").
    pub extra_new: u32,
}

/// Início (incluso) e fim (excluso) do dia de estudo, calculados na interface com o fuso local.
#[derive(Clone, Copy, Debug, Deserialize)]
pub struct DayRange {
    pub start: i64,
    pub end: i64,
}

#[derive(Clone, Debug, Serialize)]
pub struct StudyItem {
    pub card: Card,
    pub mode: Mode,
    pub schedule: Option<Schedule>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudyCount {
    pub deck_id: i64,
    pub mode: Mode,
    pub count: u32,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewInput {
    pub card_id: i64,
    pub mode: Mode,
    /// 1 Errei, 2 Difícil, 3 Bom, 4 Fácil.
    pub rating: u8,
    pub reviewed_at: i64,
    pub duration_ms: u32,
    pub before: Option<Schedule>,
    pub after: Schedule,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewLogEntry {
    pub card_id: i64,
    pub mode: Mode,
    pub rating: u8,
    pub reviewed_at: i64,
    pub duration_ms: u32,
}
