import type { ReactNode } from "react";
import ClosedPill from "@/components/ClosedPill";
import { IconClock, IconPhone, IconTicket } from "@/components/icons";
import { IconGlobe, IconInstagram } from "@/components/icons-rare";
import { STATUS_AR, instagramUrl, telUrl, type PlaceFacts as Facts } from "@/lib/place-facts";
import { toArabicDigits } from "@/lib/place-kit";
import { keepTimes } from "@/lib/spoken-times";

/**
 * What a visitor checks before leaving the house: is it open, when, what it
 * costs, and who to ring («improve places knowlague shoug», 23 December). The
 * page said what a place is like and none of this.
 *
 * The facts come from data/place-facts.json, each with its sources, and a line
 * nobody could prove is not here. Drawn on the server for the place page (the
 * records never reach its script) and by her answer to «متى يفتح…».
 */

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
/** «2026-12» → «ديسمبر ٢٠٢٦» */
const monthAr = (checked: string) => {
  const [y, m] = checked.split("-");
  return `${MONTHS[Number(m) - 1]} ${toArabicDigits(y)}`;
};

function Row({ icon, name, children }: { icon: ReactNode; name: string; children: ReactNode }) {
  return (
    // Wraps: at 200% text the label took the row and its words were left 45px,
    // running past the box and taking the page sideways with them.
    <div className="flex flex-wrap items-start gap-3 py-2.5 text-sm">
      <dt className="flex shrink-0 items-center gap-2 font-semibold text-ink-900">
        {icon}
        {name}
      </dt>
      <dd className="min-w-[min(8rem,100%)] flex-1 text-pretty text-end leading-relaxed text-ink-700">{children}</dd>
    </div>
  );
}

const PILL =
  "inline-flex min-h-tap items-center gap-1.5 rounded-full border border-line-control bg-white px-3 text-sm font-semibold text-ink-900 transition hover:border-ink-900";

/** Its phone, its account, its own site: what can be pressed. */
export function FactLinks({ facts, name }: { facts: Facts; name: string }) {
  const number = facts.phone ?? facts.hotline;
  if (!number && !facts.instagram && !facts.website) return null;
  return (
    <ul role="list" className="flex flex-wrap gap-1.5">
      {number && (
        <li>
          <a href={telUrl(number)} className={PILL} aria-label={`اتصل على ${name}`}>
            <IconPhone className="size-4" aria-hidden="true" />
            <span dir="ltr">{toArabicDigits(number)}</span>
          </a>
        </li>
      )}
      {facts.instagram && (
        <li>
          <a href={instagramUrl(facts.instagram)} target="_blank" rel="noopener noreferrer" className={PILL} aria-label={`انستقرام ${name}`}>
            <IconInstagram className="size-4" aria-hidden="true" />
            انستقرام
          </a>
        </li>
      )}
      {facts.website && (
        <li>
          <a href={facts.website} target="_blank" rel="noopener noreferrer" className={PILL} aria-label={`موقع ${name}`}>
            <IconGlobe className="size-4" aria-hidden="true" />
            الموقع على النت
          </a>
        </li>
      )}
    </ul>
  );
}

/** «مسكّر», in front of everything else the page says. */
export function ClosedNotice({ closed, noteAr }: { closed: string; noteAr?: string }) {
  return (
    <div data-closed="" className="mt-3 flex flex-wrap items-start gap-3 rounded-3xl border border-line bg-white p-4 shadow-xs sm:p-5">
      <ClosedPill className="px-3 py-1 text-sm" />
      <div className="min-w-[min(10rem,100%)] flex-1 text-sm leading-relaxed text-ink-900">
        <p className="font-semibold">{closed}</p>
        {noteAr && <p className="mt-0.5 text-ink-700">{noteAr}</p>}
      </div>
    </div>
  );
}

/** The box on a place's page. Nothing at all when nothing could be proved. */
export default function PlaceFacts({ facts, name }: { facts: Facts; name: string }) {
  const said = facts.hoursAr || facts.entryAr || facts.noteAr || facts.phone || facts.hotline || facts.instagram || facts.website;
  if (!said || facts.status === "closed") return null;
  // «فاتح» is what every other place on the site is: only the ones that are not
  // simply open say what they are.
  const status = facts.status === "open" ? null : STATUS_AR[facts.status];
  return (
    <section data-place-facts="" aria-labelledby="before-heading" className="mt-3 rounded-3xl border border-line bg-white p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="before-heading" className="font-display text-lg font-bold text-ink-900">
          قبل لا تطلع
        </h2>
        {status && <span className="shrink-0 rounded-full bg-coral-100 px-2.5 py-0.5 text-xs font-semibold text-coral-800">{status}</span>}
      </div>
      {(facts.hoursAr || facts.entryAr) && (
        <dl className="mt-1 divide-y divide-line">
          {facts.hoursAr && (
            <Row icon={<IconClock className="size-5" />} name="الأوقات">
              {keepTimes(facts.hoursAr)}
            </Row>
          )}
          {facts.entryAr && (
            <Row icon={<IconTicket className="size-5" />} name="الدخول">
              {facts.entryAr}
            </Row>
          )}
        </dl>
      )}
      {facts.noteAr && <p className="mt-2 rounded-2xl bg-coral-50 px-3 py-2 text-sm leading-relaxed text-ink-900">{keepTimes(facts.noteAr)}</p>}
      <div className="mt-3 empty:hidden">
        <FactLinks facts={facts} name={name} />
      </div>
      {/* One string: Safari does not join «ب» to a word in another text node. */}
      <p className="mt-3 text-xs text-ink-500">{`تأكدنا منها آخر مرة ب${monthAr(facts.checked)}. برمضان والأعياد تتغيّر الأوقات.`}</p>
    </section>
  );
}
