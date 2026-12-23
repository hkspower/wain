# Sporta app

The shop of www.sporta.com.kw as an app for iPhone. (Android builds from the same code; iPhone is the one that was asked for.)

**Where it stands.** The app is written and its tests pass. It has **not** been built for iPhone yet, has not run on a phone,
and is not on the App Store: an iPhone app can only be built on a Mac, and it was written on a machine that is not one. What is
left is done on the MacBook, and this page says how.

## What the app does

- **Home**: the shop's own slides, categories, offers, brands, and what it promises (delivery, returns), all read from the shop.
- **Shop**: every product, with search, categories, a filter (brand, in stock, on sale) and sorting by price.
- **A product**: photographs, colours, the sizes that are in stock, the size guide, the fit, the material, sharing, saving,
  and a question to the shop on WhatsApp.
- **Bag and checkout**: no account. Name, phone, an area chosen from a list, the address, cash on delivery (and KNET on the
  bank's own page when the shop offers it), a discount code. The shop works out the total; the app shows it and sends it back,
  and the shop refuses the order if the total has changed in between.
- **Orders**: every order placed from the phone, with its steps (received, packed, on its way, delivered) and its invoice. Any
  order can be followed by its number.
- **Sporta AI**: the shop's assistant, as a tab. It finds pieces, answers about sizes, materials, delivery and returns, and
  looks up an order. A piece it shows can go straight into the bag.
- **More**: saved items, Arabic or English, sounds, WhatsApp and phone, returns, terms and privacy.

Arabic is the language it opens in, as on the website; one tap makes it English, and the choice is kept.

It uses the shop's existing server and nothing else: the same public addresses the website uses (`/api/api.php`), no new server
code, no second backend, no accounts, no analytics, no advertising. What it keeps (language, bag, order numbers, saved items)
stays on the phone.

> **The app talks to the real shop.** "Place order" in the app places a real cash-on-delivery order at www.sporta.com.kw.
> When you try the app, stop before that button, or cancel the order in /backends afterwards.

## Build it on the MacBook

### The short way

Open Claude Code on the MacBook in the folder of this repository and say:

> build the Sporta app for my iPhone, follow sporta-app/README.md

Claude runs the steps below and tells you when it needs you: to install something from the App Store, to sign in to Xcode with
your Apple ID, or to tap something on the iPhone. (Notes for Claude are at the end of this page.)

### By hand

1. **Get this repository on to the Mac.** With the GitHub Desktop app: File, Clone Repository, `hkspower/wain`. Then choose the
   branch this folder is on (today `claude/sporta-integration-tveo8b`).
2. **Install Xcode**: open the App Store on the Mac, search for Xcode, install it (free, large: allow an hour). Open it once,
   agree to the licence, and let it install the iOS part when it offers to.
3. **Install Flutter**, the tool the app is written with. In the Terminal app:
   `brew install --cask flutter` (if the Mac has Homebrew; otherwise follow https://docs.flutter.dev/get-started/install/macos/mobile-ios).
4. **Ask the Mac what is missing.** In Terminal, inside the repository's folder:

       sporta-app/tool/build-ios.sh

   It looks at the Mac, says in plain words what is missing and how to get it, and builds nothing. Run it again until it says
   "This Mac is ready."
5. **See the app without an iPhone**:

       sporta-app/tool/build-ios.sh sim

   The iPhone Simulator opens on the Mac with the app in it. No Apple ID is needed for this. Press `q` in Terminal to end it.
6. **Put it on your iPhone.** Connect the iPhone with its cable, unlock it, tap Trust. Then:

       sporta-app/tool/build-ios.sh phone

   The first time, the script opens Xcode and lists six clicks: sign in with your Apple ID and choose your team. That is done
   once. Run the same command again and the app is built and put on the iPhone. If the iPhone says "Untrusted Developer":
   Settings, General, VPN & Device Management, your Apple ID, Trust. If it asks for Developer Mode: Settings, Privacy & Security,
   Developer Mode, on.
7. **Make the file for the App Store** (this needs the paid Apple Developer Program):

       sporta-app/tool/build-ios.sh store

   The file is `sporta-app/build/ios/ipa/` + a name ending in `.ipa`. Send it with the free **Transporter** app from the Mac
   App Store: sign in, drag the file in, press Deliver. What to fill in on Apple's site, the pictures and the texts are in
   [`store/`](store/README.md).

### A free Apple ID or the paid account

| | A free Apple ID | Apple Developer Program (99 US dollars a year) |
|---|---|---|
| The app on your own iPhone | yes, for 7 days; run step 6 again to renew | yes, for a year |
| The App Store | no | yes |

**Choose before the first build on a phone.** With a free Apple ID, Apple ties the app's identifier to that free account. If the
real identifier `kw.com.sporta.app` goes to a free account first, the paid account may be refused it for a while. So with a free
Apple ID, change "Bundle Identifier" in Xcode to `kw.com.sporta.app.tryout` before choosing the team (the script says where).
With the paid account, leave it as it is. `build-ios.sh store` refuses to make the App Store file while the identifier is not
the real one, and says how to put it back.

### If something stops

The script stops at the first thing that is wrong and says what to do. The usual ones:

- *"No iPhone was found"*: cable, unlock, Trust, Developer Mode, and keep the iPhone unlocked.
- *Signing, certificate or provisioning profile* in a build's last lines: open `sporta-app/ios/Runner.xcworkspace`, click Runner,
  Signing & Capabilities, and check that your team is chosen and "Automatically manage signing" is ticked.
- *"CocoaPods"* named in a build's last lines: `brew install cocoapods`, then run the command again. (The app's parts come as
  Swift packages, so this should not be needed.)
- *A failed test*: the app is not built with a failing test. The lines above the stop name it.

## Another shop than the real one

The app is built for `https://www.sporta.com.kw`. To point it at a test shop that speaks the same API:

    SPORTA_BASE=https://test.example.com sporta-app/tool/build-ios.sh phone

or, with Flutter directly: `flutter run --dart-define=SPORTA_BASE=https://test.example.com`. The address is fixed when the app
is built; an installed app cannot be pointed elsewhere.

The app only talks to an encrypted (https) shop. The one exception is a shop running on the Mac itself, for the Simulator:
`SPORTA_BASE=http://127.0.0.1:8096 sporta-app/tool/build-ios.sh sim` (8096 is where this repository's local test shop,
`sporta-web/scripts/sandbox.sh`, listens). A real iPhone cannot reach that.

## Tests

    cd sporta-app
    flutter test                 # 83 checks of the app: the shop's data, every screen, the chat, checkout, the look
    flutter analyze              # only notes about material.dart being renamed in this Flutter version
    tool/build-ios-test.sh       # 77 checks of the build script, against stand-ins for Xcode and Flutter (runs anywhere)
    cd ../sporta-web && npm run test:app-files   # the phone projects' files: names, icons, privacy file, store texts

What they do not cover: nothing here builds the app for iPhone or runs it on one. The first build on the Mac is the first time
Xcode sees this project.

## Where things are

| Place | What |
|---|---|
| `lib/main.dart` | the start: `startSporta()` |
| `lib/src/app.dart`, `app_scope.dart` | the app, its five tabs, and what every screen shares |
| `lib/src/api.dart` | the one place that talks to the shop (`shopBase` is the shop's address) |
| `lib/src/shop.dart`, `facts.dart` | the shop's data as the app holds it |
| `lib/src/home.dart`, `listing.dart`, `product_screen.dart` | home, the shop, a product |
| `lib/src/bag_screen.dart`, `checkout.dart`, `placed.dart`, `order.dart` | the bag, checkout, the page after an order |
| `lib/src/orders.dart`, `orders_screen.dart` | the orders kept on the phone, and following one |
| `lib/src/chat_screen.dart`, `typing.dart`, `sounds.dart`, `cards.dart` | Sporta AI |
| `lib/src/more.dart` | the More tab |
| `lib/src/strings.dart`, `shop_words.dart` | every word the app says, in Arabic and English |
| `lib/src/palette.dart`, `icon.dart`, `bits.dart`, `photo.dart` | colours and type, icons, shared pieces, photographs |
| `lib/src/kept.dart` | what the phone keeps between two starts |
| `assets/` | the logo, the pictures of the home screen, the fonts, the sounds, `facts.json` |
| `test/` | the tests, with a stand-in for the shop (`fake_shop.dart`) |
| `ios/`, `android/` | the two phone projects |
| `tool/build-ios.sh` | the build on the Mac |
| `store/` | everything for the App Store: texts, pictures, privacy answers, the reviewer's note |
| `../sporta-ai-app/` | the chat alone as a small app; it has no code of its own |

## What the app shares with the website

Three things are made from the website's own files, so the two cannot drift apart. Run these in `sporta-web` after the website's
side changes; `npm run test:app-files` fails when one was forgotten.

- `node scripts/generate-app-facts.mjs`: the icons, Kuwait's areas, the size guide, fits, materials and the AHED details
  (`lib/src/icon_shapes.dart`, `assets/facts.json`).
- `node scripts/make-ai-sounds.mjs`: Sporta AI's four sounds (`assets/sounds/`).
- `node scripts/make-app-icons.mjs`: the launcher icons and the picture of the launch screen, from the logo's S.

## The iPhone project, as it is set

Name under the icon: Sporta, and «سبورتا» on an iPhone set to Arabic. Identifier `kw.com.sporta.app`. Version 1.0.0, build 1
(from `version:` in `pubspec.yaml`; the More screen shows the same number from `lib/src/more.dart`, and the two must be
changed together). iPhone only, portrait only, dark only, iOS 15 or newer. The launch screen is the shop's charcoal with the S.
`ios/Runner/PrivacyInfo.xcprivacy` tells Apple what the app does with a person's details; it is explained in
`store/privacy-answers.md`.

## Android

`flutter build apk` or `flutter build appbundle` in this folder. It was not built or run for this work: the project has the
app's name, icon and permissions, and still signs with Flutter's debug key, which Google Play does not accept.

## For Claude on the MacBook

- Run `sporta-app/tool/build-ios.sh` first and act on what it prints. It explains itself; read its header for the settings.
- Then `sim`. Take the owner through `phone` only when they want it on their iPhone.
- The steps inside Xcode (Apple ID, team) are the owner's: say which six clicks, wait, and never ask for a password.
- Do not change the identifier `kw.com.sporta.app`, the version, or the shop's address unless the owner asks.
- Do not send anything to Apple, and do not place an order in the app against the real shop, unless the owner says so in that
  conversation. "Place order" is a real order.
- If the first real build fails inside Xcode, the cause is most likely in `ios/` (this project has never been opened by Xcode):
  fix it there, and run `flutter test`, `tool/build-ios-test.sh` and `npm run test:app-files` (in `sporta-web`) before a commit.
