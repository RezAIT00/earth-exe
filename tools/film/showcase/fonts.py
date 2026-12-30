"""Convert the project's OFL web fonts for use in local video titling."""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
folder = Path('artifacts/film/earth-showcase/fonts')
folder.mkdir(exist_ok=True, parents=True)
for name, directory, stem, version in [
    ('EarthDisplay','@fontsource','barlow-condensed','800'),
    ('EarthMono','@fontsource','ibm-plex-mono','500'),
    ('EarthSans','@fontsource-variable','space-grotesk','wght')]:
    w = Path('node_modules')/directory/stem/'files'/f'{stem}-latin-{version}-normal.woff2'
    font = TTFont(w)
    if version == 'wght':
        font = instantiateVariableFont(font, {'wght':680})
    font.flavor = None
    font.save(folder / (name+'.ttf'))
