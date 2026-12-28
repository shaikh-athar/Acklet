import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from harfbuzz_shaper import shape_batch, shape_text_run


def test_devanagari_conjuncts_and_matras_shape_cleanly():
    # "नबम्र" must shape conjunct म्र as maradeva, not broken "नब म् र" (5 glyphs).
    nabamra = shape_text_run("नबम्र", script="deva", language="hi")
    names = [g["name"] for g in nabamra["glyphs"]]
    assert "maradeva" in names, f"Expected conjunct maradeva in {names}"
    assert len(names) == 3, f"Expected 3 glyphs for नबम्र, got {names}"

    # "रोल नंबर", "शब्दालंकार", "अर्थालंकार" must shape with ligatures/repha cleanly.
    for phrase in ("रोल नंबर", "शब्दालंकार", "अर्थालंकार"):
        shaped = shape_text_run(phrase, script="deva", language="hi")
        assert shaped["totalAdvance"] > 0
        assert len(shaped["glyphs"]) < len(phrase) + 1
        assert all(g["gid"] > 0 for g in shaped["glyphs"]), f"Unmapped glyph in {phrase}: {shaped}"


def test_gujarati_and_arabic_batch_shaping():
    runs = shape_batch([
        {"text": "અલંકારના પ્રકારો", "script": "gujr", "language": "gu"},
        {"text": "مرحبا بالعالم", "script": "arab", "direction": "rtl", "language": "ar"},
        {"text": "Hello World", "script": "latn", "language": "en"},
    ])
    assert len(runs) == 3
    assert all(r["totalAdvance"] > 0 and len(r["glyphs"]) > 0 for r in runs)
    assert runs[1]["direction"] == "rtl"
