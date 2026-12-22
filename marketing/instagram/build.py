"""Renders every @heyvamo image and the first Reel. Needs Chrome and ffmpeg.

Run: uv run --no-project python marketing/instagram/build.py [name-filter]
"""
import os, pathlib, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor

HERE = pathlib.Path(__file__).resolve().parent
PUB = HERE.parents[1] / 'landing' / 'public'
CHROME = os.environ.get('CHROME') or shutil.which('chrome') or r'C:\Program Files\Google\Chrome\Application\chrome.exe'
TMP = pathlib.Path(tempfile.mkdtemp())
url = lambda p: (PUB / p).as_uri()

CSS = f"""
@font-face{{font-family:S;src:url({url('fonts/InstrumentSerif-Italic.ttf')})}}
@font-face{{font-family:I;font-weight:400;src:url({url('fonts/Inter-Regular.ttf')})}}
@font-face{{font-family:I;font-weight:600;src:url({url('fonts/Inter-SemiBold.ttf')})}}
*{{box-sizing:border-box;margin:0}}
body{{position:relative;overflow:hidden;background:#070d12;color:#fbf4e3;font:400 44px/1.4 I}}
.bg{{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}}
.sh{{position:absolute;inset:0}}
h1{{font:400 150px/.98 S;letter-spacing:-.02em;text-wrap:balance}}
h2{{font:400 116px/1 S;letter-spacing:-.02em;text-wrap:balance}}
p{{text-wrap:pretty;max-width:820px}} b{{font-weight:600}}
.t{{position:absolute;left:120px;right:120px}}
.g{{color:#e0c896}} .s{{font-size:34px;color:#cfc8b8}}
.f{{position:absolute;left:120px;right:120px;bottom:70px;display:flex;justify-content:space-between;font:600 32px I}}
.big{{font:400 170px/1 S;color:#e0c896;letter-spacing:-.02em;white-space:nowrap}}
.row{{display:flex;justify-content:space-between;align-items:baseline;border-top:2px solid #fbf4e333;padding:26px 0}}
"""
DARK = 'linear-gradient(#070d1299,#070d1200 30%,#070d1200 45%,#070d12f2)'
FLAT = '#070d12b8'


def page(w, h, body, photo=None, shade=DARK, pos='50% 50%', clear=False):
    bg = f'<img class=bg src="{url(photo)}" style="object-position:{pos}"><div class=sh style="background:{shade}"></div>' if photo else ''
    extra = 'body{background:transparent}' if clear else ''
    return w, h, f'<!doctype html><meta charset=utf-8><style>{CSS}body{{width:{w}px;height:{h}px}}{extra}</style><body>{bg}{body}'


def deck(name, slides):
    n = len(slides)
    for i, (body, kw) in enumerate(slides, 1):
        foot = f'<div class=f><span>@heyvamo</span><span>{i}/{n}</span></div>'
        yield f'{name}/{i}', page(1080, 1350, body + foot, **kw)


def low(head, text, tag='h2'):
    return f'<div class=t style="bottom:170px"><{tag}>{head}</{tag}><p style="margin-top:32px">{text}</p></div>'


def cost(label, krw, inr, what):
    return (f'<div class=t style="top:300px"><p><b>{label}</b></p><div class=big style="margin:20px 0 6px">₩{krw}</div>'
            f'<p>about ₹{inr} a day, per person</p><p style="margin-top:70px">{what}</p>'
            '<p class=s style="margin-top:70px">Estimate from the VAMO app. Room included, flights not included.</p></div>')


FAROE, JEJU, FJORD = 'photos/faroe-islands.webp', 'photos/jeju-island.webp', 'photos/norwegian-fjords.webp'
LADAKH, AURORA, MOOREA = 'photos/ladakh-himalayas.webp', 'photos/arctic-aurora.webp', 'photos/moorea-island.webp'

