#!/bin/bash
# Checks tool/build-ios.sh without a Mac: the script is run against stand-ins for macOS, Xcode, Flutter and the Simulator, and what it
# says and does is read back. Nothing is built and nothing is installed. It runs on any machine with bash (Linux and macOS alike).
#
#   tool/build-ios-test.sh
#
# What it cannot check is whether the real Xcode and the real Flutter then build the app: that needs the Mac.
# shellcheck disable=SC2016,SC2001

HERE="$(cd "$(dirname "$0")" && pwd)"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
ok=0; bad=0
TEAM_LINE='				DEVELOPMENT_TEAM = AB12CD34EF;'

# ------------------------------------------------------------------ a copy of the app's folder, as far as the script looks at it
project() { # project [team] [identifier]
  mkdir -p "$T/app/tool" "$T/app/ios/Runner.xcodeproj" "$T/app/ios/Runner.xcworkspace" "$T/app/build/ios/ipa"
  cp "${BUILD_IOS_SCRIPT:-$HERE/build-ios.sh}" "$T/app/tool/build-ios.sh"   # BUILD_IOS_SCRIPT: a damaged copy, to see this test fail
  : > "$T/app/build/ios/ipa/Sporta.ipa"
  {
    echo "				PRODUCT_BUNDLE_IDENTIFIER = ${2:-kw.com.sporta.app};"
    echo "				PRODUCT_BUNDLE_IDENTIFIER = ${2:-kw.com.sporta.app}.RunnerTests;"
    [ "$1" = "team" ] && echo "$TEAM_LINE"
  } > "$T/app/ios/Runner.xcodeproj/project.pbxproj"
}

# ------------------------------------------------------------------ the stand-ins: each writes what it was asked to $T/calls
mkdir -p "$T/base" "$T/flutter" "$T/pod"
stub() { printf '#!/bin/bash\n%s\n' "$2" > "$1"; chmod +x "$1"; }
stub "$T/base/uname" 'echo "${FAKE_OS:-Darwin}"'
stub "$T/base/sw_vers" 'echo 15.2'
stub "$T/base/sleep" ':'
stub "$T/base/open" 'echo "open $*" >> "$CALLS"; [ -z "$FAKE_NO_OPEN" ]'
stub "$T/base/xcodebuild" 'echo "xcodebuild $*" >> "$CALLS"
case "$1" in
  -version) [ -n "$FAKE_XCODE" ] || exit 1; echo "Xcode $FAKE_XCODE"; echo "Build version 16C5032a" ;;
  -checkFirstLaunchStatus) [ -z "$FAKE_FIRST_LAUNCH" ] ;;
  -showsdks) [ -n "$FAKE_NO_IOS" ] || printf "iOS SDKs:\n\tiOS 18.2  -sdk iphoneos18.2\n" ;;
esac'
stub "$T/base/xcrun" 'echo "xcrun $*" >> "$CALLS"
[ -n "$FAKE_SIM" ] && echo "    iPhone 16 Pro (1B2C3D4E-0000-4AAA-8BBB-123456789ABC) (Booted)"
echo "    iPhone SE (3rd generation) (9F9F9F9F-1111-4CCC-8DDD-ABCDEFABCDEF) (Shutdown)"'
stub "$T/flutter/flutter" 'echo "flutter $*" >> "$CALLS"
case "$1 $2" in
  "--version --machine") printf "{\n  \"frameworkVersion\": \"%s\",\n  \"channel\": \"stable\"\n}\n" "${FAKE_FLUTTER:-3.50.3}" ;;
  "pub get") [ -z "$FAKE_PUB_FAILS" ] ;;
  "test "*|"test ") [ -z "$FAKE_TEST_FAILS" ] ;;
  "devices --machine") cat "$FAKE_DEVICES" ;;
  "build ios"|"build ipa"|"run -d") [ -z "$FAKE_BUILD_FAILS" ] ;;
  "install --release") [ -z "$FAKE_INSTALL_FAILS" ] ;;
esac'
stub "$T/pod/pod" 'echo 1.16.2'

# what `flutter devices --machine` prints on a Mac: the Mac itself, a simulator, and (in the second file) an iPhone on a cable
cat > "$T/no-phone.json" <<'JSON'
[
  {
    "name": "macOS",
    "id": "macos",
    "isSupported": true,
    "targetPlatform": "darwin",
    "emulator": false,
    "sdk": "macOS 15.2"
  },
  {
    "name": "iPhone 16 Pro",
    "id": "1B2C3D4E-0000-4AAA-8BBB-123456789ABC",
    "isSupported": true,
    "targetPlatform": "ios",
    "cpuArch": "arm64",
    "emulator": true,
    "sdk": "com.apple.CoreSimulator.SimRuntime.iOS-18-2 (simulator)"
  }
]
JSON
sed 's/^\]$//' "$T/no-phone.json" | sed '$d' > "$T/phone.json"
cat >> "$T/phone.json" <<'JSON'
  },
  {
    "name": "Sara's iPhone",
    "id": "00008110-001A2B3C4D5E801E",
    "isSupported": true,
    "targetPlatform": "ios",
    "cpuArch": "arm64",
    "emulator": false,
    "sdk": "iOS 18.2 22C152"
  }
]
JSON

