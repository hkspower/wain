#!/usr/bin/env python3
"""Build the النوخذة film: the page, the narration script, and the subtitles.

    python3 design/film/build_film.py

Writes, next to this file:
    film.html          the film itself — one deterministic timeline
    narration-ar.txt   the Arabic narration, per scene, for the voice
    narration.srt      the same lines with their timecodes
    narration-plain.txt  just the words, for a TTS engine to read
    narration.json     scene timings, for the renderer and the voice script

Then `render.py` turns the page into an MP4.

The timeline lives here, once. The page, the subtitles and the narration are
all generated from it, so a scene cannot be four seconds long in the film and
five in the subtitle file — the failure that makes a voice track drift away
from the picture halfway through and cannot be fixed by nudging one end.

Every word of narration states something already true on the site: النوخذة is
free, it runs offline, the records stay on the device, the XBRL file is filed
through the Ministry of Commerce portal. No invented customers, no invented
numbers, no claim the product cannot make.
"""

import inspect
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from ads import ARABIC, LATIN, token  # the colours and the letters each font file holds, off the company page
from icons import symbol

# ── what the site is made of ──────────────────────────────────────────────
SITE = "../../almuhallab"          # relative: the committed page opens from any checkout
WANT = ["prompt", "chart", "delivery", "report", "lock", "globe", "whatsapp",
        "instagram", "mail", "shield", "bolt"]


def sprite():
    return "\n  ".join(symbol(n) for n in WANT)


def fonts():
    return "\n  ".join(
        f'@font-face {{ font-family: "Alexandria"; font-weight: 400 800; font-display: block; '
        f'src: url("{SITE}/fonts/alexandria-{part}.woff2") format("woff2"); unicode-range: {letters}; }}'
        for part, letters in (("arabic", ARABIC), ("latin", LATIN)))


def tokens():
    return " ".join(f"--{n}: {token(n)};" for n in
                    ("bg", "grey", "black", "amber", "text", "muted", "rule", "border"))


# ── helpers ───────────────────────────────────────────────────────────────

def a(name, start, dur, ease="cubic-bezier(.2,.7,.3,1)", extra=""):
    """One single-shot animation on the film's absolute clock."""
    return f"animation: {name} {dur}s {ease} {start}s both;{extra}"


def ic(name):
    return f'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-{name}"/></svg>'


def disc(name):
    return f'<span class="disc">{ic(name)}</span>'


def kicker(icon, text, start):
    return f'<div class="kicker" style="{a("fade", start, 0.6, "ease")}">{disc(icon)}{text}</div>'


def paper(icon, name, x, dx, dy, rot, start):
    return (f'<div class="paper" style="left:{x}px;'
            f'--dx:{dx}px;--dy:{dy}px;--rot:{rot}deg;'
            f'{a("scatter", start, 1.8, "ease-in-out")}">'
            f'<b>{disc(icon)}{name}</b><i></i><i></i><i></i></div>')


def card(icon, title, body, start):
    return (f'<div class="card" style="{a("rise", start, 0.8)}">{disc(icon)}'
            f'<div><b>{title}</b><p>{body}</p></div></div>')


def row(label, amount, start, state=""):
    state = f"<small>{state}</small>" if state else ""
    return (f'<div class="row" style="{a("slidein", start, 0.55)}">'
            f'<span>{label}</span>{state}'
            f'<span class="amt ltr">{amount}</span></div>')


def total_row(label, amount, start):
    return (f'<div class="sum" style="{a("rise", start, 0.7)}">'
            f'<span>{label}</span><span class="amt ltr">{amount}</span></div>')


def fact(big, small, start):
    # No mixed number-and-currency here. "0 د.ك" is a Latin digit inside an
    # Arabic run, and bidi reordering puts the digit on the wrong side of the
    # currency — the same defect that once printed a phone number backwards on
    # the social tab. A word says it without needing a rule to survive.
    return (f'<div class="fact"><div style="{a("rise", start, 0.6)}">'
            f'<b>{big}</b><span>{small}</span></div></div>')


def chan(icon, text, start, first=False):
    return (f'<div class="chan{" first" if first else ""}" style="{a("rise", start, 0.6)}">'
            f'{ic(icon)}<span class="ltr">{text}</span></div>')


# ── the film ──────────────────────────────────────────────────────────────
# (id, seconds, narration lines, body-builder). Narration lines are what the
# voice says AND what the caption band shows, so they cannot disagree.

