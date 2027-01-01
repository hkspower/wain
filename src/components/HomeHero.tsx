import HeroPicture from "@/components/HeroPicture";
import HeroSun from "@/components/HeroSun";
import { HOME_HERO as H } from "@/lib/home-hero.g";

/**
 * The home screen's picture: the owner's own, with its sun as the button.
 *
 * It replaced a hand-drawn SVG skyline on 2 October, on request. It filled a
 * phone's first screen until 23 December; the home page is the list now, so
 * the picture is a band above it, and what the band shows is the middle of the
 * picture — the towers, the sun and the shore. The wordmark at its top is the
 * logo in the bar over it, and the sea at its foot is a colour the page already
 * has. The picture itself is not redrawn: the files hold the band's rows and
 * nothing else (H.band), since 1 January; until then this box clipped the
 * whole picture, which every visitor downloaded.
 *
 * **Everything on it is placed in the picture's own coordinates**, from the
 * generated module, so it lands on the same spot at every size: the inner box
 * is a size container, positions are % of it, sizes are `cqw` of its width. The
 * sun's disc is the link to شوق; the label sits on the part of the disc nothing
 * stands in front of (left of the Kuwait Towers, right of the Liberation
 * Tower's pod). `audit:home-hero` samples the master under it at 14 widths.
 */

export default function HomeHero() {
  // Where the label's centre is, as % of the sun link's own box — the link is
  // a square, so its height is its width, and the picture's height is
  // H.height / H.width of its width.
  const ratio = H.height / H.width;
  const linkTopW = (H.sun.y / 100) * ratio - H.sun.r / 100; // in picture widths
  const labelCx = ((H.label.x0 + H.label.x1) / 2 - (H.sun.x - H.sun.r)) / (2 * H.sun.r);
  const labelCy = (((H.label.y0 + H.label.y1) / 200) * ratio - linkTopW) / ((2 * H.sun.r) / 100);
  const labelW = (H.label.x1 - H.label.x0) / (2 * H.sun.r);
  const pct = (v: number) => `${(v * 100).toFixed(3)}%`;
  // The list's column: beside the map from `lg` (27rem and a 1.5rem gap, in
  // 72rem at most), 48rem at most under it, and the gutter off each side.
  const sizes = "(min-width: 1152px) 664px, (min-width: 1024px) calc(100vw - 488px), (min-width: 768px) 736px, (min-width: 640px) calc(100vw - 32px), calc(100vw - 20px)";

  return (
    <section
      aria-label="وين الطلعة اليوم؟"
      data-home-band=""
      className="relative overflow-hidden rounded-3xl"
      style={{ aspectRatio: `${H.width} / ${H.band.height}` }}
    >
      {/* AVIF first, and the WebP when the AVIF cannot be drawn — Safari's
          Lockdown Mode picks the AVIF and then refuses to decode it. */}
      <HeroPicture avif={H.avif} webp={H.webp} src={H.src} width={H.width} height={H.band.height} sizes={sizes} />
      {/* The whole picture's box, reaching past the band above and below: what
          lies on the picture is placed in its coordinates, not the band's. */}
      <div
        className="home-hero absolute inset-x-0"
        style={{ top: pct(-H.band.top / H.band.height), aspectRatio: `${H.width} / ${H.height}` }}
      >
        <HeroSun
          style={{
            left: `${H.sun.x - H.sun.r}%`,
            width: `${2 * H.sun.r}%`,
            top: `calc(${H.sun.y}% - ${H.sun.r}cqw)`,
          }}
          labelStyle={{ left: pct(labelCx), top: pct(labelCy), width: pct(labelW) }}
        />
      </div>
    </section>
  );
}
