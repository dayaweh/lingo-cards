# Créditos e licenças de terceiros

O código do Lingo Cards é GPL-3.0-or-later ([LICENSE](LICENSE)). O instalador leva também os itens abaixo, todos compatíveis com ela.

## Motor de voz

| Item | Licença | Código |
|---|---|---|
| Piper 1.9.3 | GPL-3.0-or-later | https://github.com/OHF-Voice/piper1-gpl/tree/v1.9.3 |
| eSpeak NG (programa e dados) | GPL-3.0-or-later | https://github.com/espeak-ng/espeak-ng |
| ONNX Runtime | MIT, Microsoft | https://github.com/microsoft/onnxruntime |
| Visual C++ Runtime (só no Windows) | Termos de redistribuição da Microsoft | https://learn.microsoft.com/cpp/windows/redistributing-visual-cpp-files |

O Piper roda como programa separado, sem alterações. `scripts/build-piper.ps1` (Windows) e `scripts/build-piper.sh` (Mac e Linux) baixam essa mesma versão e a compilam.

## Vozes

As vozes **não** vêm no instalador nem neste repositório. O app baixa a que você escolher de [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices), numa revisão fixa, e guarda a ficha dela junto. Cada voz tem a própria licença, mostrada na tela Vozes:

- algumas são só para uso não comercial;
- as que aparecem como "Ver licença" não têm termos claros na ficha: leia a ficha antes de usar fora do estudo pessoal.

## Interface

| Item | Licença |
|---|---|
| React e React DOM | MIT |
| ts-fsrs (repetição espaçada) | MIT |
| Lucide (ícones) | ISC |
| Bricolage Grotesque (fonte) | SIL Open Font License 1.1 |
| Tauri API | MIT ou Apache-2.0 |

## Programa

Tauri (MIT ou Apache-2.0), SQLite (domínio público) com rusqlite (MIT), ureq (MIT ou Apache-2.0) e as dependências deles. Quase todas usam MIT ou Apache-2.0; as demais usam BSD, ISC, Zlib, Unicode-3.0, MPL-2.0, CC0, Unlicense ou CDLA-Permissive-2.0. A lista exata, com versões, está em `src-tauri/Cargo.lock` e `package-lock.json`.

## Só no `.AppImage` do Linux

O arquivo leva as bibliotecas do Ubuntu 22.04 de que o app precisa, sem alterações: WebKitGTK (LGPL-2.1 e BSD), GTK, GLib e GStreamer (LGPL), OpenSSL (Apache-2.0) e as dependências delas. O código de cada uma está em https://packages.ubuntu.com/jammy/. O `.deb` não leva essas bibliotecas: usa as do seu sistema.

## Tradução

O botão Traduzir usa o [MyMemory](https://mymemory.translated.net), da Translated. É um serviço externo, com termos próprios; nada dele vem no app.
