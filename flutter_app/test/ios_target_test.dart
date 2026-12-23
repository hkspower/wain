// iOS 16 and up, asked for on 1 October. No Xcode exists here, so the build
// itself is CI's to prove; what can be held here is that the project says 16
// in every place Xcode reads it, so the build cannot quietly target another.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  _uploadReadiness();
  test('every build configuration targets iOS 16', () {
    final pbx = File('ios/Runner.xcodeproj/project.pbxproj').readAsStringSync();
    final targets = RegExp(r'IPHONEOS_DEPLOYMENT_TARGET = ([0-9.]+);')
        .allMatches(pbx)
        .map((m) => m.group(1))
        .toList();
    expect(targets, isNotEmpty);
    expect(targets.toSet(), {'16.0'}, reason: '$targets');
  });

  test(
    'universal links: both hosts, wired into every Runner configuration',
    () {
      final ent = File('ios/Runner/Runner.entitlements').readAsStringSync();
      expect(
        ent,
        contains('<key>com.apple.developer.associated-domains</key>'),
      );
      expect(ent, contains('<string>applinks:www.wainkw.com</string>'));
      expect(ent, contains('<string>applinks:wainkw.com</string>'));
      final pbx = File('ios/Runner.xcodeproj/project.pbxproj')
          .readAsStringSync();
      expect(
        'CODE_SIGN_ENTITLEMENTS = Runner/Runner.entitlements;'
            .allMatches(pbx)
            .length,
        'INFOPLIST_FILE = Runner/Info.plist;'.allMatches(pbx).length,
      );
      final plist = File('ios/Runner/Info.plist').readAsStringSync();
      expect(
        RegExp(r'<key>FlutterDeepLinkingEnabled</key>\s*<false/>')
            .hasMatch(plist),
        isTrue,
      );
    },
  );

  test('iPhone only: no iPad target, no iPad orientations', () {
    final pbx = File('ios/Runner.xcodeproj/project.pbxproj').readAsStringSync();
    final families = RegExp(r'TARGETED_DEVICE_FAMILY = ([^;]+);')
        .allMatches(pbx)
        .map((m) => m.group(1))
        .toSet();
    expect(families, {'1'});
    expect(
      File('ios/Runner/Info.plist').readAsStringSync(),
      isNot(contains('UISupportedInterfaceOrientations~ipad')),
    );
  });

  test('and the framework plist agrees', () {
    final plist = File('ios/Flutter/AppFrameworkInfo.plist').readAsStringSync();
    expect(
      RegExp(r'<key>MinimumOSVersion</key>\s*<string>16\.0</string>')
          .hasMatch(plist),
      isTrue,
    );
  });
}

// What App Store Connect checks at upload, before any reviewer looks. Each one
// is a build that uploads and then turns «Invalid Binary» by email.
void _uploadReadiness() {
  final plist = File('ios/Runner/Info.plist').readAsStringSync();
  String? value(String key) =>
      RegExp('<key>$key</key>\\s*<string>([^<]*)</string>')
          .firstMatch(plist)
          ?.group(1);

  test('a call keeps its audio when the phone locks (UIBackgroundModes)', () {
    final modes = RegExp(
      r'<key>UIBackgroundModes</key>\s*<array>(.*?)</array>',
      dotAll: true,
    ).firstMatch(plist)?.group(1);
    expect(modes, isNotNull);
    expect(modes, contains('<string>audio</string>'));
    // Only audio: a fetch or processing mode is something the app would have
    // to justify to review, and nothing here uses one.
    expect(RegExp('<string>').allMatches(modes!).length, 1);
  });

  test('the microphone has a purpose string naming both of them', () {
    // iOS shows it at the prompt; one naming only her over his call is the
    // mix the two agents ended (14 October).
    expect(
      value('NSMicrophoneUsageDescription'),
      allOf(contains('شوق'), contains('سالم')),
    );
    // The free call (2 October) uses the phone's speech recognition; iOS
    // ends the app on first use without this key, the same way it did for a
    // missing microphone string.
    expect(value('NSSpeechRecognitionUsageDescription'), isNotEmpty);
    expect(
      value('NSSpeechRecognitionUsageDescription'),
      isNot(contains('شوق')),
    );
  });

  // flutter_webrtc, under livekit under elevenlabs_agents, calls
  // AVCaptureDevice for video in its own sources; a binary that references
  // the camera without NSCameraUsageDescription is refused (ITMS-90683),
  // whether or not the app ever opens it. The string says it never does.
  test('the camera has one too, and it says the app never opens it', () {
    expect(value('NSCameraUsageDescription'), contains('ما يفتح الكاميرا'));
  });

  test('export compliance is answered, so builds do not wait on it', () {
    expect(
      RegExp(r'<key>ITSAppUsesNonExemptEncryption</key>\s*<false/>')
          .hasMatch(plist),
      isTrue,
    );
  });

  // One 1024 for each way an iPhone can show icons; Xcode cuts the rest.
  test('the icon is there in light, dark and tinted, with no alpha', () {
    const set = 'ios/Runner/Assets.xcassets/AppIcon.appiconset';
    final contents = File('$set/Contents.json').readAsStringSync();
    final files = RegExp(r'"filename": "([^"]+)"')
        .allMatches(contents)
        .map((m) => m.group(1)!)
        .toList();
    expect(files, hasLength(3));
    expect(contents, contains('"value": "dark"'));
    expect(contents, contains('"value": "tinted"'));
    for (final f in files) {
      final png = File('$set/$f').readAsBytesSync();
      final side = png.buffer.asByteData();
      expect([side.getUint32(16), side.getUint32(20)], [1024, 1024], reason: f);
      // IHDR colour type at byte 25: 2 = RGB, 6 = RGBA, refused at upload.
      expect(png[25], 2, reason: f);
    }
  });

  test('the bundle id is the one the App Store record is made for', () {
    final pbx = File('ios/Runner.xcodeproj/project.pbxproj').readAsStringSync();
    final ids = RegExp(r'PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);')
        .allMatches(pbx)
        .map((m) => m.group(1))
        .where((id) => !id!.endsWith('.RunnerTests'))
        .toSet();
    expect(ids, {'com.wainkw.app'});
  });
}