intro = [
    (low('Where was this filmed?', 'VAMO is an app we’re building to answer that.', 'h1'), dict(photo=FAROE, pos='46% 50%')),
    (low('You saved it. Now what?', 'No place name. No map. Just other people in the comments asking the same thing.'), dict(photo=FJORD, pos='70% 50%')),
    (low('Copy the reel link', 'Paste it into VAMO. The reel has to be public.'), dict(photo=LADAKH, pos='60% 50%')),
    ('<div class=t style="top:230px"><h2>VAMO looks for clues</h2><div style="margin-top:70px">'
     + ''.join(f'<div class=row><b>{a}</b><span class=s>{b}</span></div>' for a, b in
               [('Caption', 'names and tags'), ('Scenery', 'coast, peaks, streets'), ('Landmarks', 'things you’d recognise'), ('Words on screen', 'signs and titles'), ('Speech', 'what people say')])
     + '</div></div>', dict(photo=AURORA, shade=FLAT)),
    (low('You get the place', 'We tried a reel from here. VAMO said <b>Jeju Island, South Korea</b>.'), dict(photo=JEJU, pos='68% 50%')),
    (low('And a plan for going', 'The best season, how long to stay and roughly what a day costs, where VAMO has the data.'), dict(photo=JEJU, pos='15% 50%')),
    ('<div class=t style="top:400px"><h2>It can get a place wrong</h2><p style="margin-top:40px">VAMO is an early prototype. Check the place before you book anything.</p></div>', dict(photo=AURORA, shade=FLAT)),
    (low('Want to test it?', 'It isn’t out yet. The waitlist is free, and the link is in our bio.'), dict(photo=MOOREA, pos='35% 50%')),
]
costs = [
    (low('What a day in Jeju costs', 'Three budgets, room included.', 'h1'), dict(photo=JEJU, pos='68% 50%')),
    ('<div class=t style="top:380px"><h2>The reel shows the sunrise, not the bill</h2><p style="margin-top:40px">So we ran a Jeju Island reel through VAMO and wrote down what it said.</p></div>', dict(photo=JEJU, shade=FLAT, pos='20% 50%')),
    (cost('Budget', '48,000', '3,430', 'Hostel or guesthouse, street food and local diners, public transit.'), {}),
    (cost('Mid-range', '125,000', '8,950', '3-star hotel or boutique stay, sit-down local restaurants, taxis and transit.'), {}),
    (cost('Comfortable', '268,000', '19,230', '4-star hotel or resort, nicer restaurants, private transport and guided activities.'), {}),
    ('<div class=t style="top:150px"><h2>Jeju Island, per day</h2><div style="margin-top:50px">'
     + ''.join(f'<div class=row><b>{a}</b><span><b class=g>₩{b}</b> &nbsp;<span class=s>₹{c}</span></span></div>' for a, b, c in
               [('Budget', '48,000', '3,430'), ('Mid-range', '125,000', '8,950'), ('Comfortable', '268,000', '19,230')])
     + '<div class=row><b>Best time</b><span>September to November</span></div><div class=row><b>Stay</b><span>3 to 5 days</span></div></div>'
       '<p class=s style="margin-top:30px">VAMO app estimates per person, room included. Based on national price levels, not live prices. Flights, visas and insurance are extra. Exchange rate from 26 October 2026.</p></div>', {}),
    (low('Save this for the trip', 'You’ll want the numbers when you book.'), dict(photo=JEJU, pos='62% 50%')),
]

