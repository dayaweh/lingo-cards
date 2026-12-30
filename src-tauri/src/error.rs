use serde::Serialize;

/// Motivo do erro, para a interface decidir o que mostrar. Espelhado em `src/api/types.ts`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ErrorCode {
    /// Dados recusados: campo vazio, valor fora do permitido.
    Invalid,
    NotFound,
    /// O registro mudou desde que a tela o leu.
    Conflict,
    /// Não há voz instalada para o idioma. Nunca usar uma voz de outro idioma no lugar.
    NoVoice,
    Offline,
    /// Limite diário do serviço atingido.
    Quota,
    TooLong,
    /// Arquivo com defeito ou de outro programa.
    Corrupt,
    Cancelled,
    Internal,
}

#[derive(Clone, Debug, Serialize)]
pub struct AppError {
    pub code: ErrorCode,
    pub message: String,
}

pub type Result<T> = std::result::Result<T, AppError>;

impl AppError {
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        match e {
            rusqlite::Error::QueryReturnedNoRows => Self::new(ErrorCode::NotFound, "Este item não existe mais."),
            e => Self::new(ErrorCode::Internal, format!("Erro no banco de dados: {e}")),
        }
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        Self::new(ErrorCode::Internal, format!("Erro ao acessar arquivos: {e}"))
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        Self::new(ErrorCode::Internal, format!("Dados em formato inesperado: {e}"))
    }
}

impl From<String> for AppError {
    fn from(message: String) -> Self {
        Self::new(ErrorCode::Internal, message)
    }
}
