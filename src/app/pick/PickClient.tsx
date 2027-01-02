"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AddToCalendar from "@/components/AddToCalendar";
import ClosedPill from "@/components/ClosedPill";
import PlaceIcon from "@/components/PlaceIcon";
import SearchMap from "@/components/SearchMap";
import { IconCheck, IconPinSolid, IconSend, IconStar } from "@/components/icons";
import { haptic } from "@/lib/haptics";
import { PLACE_TINT, VOTES_COUNT, countAr, getCategory, toArabicNumber } from "@/lib/place-kit";
import { PRICE_LABEL } from "@/lib/place-words";
import { usePlaces } from "@/lib/usePlaces";
import { castVote, leader, myVote, readVotes, type Tally } from "@/lib/votes";
import {
  invitePassed,
  inviteUrl,
  mapsUrl,
  planPhrase,
  readShortlist,
  shareHangout,
  shortlistTitle,
  shortlistVoteMessage,
  type Day,
  type ShareOutcome,
  type WhenId,
} from "@/lib/hangout";

/**
 * The other end of «خلّهم يختارون» — the shortlist a friend sent.
 *
 * The places, numbered as the message numbered them, on one map; and under
 * each one the reply that ends the thread, «أنا مع ٢», as a tap. Nothing is
 * counted here — there is no server to count on, and the group is already
 * counting in its own chat, which is where the votes go.
 *
 * Read after mount, like InviteBanner: the export is one HTML file for
 * everybody, so the query string and the clock do not exist at build time.
 * Its own route rather than a mode of /search, because /search is a search —
 * its list, its answer and its share panel would all be about a query nobody
 * typed.
 */
