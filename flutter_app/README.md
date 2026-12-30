# وين — Flutter (native)

The native app for Android, iOS and the web. A separate codebase from the
Next.js export — Dart cannot import TypeScript — built so that **what the two
disagree about is impossible by construction**: everything that is data is
generated from the site, and everything that is logic was ported and then
replayed against the site's own answers.

```
flutter pub get
flutter analyze
flutter test            # 3,600 tests; the parity suites replay the web's answers
flutter run -d chrome   # fastest loop; no Android SDK or Xcode needed
flutter build web --release --no-web-resources-cdn   # no gstatic fetch
```

Needs the Flutter SDK (built and tested against stable 3.47.6). Nothing is
pre-installed on `PATH` in the cloud sandbox: `/opt/flutter/bin/flutter`.

## What is in it

Four tabs, the site's own (23 December), and «طلباتي» as a fifth while the phone
holds an order. Each keeps its place while another is open.

| Route | Tab | Notes |
|---|---|---|
| `/` | الأماكن | the search box over the picture hero (its sun, «إلى وين؟», leads to شوق), the featured places, how it works |
| `/search` | الأماكن | the ranked engine, filters by kind, map, hangout panel, voice toggle |
| `/explore` | الأماكن | category chips + filter + grid |
| `/places/:slug` | الأماكن | the place's drawing and facts, invitation banner, «رسّلها للربع», map, similar places |
| `/map` | الخريطة | every place on the live map, a category of them (`?category=`) or a question's (`?q=`), and a row of cards: one place is always picked, and each card has its directions |
| `/callcenter` | شوق | her call on top, a typed conversation with سالم below; `/find` is its older address |
| `/salem` | سالم | the typed chat — each answer is cards, a map, «شوف الكل» and the hangout panel; remembers its last answer («أرخص», «غيره», «الثاني», «وين بالضبط؟»); `?q=` is asked as the visitor's own; read-aloud in سالم's voice |
| `/pick` | | a «خلّهم يختارون» shortlist a friend sent: the places numbered, on one map, «أنا معه» as the vote |
| `/orders` `/about` `/privacy` `/add` `/404` | | copy written for the app (see below) |

شوق's **call** is the official `elevenlabs_agents` SDK (WebRTC/LiveKit) behind
an `AgentSession` interface; her **typed chat** is the wire protocol as a plain
WebSocket (`lib/ai/salem_chat.dart`), the same call the web made for the same
reason — the SDK's audio stack is 148KB you do not need to type a sentence.
The call lives **above the router** (`main.dart`), because `open_place` is a
route change and a call the page owned would be killed by its own tool.

## Generated, never hand-copied

| File(s) | Generator | Source |
|---|---|---|
| `lib/data/places.g.dart`, `categories.g.dart` | `npm run flutter:catalogue` | `src/lib/places.ts` (every field) |
| `lib/theme/tokens.g.dart` | `npm run flutter:tokens` | `src/app/theme.css` |
| `lib/data/search_data.g.dart`, `test/fixtures/search_parity.json` | `npm run flutter:search` | `src/lib/search.ts`, `answer-order.ts`, `salem-followup.ts` |
| `test/fixtures/kit_parity.json` | `npm run flutter:fixtures` | `place-kit`, `voice-lines`, `hangout`, `map-marks` |
| `assets/art/**`, `lib/theme/art_index.g.dart` | `npm run flutter:art` | the React drawings, rendered in Chromium |
| `assets/img/home-hero.webp`, `lib/data/home_hero.g.dart` | `npm run home-hero` | `brand-source/home-hero.png` (the picture and where its sun is) |

`npm run audit:flutter` (part of `npm run scan`) re-renders each with `--check`
and fails if any differs — a place added on the web with no regeneration would
otherwise ship an app one place short, and nothing on either side would error.

**Do not run `dart format` over `*.g.dart`** — it reformats them and the audit
reads that as staleness. Format the rest: `find lib test -name '*.dart' !
-name '*.g.dart' | xargs dart format`.

## Ported by hand, and how each is proved

* **Search** (`lib/data/search.dart`) — BM25, the synonym expansion, the
  declitic handler, the fuzzy fallback, the «elsewhere in Kuwait» guard.
  `test/search_parity_test.dart` replays **197 queries** and demands the same
  documents, in the same order, with the same scores (1e-9) and the same
  matched terms. Two JavaScript behaviours had to be reproduced on purpose:
  `Array#sort` is stable and Dart's `List#sort` is not, and floating-point sums
  depend on Map iteration order, so nothing here uses a hash-ordered collection.
* **Hangout planner** (`lib/share/hangout.dart`), count agreement, distances,
  speech preparation — `test/kit_parity_test.dart` against 28
  instants × 7 places × 8 times. Kuwait is UTC+3 all year; the fixtures are
  generated under a different `TZ` and the suite passes regardless of the
  device's own zone.
* **The call** — `test/call_controller_test.dart`: the phase is what is TRUE
  (ringing until the session really opens), a late event from a hung-up session
  cannot resurrect it, every failure is a sentence, and the tool result strings
  the agent's prompt was tuned against are asserted verbatim.
* **The typed chat** — `test/salem_chat_test.dart` against a real WebSocket
  server on localhost that speaks the protocol.
