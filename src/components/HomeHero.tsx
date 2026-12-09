import { HeroPicture } from "@/components/HomeLazy";
import HeroSun from "@/components/HeroSun";
import { HOME_HERO as H } from "@/lib/home-hero.g";

/**
 * The home page's hero: one finished picture, with its sun as the button.
 *
 * It replaced a hand-drawn SVG skyline (`KuwaitSkyline`, 1,058 lines, git has
 * it) on 2 October, on request: the owner supplied the illustration and asked
 * for it as it is. So the wordmark and «وين الطلعة اليوم؟» are in the picture,
 * and on the page they are only for a screen reader — drawing them a second
 * time would put two of each on screen.
 *
 * **The picture is never cropped.** Below `sm` it is the full width. From
 * `sm` it stands at the screen's height, centred, with its edge colours
 * (`H.edge`) carried out to the sides, so the sun is on the first screen and
 * the places on the second (owner, 9 December). From 2 October to 9 December
 * it was the full width on a computer too, about two and a half screens tall,
 * and at 1280×800 the places started 2,347px down. Cropping it to fill a wide
 * screen would cut the wordmark or the sea, whichever end lost.
 *
 * **Everything on it is placed in the picture's own coordinates**, from the
 * generated module, so it lands on the same spot at every size: the box is a
 * size container, positions are % of it, sizes are `cqw` of its width. The
 * sun's disc is the link to /find; the label sits on the part of the disc
 * nothing stands in front of (left of the Kuwait Towers, right of the
 * Liberation Tower's pod). `audit:home-hero` samples the master under it at
 * 14 widths. Nothing else goes on the picture: «دوّر باسم المكان» sat on the
 * sea for a day and was moved under it on request — see app/page.tsx.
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
  // From `sm` the picture is at most 62rem × 9/16 ≈ 558px wide.
  const sizes = "(min-width: 640px) 560px, 100vw";

  return (
    <section className="relative overflow-hidden">
      {/* The picture's edge colours, carried out to the sides from `sm`, where
          the picture is narrower than the screen: the sky, the city, the
          shore and the sea run on instead of stopping at the picture's edge. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 max-sm:hidden"
        style={{ backgroundImage: `linear-gradient(to bottom, ${H.edge})` }}
      />
      {/* The picture says both; these say them to everyone who does not see it. */}
      <h1 className="sr-only">وين</h1>
      <p className="sr-only">وين الطلعة اليوم؟</p>

      {/* On a phone the bottom of the picture — the sea — is cut away so the
          place cards come up under the sun (2 October's full-height picture put
          them below the first screen). The picture itself is not redrawn: this
          box clips it, and the sun and label keep their positions in the
          picture's own coordinates. The cut fades out over its last sixteenth (below the sun) so
          the sea does not stop in a hard line. Kept to 68.5%, the waterline, so no boat tops hang at the edge (25 November). The picture's
          height; from `sm` the whole picture shows, at the screen's height. */}
      <div className="relative w-full overflow-hidden max-sm:aspect-[1080/1315] max-sm:[mask-image:linear-gradient(to_bottom,#000_94%,transparent)]">
        <div className="home-hero relative mx-auto aspect-[9/16] w-full sm:h-[clamp(28rem,calc(100svh-3rem),62rem)] sm:w-auto">
          {/* AVIF first, and the WebP when the AVIF cannot be drawn — Safari's
              Lockdown Mode picks the AVIF and then refuses to decode it. */}
          <HeroPicture avif={H.avif} webp={H.webp} src={H.src} width={H.width} height={H.height} sizes={sizes} />

          {/* The sun. Same name as the dial it replaces, so what it leads to is
              said once, in the link, for the visitor who hears it. A button you
              can feel since 3 October — HeroSun.tsx. */}
          <HeroSun
            style={{
              left: `${H.sun.x - H.sun.r}%`,
              width: `${2 * H.sun.r}%`,
              top: `calc(${H.sun.y}% - ${H.sun.r}cqw)`,
            }}
            labelStyle={{ left: pct(labelCx), top: pct(labelCy), width: pct(labelW) }}
          />
        </div>
      </div>
    </section>
  );
}
