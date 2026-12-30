import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../data/catalogue.dart';
import '../data/text_kit.dart';
import '../theme/app_theme.dart';
import '../theme/colors.dart';
import '../widgets/layout.dart';
import '../widgets/svg.dart';

/// عن وين. Copy is the site's; the third card differs on purpose. The site's
/// says «نرتّب الأماكن حسب قربها من موقعك» — true once, and not true of this
/// app, which never reads your position — so it names what the app does do.
class AboutScreen extends StatelessWidget {
  const AboutScreen({super.key});

  static const _cards = [
    ('pinsolid', 'من أهل الديرة', 'مختارة من ناس عايشين هني فعلاً.'),
    ('best', 'مو أي مكان', 'ما نحط إلا اللي يستاهل الروحة.'),
    ('send', 'رسّلها للربع', 'المكان بالوقت والموقع، جاهز للجروب.'),
  ];

  @override
  Widget build(BuildContext context) {
    final body = wainText(WainText.lg, color: WainColors.ink600, height: 1.75);
    final strong = wainText(
      WainText.lg,
      weight: FontWeight.w700,
      color: WainColors.ink900,
      height: 1.75,
    );
    return ListView(
      children: [
        PageColumn(
          maxWidth: 768,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Semantics(
                header: true,
                child: Text(
                  'شنو «وين»؟',
                  style: wainText(
                    WainText.s4xl,
                    weight: FontWeight.w700,
                    color: WainColors.ink900,
                  ),
                ),
              ),
              const SizedBox(height: 24),
              Text.rich(
                TextSpan(
                  style: body,
                  children: [
                    TextSpan(text: 'وين', style: strong),
                    const TextSpan(
                      text: ' كلمة نقولها كل يوم — في جروب العايلة، في جروب الربع، كل خميس من زمان: ',
                    ),
                    TextSpan(text: 'وين الطلعة اليوم؟', style: strong),
                  ],
                ),
              ),
              const SizedBox(height: 20),
              Text(
                '«وين» يجاوب على هالسؤال: دليل مختار لأحلى أماكن الكويت — المعالم، الأسواق اللي ريحتها هيل '
                'وزعفران، البحر، المتاحف والمولات. دوّر بنفسك، أو كلّم شوق، أو اكتب لسالم.',
                style: body,
              ),
              const SizedBox(height: 20),
              Text(
                'بصفحة كل مكان تلقى شنو يميّزه، وأحسن وقت له، ومستوى أسعاره — '
                'وما يبقى نقاش بالجروب إلا منو بيسوق.',
                style: body,
              ),
              const SizedBox(height: 32),
              for (final (icon, title, text) in _cards)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Panel(
                    padding: const EdgeInsets.all(16),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        IconTile(
                          icon,
                          size: 40,
                          iconSize: 20,
                          ground: WainColors.sun100,
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                title,
                                style: wainText(
                                  WainText.lg,
                                  weight: FontWeight.w600,
                                  color: WainColors.ink900,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                text,
                                style: wainText(
                                  WainText.sm,
                                  color: WainColors.ink500,
                                  height: 1.6,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              const SizedBox(height: 20),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: WainColors.sea400,
                  borderRadius: BorderRadius.circular(WainRadius.s3xl),
                  boxShadow: WainShadows.xs,
                ),
                child: Column(
                  children: [
                    Text(
                      '${countAr(openPlaces.length, kPlacesCount)} جاهز لك',
                      textAlign: TextAlign.center,
                      style: wainText(
                        WainText.s2xl,
                        weight: FontWeight.w700,
                        color: WainColors.ink900,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'من أبراج الكويت لين مقاهي المباركية.',
                      textAlign: TextAlign.center,
                      style: wainText(WainText.sm, color: WainColors.ink900),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 32),
              Center(
                child: FilledButton(
                  onPressed: () => context.go('/explore'),
                  style: primaryButton(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 24,
                      vertical: 12,
                    ),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Flexible(
                        child: Text(
                          'شوف كل الأماكن',
                          style: wainText(
                            WainText.lg,
                            weight: FontWeight.w600,
                            color: Colors.white,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      WainSvg.icon('go', size: 20, color: Colors.white),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 32),
              const Divider(color: WainColors.line),
              Wrap(
                alignment: WrapAlignment.center,
                spacing: 24,
                children: [
                  TextButton(
                    onPressed: () => context.push('/add'),
                    child: const Text('سجّل مكانك — مجاناً'),
                  ),
                  TextButton(
                    onPressed: () => context.push('/privacy'),
                    child: const Text('الخصوصية'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}
