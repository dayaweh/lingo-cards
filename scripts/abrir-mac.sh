#!/usr/bin/env bash
# Conferência no Mac da automação: abre o app do .dmg como instalado, espera o banco de dados e tira uma foto da tela.
set -euo pipefail
disk=$(mktemp -d)
hdiutil attach -quiet -nobrowse -mountpoint "$disk" instaladores/*.dmg
cp -R "$disk/Lingo Cards.app" /Applications/
hdiutil detach -quiet "$disk"
app="/Applications/Lingo Cards.app"
codesign --verify --deep --strict --verbose=2 "$app"
data="$HOME/Library/Application Support/io.github.dayaweh.lingocards"
open "$app"
for _ in $(seq 40); do [ -f "$data/lingo-cards.db" ] && break; sleep 0.5; done
sleep 6
screencapture -x tela.png || echo "Esta máquina não permite foto da tela."
pgrep -x lingo-cards
# A interface só grava os ajustes e pede as contagens se a página abriu de verdade.
sqlite3 "$data/lingo-cards.db" .tables
pkill -x lingo-cards
