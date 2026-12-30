# Como o trabalho foi dividido

A base define os contratos; cada parte preenche as suas pastas sem mexer nas outras.

| Parte | Rust | Interface | Telas de referência (`design/telas`) |
|---|---|---|---|
| Base | `error.rs`, `model.rs`, `db/mod.rs`, `db/settings.rs`, `lib.rs` | `api`, `app`, `domain/{day,progress,settings,languages,format}`, `services/speech`, `ui` | |
| A. Baralhos e cartões | `db/decks.rs`, `db/cards.rs` | `features/decks`, `features/cards` | 01 a 14, 30, 40, 42 |
| B. Vozes | `tts/` | `features/voices` | 32, 33, 41 |
| C. Estudo | `db/study.rs` | `features/study`, `domain/{fsrs,session,dictation}` | 16 a 29, 43, 44 |
| D. Tradução e ajustes | `translate.rs` | `features/settings` | 10 a 12, 34 a 39, 41 |
| E. Estatísticas e lembretes | `reminders.rs` | `features/stats`, `services/reminders`, `domain/{stats,reminders}` | 31, 35 |
| F. CSV, backup e exemplo | `files.rs`, `resources/` | `features/import`, `domain/csv`, `services/sample` | 15, 38, 40, 41 |

## Regras

- **Contratos** (`model.rs`, `api/types.ts`, `api/index.ts`, `lib.rs`, nomes e parâmetros dos comandos, `schema_v1.sql`): se algo estiver errado ou faltando, avise em vez de mudar. Ajuste necessário vai anotado no pull request.
- Datas são milissegundos UTC. O dia de estudo vira às 4h (`domain/day.ts`); o Rust recebe o intervalo pronto.
- Erros vêm como `AppError { code, message }`, com mensagem em português que a pessoa entende.
- A interface usa os componentes de `src/ui` e as cores de `tokens.css`. CSS próprio de uma tela fica ao lado dela.
- Textos iguais aos das telas aprovadas: curtos, sem exclamação, sem emoji.
- Tudo funciona pelo teclado. Cor nunca é a única pista.
- Uma voz só fala a própria variante. Sem voz, o app avisa; não lê com outro sotaque.
- Nada de dado pessoal ou chave no código, no banco ou em registros.

## Conferir

```
npm run check                          # tipos, lint, formato e testes, ao mesmo tempo
npx tauri build --debug --no-bundle    # app para testar de verdade
```

`node scripts/smoke.mjs` abre todas as telas e `node scripts/fluxo.mjs` cria um baralho, estuda, fecha e reabre. `scripts/app.mjs` abre o app com dados temporários e sem som, clica, digita e tira fotos. Exemplo no próprio arquivo.