# the two black screens: the first goes down into the caption band, the last comes up out of it
DARK = {"title": lambda t, dur: a("lower", t + dur - 0.7, 1.0, "cubic-bezier(.6,0,.2,1)"),
        "close": lambda t, dur: a("lift", t - 0.2, 0.9, "cubic-bezier(.6,0,.2,1)")}


def scenes():
    S = []

    # 1 ─ the title card
    def title(t):
        return f"""
        <div class="word"><span style="{a('fade', t+0.3, 0.5, 'ease')}">{ic('prompt')}</span>
          <span style="{a('rise', t+0.7, 0.9)}">النوخذة</span>
          <span style="{a('fade', t+1.4, 0.2, 'linear')}"><i style="display:block;{a('blink', t+1.6, 2.4, 'step-end')}"></i></span></div>
        <div class="sub" style="{a('fade', t+2.0, 0.9, 'ease')}">
          منصّة تُنجز مهمّات رجال الأعمال، من <b>المهلب كود</b></div>"""
    S.append(("title", 8.0, [
        (0.6, 6.8, "النوخذة منصّة تُنجز مهمّات رجال الأعمال."),
        (7.0, 12.0, "المهمّة التي تأخذ أسبوعاً، تأخذ هنا ضغطة زر."),
    ], title))

    # 2 ─ what it replaces
    def problem(t):
        # they part, but stay inside the frame: a sheet that leaves the
        # picture reads as a rendering fault, not as disorder
        papers = "".join([
            paper("chart", "المحفظة", 1000, 150, -30, 7, t + 2.0),
            paper("delivery", "الطلبات", 600, 0, 70, -5, t + 2.2),
            paper("report", "الميزانية", 200, -150, -40, -9, t + 2.4),
        ])
        return f"""
        <h2 style="{a('rise', t+0.4, 0.8)}">قبل النوخذة</h2>
        <p class="lede" style="{a('fade', t+0.9, 0.8, 'ease')}">
          كل شيء صحيح على حدة، ولا شيء متّفق مع غيره.</p>
        <div class="papers" style="{a('fade', t+1.2, 0.8, 'ease')}">{papers}</div>"""
    S.append(("problem", 11.0, [
        (0.6, 5.4, "محفظتك في ملف، وطلباتك في دفتر، وميزانيتك في جدول ثالث."),
        (5.6, 10.6, "ثلاثة مصادر للحقيقة، ولا يعرف أحدها الآخر."),
    ], problem))

    # 6 ─ the annual filing
    def xbrl(t):
        rows = "".join([
            row("الإيرادات", "249.750", t + 1.4),
            row("الاستثمارات بالقيمة السوقيّة", "4,205.750", t + 1.8),
        ])
        return f"""
        {kicker('report', 'المهمّة الأولى', t+0.3)}
        <h2 style="{a('rise', t+0.6, 0.8)}">الميزانية السنوية · ملف XBRL</h2>
        <div class="rows"><div class="list" style="{a('fade', t+1.2, 0.5, 'ease')}">{rows}</div>
          {total_row('مجموع الموجودات', '4,455.500', t+2.6)}</div>
        <div class="cards">
          {card('report', 'يُحسب ولا يُكتب', 'كل مجموع مبني من سطوره', t+4.2)}
          {card('shield', 'تدقيق قبل الإيداع', 'ما يمنع الإيداع، وما ينبّه فقط', t+4.5)}
          {card('globe', 'الإيداع في البوّابة', 'عبر بوّابة وزارة التجارة', t+4.8)}
        </div>"""
    S.append(("xbrl", 12.0, [
        (0.5, 5.6, "الميزانية السنوية: تُدخل أرقامك مرّة، وتُحسب الإجماليات من سطورها."),
        (5.8, 11.6, "ويُبنى ملف XBRL جاهزاً لبوابة وزارة التجارة، بتدقيق يسبق الإيداع."),
    ], xbrl))

    # 3 ─ صافي
    def safi(t):
        heights = [104, 146, 84, 182, 216, 162, 238]
        bars = "".join(
            f'<b style="height:{h}px;{a("grow", t+1.4+i*0.12, 0.7)}"></b>'
            for i, h in enumerate(heights))
        rows = "".join([
            row("زين", "1,240.500", t + 2.6),
            row("بيت التمويل", "860.250", t + 2.9),
            row("الوطني", "2,105.000", t + 3.2),
        ])
        return f"""
        {kicker('chart', 'المهمّة الثانية', t+0.3)}
        <h2 style="{a('rise', t+0.6, 0.8)}">صافي — محفظتك</h2>
        <div class="pair">
          <div class="list" style="{a('fade', t+2.4, 0.5, 'ease')}">{rows}</div>
          <div class="sum" style="{a('rise', t+1.0, 0.8)}">القيمة السوقيّة
            <span class="amt"><span class="ltr" style="display:inline-block;{a('rise', t+3.7, 0.6)}">4,205.750</span></span>
            <div class="bars">{bars}</div></div>
        </div>"""
    S.append(("safi", 11.0, [
        (0.5, 5.6, "وصافي يحفظ محفظتك: كل صفقة، وسعر السوق، والربح والخسارة."),
        (5.8, 10.6, "بالدينار الكويتي، وبأرقام تُحسب ولا تُكتب."),
    ], safi))

    # 4 ─ التوصيل
    def delivery(t):
        rows = "".join([
            row("طلب رقم 1042", "78.500", t + 1.6, "سُلِّم"),
            row("طلب رقم 1043", "126.000", t + 2.0, "في الطريق"),
            row("طلب رقم 1044", "45.250", t + 2.4, "جاهز"),
        ])
        # 78.500 + 126.000 + 45.250 = 249.750 — that is every order on the
        # screen, not only the delivered one. The label has to say so:
        # "إجمالي المُسلَّم" beside a sum that includes an order still on
        # its way is a wrong figure with a correct-looking total rule.
        return f"""
        {kicker('delivery', 'المهمّة الثالثة', t+0.3)}
        <h2 style="{a('rise', t+0.6, 0.8)}">التوصيل — طلباتك</h2>
        <div class="rows"><div class="list" style="{a('fade', t+1.4, 0.5, 'ease')}">{rows}</div>
          {total_row('إجمالي الطلبات', '249.750', t+3.1)}</div>"""
    S.append(("delivery", 11.0, [
        (0.5, 5.4, "والتوصيل يتابع طلباتك من الطلب إلى التسليم."),
        (5.6, 10.6, "والإجمالي يُجمع من سطوره، فلا يختلف عليه اثنان."),
    ], delivery))

    # 5 ─ one data core
    def core(t, dur=10.0):
        wires = "".join(
            f'<path d="{d}" style="--len:420;{a("draw", t+2.0+i*.3, 1.2, "ease-in-out")}"/>'
            f'<circle r="13" style="offset-path:path(\'{d}\');{a("travel", t+4.2+i*.5, 1.8, "ease-in-out")}"/>'
            for i, d in enumerate(("M278 100H200C150 100 150 220 100 220H2",
                                   "M278 340H200C150 340 150 220 100 220H2")))
        return f"""
        <h2 style="{a('rise', t+0.4, 0.8)}">نواة بيانات واحدة</h2>
        <div class="cam" style="{a('camera', t+0.6, dur-1.4, 'cubic-bezier(.4,0,.2,1)')}">
          <div class="from">
            {card('chart', 'صافي', 'المحفظة والقيمة السوقيّة', t+1.0)}
            {card('delivery', 'التوصيل', 'الطلبات والمُسلَّم منها', t+1.3)}
          </div>
          <svg class="wires" width="280" height="440" viewBox="0 0 280 440" aria-hidden="true">{wires}</svg>
          <div class="core" style="{a('pop', t+3.0, 0.9)}">نواة<br>بيانات<br>واحدة</div>
        </div>"""
    S.append(("core", 10.0, [
        (0.5, 5.0, "والوحدات كلّها تكتب في نواة بيانات واحدة."),
        (5.2, 9.6, "لا نسخة ثانية، ولا رقم يُنقل باليد من جدول إلى جدول."),
    ], core))
    # 7 ─ the three facts that matter, each one checkable
    def facts(t):
        return f"""
        <h2 style="{a('rise', t+0.4, 0.8)}">وثلاثة أشياء لا تتغيّر</h2>
        <div class="facts" style="{a('fade', t+0.9, 0.6, 'ease')}">
          {fact('مجاني', 'كل الوحدات مفتوحة، بلا رسوم', t+1.2)}
          {fact('بلا إنترنت', 'يعمل بعد أوّل تشغيل', t+1.5)}
          {fact('في جهازك', 'السجلّات لا تغادره', t+1.8)}
        </div>
        <div class="cards">
          {card('lock', 'لا حساب على خادم', 'الدخول محلي بالكامل', t+3.4)}
          {card('bolt', 'بلا اعتماديات', 'صفحات ثابتة، بلا مكتبات', t+3.7)}
        </div>"""
    S.append(("facts", 9.0, [
        (0.5, 4.4, "والنوخذة مجاني بالكامل، وكل وحداته مفتوحة."),
        (4.6, 8.6, "يعمل بلا إنترنت، وسجلاتك لا تغادر جهازك."),
    ], facts))

    # 8 ─ the close: the company, then how to reach it
    def close(t):
        return f"""
        <img class="logo" src="{SITE}/almuhallab-code.svg" alt="المهلب كود" style="{a('fade', t+0.5, 0.5, 'ease')}">
        <div class="sub" style="margin-top:56px;{a('fade', t+1.4, 0.7, 'ease')}">شركة برمجة وأنظمة</div>
        <div class="chans">
          {chan('whatsapp', '+965 6589 4110', t+2.2, first=True)}
          {chan('instagram', '@almuhallab.code', t+2.5)}
          {chan('mail', 'hello@almuhallab-code.com', t+2.8)}
        </div>"""
    S.append(("close", 9.0, [
        (0.6, 4.6, "النوخذة من المهلب كود، شركة برمجة وأنظمة."),
        (4.8, 8.6, "كلّمنا على واتساب، ونبدأ من حيث أنت."),
    ], close))

    return S