# ------------------------------------------------------------------ running one case
# go "<settings>" <words for the script...>   settings: FAKE_... and the script's own (BUILD=2, SPORTA_BASE=...), separated by spaces;
#                                             "no-flutter" and "no-pod" take that tool away
go() {
  local settings="$1"; shift
  local path="$T/base:$T/flutter:$T/pod:/usr/bin:/bin" vars=() word
  for word in $settings; do
    case "$word" in
      no-flutter) path="${path/$T\/flutter:/}" ;;
      no-pod) path="${path/$T\/pod:/}" ;;
      *) vars+=("$word") ;;
    esac
  done
  : > "$T/calls"
  OUT="$(env -i PATH="$path" HOME="$T" CALLS="$T/calls" FAKE_XCODE=16.2 FAKE_DEVICES="$T/phone.json" "${vars[@]}" /bin/bash "$T/app/tool/build-ios.sh" "$@" 2>&1)"
  CODE=$?
  CALLS_NOW="$(cat "$T/calls")"
}
check() { # check "name" <command that must succeed>
  local name="$1"; shift
  if "$@"; then ok=$((ok + 1)); echo "  ok   $name"; else bad=$((bad + 1)); echo "  FAIL $name"; echo "$OUT" | sed 's/^/         | /' | tail -12; echo "$CALLS_NOW" | sed 's/^/         > /'; fi
}
code() { [ "$CODE" -eq "$1" ]; }
says() { printf '%s' "$OUT" | grep -qF -- "$1"; }
silent() { ! says "$1"; }
did() { printf '%s\n' "$CALLS_NOW" | grep -qxF -- "$1"; }
never() { ! printf '%s\n' "$CALLS_NOW" | grep -qE -- "$1"; }
built_nothing() { never '^flutter (build|run|install|pub|test)'; }
order() { # the calls named appear in this order
  local last=0 line n
  for line in "$@"; do
    n="$(printf '%s\n' "$CALLS_NOW" | grep -nxF -- "$line" | head -1 | cut -d: -f1)"
    [ -n "$n" ] && [ "$n" -gt "$last" ] || return 1
    last="$n"
  done
}

echo; echo "What is missing is said in plain words, and nothing is built"
project team
go "FAKE_OS=Linux" phone
check "not a Mac: it stops and says an iPhone app needs a Mac" code 1; check "  ... in those words" says "This is not a Mac."; check "  ... and nothing is built" built_nothing
go "FAKE_XCODE=" phone
check "no Xcode: it stops and says where to get it" code 1; check "  ... the App Store, and the command that points the Mac at it" says "sudo xcode-select -s /Applications/Xcode.app/Contents/Developer"; check "  ... and nothing is built" built_nothing
go "FAKE_XCODE=14.3" phone
check "an old Xcode: it stops and says to update" says "Xcode 14.3 is too old"
go "FAKE_FIRST_LAUNCH=1" phone
check "Xcode not set up yet: it names the two commands" says "sudo xcodebuild -runFirstLaunch"; check "  ... and stops" code 1
go "FAKE_NO_IOS=1" phone
check "Xcode without its iPhone part: it says how to add it" says "xcodebuild -downloadPlatform iOS"
go "no-flutter" phone
check "no Flutter: it stops and says how to install it" says "brew install --cask flutter"; check "  ... and stops" code 1
go "FAKE_FLUTTER=3.24.5" phone
check "an old Flutter: it stops and says flutter upgrade" says "flutter upgrade"; check "  ... naming both versions" says "Flutter 3.24.5 is older than the one this app was written with (3.50)"; check "  ... and nothing is built" built_nothing
go "FAKE_FLUTTER=3.24.5 ANY_FLUTTER=1" phone
check "  ... unless it is told to try anyway" did "flutter build ios --release"
go "FAKE_FLUTTER=3.9.2" phone
check "Flutter 3.9 is older than 3.50 (numbers, not letters)" says "is older than"
go "FAKE_FLUTTER=3.50.0" phone; check "Flutter 3.50.0 is new enough" code 0
go "FAKE_FLUTTER=4.1.0" phone; check "Flutter 4.1 is new enough" code 0
go "no-pod" phone
check "no CocoaPods: said, with the command, and the build goes on" says "brew install cocoapods"; check "  ... it is not a stop" code 0

echo; echo "With no word: a look at the Mac, and nothing else"
go ""
check "it ends well and names the three next commands" code 0; check "  ... sim" says "tool/build-ios.sh sim"; check "  ... phone" says "tool/build-ios.sh phone"; check "  ... store" says "tool/build-ios.sh store"
check "  ... it says a team is chosen" says "a team is chosen in Xcode (AB12CD34EF)"; check "  ... and it builds, fetches and tests nothing" built_nothing
project
go ""; check "without a team it says the first run will open Xcode" says "no team is chosen yet"
go "" nonsense; check "an unknown word is refused" code 1; check "  ... before anything is looked at" never '^(xcodebuild|flutter)'

