#!/bin/sh
# Gera o arquivo do FigCraft, a imagem geral e um PNG por tela.
set -e; cd "$(dirname "$0")"
node src/telas.mjs
"/c/Program Files/ArtCraft/FigCraft/figcraft-cli.exe" render lingo-cards.figcraft -o telas.png
python -I src/recortar.py
python -I src/galeria.py