# ── the voice sets the clock, when there is a voice ───────────────────────
# The captions are burned into the picture, so a narration line that runs
# longer than its caption does not simply overlap — it is speaking one
# sentence while the screen shows the next. Six of the fifteen lines came
# back longer than the slots I had written for them by ear.
#
# So the picture is re-timed to the recording rather than the recording
# squeezed into the picture: each line gets exactly as long as it takes to
# say, plus a beat. Timings, subtitles and the audio assembly all still come
# from this one place, so they cannot drift apart.
# THE PAUSES ARE NOT ALL THE SAME LENGTH, and that is the point. The first
# version of this gave every line a flat 0.35s tail and every gap a flat
# 0.45s, which is arithmetically tidy and sounds like a machine: laid out,
# every line had exactly +0.35 of slack and every gap was 0.45 or 1.60 to
# the hundredth. Nothing breathed.
#
# What varies here is not punctuation — every one of the sixteen lines ends
# in a full stop, so a rule keyed on the terminal mark would discriminate
# nothing and be dead code that still looked like thought. What varies is
# LENGTH and POSITION, so those are what the pauses are built from:
#
#   · a long sentence needs longer to land than a short one, both after it
#     ends (tail) and before the next begins (gap);
#   · the opening scene has to be SEEN — the mark and the name — before
#     anyone speaks over it, so it gets a longer lead-in than the rest;
#   · the closing line is a call to action, and cutting to black one second
#     after "كلّمنا على واتساب" throws it away.
LEAD_IN = 0.6       # a beat after a scene appears, before anyone speaks
OPEN_LEAD = 1.1     # …but the title has to be read first
SCENE_TAIL = 1.0    # after the last line, before the scene changes
CLOSE_TAIL = 1.9    # …but the closing ask is left to sit


