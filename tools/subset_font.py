"""Subset a pixel CJK font to the characters used by the game scripts.

Usage: python tools/subset_font.py <source.ttf> <scripts_dir> <output.ttf>

Keeps printable ASCII plus every non-ASCII character found in `*.ts` files under
`scripts_dir`, so the mini game package only ships the glyphs it renders.
Re-run after adding new Chinese text to scripts.
"""

import sys
from pathlib import Path

from fontTools import subset

PRINTABLE_ASCII = "".join(chr(code) for code in range(0x20, 0x7F))


def collect_characters(scripts_dir: Path) -> str:
    sources = [path.read_text(encoding="utf-8") for path in sorted(scripts_dir.rglob("*.ts"))]
    if not sources:
        raise FileNotFoundError(f"No .ts files found under {scripts_dir}")
    non_ascii = {char for text in sources for char in text if ord(char) > 0x7E and not char.isspace()}
    return PRINTABLE_ASCII + "".join(sorted(non_ascii))


def subset_font(source: Path, characters: str, output: Path) -> None:
    options = subset.Options()
    options.layout_features = []
    options.name_IDs = ["*"]
    options.notdef_outline = True
    font = subset.load_font(str(source), options)
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=characters)
    subsetter.subset(font)
    output.parent.mkdir(parents=True, exist_ok=True)
    subset.save_font(font, str(output), options)


def main(argv: list[str]) -> None:
    if len(argv) != 4:
        raise SystemExit("Usage: python tools/subset_font.py <source.ttf> <scripts_dir> <output.ttf>")
    source, scripts_dir, output = Path(argv[1]), Path(argv[2]), Path(argv[3])
    characters = collect_characters(scripts_dir)
    subset_font(source, characters, output)
    print(f"glyph_chars={len(characters)} output={output} bytes={output.stat().st_size}")


if __name__ == "__main__":
    main(sys.argv)