find = [
    (low('Find where a reel was filmed', 'Five things to try before you ask in the comments.', 'h1'), dict(photo=LADAKH, pos='60% 50%')),
    ('<div class=t style="top:380px"><h2>Most reels leave a clue</h2><p style="margin-top:40px">It’s in the caption, on a sign, or in the shape of the hills. Try these in order.</p></div>', dict(photo=LADAKH, shade=FLAT, pos='20% 50%')),
    (low('1. Read the whole caption', 'Tap “more”. Check the hashtags and the place tag above the video too.'), dict(photo=MOOREA, pos='35% 50%')),
    (low('2. Search the comments', 'Someone has usually asked. Look for a reply from the creator.'), dict(photo=FJORD, pos='30% 50%')),
    (low('3. Pause on the signs', 'Shop names, number plates and road signs narrow it down fast. Look up the language too.'), dict(photo=JEJU, pos='15% 50%')),
    (low('4. Screenshot and image search', 'Pick a frame with a landmark or a clear skyline. Skip the ones with faces.'), dict(photo=FAROE, pos='46% 50%')),
    (low('5. Check it on a map', 'Open the satellite view. Do the coast, roads and hills match?'), dict(photo=FJORD, pos='70% 50%')),
    ('<div class=t style="top:170px"><h2>Where was it filmed?</h2><div style="margin-top:60px">'
     + ''.join(f'<div class=row><span><b class=g>{i}</b> &nbsp;{a}</span></div>' for i, a in enumerate(
         ['Caption, hashtags, place tag', 'Comments', 'Signs and language', 'Image search on a screenshot', 'Satellite view to confirm'], 1))
     + '</div><p style="margin-top:50px">Save this for the next one.</p></div>', dict(photo=AURORA, shade=FLAT)),
]


def story(head, text, photo, pos='50% 50%'):
    return page(1080, 1920, f'<div class=t style="top:300px"><h1 style="font-size:138px">{head}</h1><p style="margin-top:44px;font-size:50px">{text}</p></div>',
                photo=photo, pos=pos, shade='linear-gradient(#070d12e6,#070d1299 45%,#070d1233 70%,#070d1299)')


ICONS = {
    'how-it-works': '<path d="M9.5 14.5l5-5M8 11l-2.2 2.2a3.5 3.5 0 0 0 5 5L13 16M11 8l2.2-2.2a3.5 3.5 0 0 1 5 5L16 13"/>',
    'waitlist': '<rect x="4" y="6.5" width="16" height="11.5" rx="2"/><path d="M4.5 8l7.5 5.5L19.500 8"/>',
    'questions': '<path d="M9 9.200a3 3 0 1 1 4.300 2.700c-.9.5-1.300 1-1.300 2.100M12 17.300v.1"/><circle cx="12" cy="12" r="8.500"/>',
}
# Only screens without someone else's pictures: clip 1 starts after another creator's reel has left
# the screen, and the result is redrawn below because the photo in the app's result screen has no known owner.
REEL = [  # name, headline, line under it, clip start, clip length, time on screen
    ('1', 'Find where a reel was filmed', 'Paste the link into VAMO.', 3.55, 1.4, 2.4),
    ('2', 'It looks for clues', 'Caption, scenery, signs, speech.', 9.2, 3.0, 3.0),
]
RESULT = [('t3', 3.2), ('t4', 3.4), ('tend', 2.5)]  # still scenes, seconds
WIN = (110, 560, 860, 1040)


def reel_text(head, text):
    x, y, w, h = WIN
    hole = f'<div style="position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{h}px;border-radius:48px;box-shadow:0 0 0 2000px #070d12;border:2px solid #fbf4e333"></div>'
    return page(1080, 1920, hole + f'<div class=t style="top:250px;right:90px"><h2 style="font-size:104px">{head}</h2><p style="margin-top:22px;font-size:42px;max-width:none">{text}</p></div>', clear=True)