def tail_for(dur):
    """Room after a line, scaled to how much it carried."""
    return min(0.70, max(0.32, 0.20 + 0.06 * dur))


def gap_for(prev_dur):
    """Separation before a line, scaled to the weight of the one before it."""
    return min(0.65, max(0.40, 0.30 + 0.05 * prev_dur))


def voiced_timings(scene_lines, voiced, index, first=False, last=False):
    """Lay a scene's lines out end to end at their measured spoken length.

    Returns None if any line of this scene has no recording yet, so the scene
    keeps its authored timing instead of the build dying. A script that has
    grown a line since the last recording session is a normal state to be in —
    it should show you which line is missing, not a KeyError on its number."""
    if any(str(index + i + 1) not in voiced for i in range(len(scene_lines))):
        return None
    out, cursor, prev = [], (OPEN_LEAD if first else LEAD_IN), None
    for i, (_, _, text) in enumerate(scene_lines):
        # time the picture to the speech, not to the file
        dur = voiced[str(index + i + 1)]["speech"]
        if i:
            cursor += gap_for(prev)
        # the caption must outlast its own speech — never the other way, or
        # the line is still being spoken over the next card
        out.append((round(cursor, 2), round(cursor + dur + tail_for(dur), 2),
                    text))
        cursor += dur + tail_for(dur)
        prev = dur
    return out, round(cursor + (CLOSE_TAIL if last else SCENE_TAIL), 2)


