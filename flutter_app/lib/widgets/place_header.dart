import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../data/catalogue.dart';
import '../data/landmark_gate.dart';
import '../data/landmarks.g.dart';
import '../data/models.dart';
import '../data/text_kit.dart';
import '../share/directions.dart';
import '../theme/app_theme.dart';
import '../theme/art_index.g.dart';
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
/// decide an outing and the two things to do about it, in one box
/// (`PlaceView.tsx`).
///
/// The ground the drawing stands on is the line between the box's two halves:
/// the sky with the name over it, the sea with the facts under it (the owner's
/// pick, 23 December, after the home page's own picture).
class PlaceHeader extends StatelessWidget {
  final Place place;

  /// «رسّلها للربع»: bring the share panel, further down the page, into view.
  final VoidCallback onShare;

  const PlaceHeader({super.key, required this.place, required this.onShare});

  /// From here the box is a computer's: facts and buttons on one line.
  static const double wide = 600;

  @override
  Widget build(BuildContext context) {
    final picture = placePictureOf(place.slug);
    return ClipRRect(
      borderRadius: BorderRadius.circular(WainRadius.s3xl),
      child: ColoredBox(
        color: picture != null ? WainColors.sea400 : kPlaceTint,
        child: LayoutBuilder(
          builder: (context, box) {
            final w = box.maxWidth;
            if (picture != null) return _withPicture(picture, w);
            return _withDrawing(context, w);
          },
        ),
      ),
    );
  }

  /// The drawing stands beside the name. Its ground is at 40 of its 48 units,
  /// so it hangs a sixth of itself under the line. It draws the sea from its
  /// own ground, or its wave, to its foot; from there down it is painted here.
  Widget _withDrawing(BuildContext context, double w) {
    final isWide = w >= wide;
    // In large words the name has the whole line to itself, over the drawing:
    // beside it «المباركية» was broken in two.
    final over = !isWide && MediaQuery.textScalerOf(context).scale(1) > 1.3;
    final d = isWide ? 208.0 : (w * 0.36).clamp(104.0, 132.0);
    final inset = isWide ? 56.0 : 14.0;
    final side = isWide ? 28.0 : 16.0;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Stack(
          clipBehavior: Clip.none,
          alignment: AlignmentDirectional.bottomStart,
          children: [
            ConstrainedBox(
              constraints: BoxConstraints(minHeight: d * 5 / 6 + 16),
              child: Padding(
                padding: EdgeInsetsDirectional.fromSTEB(
                  side,
                  side,
                  over ? side : inset + d + (isWide ? 24 : 10),
                  over ? d * 5 / 6 + 12 : (isWide ? 20 : 16),
                ),
                child: Align(
                  alignment: AlignmentDirectional.bottomStart,
                  heightFactor: 1,
                  child: _Name(place: place, isWide: isWide),
                ),
              ),
            ),
            PositionedDirectional(
              end: inset,
              bottom: -d / 6,
              child: PlaceDrawing(place: place, size: d),
            ),
          ],
        ),
        Stack(
          children: [
            // A pixel up under the drawing's own water, or the seam between
            // the two shows as a pale hair. A place with no drawing yet has no
            // water to carry on.
            if (kPlaceMarkSlugs.contains(place.slug))
              Positioned.fill(
                top: d / 6 - 1,
                child: const ColoredBox(
                  key: ValueKey('header-sea'),
                  color: WainColors.sea400,
                ),
              ),
            Padding(
              padding: EdgeInsets.fromLTRB(
                side,
                d / 6 + 2,
                side,
                isWide ? 24 : 16,
              ),
              child: _Actions(place: place, onShare: onShare, isWide: isWide),
            ),
          ],
        ),
      ],
    );
  }

  /// A picture is not written on: whole at 3:2 over the name on a phone, and
  /// beside it on a tablet. There it is as tall as the words when they are the
  /// taller of the two, or strips of the box stood empty over and under it.
  Widget _withPicture(LandmarkPicture picture, double w) {
    final beside = w >= wide;
    final hero = PictureHero(
      place: place,
      picture: picture,
      radius: BorderRadius.zero,
      fill: beside,
    );
    if (beside) {
      return Stack(
        children: [
          Row(
            children: [
              Expanded(
                child: Padding(
                  padding: const EdgeInsetsDirectional.fromSTEB(28, 24, 20, 24),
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
              SizedBox(width: w / 2, height: w / 3),
            ],
          ),
          PositionedDirectional(
            end: 0,
            top: 0,
            bottom: 0,
            width: w / 2,
            child: hero,
          ),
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
                color: WainColors.ink900,
              ),
            ),
          ),
          // The dots of a last «ي» hang under their line, and «الدولي»'s stood on
          // the English name. They hang lower in large words.
          SizedBox(height: MediaQuery.textScalerOf(context).scale(6)),
          Directionality(
            textDirection: TextDirection.ltr,
            child: Text(
              place.name,
              textAlign: TextAlign.right,
              style: wainText(
                isWide ? WainText.base : WainText.sm,
                color: WainColors.ink600,
              ),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              WainSvg.icon('pinsolid', size: 16, color: WainColors.coral600),
              const SizedBox(width: 6),
              Flexible(
                child: Text(
                  place.areaAr,
                  style: wainText(WainText.sm, color: WainColors.ink700),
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
          if (place.rating != null && place.closed == null)
            _Chip(
              toArabicNumber(place.rating!),
              says: 'التقييم ${toArabicNumber(place.rating!)} من ٥',
              icon: WainSvg.icon('star', size: 14, color: WainColors.sun500),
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
    // Nobody is sent to a place that has closed, or asked to bring the group.
    if (place.closed != null) return chips;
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
        backgroundColor: WainColors.ink900,
        foregroundColor: Colors.white,
        shape: shape,
      ),
      icon: WainSvg.icon('open', size: 18, color: Colors.white),
      label: label('الاتجاهات'),
    );
    final share = FilledButton.icon(
      key: const ValueKey('header-share'),
      onPressed: () {
        HapticFeedback.selectionClick();
        onShare();
      },
      style: FilledButton.styleFrom(
        minimumSize: const Size(0, 48),
        padding: EdgeInsets.symmetric(horizontal: isWide ? 24 : 12),
        backgroundColor: Colors.white,
        foregroundColor: WainColors.ink900,
        shape: shape,
      ),
      icon: WainSvg.icon('send', size: 18, color: WainColors.ink900),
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

/// A chip on the header's sea: a fact in words.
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
        color: Colors.white,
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
                color: WainColors.ink900,
              ),
            ),
          ),
        ],
      ),
    ),
  );
}
