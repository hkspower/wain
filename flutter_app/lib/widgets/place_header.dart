import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../data/catalogue.dart';
import '../data/landmark_gate.dart';
import '../data/landmarks.g.dart';
import '../data/models.dart';
import '../data/text_kit.dart';
import '../share/directions.dart';
import '../theme/app_theme.dart';
import '../theme/colors.dart';
import 'art.dart';
import 'landmark_picture.dart';
import 'svg.dart';

const kSettingLabel = {
  'indoor': 'مكيّف',
  'outdoor': 'برا',
  'mixed': 'داخلي وبرا',
};

/// The top of a place's page: its drawing or picture, its name, the facts that
/// decide an outing and the two things to do about it, in one box (the owner's
/// pick, 22 December; `PlaceView.tsx`).
///
/// Unlike the site's, it has the round back button on it (router.dart), at the
/// start corner, where the name would be: the name goes under the button, and
/// the drawing beside both is larger for it.
class PlaceHeader extends StatelessWidget {
  final Place place;

  /// «رسّلها للربع»: bring the share panel, further down the page, into view.
  final VoidCallback onShare;

  const PlaceHeader({super.key, required this.place, required this.onShare});

  /// The back button is 48 tall, 16 down; 8 of air under it.
  static const double backRoom = 72;

  /// From here the box is a computer's: facts and buttons on one line.
  static const double wide = 600;

  @override
  Widget build(BuildContext context) {
    final picture = placePictureOf(place.slug);
    return ClipRRect(
      borderRadius: BorderRadius.circular(WainRadius.s3xl),
      child: DecoratedBox(
        decoration: BoxDecoration(gradient: placeGradient(place)),
        child: LayoutBuilder(
          builder: (context, box) {
            final w = box.maxWidth;
            if (picture != null) return _withPicture(picture, w);
            return _withDrawing(w);
          },
        ),
      ),
    );
  }

  /// The drawing stands beside the name, on a line across the box. Its ground
  /// is at 40 of its 48 units, so it hangs a sixth of itself under the line:
  /// a sea has room there.
  Widget _withDrawing(double w) {
    final isWide = w >= wide;
    final d = isWide ? 200.0 : (w * 0.4).clamp(112.0, 160.0);
    final inset = isWide ? 56.0 : 14.0;
    final side = isWide ? 28.0 : 16.0;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Stack(
          clipBehavior: Clip.none,
          children: [
            ConstrainedBox(
              constraints: BoxConstraints(minHeight: d * 5 / 6 + 16),
              child: Padding(
                padding: EdgeInsetsDirectional.fromSTEB(
                  side,
                  backRoom,
                  inset + d + 8,
                  isWide ? 20 : 14,
                ),
                child: _Name(place: place, isWide: isWide),
              ),
            ),
            PositionedDirectional(
              end: inset,
              bottom: -d / 6,
              child: PlaceDrawing(place: place, size: d),
            ),
          ],
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(side, d / 6 + 2, side, isWide ? 24 : 16),
          child: _Actions(place: place, onShare: onShare, isWide: isWide),
        ),
      ],
    );
  }

  /// A picture is not cut and not written on: whole at 3:2, over the name on a
  /// phone and beside it on a tablet.
  Widget _withPicture(LandmarkPicture picture, double w) {
    final hero = PictureHero(
      place: place,
      picture: picture,
      radius: BorderRadius.zero,
    );
    if (w >= wide) {
      return Row(
        children: [
          Expanded(
            child: Padding(
              padding: const EdgeInsetsDirectional.fromSTEB(
                28,
                backRoom,
                20,
                24,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _Name(place: place, isWide: true),
                  const SizedBox(height: 14),
                  _Actions(place: place, onShare: onShare),
                ],
              ),
            ),
          ),
          SizedBox(width: w / 2, child: hero),
        ],
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        hero,
        Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _Name(place: place),
              const SizedBox(height: 14),
              _Actions(place: place, onShare: onShare),
            ],
          ),
        ),
      ],
    );
  }
}

class _Name extends StatelessWidget {
  final Place place;
  final bool isWide;
  const _Name({required this.place, this.isWide = false});