* **سالم's memory** (`lib/data/salem_followup.dart`) — `test/salem_followup_test.dart`
  replays the web's own readings of 32 short replies against 14 remembered
  answers (and the narrowed question's answer for every «أرخص»), the chips and
  «غيره»; `test/salem_together_test.dart` drives the chat itself.
* **The map's marks** (`lib/map/map_marks.dart`) — every place is on the map as
  the logo's pin where there is room and as a red dot where there is not, a name
  where it fits, and a finger on a crowd looks closer. `test/map_marks_test.dart`
  is the site's own test of the rule (`tests/map-marks.test.mjs`) line for line,
  and replays the site's answers for whole maps of places.
* **The shortlist** (`shortlistMessage` and friends in `lib/share/hangout.dart`)
  — `test/kit_parity_test.dart`, the same 28 instants × 4 lists × 6 times.
* **Voice** — `test/voice_service_test.dart`: clips → bridge → device voice; a
  404/503/403 is remembered, a timeout/5xx/429 is not; an error page wearing a
  200 is rejected.

Each suite was confirmed able to go red by breaking the code it guards.

## Where it deliberately differs from the site

* **About.** The site's third card says «نرتّب الأماكن حسب قربها من موقعك» —
  not true of this app, which never reads your position. It says what the app
  does instead.
* **Privacy** is written for this app, not copied. The site's talks about
  cookies, a sandboxed map frame, browser speech recognition and Local Storage.
  This one describes tile requests, a WebRTC call, a share sheet and platform
  permissions. Overstating is the same defect as denying.
* **`/add`** says registration is not connected to the database yet, instead of
  showing a form whose button does nothing. The web's back end is on by default
  (`backendEnabled` in `src/lib/backend.ts`; off only when
  `NEXT_PUBLIC_WAIN_BACKEND` is `none`), but its order and queue panels still
  render nothing (0 of 52 places satisfy `acceptsOrders` or `takesQueue`).
* **Two agents, never shared** (14 October). شوق's call runs on
  `WAIN_AI_AGENT_ID`; سالم's call and his typed chat run on
  `WAIN_SALEM_AGENT_ID` (`lib/ai/config.dart`). Unset, a persona's call is the
  free call under its own name, and nothing falls back to the other's agent.
  The typed chat sends `text_only` and no voice override, and there is no
  mid-call voice switch.
* **Voice is off until switched on**, as on the web.
* **Always light.** The app follows the site's cream, not the phone's dark mode,
  and no screen of it is dark; the status bar's dark icons are said by hand
  (`kChromeOnLight`).
* **iPhone only** on iOS. Android tablets are told portrait.
* **Location is never requested.** No permission in either manifest, so the map
  has no «موقعي» button, which the site's does. Adding it is a new question to
  every phone, and the owner's to decide.
* **The map goes one step further out** (`kMinZoom` 6, the site's 7): at 7 a map
  that holds the far south was closer than its own frame on a 320 phone.

## Behaving like a phone app

Tabs keep their state; pushed screens slide over them and swipe back (iOS) or
take the back button (Android). A call can be put away to a bar and goes on
when the phone locks (`ai/keep_alive.dart`, `CallService.kt`). Every control is
at least 48dp (`HitArea`), the keyboard goes away on a tap outside, a map in a
page is still until «حرّك الخريطة», no network is said at once (`app/online.dart`),
«الاتجاهات» hands a place to the phone's maps app, and a long press on a card
shares it. A screen reader meets each line and button as a stop of its own
(`Stops`), and large text gets one card across instead of two
(`test/stops_test.dart`). Shared links are ready to open the app once the owner's two values
are published: [`docs/app-links.md`](docs/app-links.md).

## What was verified here, and what was not

Verified in the authoring sandbox, for real: `flutter analyze` clean, the full
test suite, and `flutter build web` — served and driven with Chromium at 390px
(23 December: `/`, `/explore`, a place, `/map`, `/callcenter`, `/salem?q=قهوة`,
`/search?q=قهوة`, `/privacy`; nothing in the console but the tiles below).

**Not verified by anything here:**

* An Android or iOS **binary** — `dl.google.com` (the Android SDK) is refused
  at CONNECT by the sandbox, and there is no Xcode. `flutter-ci.yml` and
  `android-flutter.yml` are written from the docs, not from a passing run.
* A real **شوق call** (microphone + the ElevenLabs session): `api.elevenlabs.io`
  is refused. The controller is tested against a fake session, the chat against
  a local socket. A call on a real phone closes it.
* Real **map tiles**: `tile.openstreetmap.org` is refused, so the map was seen
  pins-only. The tile URL and attribution follow `map-tiles.ts`.
* Emoji in the web build (👍 on the invitation button): built with
  `--no-web-resources-cdn`, which has no emoji fallback font. Native platforms
  render it from the system.
* `ios/Runner/PrivacyInfo.xcprivacy` was added to the Xcode target by editing
  `project.pbxproj` with anchored inserts; Xcode has not opened it.

**Testing on iOS for real** — the Simulator suite (`integration_test/`) and
TestFlight to your own iPhone — is the dispatch-only half of
`.github/workflows/flutter-ci.yml`; the
Apple-side setup and what to check on the phone are in
[`docs/ios-testflight.md`](docs/ios-testflight.md).

## Identity

`applicationId` / bundle id is **`com.wainkw.app`** — the Capacitor wrapper's
id, so a store listing is one app whichever build produced it. As the root
`CLAUDE.md` says of that id: App Store Connect fixes it at the first upload.
The Kotlin namespace stays `com.wainkw.wain` (it names a source directory, not
an identity).

## Getting the Android APK

Dispatch `.github/workflows/android-flutter.yml` on the branch and download
`wain-android-sideload` (a debug-signed release build, installable by sideloading)
or `wain-android-debug` from the run's Artifacts. It cannot be built in the
Claude sandbox: the Android SDK host is refused there. A Play Store build needs
the four `ANDROID_*` signing secrets that `build-release` checks for.
