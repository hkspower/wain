# صوت وين — شوق's voice

## Status, 2 January

**شوق says every answer herself**, in Maryam (`3AH0h1SXwwhE8vUUWuQW`, Kuwaiti,
`eleven_v4`): 213 recordings in `public/voice/`, 13 minutes, 6.6 MB, each
fetched when it is about to be said. سالم has none and is read by the device.

- **The sound** is the warmer of two the owner heard on 1 January (`WARM` in
  `scripts/import-voice.mjs`): the body of her voice back, the hard edge and the
  gate gone, 320ms between two sentences instead of 200. Every recording went
  through it, December's too: the takes they were cut from cost nothing to
  download again.
- **What is recorded.** The fixed lines, where each place is and when to go, the
  six places that have closed, 43 opening hours and prices, and the 26 cafés
  that come first in 92% of the questions about one (25 of the 66 never do).
- **What is not, 101 sentences:** the other 40 cafés, 12 long timetables, 23
  notes and small facts, and what is on (out of date in three months). She says a short line in
  their place, «هذي أوقاتهم قدامك.», or leaves them on the screen: `clip` and
  `spare` in `voice-lines.ts`. Recording them is about 6,600 credits.
- **`npm run test:voice-cover`** asks 2,300 questions, in January and in July,
  and fails if one answer would go to the phone's voice. On 1 January, hours,
  prices, cafés and events did, three in four of them.
- **A sentence that changes** loses its recording (`voice:import -- --prune`)
  and its stand-in is said until it has a new one. A new recording gets a new
  file name (its words are in it): browsers keep an mp3 for a week.
- **How they were made.** Takes of about ten sentences, so one voice, one level
  and her own pauses run through all of them, cut apart in the silence between
  two. Numbers are written in Kuwaiti words and English names in English letters
  («ألفين وستة وعشرين», «Pisces»). The takes are in ElevenLabs flows
  `EoytcbROstC4en5dxKNc` (December) and `lGQDH9Au28tqOxHx3bux` (2 January).
- **The price of a letter doubled** between the two, 0.42 to 0.83 credits. Ask
  for an estimate first: 6,934 letters came to 5,778.
- **Proof-listening is not free.** Sending the finished set back for
  transcription was quoted at 92 credits and charged 1,502. Every line came back
  as written. Do not do it again for the whole set.
- **When she starts.** After typing 0.7s, after the keyboard's «بحث» or a
  spoken question at once; her files are fetched while the typing settles.
  First sound on a phone-like link, before → after: typed 1.29 → 0.98s, «بحث»
  1.23 → 0.43s, spoken 1.56 → 0.79s after the caller stops.
- **A file that does not come** is said by the device from there on, instead of
  silence.
- **An iPhone's tap** is spent on the player before anything is waited for.
  «اسمعها» on a fresh page used to need two presses.

## Accuracy: what a synthesiser is actually handed

`npm run test:shouq` — 10 assertions in `tests/voice-pipeline.test.mjs`.

Every line in `voice-lines.ts` is written to be **read**. Three things in them
are right on screen and unreliable out loud, and each fails silently — the
engine says the wrong thing, or nothing where the number was, and reports
neither:

| in the line | spoken as | why |
| --- | --- | --- |
| `١٨٧` → `187` | "مئة وسبعة وثمانين" | Arabic-Indic digits are read reliably on recent iOS and Chrome, patchily on older Android and eSpeak, where they come out digit-by-digit or are dropped. Western digits are read as Arabic number words everywhere. |
| `٫` → `.` | "أربعة فاصلة ثمانية" | U+066B is the Arabic decimal separator. Engines that manage the digits still mostly do not know this one, and ٤٫٨ becomes "four eight". |
| `—` → `،` | a pause | An em dash is a beat to a reader and nothing to a synthesiser: some pause, some ignore it, some announce it. A comma pauses everywhere. |

Two real lines were affected: Kuwait Towers' `taglineAr` ("على ارتفاع ١٨٧ متر")
and `مجمع ٣٦٠`, whose number is part of its name.

`forSpeech()` does this, and **both paths use it** — the browser fallback and
the ElevenLabs generator — so the recorded clip and the synthetic line stay the
same sentence. `gen-voice.mjs` hashes the *normalised* text, so editing
`forSpeech` itself re-records the clips it changes. The screen is untouched;
this string never reaches it.

The tests assert over the whole catalogue (109 lines per persona since 3 October; 162 before), not six hand-picked
strings, and include the negative case — the raw lines really do contain
Arabic-Indic digits and an em dash, so the two "nothing survives" assertions
are not passing by testing nothing.

## Timing: the first answer of a session

`speak()` awaits the clip manifest before it can choose a path, so the first
utterance paid a network round trip **after** the tap and before any sound —
silence exactly where the visitor is waiting to learn whether the thing works
at all. It is memoised, so only the first one was ever slow.

`primeAudio()` now starts that fetch. It already runs inside the gesture
handler, for the iOS unlock, which makes it the right place: the manifest
downloads while the gesture is still being handled rather than afterwards.

