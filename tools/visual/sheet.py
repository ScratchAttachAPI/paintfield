"""Side-by-side sheet. Usage: python sheet.py output.png folderA folderB camera[,camera...]"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw
here = Path(__file__).parent / 'captures'
out, a, b, names = sys.argv[1:5]
names = names.split(',')
W = Image.new('RGB', (1920, 540 * len(names)))
d = ImageDraw.Draw(W)
for i, n in enumerate(names):
    for j, l in enumerate((a, b)):
        W.paste(Image.open(here / l / f'{n}.png').convert('RGB').resize((960, 540), Image.LANCZOS), (j * 960, i * 540))
        d.text((j * 960 + 8, i * 540 + 8), f'{l} {n}', fill='white')
W.save(out)
