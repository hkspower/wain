#!/bin/bash
# Builds the Sporta app for iPhone. It only works on a Mac, and it can be run from any folder.
#
#   tool/build-ios.sh          looks at this Mac, says what is missing and how to get it, and builds nothing
#   tool/build-ios.sh sim      opens the app in the iPhone Simulator on this Mac (no iPhone and no Apple ID needed)
#   tool/build-ios.sh phone    puts the app on the iPhone that is connected by cable
#   tool/build-ios.sh store    makes the file that is sent to the App Store
#
# Optional settings, written in front of the command (for example: BUILD=2 tool/build-ios.sh store):
#   SPORTA_BASE=https://test.example.com   use another shop than www.sporta.com.kw (it must speak the same API)
#   BUILD=2                                the build number for "store": every file sent to Apple needs a higher one
#   SKIP_TESTS=1                           do not run the app's own tests before building
#   ANY_FLUTTER=1                          build with a Flutter older than the one the app was written with
#
# What it does, in order: checks macOS, Xcode, Flutter and CocoaPods; checks what the chosen build needs (a signing team in Xcode,
# an iPhone on the cable, the app's identifier); fetches the app's packages (flutter pub get); runs the app's tests (flutter test);
# then builds. It changes nothing outside this folder and sends nothing anywhere.
# tool/build-ios-test.sh runs this script against stand-ins for Xcode and Flutter, so its messages can be checked without a Mac.

APP="$(cd "$(dirname "$0")/.." && pwd)"
MODE="${1:-check}"
WRITTEN_WITH="3.50"   # the Flutter the app was written and tested with (major.minor)
PROJECT="$APP/ios/Runner.xcodeproj/project.pbxproj"
APP_ID="kw.com.sporta.app"   # the app's id at Apple; the App Store file is only made with exactly this one

say()  { printf '%s\n' "$*"; }
step() { printf '\n== %s\n' "$*"; }
# stop "what is wrong" "what to do, one line each..."
stop() {
  printf '\nSTOPPED: %s\n' "$1"; shift
  for line in "$@"; do printf '  %s\n' "$line"; done
  printf '\nNothing was built. Fix the point above and run the same command again.\n'
  exit 1
}
have() { command -v "$1" >/dev/null 2>&1; }

case "$MODE" in
  check|sim|phone|store) ;;
  *) say "Unknown word: $MODE"; say "Use one of: tool/build-ios.sh   |   tool/build-ios.sh sim   |   tool/build-ios.sh phone   |   tool/build-ios.sh store"; exit 1 ;;
esac

# ------------------------------------------------------------------ the shop the app talks to
DEFINE=""
if [ -n "$SPORTA_BASE" ]; then
  SPORTA_BASE="${SPORTA_BASE%/}"
  case "$SPORTA_BASE" in
    https://*) ;;
    http://127.0.0.1*|http://localhost*)
      [ "$MODE" = "sim" ] || [ "$MODE" = "check" ] || stop "SPORTA_BASE is an address on this Mac ($SPORTA_BASE)." \
        "An iPhone cannot reach it: 127.0.0.1 on a phone is the phone itself." \
        "Use it with the Simulator (tool/build-ios.sh sim), or give the test shop an https address." ;;
    *) stop "SPORTA_BASE must begin with https:// ($SPORTA_BASE)." \
        "The app refuses a shop that is not encrypted. The one exception is a shop on this Mac for the Simulator:" \
        "SPORTA_BASE=http://127.0.0.1:8096 tool/build-ios.sh sim" ;;
  esac
  DEFINE="--dart-define=SPORTA_BASE=$SPORTA_BASE"
fi

# ------------------------------------------------------------------ 1. a Mac
step "1. This computer"
if [ "$(uname -s)" != "Darwin" ]; then
  stop "This is not a Mac." \
    "An iPhone app can only be built on a Mac, with Apple's Xcode." \
    "Copy this folder to the MacBook (or clone the repository there) and run the same command in the Terminal app."
fi
say "A Mac: yes (macOS $(sw_vers -productVersion 2>/dev/null))"

