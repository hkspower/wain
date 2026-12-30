import 'dart:async';

import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:wain/ai/call_controller.dart';
import 'package:wain/ai/keep_alive.dart';
import 'package:wain/app/app_state.dart';
import 'package:wain/data/catalogue.dart';
import 'package:wain/data/places.g.dart';
import 'package:wain/main.dart';
import 'package:wain/map/map_marks.dart';
import 'package:wain/map/pins.dart';

/// Fake agent session: drives the controller's events by hand.
class FakeSession implements AgentSession {
  void Function()? onConnected;
  void Function(bool)? onSpeaking;
  void Function({bool dropped})? onDisconnected;
  void Function(String)? onError;
  Map<String, ToolHandler> tools = {};
  String? startedAgent;

  /// Whether the controller asked the factory for the free call.
  bool? local;
  bool ended = false;
  bool disposed = false;
  Object? startError;
  Completer<void>? hold;

  @override
  void listen({
    required void Function() onConnected,
    required void Function(bool speaking) onSpeaking,
    required void Function({bool dropped}) onDisconnected,
    required void Function(String message) onError,
  }) {
    this.onConnected = onConnected;
    this.onSpeaking = onSpeaking;
    this.onDisconnected = onDisconnected;
    this.onError = onError;
  }

  @override
  Future<void> start({
    required String agentId,
    required Map<String, ToolHandler> tools,
  }) async {
    startedAgent = agentId;
    this.tools = tools;
    if (startError != null) throw startError!;
    await hold?.future;
  }

  /// What the agent on the line was told as background (agent_job.dart).
  final List<String> told = [];

  @override
  void tell(String text) => told.add(text);

  @override
  Future<void> end() async => ended = true;

  @override
  void dispose() => disposed = true;
}

/// A controller whose sessions are [FakeSession]s. Her agent is `agent_test`;
/// his is [salemAgentId], and null is the build's own — empty here, so his
/// calls are the free call unless a test names him an agent.
CallController testController({
  required List<FakeSession> sessions,
  void Function(String)? navigate,
  MicCheck? mic,
  Duration dial = const Duration(seconds: 20),
  void Function(FakeSession)? configure,
  CallKeepAlive? keepAlive,
  String? salemAgentId,
  bool Function()? isOffline,
}) {
  return CallController(
    keepAlive: keepAlive,
    isOffline: isOffline,
    sessionFactory: ({required bool local}) {
      final s = FakeSession()..local = local;
      configure?.call(s);
      sessions.add(s);
      return s;
    },
    places: kPlaces,
    indexOf: () => searchIndex,
    navigate: navigate ?? (_) {},
    checkMic: mic,
    dialTimeout: dial,
    shouqAgentId: 'agent_test',
    salemAgentId: salemAgentId,
  );
}

/// Pump the whole app at a route, phone-sized.
Future<void> pumpApp(WidgetTester tester, String location) async {
  tester.view.physicalSize = const Size(390 * 2, 844 * 2);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    WainApp(state: AppState.ephemeral(), initialLocation: location),
  );
  await tester.pump(const Duration(milliseconds: 300));
}

T read<T>(WidgetTester tester, Finder f) =>
    Provider.of<T>(tester.element(f.first), listen: false);

/// Records when the call asked to be kept alive, and when it let go — and, for
/// each start, whose call the notification would name and whether the Android
/// service was asked for at all (the free call asks only for the screen).
class FakeKeepAlive implements CallKeepAlive {
  final List<String> log = [];
  final List<({String title, bool background})> starts = [];
  bool get running => log.isNotEmpty && log.last == 'start';

  @override
  Future<void> start({required String title, bool background = true}) async {
    log.add('start');
    starts.add((title: title, background: background));
  }

  @override
  Future<void> stop() async => log.add('stop');
}

/// A map as it is drawn, and where on the screen a finger finds its places. The
/// marks are a picture with one pair of hands over all of it (wain_map.dart), so
/// a tap is a tap at a point, as it is for a visitor.
class MapSeen {
  final MapMarks marks;
  final Offset corner;
  MapSeen(WidgetTester t, {Finder? within})
    : this._(
        t,
        within == null
            ? find.byType(MapMarks)
            : find.descendant(of: within, matching: find.byType(MapMarks)),
      );
  MapSeen._(WidgetTester t, Finder f)
    : marks = t.widget<MapMarks>(f),
      corner = t.getTopLeft(f);

  int _of(String slug) => marks.places.indexWhere((p) => p.slug == slug);

  Set<String> get _all => {for (final p in marks.places) p.slug};
  Set<String> get pins => {
    for (final (i, p) in marks.places.indexed)
      if (marks.marks[i].pin) p.slug,
  };
  Set<String> get dots => _all.difference(pins);
  Set<String> get named => {
    for (final (i, p) in marks.places.indexed)
      if (marks.marks[i].name) p.slug,
  };

  /// The place being pointed at, or null.
  String? get chosen =>
      marks.active < 0 ? null : marks.places[marks.active].slug;

  /// The place itself: the tip of its pin, or the middle of its dot.
  Offset at(String slug) => corner + marks.spots[_of(slug)].at;

  /// The middle of what is drawn for it, which is where a finger goes.
  Offset middle(String slug) {
    final i = _of(slug);
    if (!marks.marks[i].pin) return at(slug);
    return corner +
        headOf(marks.spots[i], i == marks.active ? marks.grown : 1).at;
  }
}

/// A finger on a place of the map.
Future<void> tapPlace(WidgetTester t, String slug, {Finder? within}) async {
  await t.tapAt(MapSeen(t, within: within).middle(slug));
  await t.pump();
}

SemanticsNode get _semanticsRoot => RendererBinding
    .instance
    .renderViews
    .first
    .owner!
    .semanticsOwner!
    .rootSemanticsNode!;

/// Everything a screen reader is told about the screen, stop by stop.
List<SemanticsData> semanticsNodes() {
  final all = <SemanticsData>[];
  void walk(SemanticsNode node) {
    all.add(node.getSemanticsData());
    node.visitChildren((child) {
      walk(child);
      return true;
    });
  }

  walk(_semanticsRoot);
  return all;
}

/// Headings and buttons that hold other stops. Flutter joins text with no stop
/// of its own to whatever is around it, so «أبرز ما فيه» made a heading of the
/// whole page, and «حرّك الخريطة» one switch of it. The one that is meant to is a
/// place's card, with the button that sends it to the group on its corner.
List<String> swallowers() {
  final found = <String>[];
  void walk(SemanticsNode node, List<(String, List<String>)> over) {
    final data = node.getSemanticsData();
    final flags = data.flagsCollection;
    for (final (label, inside) in over) {
      final cards = RegExp(r'^رسّل .+ للربع$').hasMatch(data.label);
      if (data.label.isNotEmpty && data.label != label && !cards) {
        inside.add(data.label);
      }
    }
    final mine = (data.label, <String>[]);
    final counts = data.label.isNotEmpty && (flags.isHeader || flags.isButton);
    node.visitChildren((child) {
      walk(child, [...over, if (counts) mine]);
      return true;
    });
    if (mine.$2.isNotEmpty) {
      found.add('«${mine.$1}» holds ${mine.$2.length} other stops');
    }
  }

  walk(_semanticsRoot, const []);
  return found;
}
