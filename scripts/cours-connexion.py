"""Pages manuscrites de l'écran de connexion (frontend/public/entry/*.svg).

Usage : python3 cours-connexion.py <WaitingfortheSunrise.ttf> <dossier de sortie>   (demande fonttools)
Papier Seyès de l'application et écriture posée sur ses lignes (repère 595 × 842, un carreau = 22,68).
Police : « Waiting for the Sunrise », Kimberly Geswein, licence OFL ; seuls les tracés sont dans les images.
"""
import math, random, sys
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

font = TTFont(sys.argv[1])
glyphs, cmap, upm = font.getGlyphSet(), font.getBestCmap(), font['head'].unitsPerEm
BLUE, RED, PENCIL = '#1c3fa8', '#dc2a30', '#4a4f57'
STEP, FIRST, MARGIN = 22.677, 93.2, 96.3
rnd = random.Random(12)
line = lambda n: FIRST + STEP * n


class Page:
    def __init__(self):
        self.used, self.body = {}, []

    def width(self, text, size):
        return sum(glyphs[cmap[ord(c)]].width for c in text) * size / upm

    def write(self, text, x, n, size=27, color=BLUE, up=0, tilt=None):
        """Mot après mot : chaque mot monte ou descend un peu, chaque lettre varie à peine."""
        y0, k = line(n) - up, size / upm
        slope = rnd.uniform(-.0035, .002) if tilt is None else math.tan(math.radians(tilt))
        start, dy, out = x, rnd.uniform(-.4, .4), []
        for c in text:
            name = cmap[ord(c)]
            if c == ' ':
                dy = rnd.uniform(-.55, .45)
                x += glyphs[name].width * k * rnd.uniform(.9, 1.15)
                continue
            if name not in self.used:
                pen = SVGPathPen(glyphs, ntos=lambda v: str(round(v)))
                glyphs[name].draw(pen)
                self.used[name] = (f'g{len(self.used)}', pen.getCommands())
            s = k * rnd.uniform(.97, 1.035)
            a = math.radians(rnd.uniform(-1.3, 1.3) + (tilt or 0))
            y = y0 + dy + (x - start) * slope
            out.append(f'<use href="#{self.used[name][0]}" transform="matrix({s*math.cos(a):.4f} {s*math.sin(a):.4f} {s*math.sin(a):.4f} {-s*math.cos(a):.4f} {x:.1f} {y:.1f})"/>')
            x += glyphs[name].width * k * rnd.uniform(.975, 1.02)
        self.body.append(f'<g fill="{color}" stroke="{color}" stroke-width="{upm*.011:.0f}">{"".join(out)}</g>')
        return x

    def rule(self, x1, y1, x2, y2, color=RED, w=1.1):
        self.body.append(f'<path d="M{x1:.1f} {y1:.1f}L{x2:.1f} {y2:.1f}" stroke="{color}" stroke-width="{w}" stroke-linecap="round" fill="none"/>')

    def title(self, text, n, size=31, x=None):
        x = x if x is not None else MARGIN + (585 - MARGIN - self.width(text, size)) / 2
        end = self.write(text, x, n, size, RED)
        self.rule(x - 2, line(n) + 5.6, end + 2, line(n) + 5.3)

    @staticmethod
    def ruling():
        """Le Seyès de l'application, en tracés : il reste net même quand la page est toute petite."""
        across = lambda ys: ''.join(f'M0 {y:.2f}H595' for y in ys)
        fine = across(FIRST + .4 + STEP * (i / 4) for i in range(-3, 121) if i % 4)
        main = across(FIRST + .4 + STEP * i for i in range(31))
        down = ''.join(f'M{MARGIN + STEP * i:.2f} 0V842' for i in range(1, 22))
        return ''.join(f'<path d="{d}" stroke="{c}" stroke-width="{w}" fill="none"/>' for d, c, w in (
            (fine, '#b4dff2', .5), (down, '#bcbdf0', .7), (main, '#7d86e2', .95), (f'M{MARGIN} 0V842', '#f0646b', 1.1)))

    def save(self, path):
        defs = ''.join(f'<path id="{i}" d="{d}"/>' for i, d in self.used.values())
        with open(path, 'w') as f:
            f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 595 842"><defs>{defs}</defs>{self.ruling()}{"".join(self.body)}</svg>\n')


X = MARGIN + 9
left = Page()
left.write('Lundi 5 octobre', X, 0, 25)
left.title('Le théorème de Pythagore', 2, 35)
left.title('1. Vocabulaire', 4, 29, X)
left.write('Un triangle rectangle a un angle droit.', X, 6)
left.write('Le côté en face de l’angle droit', X, 7)
left.write('s’appelle l’hypoténuse.', X, 8)
left.write('C’est toujours le plus grand côté.', X, 9)
# Schéma au crayon et à la règle : triangle ABC rectangle en A (3 et 4 carreaux de base).
ax, ay, cx, by = 205, line(18), 205 + STEP * 8, line(18) - STEP * 6
for p in ((ax, ay, cx, ay), (ax, ay, ax, by), (ax, by, cx, ay)):
    left.rule(*p, PENCIL, 1.6)
left.rule(ax, ay - 13, ax + 13, ay - 13, PENCIL, 1.2)
left.rule(ax + 13, ay - 13, ax + 13, ay, PENCIL, 1.2)
left.write('A', ax - 19, 18, 27, up=-9)
left.write('B', ax - 17, 12, 27, up=2)
left.write('C', cx + 7, 18, 27, up=-7)
left.write('hypoténuse', ax + 74, 13, 25, RED, up=-6, tilt=math.degrees(math.atan2(ay - by, cx - ax)))
left.write('ABC est rectangle en A,', X, 21)
left.write('donc [BC] est l’hypoténuse.', X, 22)
left.save(f'{sys.argv[2]}/cours-1.svg')

right = Page()
right.title('2. Le théorème', 0, 29, X)
right.write('Si un triangle est rectangle, alors le carré', X, 2)
right.write('de l’hypoténuse est égal à la somme', X, 3)
right.write('des carrés des deux autres côtés.', X, 4)
w = right.width('BC² = AB² + AC²', 34)
fx = MARGIN + (585 - MARGIN - w) / 2
right.write('BC² = AB² + AC²', fx, 7, 34)
t, b = line(7) - 32, line(7) + 13
for p in ((fx - 16, t, fx + w + 16, t), (fx + w + 16, t, fx + w + 16, b), (fx + w + 16, b, fx - 16, b), (fx - 16, b, fx - 16, t)):
    right.rule(*p, RED, 1.3)
right.title('3. Exemple', 10, 29, X)
right.write('AB = 3 cm  et  AC = 4 cm', X, 12)
right.write('BC² = 3² + 4²', X, 14)
right.write('BC² = 9 + 16', X, 15)
right.write('BC² = 25', X, 16)
end = right.write('donc BC = 5 cm', X, 18)
right.rule(X + right.width('donc ', 27), line(18) + 5.5, end, line(18) + 5.3)
# Le stylet de EntryScreen.jsx est posé au bout de cette ligne.
print(f'Pointe du stylet : {end + 4:.1f} {line(18):.1f}')
right.save(f'{sys.argv[2]}/cours-2.svg')