GUESS = '5-guess-the-place'
top = lambda head, text, y=250: f'<div class=t style="top:{y}px"><h1 style="font-size:138px">{head}</h1><p style="margin-top:26px;font-size:46px">{text}</p></div>'
SHADE = 'linear-gradient(#070d12d9,#070d1266 45%,#070d1200 65%,#070d1266)'
PAGES = dict([
    (f'{GUESS}/tphoto', page(1080, 1920, '', photo=FJORD, pos='78% 50%', shade=SHADE)),
    (f'{GUESS}/thook', page(1080, 1920, top('Where is this?', 'You have 10 seconds.'), clear=True)),
    (f'{GUESS}/tclue', page(1080, 1920, '<div class=t style="top:1180px;background:#070d12e6;border-radius:32px;padding:36px 44px;right:250px"><p style="font-size:46px"><b class=g>Clue:</b> the falls are called the Seven Sisters.</p></div>', clear=True)),
    (f'{GUESS}/tanswer', page(1080, 1920, top('Geirangerfjord,<br>Norway', 'Did you get it before the clue?'), clear=True)),
    (f'{GUESS}/cover', page(1080, 1920, top('Where is this?', '10 seconds. One photo.', 560), photo=FJORD, pos='78% 50%', shade=FLAT[:-2] + '80')),
    *deck('4-find-a-reel-location', find),
    *deck('1-what-vamo-is', intro), *deck('3-jeju-costs', costs),
    ('2-how-it-works/cover', page(1080, 1920, '<div class=t style="top:620px"><h1>How to find a reel’s location</h1><p style="margin-top:36px">With an app we’re building.</p></div>', photo=LADAKH, shade='linear-gradient(#070d1266,#070d12a6 40%,#070d1266)')),
    ('2-how-it-works/tend', page(1080, 1920, '<div class=t style="top:640px"><h1>Drop a reel. Find the place.</h1><p style="margin-top:40px">Not out yet. The waitlist is in our bio.</p><p class=g style="margin-top:60px"><b>@heyvamo</b></p></div>', photo=FAROE, pos='62% 50%', shade=FLAT)),
    ('2-how-it-works/t3', page(1080, 1920, '<div class=t style="top:250px"><p class=g><b>VAMO’s answer</b></p><h1 style="margin-top:20px">Jeju Island, South Korea</h1><p style="margin-top:36px">The caption named it, so this was an easy one.</p></div>', photo=JEJU, pos='68% 50%', shade='linear-gradient(#070d12e6,#070d1299 40%,#070d1233)')),
    ('2-how-it-works/t4', page(1080, 1920, '<div class=t style="top:250px;right:90px"><h2>And a plan for going</h2><div style="margin-top:70px">'
        + ''.join(f'<div class=row><b>{a}</b><span>{b}</span></div>' for a, b in [('Go in', 'September to November'), ('Stay', '3 to 5 days'), ('A day, budget', '₩48,000'), ('A day, mid-range', '₩125,000'), ('A day, comfortable', '₩268,000')])
        + '</div><p class=s style="margin-top:36px">Estimates per person, room included, flights not included.</p></div>', photo=JEJU, pos='68% 50%', shade=FLAT)),
    *((f'2-how-it-works/t{n}', reel_text(a, b)) for n, a, b, *_ in REEL),
    ('stories/how-it-works-1', story('Copy a reel link', 'Any travel reel from a public account.', LADAKH, '60% 50%')),
    ('stories/how-it-works-2', story('Paste it into VAMO', 'It checks the caption, scenery, landmarks, on-screen words and speech.', FJORD, '70% 50%')),
    ('stories/how-it-works-3', story('Get the place', 'On a map, with the best season to go.', FAROE, '62% 50%')),
    ('stories/waitlist-1', story('Test VAMO first', 'It isn’t out yet. We’ll let testers in a few at a time. Joining the waitlist is free.', MOOREA, '35% 50%')),
    ('stories/questions-1', story('Is it out yet?', 'No. It’s an early prototype, and there’s a waitlist.', AURORA)),
    ('stories/questions-2', story('Can it be wrong?', 'Yes. A reel with few clues can come back wrong or with no match. Check before you book.', JEJU, '68% 50%')),
    ('stories/questions-3', story('Does it work on private reels?', 'No. Only public ones.', FJORD, '30% 50%')),
    *((f'highlight-covers/{k}', page(1080, 1920, f'<svg viewBox="0 0 24 24" style="position:absolute;left:340px;top:760px;width:400px;height:400px" fill=none stroke="#e0c896" stroke-width=1.100 stroke-linecap=round stroke-linejoin=round>{v}</svg>')) for k, v in ICONS.items()),
])


