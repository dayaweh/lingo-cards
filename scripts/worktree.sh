#!/bin/sh
# Cria uma pasta de trabalho isolada para uma parte: sh scripts/worktree.sh nome
set -e
cd "$(dirname "$0")/.."
git worktree add -b "parte/$1" ".worktrees/$1" main
cp -r src-tauri/piper ".worktrees/$1/src-tauri/piper"
cd ".worktrees/$1" && npm ci --no-fund --no-audit --prefer-offline
