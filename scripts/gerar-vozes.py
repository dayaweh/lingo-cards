"""Gera src-tauri/resources/voices.json a partir do repositório de vozes do Piper.

    python scripts/gerar-vozes.py

Baixa só os dados e as fichas (MODEL_CARD), nunca os modelos. A revisão é lida de `catalog.rs`.
"""

import json
import re
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent.parent / "src-tauri"
OUTPUT = ROOT / "resources/voices.json"
BASE = re.search(r'BASE: &str = "([^"]+)"', (ROOT / "src/tts/catalog.rs").read_text("utf8"))[1]

QUALITIES = ["medium", "high", "low", "x_low"]
MAX_BYTES = 130_000_000

# As vozes da prova de voz abrem a sua variante, nesta ordem.
FIRST = [
    "en_US-kristin-medium",
    "en_US-joe-medium",
    "en_US-hfc_female-medium",
    "en_GB-cori-medium",
    "es_MX-ald-medium",
    "es_MX-claude-high",
    "es_ES-davefx-medium",
    "fr_FR-siwis-medium",
    "fr_FR-gilles-medium",
]

# As de vários falantes usam sempre o primeiro.
EXCLUDED = {
    "de_DE-thorsten_emotional": "o primeiro falante é uma emoção (divertido), não a fala normal",
    "en_US-arctic": "o primeiro falante (awb) é escocês",
    "en_US-hifi_tts_92": "base de treino com vogais britânicas; a voz britânica pronta é a en_GB-cori",
    "en_US-l2arctic": "falantes não nativos",
    "en_GB-alan": "a ficha diz que todos os direitos são reservados",
    "fa_IR-magnoliasis": "a ficha diz que ninguém autorizou o uso",
    "sr_RS-serbski_institut": "as gravações são em baixo sorábio (dsb), não em sérvio",
    "zh_CN-huayan": "só a versão antiga dispensa dicionário, e ela lê mal; chinês fica de fora por inteiro",
}

NAMES = {
    "hfc_female": "HFC",
    "hfc_male": "HFC masculina",
    "libritts_r": "LibriTTS R",
    "ljspeech": "LJ Speech",
    "vais1000": "VAIS 1000",
}
ACRONYMS = {"aru", "bu", "dfki", "issai", "kss", "mc", "mls", "nst", "nvcc", "rdh", "tts", "upc", "upmc", "vctk"}

COUNTRIES = {
    "AL": "Albânia", "AM": "Armênia", "AR": "Argentina", "BD": "Bangladesh", "BE": "Bélgica", "BG": "Bulgária",
    "BR": "Brasil", "CD": "Congo - Kinshasa", "CZ": "Tchéquia", "DE": "Alemanha", "DK": "Dinamarca", "EE": "Estônia",
    "ES": "Espanha", "FI": "Finlândia", "FR": "França", "GB": "Reino Unido", "GE": "Geórgia", "GR": "Grécia",
    "HU": "Hungria", "ID": "Indonésia", "IN": "Índia", "IR": "Irã", "IS": "Islândia", "IT": "Itália",
    "JO": "Jordânia", "KR": "Coreia do Sul", "KZ": "Cazaquistão", "LK": "Sri Lanka", "LU": "Luxemburgo",
    "LV": "Letônia", "MX": "México", "NL": "Países Baixos", "NO": "Noruega", "NP": "Nepal", "PK": "Paquistão",
    "PL": "Polônia", "PT": "Portugal", "RO": "Romênia", "RU": "Rússia", "SE": "Suécia", "SI": "Eslovênia",
    "SK": "Eslováquia", "TR": "Turquia", "UA": "Ucrânia", "US": "Estados Unidos", "VN": "Vietnã",
    "ZA": "África do Sul",
}  # fmt: skip

UNCLEAR = "Ver licença"
NON_COMMERCIAL = "Só uso não comercial"


def fetch(path: str) -> bytes:
    for attempt in range(4):
        try:
            return urlopen(f"{BASE}/{quote(path)}", timeout=60).read()
        except OSError:
            if attempt == 3:
                raise


