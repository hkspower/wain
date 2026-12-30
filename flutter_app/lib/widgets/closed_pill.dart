import 'package:flutter/material.dart';

import '../theme/app_theme.dart';
import '../theme/colors.dart';
import 'svg.dart';

/// «مسكّر», on a place nobody can go to: on its card, its row in the results, the
/// map's card and the top of its page (`ClosedPill.tsx`). How it was rated is
/// not the news, so it stands where the rating would.
class ClosedPill extends StatelessWidget {
  final double size;

  /// No taller than a line of its own words, where a line is all the room there
  /// is (the map's card, whose height is worked out from its lines).
  final bool inLine;
  const ClosedPill({super.key, this.size = WainText.xs, this.inLine = false});

  @override
  Widget build(BuildContext context) {
    // The round ends grow with the words, and so does the room beside them.
    final beside = MediaQuery.textScalerOf(context).scale(size * 2 / 3);
    return Container(
      padding: EdgeInsets.symmetric(
        horizontal: beside,
        vertical: inLine ? 0 : 2,
      ),
      decoration: BoxDecoration(
        color: WainColors.ink900,
        borderRadius: BorderRadius.circular(99),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          WainSvg.icon('closed', size: beside * 1.6, color: Colors.white),
          SizedBox(width: beside / 2),
          Text(
            'مسكّر',
            style: wainText(size, weight: FontWeight.w600, color: Colors.white),
          ),
        ],
      ),
    );
  }
}
