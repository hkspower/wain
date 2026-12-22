# Sporta AI (سبورتا AI) app

The shop assistant of www.sporta.com.kw as a phone app (Flutter, iPhone and Android). It talks to the shop's own
public route, `api/api.php?r=assistant`: no new server, no account, no key in the app.

## What it does
- Chat in Arabic (default) or English; the choice is remembered.
- Four starter questions, product cards (photo, price, sizes), order status from an order number.
- **Ordering in the app:** "Add to my order" on a product card (a size chip each when there are several sizes).
  "Review order" opens the order sheet: quantity and removal, the shop's own total, the delivery details (the
  checkout's fields and length limits), a governorate, and cash or KNET. "Place order" uses the same routes as the
  website (`r=discount`, `r=checkout_config`, `r=order`); the shop prices the order and refuses a total that moved
  (`quote_changed`). Cash opens the shop's result page, KNET the bank page, in the browser.
- A retry after a failure keeps the same order number, so a dropped connection cannot create a second order.
- The delivery details can be kept on this phone (on by default; switch it off in the sheet).
- Each refusal and failure is said in its own words, next to the Place order button.
- Thumbs up / down. The owner reads the unhelpful ones in /backends -> Settings.

Not in the app: payment by bank card in the app itself (KNET opens in the browser), sign-in, and the order's
invoice. Tracking an order opens the website's track page (it does not read an order number from the address yet).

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