def summarize(text: str) -> str:
    """Resume uma declaração de licença. O que não for reconhecido fica como "Ver licença"."""
    text = text.lower()
    if re.search(r"by-nc|non-?commercial", text):
        return NON_COMMERCIAL
    if re.search(r"\bcc0\b", text):
        return "CC0"
    if re.search(r"public domain", text):
        return "Domínio público"
    if creative := re.search(r"(?:cc[ -]by|licenses/by|attribution)(-sa|-sharealike)?\b[ /-]*(\d\.\d)?", text):
        parts = ["CC BY-SA" if creative[1] else "CC BY", creative[2]]
        return " ".join(p for p in parts if p)
    for pattern, name in [
        (r"apache.*2\.0", "Apache 2.0"),
        (r"unlicense", "Unlicense"),
        (r"^agpl ?v?3", "AGPL 3.0"),
        (r"^gpl ?v?2", "GPL 2.0"),
        (r"^mit$", "MIT"),
    ]:
        if re.search(pattern, text):
            return name
    return UNCLEAR


def license_of(card: str) -> str:
    declared = re.findall(r"^[*\- ]*(?:\*\*)?licen[sc]e:(?:\*\*)?[ \t]*(\S.*)$", card, re.I | re.M)
    if not declared:
        declared = re.findall(r"^## License\s+(\S.*)$", card, re.M)
    # Partes da gravação com licenças diferentes: só a ficha completa explica.
    found = {summarize(d) for d in declared}
    return found.pop() if len(found) == 1 else UNCLEAR


def display_name(name: str) -> str:
    return NAMES.get(name) or " ".join(w.upper() if w in ACRONYMS else w.capitalize() for w in name.split("_"))


def size(voice: dict) -> int:
    return sum(f["size_bytes"] for f in voice["files"].values())


def ascii_id(key: str) -> str:
    """O id vira nome de arquivo, e o Piper não abre arquivos com acento ("tugão")."""
    return unicodedata.normalize("NFKD", key).encode("ascii", "ignore").decode()


def main() -> None:
    by_name: dict[str, list[dict]] = {}
    for voice in json.loads(fetch("voices.json")).values():
        by_name.setdefault(f"{voice['language']['code']}-{voice['name']}", []).append(voice)

    def build(name: str) -> tuple[tuple, dict] | None:
        # Uma qualidade por voz: a primeira da lista que caiba no limite e fale com o espeak.
        # Os outros tipos (japonês, chinês, hebraico, tailandês...) pedem dicionários ou regras que o app não tem.
        for voice in sorted(by_name[name], key=lambda v: QUALITIES.index(v["quality"])):
            files = voice["files"]
            config = json.loads(fetch(next(f for f in files if f.endswith(".onnx.json"))))
            if size(voice) <= MAX_BYTES and config.get("phoneme_type", "espeak") == "espeak":
                break
        else:
            return None
        card = next(f for f in files if f.endswith("MODEL_CARD"))
        voice_license = license_of(fetch(card).decode("utf8"))
        voice_id = ascii_id(voice["key"])
        language, region = voice["language"]["code"].split("_")
        order = (
            FIRST.index(voice_id) if voice_id in FIRST else len(FIRST),
            voice["num_speakers"] > 1,
            QUALITIES.index(voice["quality"]) > 1,
            voice_license in (UNCLEAR, NON_COMMERCIAL),
            voice_id,
        )
        return order, {
            "id": voice_id,
            "name": display_name(voice["name"]),
            "locale": f"{language}-{region}",
            "label": COUNTRIES[region],
            "license": voice_license,
            "sizeBytes": size(voice),
            "files": [
                {"path": quote(path), "size": f["size_bytes"], "md5": f["md5_digest"]}
                for end in (".onnx", ".onnx.json", "/MODEL_CARD")
                for path, f in files.items()
                if path.endswith(end)
            ],
        }

    with ThreadPoolExecutor(8) as pool:
        built = [v for v in pool.map(build, [n for n in by_name if n not in EXCLUDED]) if v]
    # Variantes na ordem da sua melhor voz: primeiro as da prova de voz, depois por código.
    best = {}
    for order, voice in built:
        best[voice["locale"]] = min(best.get(voice["locale"], order), order)
    built.sort(key=lambda v: (best[v[1]["locale"]][0], v[1]["locale"], v[0]))

    lines = ",\n".join(json.dumps(v, ensure_ascii=False, separators=(",", ":")) for _, v in built)
    OUTPUT.write_text(f"[\n{lines}\n]\n", encoding="utf8", newline="\n")
    print(f"{len(built)} vozes, {len(best)} variantes")


if __name__ == "__main__":
    main()