echo; echo "The iPhone on a cable"
project
go "" phone
check "no team chosen in Xcode: it opens the project and lists the clicks" did "open $T/app/ios/Runner.xcworkspace"; check "  ... Signing & Capabilities" says "Signing & Capabilities"
check "  ... the free Apple ID's own identifier is named" says "kw.com.sporta.app.tryout"; check "  ... its own exit code" code 2; check "  ... and nothing is fetched, tested or built first" built_nothing
project team
go "FAKE_DEVICES=$T/no-phone.json" phone
check "no iPhone connected (a Mac and a simulator are not one): it stops" code 1; check "  ... and says cable, Trust, Developer Mode" says "Developer Mode"; check "  ... before the minute of tests" built_nothing
go "" phone
check "an iPhone: packages, tests, build, install, in that order" order "flutter pub get" "flutter test" "flutter build ios --release" "flutter install --release -d 00008110-001A2B3C4D5E801E"
check "  ... it ends well" code 0; check "  ... and says what the iPhone may ask (Untrusted Developer) and the 7 days" says "7 days"
go "FAKE_TEST_FAILS=1" phone
check "a failing test: nothing is built" code 1; check "  ... no build" never '^flutter (build|install)'; check "  ... it says so" says "A test of the app failed"
go "FAKE_TEST_FAILS=1 SKIP_TESTS=1" phone
check "SKIP_TESTS=1: the tests are not run and the build goes on" never '^flutter test'; check "  ... build" did "flutter build ios --release"
go "FAKE_PUB_FAILS=1" phone; check "packages that cannot be fetched: it stops before the tests" never '^flutter (test|build)'
go "FAKE_BUILD_FAILS=1" phone; check "a build that fails: nothing is installed" never '^flutter install'; check "  ... it stops" code 1
go "FAKE_INSTALL_FAILS=1" phone; check "an install that fails is said" says "could not be put on the iPhone"
go "SPORTA_BASE=https://test.sporta.example/" phone
check "another shop: its address is handed to the build, without the last slash" did "flutter build ios --release --dart-define=SPORTA_BASE=https://test.sporta.example"
go "SPORTA_BASE=http://192.168.1.20:8096" phone
check "a shop that is not https is refused" code 1; check "  ... with the reason" says "must begin with https://"; check "  ... before anything is built" built_nothing
go "SPORTA_BASE=http://127.0.0.1:8096" phone
check "a shop on the Mac is refused for an iPhone" says "An iPhone cannot reach it"

echo; echo "The file for the App Store"
go "" store
check "packages, tests, then flutter build ipa" order "flutter pub get" "flutter test" "flutter build ipa --release"; check "  ... it says where the file is" says "build/ios/ipa/"; check "  ... and how it is sent (Transporter)" says "Transporter"
check "  ... and it lists the file" says "Sporta.ipa"
go "BUILD=7" store; check "BUILD=7 becomes the build number" did "flutter build ipa --release --build-number=7"
go "BUILD=two" store; check "a build number that is not a number is refused" code 1; check "  ... before anything is fetched, tested or built" built_nothing
go "FAKE_BUILD_FAILS=1" store; check "a failed store build names the paid account" says "paid Apple Developer Program"
project team kw.com.sporta.app.tryout
go "" store
check "the try-out identifier is never sent to the App Store" code 1; check "  ... it says which identifier it found and which it wants" says "is 'kw.com.sporta.app.tryout', not kw.com.sporta.app"; check "  ... before anything is fetched, tested or built" built_nothing
go "" phone; check "  ... but the try-out identifier does go on to the owner's own iPhone" did "flutter install --release -d 00008110-001A2B3C4D5E801E"
project
go "" store; check "no team: the store build also starts with the Xcode step" code 2; check "  ... and builds nothing" built_nothing

echo; echo "The Simulator"
project
go "FAKE_SIM=1" sim
check "it opens the Simulator and runs the app on the iPhone that is running there" order "flutter pub get" "flutter test" "open -a Simulator" "flutter run -d 1B2C3D4E-0000-4AAA-8BBB-123456789ABC"; check "  ... with no team chosen in Xcode" code 0; check "  ... and Xcode is not opened for signing" never 'Runner.xcworkspace'
go "FAKE_SIM=1 SPORTA_BASE=http://127.0.0.1:8096" sim
check "a shop on this Mac is allowed in the Simulator" did "flutter run -d 1B2C3D4E-0000-4AAA-8BBB-123456789ABC --dart-define=SPORTA_BASE=http://127.0.0.1:8096"
go "" sim
check "no iPhone starts in the Simulator: it stops and says what to click" says "Open Simulator"; check "  ... it stops" code 1; check "  ... and runs nothing" never '^flutter run'
go "FAKE_SIM=1 FAKE_NO_OPEN=1" sim; check "the Simulator app that does not open is said" says "The Simulator app did not open"

echo
echo "$ok passed, $bad failed"
[ "$bad" -eq 0 ]