def shoot(item):
    name, (w, h, doc) = item
    key = name.replace('/', '_')
    src, png, out = TMP / f'{key}.html', TMP / f'{key}.png', HERE / f'{name}.jpg'
    src.write_text(doc, encoding='utf-8')
    subprocess.run([CHROME, '--headless=new', '--hide-scrollbars', '--allow-file-access-from-files', '--default-background-color=00000000',
                    f'--user-data-dir={TMP / ("p_" + key)}', '--virtual-time-budget=3000', f'--window-size={w},{h}',
                    f'--screenshot={png}', src.as_uri()], check=True, capture_output=True, timeout=60)
    if '/t' not in name:  # Reel layers stay in the temp folder
        out.parent.mkdir(exist_ok=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', png, '-q:v', '2', out], check=True)


def reel():
    x, y, w, h = WIN
    sh = round(w * 1216 / 576 / 2) * 2
    cmd, chain = ['ffmpeg', '-v', 'error', '-y'], ''
    for i, (n, _, _, start, length, shown) in enumerate(REEL):
        cmd += ['-ss', str(start), '-t', str(length), '-i', PUB / 'videos/vamo-app-preview.mp4', '-loop', '1', '-t', str(shown), '-i', TMP / f'2-how-it-works_t{n}.png']
        chain += (f'[{2*i}:v]fps=30,tpad=stop_mode=clone:stop_duration={shown},scale={w}:{sh}:flags=lanczos,crop={w}:{h}:0:0,pad=1080:1920:{x}:{y}:0x070d12[v{i}];'
                  f'[v{i}][{2*i+1}:v]overlay=shortest=1,setsar=1,format=yuv420p[s{i}];')
    k = len(REEL)
    for i, (n, shown) in enumerate(RESULT):
        cmd += ['-loop', '1', '-t', str(shown), '-r', '30', '-i', TMP / f'2-how-it-works_{n}.png']
        chain += f'[{2*k+i}:v]fps=30,setsar=1,format=yuv420p[s{k+i}];'
    n = k + len(RESULT)
    cmd += ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo']
    chain += ''.join(f'[s{i}]' for i in range(n)) + f'concat=n={n}:v=1[o]'
    subprocess.run([*cmd, '-filter_complex', chain, '-map', '[o]', '-map', f'{k+n}:a', '-shortest', '-c:v', 'libx264', '-crf', '18', '-preset', 'fast',
                    '-c:a', 'aac', '-movflags', '+faststart', HERE / '2-how-it-works/reel.mp4'], check=True)


def guess():
    t = lambda n: TMP / f'{GUESS}_t{n}.png'
    cmd = ['ffmpeg', '-v', 'error', '-y', '-i', t('photo')]
    for n in ('hook', 'clue', 'answer'):
        cmd += ['-i', t(n)]
    chain = ("[0]scale=2160:-1,zoompan=z='1+0.08*on/420':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=420:s=1080x1920:fps=30[z];"
             "[z][1]overlay=enable='lt(t,10)'[a];[a]drawtext=fontfile=InstrumentSerif-Italic.ttf:text='%{eif\\:10-floor(t)\\:d}':x=120:y=520:fontsize=300:fontcolor=0xe0c896:enable='lt(t,10)'[b];"
             "[b][2]overlay=enable='between(t,5,9.99)'[c];[c][3]overlay=enable='gte(t,10)',setsar=1,format=yuv420p[o]")
    subprocess.run([*cmd, '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-filter_complex', chain, '-map', '[o]', '-map', '4:a', '-t', '14', '-c:v', 'libx264',
                    '-crf', '19', '-preset', 'fast', '-c:a', 'aac', '-movflags', '+faststart', HERE / GUESS / 'reel.mp4'], check=True, cwd=PUB / 'fonts')


if __name__ == '__main__':
    want = sys.argv[1] if len(sys.argv) > 1 else ''
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(shoot, [i for i in PAGES.items() if want in i[0]]))
    if want in '2-how-it-works':
        reel()
    if want in GUESS:
        guess()
    shutil.rmtree(TMP, ignore_errors=True)