## Timing: the gap between clips

An answer is up to five files, played one after another in one element. Each
used to be asked for when it became due, ~358ms of silence in front of every
sentence after the first on a 350ms link. `prefetch()` in `voice.ts` asks for
the rest while the first one plays, and `prepare()` for the first one before it
is due. The pause between two sentences is a decision now (`SENTENCE_GAP_MS`).
`tests/shouq-clips.test.mjs` holds all three, and that no file is asked for twice
while it is loading.

## The n8n bridge carries the same voice table, and nothing enforces it

`src/lib/voice.ts` and the bridge's «اختر الصوت» node both say the voices must
match `scripts/gen-voice.mjs` «because a clip and a live sentence are heard one
after the other inside a single utterance, and any difference between them is
audible as the speaker changing mid-sentence».

They had diverged. Checked all three on 11 September:

| source | شوق's voice | model |
|---|---|---|
| `scripts/gen-voice.mjs` — renders the clips | `rh16DBXwtscjdPFeMBYf` Talya | `eleven_multilingual_v2` |
| the live ElevenLabs agent | `rh16DBXwtscjdPFeMBYf` | `eleven_flash_v2_5` |
| the n8n bridge, before the fix | **`w0uhBAmNIG5kUDeaFEsA`** Maryam Essa | `eleven_multilingual_v2` |
| `scripts/publish/tts-endpoint.php` — the bridge now | `rh16DBXwtscjdPFeMBYf` Talya | `eleven_multilingual_v2` |

That table is the 11 September reading. **Read 3 October with `agents_get`:
the agent is on `eleven_v4_turbo`** (expressive mode, similarity 0.75), set
from the dashboard on 2 October; the voice is still Talya and the clips and
bridge are still `eleven_multilingual_v2`, on purpose.

**And from later on 3 October the voice is not Talya:** شوق is Maryam,
`3AH0h1SXwwhE8vUUWuQW` (ar-kuwaiti), on the agent, in `gen-voice.mjs` and in
`tts-endpoint.php`, by the owner's choice after hearing both.

**And the clips and the bridge render on `eleven_v4` since then too** (they
were `eleven_multilingual_v2`), the model both voices were chosen on. سالم is
Mustafa Abdulla, `TbzNVcMOFmKd8tUT5liY`. `php tts.php probe [shouq|salem]` on
the server makes one real render and prints what ElevenLabs answered — the
only way to see that v4 accepts the voice settings, which nothing in the
sandbox can reach.

Stability, similarity, style and speed all matched. **The voice id alone did
not**, which is the hardest field to notice going wrong: nothing breaks, no
request fails, the audio plays — a different woman finishes the sentence.
Corrected in the workflow, with the reason written into the node.

**The model is deliberately NOT the agent's.** The bridge matches the *clips*,
because those two interleave; the agent runs `flash` for latency and its audio
is never heard spliced into a recorded line.

**Nothing checked this, and that is what moved the bridge.** The n8n workflow
lived in n8n cloud, not in this repository, so `npm run scan` could not reach
it — the table above was the written reference and had to be compared by hand,
which is exactly how a written reference fails.

`npm run audit:tts` now enforces the last row. It asks `gen-voice.mjs
--rendition` and `php scripts/publish/tts-endpoint.php table` for their own
tables — each read by its own interpreter, so renaming a constant or
reformatting the object cannot fool it the way a regex over the source would —
and fails naming the field that differs. A clip and a live sentence are still
heard back to back inside one answer; the difference is that a disagreement is
now a red scan instead of a different woman.

The agent's row stays deliberately unequal: it runs `flash` for latency and its
audio is never heard spliced into a recorded line, so it is out of scope for
the check rather than an exception to it.

### One switch now, not two

- **One variable, read at build time.** `NEXT_PUBLIC_WAIN_TTS_URL` is the whole
  switch (`src/lib/tts-bridge.ts:20`): unset, empty or «none» is off, and a URL
  turns the bridge on for that build. Off is the default since 15 October, when
  the owner closed the bridge; the live builds had said «none» since 7 October.
- **The endpoint is closed, not installed.** `/api/tts.php` was moved into
  `<domain>/storage/` on both stages on 15 October, and both URLs answered 404
  through the edge afterwards. The key file stayed where it was (renamed to
  `elevenlabs.key.off` on 7 October), so nothing is spent.
- **To turn it back on,** reinstall the endpoint first, then build with
  `NEXT_PUBLIC_WAIN_TTS_URL=/api/tts.php`. `tts-bridge.ts:16-17` says the same.

So the half-on state is gone. It used to be that turning on the variable while
the workflow was off bought a four-second wait and then the robot, and turning
on the workflow while the variable was unset changed nothing. What is left is
one value, and with it unset the site behaves as it does now: recorded clips
where they exist, the device's own voice elsewhere, and no request to the bridge
at all (`voice.ts` returns before fetching when `TTS_URL` is empty).
