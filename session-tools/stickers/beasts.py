"""The two animals of the pack, drawn with light and shade: the falcon's head and the demon mask."""
from kit import *
W_ = "#ffffff"

HEAD = "M352 116C374 128 388 142 396 158C440 162 474 196 470 268C462 250 448 236 424 232L412 246L400 230C384 226 368 224 352 224C372 232 392 238 402 246C400 262 380 270 340 268C326 292 330 322 346 354C360 388 356 424 332 458L306 432L290 482L260 444L232 494L210 448L170 486L164 438L116 460L124 402L84 402C92 366 92 306 104 252C114 188 152 120 216 92C262 72 318 84 352 116Z"


def falcon_head(pal=None, white=14, edge=9, feathers=True):
    """In profile, facing right, about 90..470 by 80..495. Light from the upper left... the beak catches it."""
    p = dict(ink="#12161d", crown="#2b3543", crown2="#445367", pale="#f3ead7", pale2="#cdbfa3", mark="#1a202a", cere="#f5b52a", beak="#5e7387", tip="#1c232d", eye="#ffb81f"); p.update(pal or {})
    head = union(HEAD); b = (path(head, W_, W_, 2 * (white + edge)) if white else "") + path(head, p["ink"], p["ink"], 2 * edge); df, pale = shade(p["pale"], p["pale2"], .3, 1); b += df + path(head, pale)
    crown = "M352 116C318 84 262 72 216 92C152 120 114 188 104 252C92 306 92 366 84 402L124 402L116 460L164 438L170 486L196 460C176 420 176 372 190 330C176 300 186 262 214 238C240 214 262 200 278 184C262 176 256 164 262 152C300 144 330 146 356 158C364 150 364 132 352 116Z"
    df, cr = shade(p["crown2"], p["crown"], .2, 1); b += df + path(meet(crown, head), cr)
    # feather edges down the nape: each row a darker scallop under a lighter one
    rows = "".join(f"M{x} {y}q{w * .2} {w * .62} {w} {w * .78}q{-w * .42} {w * .1} {-w * .95} {-w * .3}Z" for x, y, w in ((150, 158, 46), (128, 204, 50), (116, 254, 54), (112, 306, 56), (110, 356, 56), (184, 140, 44), (166, 190, 46), (152, 240, 48), (146, 294, 50), (144, 346, 50), (140, 398, 46), (224, 124, 40), (208, 170, 40), (190, 216, 38)))
    b += path(meet(rows, meet(crown, head)), p["crown"], extra='opacity=".85"') + path(meet("M216 92C262 72 318 84 352 116L346 128C312 102 262 94 222 110C170 134 132 196 120 258L104 252C114 188 152 120 216 92Z", head), "#8fa3b8", extra='opacity=".55"')
    b += path("M286 186C280 224 262 268 270 330C300 300 312 254 318 206Z", p["mark"])                               # the tear mark under the eye
    b += path(meet("".join(f"M{x} {y}l13 -9l13 9l-13 8Z" for x, y in ((286, 344), (318, 352), (264, 372), (298, 380), (328, 384), (244, 400), (276, 408), (310, 414), (226, 428), (256, 434), (290, 440), (322, 436))), head), p["mark"], extra='opacity=".8"')
    beak = "M396 158C440 162 474 196 470 268C462 250 448 236 424 232L412 246L400 230C388 227 376 225 366 224C378 206 390 184 396 158Z"; df, bk = shade(p["beak"], p["tip"], .8, .9); b += df + path(beak, bk) + path("M398 162C434 168 460 194 464 238C450 204 428 184 394 176Z", "#c3d3e0", extra='opacity=".7"')
    b += path("M352 224C372 232 392 238 402 246C400 262 380 270 340 268C334 254 338 238 352 224Z", p["beak"]) + path("M352 224C372 232 392 238 402 246L404 238C388 230 372 224 354 219Z", p["ink"])
    b += path("M352 150C372 146 388 150 396 158C392 186 380 208 364 224L350 222C342 200 342 170 352 150Z", p["cere"]) + path("M352 150C372 146 388 150 396 158L394 168C378 160 362 160 349 166Z", "#ffe08a") + path("M369 178q12 -5 13 5q-8 8 -13 -5Z", p["ink"])
    b += path("M264 160C288 150 322 156 338 178C330 200 300 206 280 194C268 186 262 174 264 160Z", p["ink"]) + path(circle(304, 178, 18), p["eye"]) + path(circle(306, 178, 11), "#0b0d11") + path(circle(311, 172, 4.4), W_) + path("M252 142C290 138 330 146 354 164L336 172C312 158 286 156 260 162Z", p["ink"])      # the brow that makes it stare
    return b, head


def speed_falcon(length=900, cols=("#2b3543", "#ff5a1f", "#e8edf2", "#445367", "#ff8a3a", "#c9d3dc"), white=14, edge=9, spread=1.0):
    """The head with its feathers streaming back as blades: everything points forward. Head at the right end."""
    X = length; H = move(HEAD, X, 0); bl = []
    for i, (y0, y1, L, w, bow) in enumerate(((150, 66, .74, 58, 24), (196, 122, .98, 66, 26), (246, 186, .84, 64, 20), (296, 250, 1.0, 66, 12), (344, 318, .80, 62, 0), (392, 388, .93, 60, -12), (434, 452, .66, 52, -20))):
        bl.append(blade(X + 150, y0, X + 150 - (length + 60) * L, 256 + (y1 - 256) * spread + 10, w, bow))
    body = union(H, *bl); b = (path(body, W_, W_, 2 * (white + edge)) if white else "") + path(body, "#12161d", "#12161d", 2 * edge)
    for i, d in enumerate(bl):
        c = cols[i % len(cols)]; b += path(d, c, "#12161d", 5) + path(meet(d, aff(d, e=0, f=-w_ * .42)) if (w_ := 54) else "", "#ffffff", extra='opacity=".22"')
    return b + f'<g transform="translate({n(X)} 0)">' + falcon_head(white=0, edge=7)[0] + "</g>", body