# ------------------------------------------------------------------ 2. Xcode
step "2. Xcode (Apple's tool that builds iPhone apps)"
XCODE="$(xcodebuild -version 2>/dev/null | head -1)"
if [ -z "$XCODE" ]; then
  stop "Xcode is not installed, or the Mac is not pointed at it." \
    "1. Open the App Store on the Mac, search for Xcode, install it (free; it is large, allow an hour)." \
    "2. Open Xcode once, agree to the licence, and let it install the iOS part when it offers to." \
    "3. In Terminal run:  sudo xcode-select -s /Applications/Xcode.app/Contents/Developer" \
    "4. Then run:         sudo xcodebuild -runFirstLaunch"
fi
XCODE_MAJOR="$(printf '%s' "$XCODE" | sed -E 's/^Xcode ([0-9]+).*/\1/')"
case "$XCODE_MAJOR" in
  ''|*[!0-9]*) XCODE_MAJOR=0 ;;
esac
if [ "$XCODE_MAJOR" -lt 15 ]; then
  stop "$XCODE is too old (15 or newer is needed)." "Update Xcode in the App Store, open it once, then run this again."
fi
if ! xcodebuild -checkFirstLaunchStatus >/dev/null 2>&1; then
  stop "Xcode is installed but has not finished setting itself up." \
    "In Terminal run:  sudo xcodebuild -license accept" \
    "Then run:         sudo xcodebuild -runFirstLaunch"
fi
if ! xcodebuild -showsdks 2>/dev/null | grep -q iphoneos; then
  stop "Xcode has no iPhone part installed." \
    "Open Xcode, then Settings, then Components (or Platforms), and install iOS." \
    "Or in Terminal run:  xcodebuild -downloadPlatform iOS"
fi
say "$XCODE: yes, with the iPhone part"

# ------------------------------------------------------------------ 3. Flutter
step "3. Flutter (the tool the app is written with)"
if ! have flutter; then
  stop "Flutter is not installed (or Terminal cannot find it)." \
    "Easiest, if Homebrew is on the Mac:  brew install --cask flutter" \
    "Without Homebrew: follow https://docs.flutter.dev/get-started/install/macos/mobile-ios (download, unpack, add it to the PATH)." \
    "Then close Terminal, open it again, and run:  flutter doctor"