  @override
  Widget build(BuildContext context) {
    // A long name comes down a step, or it is three lines beside the drawing.
    final long = place.nameAr.length > 18;
    // One stop for a screen reader, and the page's heading: the name, its
    // English and its area.
    return MergeSemantics(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Semantics(
            header: true,
            child: Text(
              place.nameAr,
              style: wainText(
                isWide
                    ? (long ? WainText.s4xl : WainText.s5xl)
                    : (long ? WainText.s2xl : WainText.s4xl),
                weight: FontWeight.w700,
                color: Colors.white,
              ),
            ),
          ),
          const SizedBox(height: 2),
          Directionality(
            textDirection: TextDirection.ltr,
            child: Text(
              place.name,
              textAlign: TextAlign.right,
              style: wainText(WainText.sm, color: WainColors.sea200),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              WainSvg.icon('pinsolid', size: 16, color: WainColors.sea300),
              const SizedBox(width: 6),
              Flexible(
                child: Text(
                  place.areaAr,
                  style: wainText(WainText.sm, color: WainColors.sea100),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Actions extends StatelessWidget {
  final Place place;
  final VoidCallback onShare;
  final bool isWide;
  const _Actions({
    required this.place,
    required this.onShare,
    this.isWide = false,
  });

  @override
  Widget build(BuildContext context) {
    final category = getCategory(place.category);
    // The facts are one stop, read in one go.
    final chips = Semantics(
      container: true,
      child: Wrap(
        spacing: 6,
        runSpacing: 6,
        children: [
          if (place.rating != null)
            _Chip(
              toArabicNumber(place.rating!),
              says: 'التقييم ${toArabicNumber(place.rating!)} من ٥',
              icon: WainSvg.icon('star', size: 14, color: WainColors.sun400),
            ),
          if (category != null) _Chip(category.ar),
          _Chip(
            kPriceLabel[place.priceLevel],
            says: 'مستوى الأسعار: ${kPriceLabel[place.priceLevel]}',
          ),
          _Chip(kSettingLabel[place.setting]!),
          // Only ever the positive: absent is «we do not know», never «no».
          if (place.shisha == true) const _Chip('فيه شيشة'),
        ],
      ),
    );
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(WainRadius.xl),
    );
    // Both words stay on one line at any text size, coming down to fit.
    Widget label(String t) =>
        FittedBox(fit: BoxFit.scaleDown, child: Text(t, maxLines: 1));
    final go = FilledButton.icon(
      key: const ValueKey('directions'),
      onPressed: () {
        HapticFeedback.selectionClick();
        openDirections(place);
      },
      style: FilledButton.styleFrom(
        minimumSize: const Size(0, 48),
        padding: EdgeInsets.symmetric(horizontal: isWide ? 24 : 12),
        backgroundColor: Colors.white,
        foregroundColor: WainColors.sea800,
        shape: shape,
      ),
      icon: WainSvg.icon('open', size: 18, color: WainColors.sea800),
      label: label('الطريق'),
    );
    final share = OutlinedButton.icon(
      key: const ValueKey('header-share'),
      onPressed: () {
        HapticFeedback.selectionClick();
        onShare();
      },
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(0, 48),
        padding: EdgeInsets.symmetric(horizontal: isWide ? 24 : 12),
        backgroundColor: Colors.white.withValues(alpha: 0.1),
        foregroundColor: Colors.white,
        side: BorderSide(color: Colors.white.withValues(alpha: 0.4)),
        shape: shape,
      ),
      icon: WainSvg.icon('send', size: 18, color: Colors.white),
      label: label('رسّلها للربع'),
    );
    if (isWide) {
      return Row(
        children: [
          Expanded(child: chips),
          const SizedBox(width: 16),
          go,
          const SizedBox(width: 8),
          share,
        ],
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        chips,
        const SizedBox(height: 14),
        Row(
          children: [
            Expanded(child: go),
            const SizedBox(width: 8),
            Expanded(child: share),
          ],
        ),
      ],
    );
  }
}

/// A chip on the dark box: a fact in words.
class _Chip extends StatelessWidget {
  final String text;
  final String? says;
  final Widget? icon;
  const _Chip(this.text, {this.says, this.icon});

  @override
  Widget build(BuildContext context) => Semantics(
    label: says,
    excludeSemantics: says != null,
    child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(99),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[icon!, const SizedBox(width: 4)],
          Flexible(
            child: Text(
              text,
              style: wainText(
                WainText.xs,
                weight: FontWeight.w600,
                color: Colors.white,
              ),
            ),
          ),
        ],
      ),
    ),
  );
}
