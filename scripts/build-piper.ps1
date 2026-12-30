# Compila o motor de voz Piper e deixa os arquivos em src-tauri/piper.
# Precisa do Git e do Visual Studio Build Tools 2022 com C++ (o CMake vem junto).
param([string]$WorkDir = 'C:\lc-build')
$ErrorActionPreference = 'Stop'
$tag = 'v1.9.3'
$root = Split-Path $PSScriptRoot -Parent
$out = Join-Path $root 'src-tauri\piper'

$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$vs = & $vswhere -products * -latest -version '[17.0,18.0)' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (-not $vs) { throw 'Visual Studio Build Tools 2022 com C++ não encontrado.' }
$cmake = Join-Path $vs 'Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe'

# Pasta curta e sem acento: evita limite de caminho e problemas de codificação na compilação.
New-Item -ItemType Directory -Force $WorkDir | Out-Null
$src = Join-Path $WorkDir "piper-$tag"
if (-not (Test-Path $src)) {
  git clone --quiet --depth 1 --branch $tag https://github.com/OHF-Voice/piper1-gpl.git $src
  if ($LASTEXITCODE) { throw 'Falha ao baixar o Piper.' }
}
$lib = Join-Path $src 'libpiper'
$install = Join-Path $WorkDir 'piper-install'
function Invoke-CMake { & $cmake @args; if ($LASTEXITCODE) { throw "CMake falhou: $args" } }
Invoke-CMake -S $lib -B "$lib\build" -G 'Visual Studio 17 2022' -A x64 "-DCMAKE_INSTALL_PREFIX=$install"
Invoke-CMake --build "$lib\build" --config Release --parallel 6
Invoke-CMake --install "$lib\build" --config Release

New-Item -ItemType Directory -Force $out | Out-Null
Copy-Item "$install\bin\*" $out -Recurse -Force
# Runtime do Visual C++ ao lado do programa, para funcionar em computadores sem ele.
$crt = Get-ChildItem "$vs\VC\Redist\MSVC\*\x64\Microsoft.VC*.CRT" -Directory | Sort-Object FullName | Select-Object -Last 1
Copy-Item "$($crt.FullName)\msvcp140*.dll", "$($crt.FullName)\vcruntime140*.dll" $out -Force
Copy-Item (Join-Path $src 'COPYING') (Join-Path $out 'COPYING.txt') -Force
& "$out\piper_exe.exe" --version
