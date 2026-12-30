#!/usr/bin/env bash
# Compila o motor de voz Piper no Mac e no Linux e deixa os arquivos em src-tauri/piper.
# Precisa de Git, compilador C++ e CMake 3.26 ou mais novo. No Windows, use build-piper.ps1.
#   scripts/build-piper.sh [pasta de trabalho] [pasta de saída]
set -euo pipefail
tag=v1.9.3
commit=1b1c60ceee4f1c861f1159aaae03d05050c2999c
root=$(cd "$(dirname "$0")/.." && pwd)
work=${1:-${TMPDIR:-/tmp}/lingo-piper}
out=${2:-$root/src-tauri/piper}
src=$work/piper-$tag
install=$work/install

mkdir -p "$work" "$out"
[ -d "$src" ] || git clone --quiet --depth 1 --branch "$tag" https://github.com/OHF-Voice/piper1-gpl.git "$src"
[ "$(git -C "$src" rev-parse HEAD)" = "$commit" ] || { echo "O código do Piper $tag não é o esperado." >&2; exit 1; }

# As bibliotecas ficam ao lado do programa, e é lá que ele deve procurá-las.
case $(uname) in
  Darwin) rpath=@loader_path; export MACOSX_DEPLOYMENT_TARGET=14.0 ;;
  *) rpath='$ORIGIN' ;;
esac
cmake -S "$src/libpiper" -B "$work/build" -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_INSTALL_PREFIX="$install" -DCMAKE_INSTALL_LIBDIR=lib \
  -DCMAKE_INSTALL_RPATH="$rpath" -DCMAKE_BUILD_WITH_INSTALL_RPATH=ON
cmake --build "$work/build" --config Release --parallel "${JOBS:-4}"
cmake --install "$work/build" --config Release

cp "$install/bin/piper_exe" "$out/"
# Só os arquivos de verdade: os atalhos virariam cópias dentro do instalador.
find "$install/lib" -maxdepth 1 -type f \( -name '*.so*' -o -name '*.dylib' \) -exec cp {} "$out/" \;
[ "$(uname)" = Darwin ] || mv "$out"/libonnxruntime.so.1.* "$out/libonnxruntime.so.1"
cp -R "$install/share/espeak-ng-data" "$out/"
cp "$src/COPYING" "$out/COPYING.txt"
"$out/piper_exe" --version
