"""Add private counter glyphs to the released FitMani SemiBold face (SIL OFL).
Run with fontTools. The 1.2.1 input is immutable and the output reproducible.
"""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables import otTables as ot
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.otlLib.builder import buildLigatureSubstSubtable, buildLookup

root = Path(__file__).resolve().parent.parent
relative = Path('fonts/radiation-glass/RadiationFit-SemiBold.ttf')
source = root / 'dist/radiation-glass/1.2.1' / relative
target = root / 'RadiationGlass' / relative
font = TTFont(source, recalcTimestamp=False)
assert font['head'].unitsPerEm == 1070
assert font['OS/2'].usWeightClass == 600
assert not set(range(0xe060, 0xe065)).intersection(font.getBestCmap())
for n in font['name'].names:
    if n.nameID in (3,5):
        n.string = n.toUnicode().replace("2.002","2.003").encode(n.getEncoding())
font['head'].fontRevision = 2.003

def path(pen, origin, commands):
    pen.moveTo(origin)
    for cmd in commands:
        if len(cmd)==2:
            pen.lineTo(cmd)
        else:
            pen.qCurveTo(cmd[:2],cmd[2:])
    pen.closePath()

def circle(p, r, invert=False):
    x,y=440,365
    points=[(x-r,y+r,x,y+r),(x+r,y+r,x+r,y),(x+r,y-r,x,y-r),(x-r,y-r,x-r,y)]
    if invert:
        points=[(a,2*y-b,c,2*y-d) for a,b,c,d in points]
    path(p,(x-r,y),points)

def symbol(name, value, pen, width, lsb):
    glyph=pen.glyph()
    font['glyf'][name]=glyph
    font['hmtx'][name]=(width,lsb)
    if value is not None:
        for table in font['cmap'].tables:
            if table.isUnicode():
                table.cmap[value]=name

for ring in [False,True]:
    p=TTGlyphPen(None)
    circle(p,393)
    if ring: circle(p,242,True)
    symbol("statRing" if ring else "statDot",0xe061 if ring else 0xe060,p,1360,47)

p=TTGlyphPen(None)
path(p,(235,583),[(235,766,413,766),(591,766,591,583),(591,362),
     (591,180,413,180),(235,180,235,362)])
path(p,(88,375),[(167,375),(167,117,413,117),(659,117,659,375),
     (738,375),(738,74,453,42),(453,-42),(570,-42),(570,-108),
     (256,-108),(256,-42),(373,-42),(373,42),(88,74,88,375)])
symbol("statMic",0xe062,p,1210,88)
symbol("statGap",0xe063,TTGlyphPen(None),920,0)
symbol("statEnd",0xe064,TTGlyphPen(None),0,0)

# A plain heading instead of empty counters on Glass without the plugin.
heading = TTGlyphPen(font.getGlyphSet())
width = 0
for letter in 'Members':
    heading.addComponent(letter, (1,0,0,1,width,0))
    width += font['hmtx'][letter][0]
symbol('statTitle',None,heading,width,font['hmtx']['M'][1])

# Sunbird numeric parameters can have a trailing .0. Require the private
# end marker on every ligature so ordinary decimals and "-1" are untouched.
subs = {('period','zero','statEnd'):'statEnd'}
for suffix in [('statEnd',), ('period','zero','statEnd')]:
    subs[('hyphen','one') + suffix] = 'endash'
    for prefix, replacement in [
        (('statDot',),'statTitle'),
        (('statGap','statRing'),'statEnd'),
        (('statGap','statMic'),'statEnd')]:
        subs[prefix + ('hyphen','two') + suffix] = replacement
assert all('statEnd' in key for key in subs)
table = font['GSUB'].table
lookup = buildLookup([buildLigatureSubstSubtable(subs)])
record = ot.FeatureRecord()
record.FeatureTag = 'rlig'
record.Feature = ot.Feature()
record.Feature.FeatureParams = None
record.Feature.LookupListIndex = [len(table.LookupList.Lookup)]
record.Feature.LookupCount = 1
table.LookupList.Lookup.append(lookup)
table.LookupList.LookupCount = len(table.LookupList.Lookup)
features = table.FeatureList.FeatureRecord
assert not any(entry.FeatureTag == 'rlig' for entry in features)
index = next((i for i,f in enumerate(features) if f.FeatureTag > 'rlig'),len(features))
features.insert(index,record)
table.FeatureList.FeatureCount = len(features)
for entry in table.ScriptList.ScriptRecord:
    script = entry.Script
    for language in [script.DefaultLangSys] + [r.LangSys for r in script.LangSysRecord]:
        if language is None:
            continue
        language.FeatureIndex = sorted([n + (n >= index) for n in language.FeatureIndex] + [index])
        language.FeatureCount = len(language.FeatureIndex)
        if language.ReqFeatureIndex != 65535 and language.ReqFeatureIndex >= index:
            language.ReqFeatureIndex += 1
font.save(target)