def demon(pal=None, white=14, edge=9, ember="#ff5a1f"):
    """The horned mask, 512 by 540, front on. One half drawn, the other its mirror; light from above, fire from inside."""
    p = dict(ink="#0d0a11", base="#231b2b", mid="#372b43", light="#5b4a6d", horn="#d9cdb4", horn2="#6d5b46", tooth="#fff4dc", mouth="#5c0b0b"); p.update(pal or {}); c = 256
    P = lambda pts: "".join(pts); both = lambda d: union(d, flip(d, c))
    face = "M256 150C286 140 306 138 324 142L380 182L396 218L436 236L402 262L412 296L432 330L388 336C380 370 366 396 340 420L322 462L300 448L282 492L256 520Z"
    horn = "M308 150C330 118 392 118 424 66C434 48 440 22 430 -16C470 24 486 84 462 132C444 170 412 190 384 196Z"
    F, H = both(face), union(horn, flip(horn, c)); all_ = union(F, H); b = (path(all_, W_, W_, 2 * (white + edge)) if white else "") + path(all_, ember, ember, 2 * edge) + path(all_, p["ink"], p["ink"], 4)
    df, hf = shade(p["horn"], p["horn2"], 0, 1); b += df + path(H, hf)
    ridge = "".join(f"M{x0} {y0}Q{mx} {my} {x1} {y1}L{x1 + 2} {y1 + 9}Q{mx + 1} {my + 11} {x0 - 1} {y0 + 9}Z" for x0, y0, mx, my, x1, y1 in ((334, 130, 372, 150, 398, 190), (366, 116, 402, 134, 428, 178), (396, 98, 430, 116, 452, 152), (416, 76, 446, 88, 468, 122), (430, 50, 454, 58, 474, 88), (434, 24, 450, 28, 466, 54)))
    b += path(meet(union(ridge, flip(ridge, c)), H), p["horn2"], extra='opacity=".8"') + path(meet(both("M462 132C486 84 470 24 430 -16C456 24 462 84 440 128C422 162 392 184 366 188L384 196C412 190 444 170 462 132Z"), H), "#000000", extra='opacity=".32"')
    df, ff = shade(p["mid"], p["base"], 0, 1); b += df + path(F, ff)
    planes = both("M256 150C286 140 306 138 324 142L380 182L396 218C362 208 322 216 284 246L256 262Z"); b += path(planes, p["light"], extra='opacity=".55"')
    b += path(both("M396 218L436 236L402 262L412 296L432 330L388 336C390 306 384 280 366 262C378 250 390 236 396 218Z"), p["ink"], extra='opacity=".55"') + path(both("M330 286C352 282 368 288 378 304C372 330 352 346 326 350C340 330 342 306 330 286Z"), p["light"], extra='opacity=".6"')
    b += path(both("M262 176L272 206L264 232L278 214L282 178Z M300 158L312 186L304 206L322 188L318 154Z"), ember, extra='opacity=".85"')                    # cracks, lit from inside
    df, ey = shade("#fff3a0", ember, 0, 1); eye = "M284 268L374 222C378 250 364 274 336 282C314 286 296 280 284 268Z"
    b += path(both("M270 262L392 206L388 262C370 292 324 300 296 290Z"), p["ink"]) + df + path(both(eye), ey) + path(both("M334 238C342 250 342 268 334 280C326 268 326 250 334 238Z"), p["ink"]) + path(both("M262 236L386 184L398 214L280 268Z"), p["ink"]) + path(both("M268 238L384 190L388 198L276 250Z"), p["light"], extra='opacity=".8"')
    b += path(both("M256 262C264 282 270 304 284 324C288 338 274 346 256 344Z"), p["light"], extra='opacity=".7"') + path(both("M262 330C270 322 282 326 282 334C276 342 266 342 262 330Z"), p["ink"])
    mouth = both("M256 376C296 374 338 360 376 330C372 372 350 410 316 432C296 444 276 448 256 448Z"); b += path(mouth, p["ink"], p["ink"], 8) + path(mouth, p["mouth"])
    up = P(f"M{x0} {y0}L{x1} {y1}L{(x0 + x1) / 2 - 2} {(y0 + y1) / 2 + h}Z" for x0, y0, x1, y1, h in ((258, 376, 276, 375, 24), (278, 375, 298, 370, 26), (300, 370, 328, 358, 56), (330, 357, 348, 348, 28), (350, 347, 364, 339, 20))); lo = P(f"M{x0} {y0}L{x1} {y1}L{(x0 + x1) / 2} {(y0 + y1) / 2 - h}Z" for x0, y0, x1, y1, h in ((258, 448, 274, 447, 20), (276, 447, 300, 440, 40), (302, 439, 320, 429, 24), (322, 428, 338, 415, 20)))
    b += path(meet(both(up + lo), mouth), p["tooth"]) + path(meet(both("M256 376C296 374 338 360 376 330L374 338C338 368 296 382 256 384Z"), mouth), p["ink"], extra='opacity=".5"')
    b += path(both("M388 336C380 370 366 396 340 420L322 462L300 448L282 492L256 520V506L274 480L292 432C330 416 362 384 376 340Z"), p["light"], extra='opacity=".4"')
    return b, all_


BONE = dict(ink="#17121c", base="#b5a9bf", mid="#ded6e2", light="#fbf8fc", horn="#3a2f45", horn2="#17121c", tooth="#ffffff", mouth="#6e0f0f")