export default function PickClient() {
  const { places } = usePlaces();
  const [read, setRead] = useState<{ slugs: string[]; when: WhenId | null; day: Day | null; poll: string | null } | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [voted, setVoted] = useState<{ slug: string; outcome: ShareOutcome } | null>(null);
  const [busy, setBusy] = useState(false);
  // The group's count, when the link carries a poll (lib/votes.ts). Read on
  // arrival and every twenty seconds while the page is in front of someone,
  // so a friend's vote shows without a reload; nothing at all for an old
  // link with no poll, or when the server cannot be reached.
  const [tally, setTally] = useState<Tally | null>(null);
  const [mine, setMine] = useState<string | null>(null);
  const poll = read?.poll ?? null;
  const slugsKey = read?.slugs.join(",") ?? "";
  useEffect(() => {
    if (!poll || !slugsKey) return;
    setMine(myVote(poll));
    const options = slugsKey.split(",");
    let live = true;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      void readVotes(poll, options).then((t) => { if (live && t) setTally(t); });
    };
    refresh();
    const timer = setInterval(refresh, 20_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [poll, slugsKey]);

  useEffect(() => {
    const known = new Set(places.map((p) => p.slug));
    setRead(readShortlist(window.location.search, (s) => known.has(s)));
    setNow(new Date());
  }, [places]);

  const list = useMemo(
    () => (read?.slugs ?? []).flatMap((s) => places.find((p) => p.slug === s) ?? []),
    [read, places]
  );

  if (!read || !now) return null;
  const when = read.when;
  const day = read.day;
  const passed = when ? invitePassed(when, now, day) : false;
  const phrase = when ? planPhrase(when, day, now) : "";

  const vote = async (i: number) => {
    if (busy) return;
    const place = list[i];
    setBusy(true);
    setActive(place.slug);
    haptic("tap");
    // The vote carries the place's own link, so the chat ends up holding the
    // winner's plan the way a single proposal would have.
    const url = when ? inviteUrl(place, when, window.location.origin, day) : undefined;
    // Counted first, and not waited on: the share sheet holds the page until
    // it closes, and the count is worth showing the moment it is in.
    if (poll) {
      setMine(place.slug);
      void castVote(poll, place.slug, read.slugs).then((t) => t && setTally(t));
    }
    const outcome = await shareHangout({ text: shortlistVoteMessage(place, i, when, url, day), title: shortlistTitle() });
    if (outcome === "shared" || outcome === "whatsapp" || outcome === "copied") haptic("success");
    setVoted({ slug: place.slug, outcome });
    setBusy(false);
  };

  // A link with fewer than two places that exist is not a shortlist — a
  // place renamed since, or a link cut short in a forward.
  if (list.length < 2) {
    return (
      <div className="mx-auto max-w-3xl gutter py-2 sm:py-3">
        <h1 className="font-display text-2xl font-bold text-ink-900">ما لقينا الأماكن اللي بالرابط</h1>
        <p className="mt-2 text-ink-600">يمكن الرابط انقص وهو ينرسل. اطلبه من ربعك مرة ثانية، أو دوّر بنفسك.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            href="/search/"
            className="inline-flex min-h-11 items-center rounded-xl bg-coral-600 px-5 text-sm font-semibold text-white transition hover:bg-coral-700"
          >
            دوّر
          </Link>
          <Link
            href="/salem/"
            className="inline-flex min-h-11 items-center rounded-xl border border-line-control bg-white px-5 text-sm font-semibold text-ink-900 transition hover:border-ink-900"
          >
            اسأل سالم
          </Link>
        </div>
      </div>
    );
  }

  const top = leader(tally);
  const category = getCategory(list[0].category);
  const ask = category ? `${category.ar} ${list[0].areaAr}` : list[0].areaAr;

  return (
    <div className="mx-auto max-w-3xl gutter py-2 sm:py-3">
      <h1 className="font-display text-2xl font-bold text-ink-900 sm:text-3xl">
        {passed ? "الوقت اللي اختاروه عدّى" : "ربعك يختارون"}
      </h1>
      <p className="mt-1 text-pretty text-ink-600">
        {when ? `وين نروح ${phrase}؟` : "وين نروح؟"} اختار واحد ورد عليهم.
      </p>
      {tally && tally.total > 0 && (
        <p className="mt-2 text-sm font-semibold text-ink-700" role="status" data-tally-summary="">
          {`صوّتوا: ${countAr(tally.total, VOTES_COUNT)}`}
          {top ? ` — الأكثر: ${list.find((p) => p.slug === top)?.nameAr ?? ""}` : " — متعادلين"}
        </p>
      )}

      <ol role="list" className="mt-4 space-y-3">
        {list.map((place, i) => {
          const replied = voted?.slug === place.slug;
          const chosen = mine === place.slug;
          const n = tally?.tally[place.slug] ?? 0;
          const share = tally && tally.total > 0 ? Math.round((n / tally.total) * 100) : 0;
          return (
            <li
              key={place.slug}
              // A mouse only — a finger's pointerenter at touchstart moved the
              // map under the tap, and iOS then swallows the click (see
              // SalemChat's rail, 8 October).
              onPointerEnter={(e) => e.pointerType === "mouse" && setActive(place.slug)}
              // One card: the map's own (a drawing, its name, where it is), and the
              // vote under it. It was a card inside a box between a grey column
              // and a button, which left the place 205px of a phone's 390.
              className={`flex flex-wrap items-center gap-3 rounded-3xl border bg-white p-4 shadow-xs transition sm:p-5 ${
                active === place.slug || chosen ? "border-coral-600" : "border-line"
              }`}
            >
              <div className="relative flex min-w-0 flex-[1_1_16rem] items-center gap-3">
                <span aria-hidden="true" className={`relative grid size-[68px] shrink-0 place-items-center rounded-2xl ${PLACE_TINT}`}>
                  <PlaceIcon slug={place.slug} colour className="size-[48px]" />
                  {/* The number the message gave it: «أنا مع ٢». */}
                  <span className="absolute -start-1.5 -top-1.5 grid size-[26px] place-items-center rounded-full bg-ink-900 font-display text-sm font-bold leading-none text-white ring-2 ring-white">
                    {["١", "٢", "٣"][i]}
                  </span>
                </span>
                <div className="min-w-0 flex-1">
                  {/* The link's box is this whole half of the card. */}
                  <Link href={`/places/${place.slug}/`} className="after:absolute after:inset-0 after:rounded-2xl">
                    <h2 className="font-display text-base font-bold leading-snug text-ink-900">{place.nameAr}</h2>
                  </Link>
                  <p className="mt-0.5 text-pretty text-xs text-ink-600">{place.taglineAr}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-ink-600">
                    <IconPinSolid className="size-3 shrink-0 text-coral-600" />
                    <span className="font-medium text-ink-700">{place.areaAr}</span>
                    {/* Shut since the group was asked: it says so, and has no price. */}
                    {place.closed ? (
                      <ClosedPill />
                    ) : (
                      <>
                        <span aria-hidden="true" className="size-[3px] rounded-full bg-ink-400" />
                        <span className="sr-only">مستوى الأسعار: </span>
                        {PRICE_LABEL[place.priceLevel]}
                        {place.rating !== undefined && (
                          <span role="img" aria-label={`التقييم ${toArabicNumber(place.rating)} من ٥`} className="ms-1 flex items-center gap-0.5 font-semibold text-ink-800">
                            <IconStar className="size-3 text-coral-600" />
                            {toArabicNumber(place.rating)}
                          </span>
                        )}
                      </>
                    )}
                  </p>
                </div>
              </div>
              {/* Beside the place on a computer, under it on a phone, where the
                  count has a width of its own: the buttons were as wide as
                  «صوتين» or «ما فيه أصوات» left them. */}
              <div className="flex flex-[1_1_9rem] flex-wrap items-center gap-x-3 gap-y-1.5 sm:max-w-40">
                <button
                  type="button"
                  onClick={() => vote(i)}
                  disabled={busy || passed}
                  aria-label={`أنا مع ${["١", "٢", "٣"][i]}: ${place.nameAr}`}
                  aria-pressed={poll ? chosen : undefined}
                  className={`inline-flex min-h-11 flex-[1_1_9rem] items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition disabled:opacity-50 sm:flex-[1_0_100%] ${
                    replied || chosen ? "bg-coral-100 text-coral-800 ring-1 ring-coral-600" : "bg-coral-600 text-white hover:bg-coral-700"
                  }`}
                >
                  {replied || chosen ? <IconCheck className="size-4" /> : <IconSend className="size-4" />}
                  {replied ? "رديت" : chosen ? "صوتك هني" : "أنا معه"}
                </button>
                {tally && (
                  <span className="flex flex-[0_0_6rem] flex-col gap-1.5 sm:flex-[1_0_100%]">
                    <span className="text-center text-xs font-semibold text-ink-600" data-tally={place.slug}>
                      {countAr(n, VOTES_COUNT)}
                    </span>
                    {tally.total > 0 && (
                      <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-sand-200">
                        <span
                          className={`block h-full rounded-full ${top === place.slug ? "bg-coral-600" : "bg-sand-500"}`}
                          style={{ width: `${share}%` }}
                        />
                      </span>
                    )}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {voted?.outcome === "copied" && (
        <p className="mt-3 text-sm text-ink-600" role="status">نسخنا ردّك — الصقه بالجروب.</p>
      )}
      {voted?.outcome === "failed" && (
        <p className="mt-3 text-sm text-ink-600" role="alert">ما قدرنا نرسل الرد — رد عليهم بالجروب.</p>
      )}
      {/* Having voted, the voter has a plan of their own to keep: the place
          they chose, at the list's time. */}
      {voted && voted.outcome !== "failed" && when && (() => {
        const chosen = list.find((p) => p.slug === voted.slug);
        return chosen ? (
          <AddToCalendar
            className="mt-3"
            place={chosen}
            when={when}
            day={day}
            phrase={phrase}
            url={inviteUrl(chosen, when, window.location.origin, day)}
            mapsUrl={mapsUrl(chosen)}
          />
        ) : null;
      })()}

      <div className="mt-6">
        <SearchMap places={list} active={active} onActive={setActive} />
      </div>

      {/* None of the three? The assistants are a tap away, already asked
          about something like the first one. */}
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-600">
        ولا واحد عاجبك؟
        <Link
          href={`/salem/?q=${encodeURIComponent(ask)}`}
          className="inline-flex min-h-10 items-center rounded-full border border-line-control bg-white px-4 text-sm font-semibold text-ink-900 transition hover:border-ink-900"
        >
          اسأل سالم عن غيرها
        </Link>
      </p>
    </div>
  );
}
