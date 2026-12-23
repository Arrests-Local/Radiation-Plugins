"""Compare released text metrics, contours and shaping. Requires fontTools and uharfbuzz."""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import RecordingPen
import uharfbuzz as hb

root = Path(__file__).resolve().parent.parent
original = root / "dist/radiation-glass/1.2.1"
current = root / "RadiationGlass"
semi = "fonts/radiation-glass/RadiationFit-SemiBold.ttf"
before, after = (TTFont(folder / semi) for folder in (original,current))
for path in (original/"fonts/radiation-glass").iterdir():
    if path.name != Path(semi).name:
        assert path.read_bytes() == (current/path.relative_to(original)).read_bytes()
for name in ["hhea","OS/2"]:
    for attr in ["ascent","descent","lineGap","sTypoAscender","sTypoDescender","sTypoLineGap","usWeightClass"]:
        assert getattr(before[name],attr,None) == getattr(after[name],attr,None)
assert before.getGlyphOrder() == after.getGlyphOrder()[:len(before.getGlyphOrder())]
assert set(after.getBestCmap())-set(before.getBestCmap()) == set(range(0xe060,0xe065))
for code, glyph in before.getBestCmap().items():
    assert after.getBestCmap()[code] == glyph
old_glyphs, new_glyphs = before.getGlyphSet(),after.getGlyphSet()
for name in before.getGlyphOrder():
    old, new = RecordingPen(),RecordingPen()
    old_glyphs[name].draw(old)
    new_glyphs[name].draw(new)
    assert old.value == new.value and before['hmtx'][name] == after['hmtx'][name], name

def run(font, text):
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(font,buf)
    return [(i.codepoint,p.x_advance,p.y_advance,p.x_offset,p.y_offset) for i,p in zip(buf.glyph_infos,buf.glyph_positions)]

fonts = [hb.Font(hb.Face((p / semi).read_bytes())) for p in (original,current)]
for message in ["Hello, @everyone! #general","Arrests 3:54 PM", "Dashes – £0.00 · 2.0 -1.0 -2.0",
                "office Affinity AVATAR 12345", "Áé Çñ ñ éèî", "".join(map(chr, before.getBestCmap()))]:
    assert run(fonts[0],message) == run(fonts[1],message)
for n in [0,1,10,29,133,1773,4567,1000000000]:
    for suffix in ("",".0"):
        for a in ["\ue060","\ue063\ue061","\ue063\ue062"]:
            def visible(s):
                return [(g,x) for g,x,*_ in run(fonts[1],s) if x]
            assert visible(f"{a}{n}{suffix}\ue064") == visible(a+str(n))
            assert visible(f"{a}-1{suffix}\ue064") == visible(a+"–")
            off = visible(f"{a}-2{suffix}\ue064")
            assert len(off) == int(a=="\ue060")
            if off: assert off[0][0] == after.getGlyphID("statTitle")
print(f"Verified all {len(before.getGlyphOrder())} existing glyphs, plus ordinary message shaping, counters and fallback heading.")
