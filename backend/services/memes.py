"""Meme templates with slot meanings, LLM-output parsing and memegen.link URLs.

The LLM picks a template by its format and fills its slots; the server builds the image
URL so the website and the app render the same thing. Desi stills (Hera Pheri, TMKOC,
Bollywood) are Imgflip-hosted screenshots drawn through memegen's custom-background
endpoint. They are copyrighted film/TV frames: set DESI_MEMES=0 to turn them off.
"""
import json
import os
import random
import re
import unicodedata
from urllib.parse import quote

DESI_ON = os.getenv('DESI_MEMES', '1') != '0'

# id -> (memegen slug or background URL, slot descriptions, when to use)
# A desi still whose frame already carries its punchline takes one slot: the setup, drawn on top.
MEMEGEN = {
    'drake':     ('drake', ['what you reject', 'what you prefer instead'], 'choosing the dumb/expensive option over the sensible one'),
    'db':        ('db', ['the temptation (girl in red)', 'you (boyfriend)', 'what you should care about (girlfriend)'], 'getting distracted from savings by a shiny spend'),
    'gb':        ('gb', ['normal idea', 'smarter-sounding idea', 'galaxy-brain idea', 'most absurd "enlightened" idea'], 'escalating money logic that gets dumber while sounding smarter'),
    'ds':        ('ds', ['button 1', 'button 2', 'who is sweating'], 'impossible choice between two spends'),
    'fine':      ('fine', ['the disaster', 'calm denial'], 'everything is on fire financially, pretending it is fine'),
    'stonks':    ('stonks', ['a bad money move', 'smug label for it'], 'confidently dumb investing or "saving" logic'),
    'panik':     ('panik-kalm-panik', ['panic trigger', 'calming thought', 'worse realisation'], 'relief that turns out to be worse'),
    'woman-cat': ('woman-cat', ['the accuser (you/your mom/CA)', 'the guilty party\'s smug excuse'], 'blame vs excuse'),
    'astronaut': ('astronaut', ['', 'realisation question', '', '"always has been" answer'], 'realising something was always true; fill slots 2 and 4, leave 1 and 3 empty strings'),
    'pigeon':    ('pigeon', ['the person', 'the thing', '"is this X?" question'], 'mislabelling something obvious'),
    'home':      ('home', ['what you want', 'mom: "we have X at home"', 'the sad X at home'], 'craving vs reality'),
    'pooh':      ('pooh', ['the basic version', 'the fancy version (same thing)'], 'paying more for the classy-sounding version'),
    'harold':    ('harold', ['painful fact', 'forced smile response'], 'smiling through financial pain'),
    'success':   ('success', ['small win', 'over-celebration'], 'a genuine (or tiny) win'),
    'leo':       ('leo', ['the achievement', 'strutting caption'], 'showing off a good month'),
    'rollsafe':  ('rollsafe', ['the problem', 'genius-but-wrong fix'], 'fake-smart hacks'),
    'fry':       ('fry', ['not sure if X', 'or just Y'], 'suspicious ambiguity'),
    'money':     ('money', ['the shiny thing', 'shut up and take my money'], 'impulse buying'),
    'gru':       ('gru', ['plan step 1', 'plan step 2', 'the bad outcome', 'same bad outcome (realisation)'], 'a plan that backfires'),
    'khaby':     ('khaby-lame', ['the overcomplicated thing', 'the obvious simple fix'], 'stating the obvious solution'),
}

_IMGFLIP = 'https://i.imgflip.com/'
DESI = {
    'maal-kidhar':  ('39mo5g.jpg', ['the money/thing that has vanished (frame says "maal kidhar hai?")'], 'money disappeared, where did it go'),
    'dhak-dhak':    ('3471uq.png', ['the scary money situation (frame says "mereko toh aisa dhak-dhak horela hai")'], 'anxiety about a bill or balance'),
    'game-bajana':  ('334bel.jpg', ['who/what is getting dealt with (frame says "tera toh game bajana padega")'], 'threatening a merchant, habit or budget'),
    'itni-khushi':  ('42fhq0.jpg', ['the happy event (frame says "itni khushi mujhe aaj tak nahi hui")'], 'over-the-top joy at a small win'),
    'kya-gunda':    ('2v9onc.png', ['what you did', 'mocking Babu Rao style line, e.g. "kya gunda banega re tu"'], 'mocking a weak attempt'),
    'jethalal':     ('2f7t2j.jpg', ['the provocation', 'Jethalal\'s outraged reply'], 'outrage at a price or expense'),
    'jetha-think':  ('57ergj.png', ['the tempting idea', 'the sneaky justification'], 'scheming an excuse to spend'),
    'babu-rao':     ('1pv4h4.jpg', ['the bad news', 'Babu Rao\'s despairing reaction'], 'despair, staring at the sky'),
    'ghar-jaana':   ('5wggng.png', ['the situation', 'crying reaction, e.g. "mujhe ghar jaana hai"'], 'wanting to escape the month'),
}

