import Link from "next/link";
import BackButton from "@/components/BackButton";
import SiteNav from "@/components/SiteNav";
import WainLogo from "@/components/WainLogo";

/**
 * The top of every page that is not the app itself: the way back at one end and
 * the logo at the other (22 December, the look he picked).
 *
 * A server component, so the logo costs no script. The row is the space the
 * floating back button used to have to itself (`data-back-spacer`: audit:padding
 * reads the page's rhythm from the block under it), so nothing moved down. From
 * `lg`, where the page has no tab bar under it, the same four ways into the app
 * take that end and the logo stands beside the button.
 */
export default function PageTop({ fallback = "/" }: { fallback?: string }) {
  return (
    <>
      <div
        data-back-spacer=""
        className="mx-auto flex h-13 max-w-6xl items-center justify-end gutter lg:justify-between lg:ps-20"
      >
        <Link href="/" aria-label="وين — الصفحة الرئيسية" className="inline-flex min-h-tap items-center px-2">
          <WainLogo className="h-[min(1.75rem,9vw)] w-auto" />
        </Link>
        <SiteNav />
      </div>
      <BackButton fallback={fallback} />
    </>
  );
}