def build():
    S = scenes()
    voiced = None
    vp = HERE / "voice" / "durations.json"
    if vp.exists():
        voiced = json.loads(vp.read_text())

    html_scenes, captions, timing = [], [], []
    unrecorded = []
    t = 0.0
    spoken = 0
    for si, (name, dur, lines, body) in enumerate(S):
        if voiced:
            timed = voiced_timings(lines, voiced, spoken,
                                   first=(si == 0), last=(si == len(S) - 1))
            if timed:
                lines, dur = timed
            else:
                unrecorded.extend(
                    range(spoken + 1, spoken + len(lines) + 1))
            spoken += len(lines)
        # a scene that moves a camera needs to know how long it is on screen,
        # and that length comes from the recording — never from a number
        # written beside the drawing, which would fall out of step the first
        # time a line was re-recorded
        want = len(inspect.signature(body).parameters)
        html_scenes.append(
            f'<section class="sc{" dark" if name in DARK else ""}" data-scene="{name}" '
            f'style="{DARK[name](t, dur) if name in DARK else a("scene", t, dur, "linear")}">'
            f'{body(t, dur) if want == 2 else body(t)}</section>')
        for start, end, text in lines:
            captions.append(
                f'<span style="{a("line", t+start, end-start, "linear")}">{text}</span>')
            timing.append({"scene": name, "start": round(t + start, 2),
                           "end": round(t + end, 2), "text": text})
        t += dur

    total = round(t, 2)
    tmpl = (HERE / "film.template.html").read_text()
    page = (tmpl
            .replace("/*FONTS*/", fonts())
            .replace("/*TOKENS*/", tokens())
            .replace("<!--SPRITE-->", sprite())
            .replace("<!--SCENES-->", "\n  ".join(html_scenes))
            .replace("<!--CAPTIONS-->", "\n    ".join(captions))
            .replace("<!--TIMELINE-->", json.dumps(
                {"total": total, "lines": timing}, ensure_ascii=False)))
    (HERE / "film.html").write_text(page)

    # the narration, as the voice will read it — one line per caption
    txt = ["# نص التعليق الصوتي — فيلم النوخذة",
           f"# المدة الكاملة: {total} ثانية · {len(timing)} سطراً", ""]
    for i, ln in enumerate(timing, 1):
        txt.append(f"[{ln['start']:>6.2f} → {ln['end']:>6.2f}]  {ln['text']}")
    (HERE / "narration-ar.txt").write_text("\n".join(txt) + "\n")

    def ts(x):
        h, r = divmod(x, 3600)
        m, s = divmod(r, 60)
        return f"{int(h):02d}:{int(m):02d}:{s:06.3f}".replace(".", ",")

    srt = []
    for i, ln in enumerate(timing, 1):
        srt.append(f"{i}\n{ts(ln['start'])} --> {ts(ln['end'])}\n{ln['text']}\n")
    (HERE / "narration.srt").write_text("\n".join(srt))

    # the same words with nothing around them, for a text-to-speech engine
    # that reads a file: timecodes spoken aloud would be absurd
    (HERE / "narration-plain.txt").write_text(
        "\n".join(ln["text"] for ln in timing) + "\n")

    (HERE / "narration.json").write_text(
        json.dumps({"total": total, "lines": timing},
                   ensure_ascii=False, indent=1) + "\n")

    print(f"  film.html          {total}s, {len(S)} scenes"
          + ("  (timed to the recorded voice)" if voiced else "  (timed by ear)"))
    if unrecorded:
        print(f"  ⚠ lines {unrecorded} have no recording yet — their scenes keep")
        print("    the authored timing, and the film will not be in step with")
        print("    the voice until those lines are recorded and re-measured.")
    print(f"  narration-ar.txt   {len(timing)} lines")
    print("  narration.srt")
    print("  narration-plain.txt")
    print("  narration.json")
    return total


if __name__ == "__main__":
    build()