CATALOG = {**{k: (f'memegen:{s}', slots, use) for k, (s, slots, use) in MEMEGEN.items()},
           **({k: (_IMGFLIP + f, slots, use) for k, (f, slots, use) in DESI.items()} if DESI_ON else {})}


def catalog_text(k: int = 12) -> str:
    """A random k templates for the prompt (at least 4 desi stills when on), one line each.

    A fresh subset per call stops the model defaulting to Drake every time and keeps the prompt small.
    """
    desi = [t for t in CATALOG if t in DESI]
    picks = random.sample(desi, min(4, len(desi)))
    picks += random.sample([t for t in CATALOG if t not in picks], k - len(picks))
    random.shuffle(picks)
    return '\n'.join(
        f'- {t} ({len(slots)} line{"s" * (len(slots) > 1)}: {"; ".join(s or "(empty)" for s in slots)}) - {use}'
        for t in picks for (_, slots, use) in [CATALOG[t]])


def _ascii(text: str) -> str:
    """The memegen font draws boxes for fancy dashes and spaces; reduce lines to plain ASCII."""
    t = str(text).replace('₹', 'Rs ').strip().strip('"“”')
    t = re.sub(r'[\u2010-\u2015\u2212]', '-', t)
    t = unicodedata.normalize('NFKD', t).encode('ascii', 'ignore').decode()
    return re.sub(r'\s+', ' ', t).strip()[:90]


def _enc(text: str) -> str:
    """memegen path encoding (https://memegen.link/#special-characters). Its font has no ₹, so write Rs."""
    t = (text or '').replace('₹', 'Rs ').strip()[:90]
    if not t:
        return '_'
    for a, b in (('_', '__'), ('-', '--'), (' ', '_'), ('?', '~q'), ('%', '~p'), ('#', '~h'), ('/', '~s'), ('"', "''")):
        t = t.replace(a, b)
    return quote(t, safe="_-~'")


def build_url(template: str, lines: list[str]) -> str:
    src, slots, _ = CATALOG[template]
    path = '/'.join(_enc(l) for l in lines)
    if src.startswith('memegen:'):
        return f'https://api.memegen.link/images/{src[8:]}/{path}.png?width=760'
    if len(slots) == 1:
        path += '/_'  # top line only; the still's own caption is the punchline
    return f'https://api.memegen.link/images/custom/{path}.png?background={src}&width=760'


def parse(content: str):
    """LLM text -> (template, lines) or None. Tolerates code fences and prose around the JSON."""
    m = re.search(r'\{.*\}', content or '', re.S)
    if not m:
        return None
    try:
        obj = json.loads(m.group(0))
    except ValueError:
        return None
    t = str(obj.get('template', '')).strip().lower()
    raw = obj.get('lines')
    if t not in CATALOG or not isinstance(raw, list):
        return None
    n = len(CATALOG[t][1])
    lines = [_ascii(x) for x in raw[:n]]
    lines += [''] * (n - len(lines))
    if sum(1 for l in lines if l) < min(n, 2 if n > 1 else 1):
        return None
    return t, lines


if __name__ == '__main__':
    assert parse('```json\n{"template":"drake","lines":["Ghar ka khana","Swiggy Rs 4k"]}\n```') == ('drake', ['Ghar ka khana', 'Swiggy Rs 4k'])
    assert parse('{"template":"nope","lines":["a","b"]}') is None
    assert parse('{"template":"drake","lines":["only one"]}') is None
    assert parse('{"template":"gb","lines":["a","b","c"]}') == ('gb', ['a', 'b', 'c', ''])
    assert build_url('drake', ['50% off?', 'Swiggy ₹4k']) == \
        'https://api.memegen.link/images/drake/50~p_off~q/Swiggy_Rs_4k.png?width=760'
    if DESI_ON:
        assert build_url('maal-kidhar', ['Salary']).endswith('/custom/Salary/_.png?background=https://i.imgflip.com/39mo5g.jpg&width=760')
    assert parse('{"template":"drake","lines":["Ghar ka dal\u2011chawal","Rs\u202f5.4k"]}') == ('drake', ['Ghar ka dal-chawal', 'Rs 5.4k'])
    assert len(catalog_text().splitlines()) == 12
    print('ok')
