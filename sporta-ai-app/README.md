# Sporta AI (سبورتا AI) app

The shop assistant of www.sporta.com.kw as a phone app (Flutter, iPhone and Android). It talks to the shop's own
public route, `api/api.php?r=assistant`: no new server, no account, no key in the app.

## What it does
- Chat in Arabic (default) or English; the choice is remembered.
- Four starter questions, product cards (photo, price, sizes), order status from an order number.
- "Order on the shop" opens the product on the website. **Orders are not placed inside the app.**
- Thumbs up / down. Votes are kept only after the server route `assistant_feedback` is deployed; until then a vote
  is silently dropped.

## Run and check
    flutter pub get
    flutter analyze        # only deprecation notes about material.dart on newer Flutter
    flutter test
    flutter run            # on a phone or simulator

Against the local test rig: `flutter run --dart-define=SPORTA_BASE=http://10.0.2.2:8096` (Android emulator; a
debug build only, because release builds refuse plain http).

## Publishing
- **iPhone:** needs a Mac with Xcode and an Apple developer account: open `ios/Runner.xcworkspace`, choose your team,
  then `flutter build ipa`.
- **Android:** create your signing key and add it to `android/app/build.gradle.kts` (the template signs with the debug
  key), then `flutter build appbundle` for Google Play.

The ids are `kw.com.sporta.sporta_ai` (Android) and `kw.com.sporta.sportaAi` (iPhone); change them before the first upload if you want others.
