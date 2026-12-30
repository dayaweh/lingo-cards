# Lingo Cards

[Português](README.md) · **English**

Flashcards for learning languages with your own sentences, each one read aloud by a neural voice. It is a free, open-source Windows app. Once the voice is downloaded, it works offline.

> The interface is in Brazilian Portuguese, and translations go into Portuguese. The code comments are in Portuguese too.

![A card: read the sentence, listen, repeat it aloud, then flip it to see the translation](docs/imagens/estudo.gif)

**[Download the installer](https://github.com/dayaweh/lingo-cards/releases/latest)** (13 MB, Windows 11)

## Why I made it

I am learning English, French and Spanish. I wanted a flashcard app where I could add my own sentences and practise three things on the same card: **shadowing** (listening and repeating aloud, copying the pronunciation), reading with vocabulary, and listening. I could not find one that did it the way I wanted.

Duolingo has a look and exercises I enjoy, but it is not a flashcard app for my own sentences. Anki is excellent at flashcards and can even read aloud, but you have to set that up in the card template, and it uses the voices installed on your system. I wanted to open the app, paste a sentence and hear it.

Lingo Cards brings the two together: what makes Duolingo pleasant to use, and Anki's spaced repetition. I made it for myself first. The code is here for anyone who wants to use, copy or adapt it.

## What it helps with

- **Pronunciation:** every sentence has an audio button, at normal or slow speed, to repeat as often as you like.
- **Vocabulary in context:** you study sentences you chose, with an example and notes.
- **Listening:** one mode gives you only the audio.
- **Long-term memory:** the FSRS algorithm shows each card close to the moment you would forget it.
- **Consistency:** a daily goal, a streak and one reminder a day, even with the app closed.

## Features

| | |
|---|---|
| ![Home](docs/imagens/inicio-light.png) | ![Dark theme](docs/imagens/inicio-dark.png) |
| ![Back of a card](docs/imagens/estudo-verso.png) | ![Statistics](docs/imagens/estatisticas-light.png) |
| ![Cards in a deck](docs/imagens/baralho.png) | ![Voices](docs/imagens/vozes.png) |

<sub>App screens with demo data.</sub>

- **Language decks**, with voice and translation, and **general decks** (History, Maths), with just a front and a back.
- **Four study modes**, each with its own review schedule:

  | Mode | You see | You do |
  |---|---|---|
  | Read and repeat (default) | the sentence and the audio button | read, listen, repeat, flip |
  | Listening | only the audio | try to understand it |
  | Production | the sentence in Portuguese | say it in the language |
  | Dictation | only the audio | write it, and the app marks the differences |

- **150 neural voices** in the catalogue, across 60 language variants. Each speaks only its own accent: with no voice for a language, the app says so instead of misreading it.
- **One-click translation** into Portuguese, always editable.
- **Fast input:** paste a list, one sentence per line, or import a CSV with a preview, duplicates and per-line errors.
- **Full backup and restore**, plus CSV export. Your data is yours.
- **Statistics** for cards per day, streak and accuracy.
- **Light and dark themes**, and full keyboard use.

## How to use it

1. Install it. The program does not have a paid digital signature yet, so Windows may show "Windows protected your PC". Click **More info**, then **Run anyway**, or [build it yourself](#build).
2. Pick a language. The voice (about 63 MB) downloads while you create cards. You can also open the sample deck, with 20 English sentences.
3. Click **Estudar agora** (Study now): read, listen, repeat aloud, flip the card and rate how it went.

| Key | Action |
|---|---|
| `Space` | show the answer |
| `R` | listen again (`Ctrl + R` while typing) |
| `D` or `Shift + R` | listen slowly |
| `1` `2` `3` `4` | Again, Hard, Good, Easy |
| `Ctrl + Enter` | save the card and start the next one |
| `Esc` | leave the study session |

### CSV

The first line may hold the column names; only the front is required. Commas, semicolons and tabs all work, including files saved by Excel in Portuguese.

```csv
frente;verso;tags
How have you been?;Como você tem estado?;conversa
```

`frente` is the front, `verso` the back.

## Privacy

There are no accounts, ads or data collection. Everything stays in `%LOCALAPPDATA%\io.github.dayaweh.lingocards`. The app uses the internet in only two cases, always at your request:

- **downloading a voice**, from Hugging Face;
- **translating**, through [MyMemory](https://mymemory.translated.net). The sentence is sent and the service may keep it, so avoid personal data. The app tells you before the first time.

## Technologies, and why each one

| Technology | Reason |
|---|---|
| [Tauri 2](https://tauri.app) and Rust | Uses WebView2, already part of Windows 11, instead of bundling a browser. The installer is 13 MB, the app takes 39 MB on disk and used about 100 MB of memory in my tests. |
| React 19, TypeScript and Vite | Many stateful screens (study, CSV preview, downloads), with type errors caught before running. |
| SQLite | A single file, no server. The rating and the new due date are saved together: either both go in, or neither does. |
| [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) | FSRS is an open spaced-repetition algorithm, also used by Anki. |
| [Piper](https://github.com/OHF-Voice/piper1-gpl) | Neural speech that runs on the CPU, offline and with no cost per use. |
| Windows scheduled notifications | The reminder arrives with the app closed and nothing running in the background. |
| Custom CSS, Lucide and Bricolage Grotesque | Its own look, without a component library. |
| Vitest, Testing Library and `cargo test` | About 280 tests, focused on spaced repetition, CSV, backup and downloads. |

### How the pieces fit

```
React + TypeScript        screens, shortcuts, FSRS, CSV, dictation
      │ Tauri commands
Rust  ├─ db/              SQLite: decks, cards, schedules, reviews
      ├─ tts/             Piper, Windows voices, downloads, audio cache
      ├─ translate.rs     MyMemory
      ├─ reminders.rs     notifications scheduled in Windows
      └─ files.rs         CSV, backup and restore
```

Some decisions:

- **Piper is a separate process**, started only to generate audio. If it fails, the app keeps running.
- **One schedule per card and mode.** Understanding a written sentence is not the same as understanding it by ear.
- **The study day rolls over at 4 a.m.**, so studying past midnight does not break your streak.
- **Restoring a backup is reversible:** the file is fully checked, and a copy of your current data is kept first.
- **Verified voices:** every download comes from a pinned revision and has its size and MD5 checked.
- **The audio cache** is capped at 200 MB and drops what has gone unused the longest.

## Build

You need Windows 11, [Node 26](https://nodejs.org), [Rust](https://rustup.rs) and Visual Studio Build Tools 2022 with C++.

```powershell
git clone https://github.com/dayaweh/lingo-cards.git
cd lingo-cards
npm install
powershell -ExecutionPolicy Bypass -File scripts/build-piper.ps1   # first time only
npm run tauri dev
```

| Command | What it does |
|---|---|
| `npm run check` | types, lint, formatting and all tests |
| `npm run installer` | builds the installer and checks that it carries no paths from your computer |
| `node scripts/fluxo.mjs` | tests the main flow in the real app (needs the test build and the Kristin voice) |

### Adapt it

- **Voices:** the catalogue is `src-tauri/resources/voices.json`, generated by `scripts/gerar-vozes.py`.
- **Another neural voice:** implement `TtsProvider`, in `src-tauri/src/tts/mod.rs`.
- **Another translator:** the call is isolated in `src-tauri/src/translate.rs`.
- **Colours and type:** `src/ui/tokens.css`.
- **Screens:** the design is in `design/`, with images in `design/telas`.

## Limitations

- Windows only, tested on Windows 11. The interface and translations are in Brazilian Portuguese.
- The voices are synthetic and can get acronyms, names and intonation wrong.
- The free translation allows 5,000 characters a day and is sometimes wrong: check it before memorising.
- The app does not record or grade your pronunciation.
- Reminders are scheduled two weeks ahead. If you do not open the app for longer than that, they stop.

## Licence

[GPL-3.0-or-later](LICENSE): you may use, study, change and distribute it, keeping the code open. Each voice has its own licence, shown in the app, and some do not allow commercial use. Credits in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

An independent project, not affiliated with Duolingo or Anki.
