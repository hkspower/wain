/// The call launcher: on the phone her tab draws (hers), and —
/// through [placeCall], the same tap — سالم's header on his chat (his, since
/// 14 October on his own agent). It does the gesture work inside the tap:
/// haptic now, and the microphone prompt is the controller's first step, so the
/// system sees a user gesture rather than a timer.
library;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../theme/colors.dart';
import '../widgets/layout.dart';
import '../widgets/svg.dart';
import 'call_controller.dart';
import 'config.dart';
import 'consent.dart';

class ShouqCallButton extends StatelessWidget {
  final double size;

  /// Runs after the call has been placed (e.g. her tab moves on to /search,
  /// where every call's answer appears).
  final VoidCallback? onTapped;
  const ShouqCallButton({super.key, this.size = 32, this.onTapped});

  @override
  Widget build(BuildContext context) {
    // Always shown: without an agent the call is the free one
    // (local_session.dart), not no call at all.
    final call = context.watch<CallController>();
    final ringing = call.active;
    Future<void> place() => placeCall(context, onTapped: onTapped);

    return Semantics(
      container: true,
      button: true,
      expanded: call.sheetOpen,
      label: 'كلّم شوق',
      child: HitArea(
        onTap: place,
        child: Material(
          // Green, as every phone's call button is, and green while the call
          // is up, with a ring round it: red is for hanging up, and this never
          // hangs up.
          color: WainColors.palm600,
          shape: CircleBorder(
            side: ringing
                ? const BorderSide(
                    color: WainColors.palm500,
                    width: 4,
                    strokeAlign: BorderSide.strokeAlignOutside,
                  )
                : BorderSide.none,
          ),
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: place,
            child: SizedBox(
              width: size,
              height: size,
              child: Center(
                // A call, not her face: a handset, and with the voice arcs on
                // the small one (the web's IconPhone and IconCall), so the
                // button says that a tap places one.
                child: WainSvg.icon(
                  size >= 80 ? 'phone' : 'call',
                  size: size * 0.48,
                  color: Colors.white,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The tap that places a call, whichever persona it is with: her button's, and
/// سالم's header's, so the two cannot drift apart.
Future<void> placeCall(
  BuildContext context, {
  CallPersona persona = CallPersona.shouq,
  VoidCallback? onTapped,
}) async {
  final call = context.read<CallController>();
  HapticFeedback.mediumImpact();
  // Asked once, before the microphone prompt — see ai/consent.dart — and only
  // when that persona's agent is recording the call. A free call keeps nothing
  // anywhere, so there is nothing to agree to. A «مو الحين» leaves the call
  // unplaced and the page where it was.
  if (!call.isFree(persona) && !await ensureAiConsent(context)) return;
  call.start(persona: persona);
  onTapped?.call();
}
