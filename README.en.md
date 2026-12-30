# Lingo Cards

[Português](README.md) · **English**

Flashcards for learning languages with your own sentences, each one read aloud by a neural voice. It is a free, open-source app for Windows, Mac and Linux. Once the voice is downloaded, it works offline.

> The interface is in Brazilian Portuguese, and translations go into Portuguese. The code comments are in Portuguese too.

![A card: read the sentence, listen, repeat it aloud, then flip it to see the translation](docs/imagens/estudo.gif)

**[Download Lingo Cards](https://github.com/dayaweh/lingo-cards/releases/latest)**

| Your computer | File | Size |
|---|---|---|
| Windows 11 | `Windows-x64-setup.exe` | 13 MB |
| Mac with an Apple chip, macOS 14 or later (beta) | `Mac-AppleSilicon.dmg` | 22 MB |
| Mac with an Intel chip, macOS 14 or later (beta) | `Mac-Intel.dmg` | 24 MB |
| Ubuntu 22.04 or later, Debian 12 (beta) | `Linux-x64.deb` | 22 MB |
| Other 64-bit Linux (beta) | `Linux-x64.AppImage` | 109 MB |

**Beta** means these versions pass the automated tests, but I only use the app on Windows myself. If something does not work, [tell me here](https://github.com/dayaweh/lingo-cards/issues).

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
- **A default voice per accent:** right-click a voice and choose **Usar como padrão** (Use as default). Every deck with that accent switches to it.
- **One-click translation** into Portuguese, always editable.
- **Fast input:** paste a list, one sentence per line, or import a CSV with a preview, duplicates and per-line errors.
- **Full backup and restore**, plus CSV export. Your data is yours.
- **Statistics** for cards per day, streak and accuracy.
- **Light and dark themes**, and full keyboard use.

## How to use it

1. Install it. The program does not have a paid digital signature, so your system may distrust it the [first time you open it](#first-launch).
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
| `Alt + ←` | go back to the previous page |

On a Mac, use `⌘` instead of `Ctrl`, and `⌘ + [` to go back.

### First launch

- **Windows:** if you see "Windows protected your PC", click **More info**, then **Run anyway**.
- **Mac:** drag the app to **Applications** and try to open it. The Mac will block it. Go to **System Settings**, **Privacy & Security**, scroll to **Security** and click **Open Anyway**. The button stays there for about an hour after you try, and the Mac asks for your password. You only do this once ([Apple's help page](https://support.apple.com/guide/mac-help/mh40616/mac)).
- **Linux, `.deb`:** open it with your software centre or run `sudo apt install ./Lingo-Cards_*_Linux-x64.deb`.
- **Linux, `.AppImage`:** allow it to run as a program in the file properties, or run `chmod +x`. Then open it.

Rather not trust a ready-made file? [Build it yourself](#build). Every release also has a `SHA256SUMS.txt` to check your download.

### CSV

The first line may hold the column names; only the front is required. Commas, semicolons and tabs all work, including files saved by Excel in Portuguese.

```csv
frente;verso;tags
How have you been?;Como você tem estado?;conversa
```

`frente` is the front, `verso` the back.

## Privacy

There are no accounts, ads or data collection. Everything stays on your computer, in the `io.github.dayaweh.lingocards` folder:

- Windows: `%LOCALAPPDATA%`
- Mac: `~/Library/Application Support`
- Linux: `~/.local/share`

The app uses the internet in only two cases, always at your request:

- **downloading a voice**, from Hugging Face;
- **translating**, through [MyMemory](https://mymemory.translated.net). The sentence is sent and the service may keep it, so avoid personal data. The app tells you before the first time.

## Technologies, and why each one

| Technology | Reason |
|---|---|
| [Tauri 2](https://tauri.app) and Rust | Uses the system's own page engine instead of bundling a browser. On Windows, the installer is 13 MB, the app takes 39 MB on disk and used about 100 MB of memory in my tests. |
| React 19, TypeScript and Vite | Many stateful screens (study, CSV preview, downloads), with type errors caught before running. |
| SQLite | A single file, no server. The rating and the new due date are saved together: either both go in, or neither does. |
| [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) | FSRS is an open spaced-repetition algorithm, also used by Anki. |
| [Piper](https://github.com/OHF-Voice/piper1-gpl) | Neural speech that runs on the CPU, offline and with no cost per use. |
| The system's own scheduler | The reminder arrives with the app closed and nothing running in the background: scheduled notifications on Windows, launchd on Mac and systemd on Linux. |
| Custom CSS, Lucide and Bricolage Grotesque | Its own look, without a component library. |
| Vitest, Testing Library and `cargo test` | About 290 tests, focused on spaced repetition, CSV, backup and downloads. |
| GitHub Actions | Runs the tests and builds the installers on all three systems. |

### How the pieces fit

```
React + TypeScript        screens, shortcuts, FSRS, CSV, dictation
      │ Tauri commands
Rust  ├─ db/              SQLite: decks, cards, schedules, reviews
      ├─ tts/             Piper, Windows voices, downloads, audio cache
      ├─ translate.rs     MyMemory
      ├─ reminders/       notifications scheduled in each system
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

You need [Node 24](https://nodejs.org) or later, [Rust](https://rustup.rs) and:

- **Windows:** Visual Studio Build Tools 2022 with C++.
- **Mac:** Xcode Command Line Tools and CMake.
- **Linux:** the [Tauri dependencies](https://v2.tauri.app/start/prerequisites/#linux), CMake 3.26 or later and `libnotify-bin`.

```sh
git clone https://github.com/dayaweh/lingo-cards.git
cd lingo-cards
npm install
# speech engine, first time only:
powershell -ExecutionPolicy Bypass -File scripts/build-piper.ps1   # Windows
bash scripts/build-piper.sh                                        # Mac and Linux
npm run tauri dev
```

| Command | What it does |
|---|---|
| `npm run check` | types, lint, formatting and all tests |
| `npm run installer` | builds the installer and checks that it carries no paths from your computer |
| `node scripts/fluxo.mjs` | tests the main flow in the real app, on Windows (needs the test build and the Kristin voice) |
| `node scripts/linux.mjs` | the same on Linux; instructions are at the top of the file |

### Adapt it

- **Voices:** the catalogue is `src-tauri/resources/voices.json`, generated by `scripts/gerar-vozes.py`.
- **Another neural voice:** implement `TtsProvider`, in `src-tauri/src/tts/mod.rs`.
- **Another translator:** the call is isolated in `src-tauri/src/translate.rs`.
- **Colours and type:** `src/ui/tokens.css`.
- **Screens:** the design is in `design/`, with images in `design/telas`.

## Limitations

- The Mac and Linux versions are beta: they have never been used on a personal computer, only in automated tests.
- The interface and translations are in Brazilian Portuguese.
- The voices are synthetic and can get acronyms, names and intonation wrong.
- The free translation allows 5,000 characters a day and is sometimes wrong: check it before memorising.
- The app does not record or grade your pronunciation.
- Reminders are scheduled two weeks ahead. If you do not open the app for longer than that, they stop. On Linux, they need systemd.

## Licence

[GPL-3.0-or-later](LICENSE): you may use, study, change and distribute it, keeping the code open. Each voice has its own licence, shown in the app, and some do not allow commercial use. Credits in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

An independent project, not affiliated with Duolingo or Anki.