fi
FLUTTER="$(flutter --version --machine 2>/dev/null | sed -n 's/.*"frameworkVersion": *"\([^"]*\)".*/\1/p' | head -1)"
if [ -z "$FLUTTER" ]; then
  stop "Flutter is installed but does not answer." "In Terminal run:  flutter doctor   and follow what it says."
fi
older() { # is version $1 older than $2 (major.minor)?
  [ "$(printf '%s\n%s\n' "$1" "$2" | sort -t. -k1,1n -k2,2n | head -1)" = "$1" ] && [ "$(printf '%s' "$1" | cut -d. -f1,2)" != "$2" ]
}
if older "$(printf '%s' "$FLUTTER" | cut -d. -f1,2)" "$WRITTEN_WITH" && [ -z "$ANY_FLUTTER" ]; then
  stop "Flutter $FLUTTER is older than the one this app was written with ($WRITTEN_WITH)." \
    "In Terminal run:  flutter upgrade" \
    "(To try with this Flutter anyway, put ANY_FLUTTER=1 in front of the command.)"
fi
say "Flutter $FLUTTER: yes"

# ------------------------------------------------------------------ 4. CocoaPods
step "4. CocoaPods (a helper some apps need)"
if have pod; then
  say "CocoaPods $(pod --version 2>/dev/null): yes"
else
  say "CocoaPods: not installed. That is fine: this app's parts come as Swift packages and do not use it."
  say "Only if a build below stops and names CocoaPods, install it with:  brew install cocoapods"
fi

# ------------------------------------------------------------------ the one step that is done by hand, once
TEAM="$(sed -n 's/.*DEVELOPMENT_TEAM = \([A-Z0-9]\{6,\}\);.*/\1/p' "$PROJECT" 2>/dev/null | head -1)"
signing_steps() {
  say "  1. Xcode is opening the app's project now. (If it does not: open the file ios/Runner.xcworkspace in this folder.)"
  say "  2. Menu Xcode, then Settings, then Accounts: press + and sign in with your Apple ID. This is done once per Mac."
  say "  3. In the list on the left click the blue Runner at the top; in the middle choose the target Runner; open the tab"
  say "     Signing & Capabilities."
  say "  4. ONLY with a free Apple ID (no paid Apple Developer account): first change 'Bundle Identifier' on that page"
  say "     from $APP_ID to $APP_ID.tryout. Otherwise Apple ties the app's real id to the free account,"
  say "     and the paid account may be refused it later. With the paid account, leave the identifier as it is."
  say "  5. Tick 'Automatically manage signing' and choose your name in Team (a free Apple ID shows 'Personal Team')."
  say "  6. Close Xcode and run this command again."
}

if [ "$MODE" = "check" ]; then
  step "This Mac is ready."
  if [ -n "$TEAM" ]; then say "Signing: a team is chosen in Xcode ($TEAM)."; else say "Signing: no team is chosen yet. The first 'phone' or 'store' run opens Xcode and says what to click."; fi
  say ""
  say "Next, one of:"
  say "  tool/build-ios.sh sim      see the app in the iPhone Simulator on this Mac"
  say "  tool/build-ios.sh phone    put it on your own iPhone (connect it by cable first)"
  say "  tool/build-ios.sh store    make the file for the App Store (needs the paid Apple Developer account)"
  exit 0
fi

# ------------------------------------------------------------------ signing, for a real iPhone and for the App Store
# (the Simulator needs none)
if [ "$MODE" != "sim" ] && [ -z "$TEAM" ]; then
  step "One step by hand, once: tell Xcode who you are"
  say "Apple only lets an app on to an iPhone when it is signed with an Apple ID. Nothing is built yet."
  open "$APP/ios/Runner.xcworkspace" >/dev/null 2>&1
  signing_steps
  exit 2
fi

# ------------------------------------------------------------------ what can stop the build is looked at before the minutes are spent
ID=""
NUMBER=""
if [ "$MODE" = "phone" ]; then
  step "5. The iPhone"
  ID="$(flutter devices --machine 2>/dev/null | awk '
    /"id":/             { id = $0; sub(/.*"id": *"/, "", id); sub(/".*/, "", id) }
    /"targetPlatform":/ { ios = ($0 ~ /"ios"/) }
    /"emulator":/       { if (ios && $0 ~ /false/) print id; ios = 0 }' | head -1)"
  if [ -z "$ID" ]; then
    stop "No iPhone was found." \
      "1. Connect the iPhone to the Mac with its cable and unlock it." \
      "2. On the iPhone tap Trust when it asks about this computer." \
      "3. On the iPhone: Settings, Privacy & Security, Developer Mode: switch it on (the iPhone restarts once)." \
      "   Developer Mode only appears after the iPhone has been connected while Xcode is open." \
      "4. Keep the iPhone unlocked and run this again."
  fi
  say "iPhone found."
fi
if [ "$MODE" = "store" ]; then
  step "5. The app's identifier and build number"
  NOW_ID="$(sed -n 's/.*PRODUCT_BUNDLE_IDENTIFIER = \([^;]*\);.*/\1/p' "$PROJECT" | grep -v 'RunnerTests' | sort -u | tr '\n' ' ' | sed 's/ $//')"
  if [ "$NOW_ID" != "$APP_ID" ]; then
    stop "The project's identifier is '$NOW_ID', not $APP_ID." \
      "It was changed for a try-out with a free Apple ID. The App Store file must carry the real one:" \
      "open ios/Runner.xcworkspace, Runner, Signing & Capabilities, set Bundle Identifier back to $APP_ID," \
      "choose the paid team, close Xcode and run this again."
  fi
  if [ -n "$BUILD" ]; then
    case "$BUILD" in
      *[!0-9]*) stop "BUILD must be a whole number ($BUILD)." "For example:  BUILD=2 tool/build-ios.sh store" ;;
    esac
    NUMBER="--build-number=$BUILD"
  fi
  say "Identifier $APP_ID${BUILD:+, build number $BUILD}: yes"
fi

# ------------------------------------------------------------------ the app's packages and its tests
cd "$APP" || stop "The app's folder is not where this script expects it ($APP)."
step "6. The app's packages (flutter pub get)"
flutter pub get || stop "The app's packages could not be fetched." "Check the internet connection and run this again."

if [ -z "$SKIP_TESTS" ]; then
  step "7. The app's own tests (flutter test, about a minute)"
  flutter test || stop "A test of the app failed, so nothing was built." \
    "The lines above name the test. The app is not sent out with a failing test." \
    "(To build anyway, put SKIP_TESTS=1 in front of the command.)"
else
  step "7. The app's own tests: skipped (SKIP_TESTS=1)"
fi

# ------------------------------------------------------------------ the Simulator
if [ "$MODE" = "sim" ]; then
  step "8. The iPhone Simulator"
  open -a Simulator || stop "The Simulator app did not open." "Open Xcode, then menu Xcode, Open Developer Tool, Simulator. Then run this again."
  UDID=""
  for _ in $(seq 1 60); do
    UDID="$(xcrun simctl list devices 2>/dev/null | sed -n 's/.*(\([0-9A-Fa-f-]\{36\}\)) (Booted).*/\1/p' | head -1)"
    [ -n "$UDID" ] && break
    sleep 2
  done
  [ -n "$UDID" ] || stop "No iPhone started in the Simulator." "In the Simulator app choose File, Open Simulator, and any iPhone. Then run this again."
  say "An iPhone is running in the Simulator. The app is being built for it (the first time takes a few minutes)."
  say "When you have seen enough: click this window and press q."
  # shellcheck disable=SC2086
  flutter run -d "$UDID" $DEFINE || stop "The app did not start in the Simulator." "The lines above say why."
  exit 0
fi

if [ "$MODE" = "phone" ]; then
  step "8. Building for the iPhone (the first time takes several minutes)"
  # shellcheck disable=SC2086
  flutter build ios --release $DEFINE || stop "The build did not finish." \
    "The lines above say why. If they name signing, a certificate or a provisioning profile:" \
    "open ios/Runner.xcworkspace, Runner, Signing & Capabilities, and check that your team is chosen."
  step "9. Putting it on the iPhone"
  flutter install --release -d "$ID" || stop "The app was built but could not be put on the iPhone." \
    "Keep the iPhone unlocked and connected, and run this again."
  step "Done: Sporta is on the iPhone."
  say "The first time, the iPhone may say 'Untrusted Developer'. Then, on the iPhone: Settings, General,"
  say "VPN & Device Management, tap your Apple ID, tap Trust. The iPhone needs the internet for this."
  say "With a free Apple ID the app works for 7 days; run this command again to renew it."
  say "With the paid Apple Developer account it works for a year."
  exit 0
fi

# ------------------------------------------------------------------ the App Store
step "8. The file for the App Store (flutter build ipa; several minutes)"
# shellcheck disable=SC2086
flutter build ipa --release $DEFINE $NUMBER || stop "The App Store file was not made." \
  "The lines above say why. The usual reasons:" \
  "- the Apple ID in Xcode is not in the paid Apple Developer Program (a free Apple ID cannot make this file);" \
  "- the team in Signing & Capabilities is not the paid one (open ios/Runner.xcworkspace and choose it)."
step "Done: the file is in build/ios/ipa/"
ls "$APP"/build/ios/ipa/*.ipa 2>/dev/null
say "Send it to Apple with the free Transporter app (Mac App Store): open Transporter, sign in, drag the .ipa file in,"
say "press Deliver. What to fill in on Apple's site is in store/README.md."
say "Every file sent to Apple needs a higher build number than the last one: BUILD=2 tool/build-ios.sh store, then 3, ..."
exit 0
