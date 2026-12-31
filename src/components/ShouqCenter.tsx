"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import CallKeys from "@/components/CallKeys";
import ShouqCallButton from "@/components/ShouqCallButton";
import { IconChat, IconSearch } from "@/components/icons";
import { IconKeypad, IconRecent, IconRepeat } from "@/components/icons-rare";
import { askShouq } from "@/lib/call-keys";
import { callWhen, clearCalls, onCalls, readCalls, type LoggedCall } from "@/lib/call-log";
import { FIND_DEFAULT, findLine, findMomentNow, type FindMoment } from "@/lib/find-moment";
import { haptic } from "@/lib/haptics";
import { SALEM_NAME, WAIN_AI_COPY, agentEnabledFor, salemHandoff } from "@/lib/wain-ai";
import { callAgentAvailable, onPhase } from "@/lib/wain-ai-bus";

/**
 * Her call centre (23 December: «make shoug call center»): the phone's screen
 * you call from. Hers first and biggest, سالم under her for whoever would sooner
 * write, six numbers for whoever would sooner not talk, and the last few calls.
 *
 * /callcenter/ and /find/ are the same screen, and /callcenter/ is its address.
 * They were a page of two tabs, with his whole chat mounted behind the second,
 * and a drawn phone over a photograph.
 */

/** What the static HTML cannot know: the hour, whether a call would reach her
 *  agent right now, and the calls this device has made. */
type Now = { moment: FindMoment; reachable: boolean; calls: LoggedCall[]; at: number };
const AT_NO_HOUR: Now = { moment: FIND_DEFAULT, reachable: false, calls: [], at: 0 };

export default function ShouqCenter({ onCall }: { onCall?: "search" }) {
  const router = useRouter();
  const keysHeading = useRef<HTMLHeadingElement>(null);
  const [now, setNow] = useState<Now>(AT_NO_HOUR);

  /* Read once the page is up, and again each minute, on coming back to the tab,
     and as a call starts and ends: a refusal for credits in the sheet over this
     page changes what the next tap reaches, and a call that has just ended is
     the first line of the list. */
  useEffect(() => {
    const read = () =>
      setNow({
        moment: findMomentNow(),
        reachable: agentEnabledFor("shouq") && callAgentAvailable(),
        calls: readCalls(),
        at: Date.now(),
      });
    read();
    const tick = window.setInterval(read, 60_000);
    const offs = [onCalls(read), onPhase(read)];
    document.addEventListener("visibilitychange", read);
    return () => {
      window.clearInterval(tick);
      offs.forEach((off) => off());
      document.removeEventListener("visibilitychange", read);
    };
  }, []);

  /* «#salem» was his tab's address here until 23 December, and links to it are
     still out there. What came with it (a question handed over) goes along. */
  useEffect(() => {
    const toSalem = () => {
      if (window.location.hash === "#salem") router.replace(`/salem/${window.location.search}`);
    };
    toSalem();
    window.addEventListener("hashchange", toSalem);
    return () => window.removeEventListener("hashchange", toSalem);
  }, [router]);

  const again = (call: LoggedCall) => {
    if (!call.q) return;
    if (call.who === "shouq") {
      askShouq(call.q, router.push);
      return;
    }
    haptic("tap");
    // His free call's own way to his chat: asked there, answered on this device.
    router.push(salemHandoff(call.q, undefined, true));
  };

  return (
    <div className="mx-auto max-w-xl gutter pb-6 pt-1 lg:max-w-6xl lg:pt-2" data-moment={now.moment.part}>
      {/* grid-cols-1, not a bare grid: its column is as wide as its widest line
          wants, and one long question in the list below stretched the page. */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-5">
        {/* A place's header (PlaceView) with a person in it: the sky with her in
            front of the sun, the ground's line, and the sea with the call. */}
        <section aria-label="اتصال" className="overflow-hidden rounded-3xl bg-sun-100 text-center text-ink-900">
          <div className="flex flex-col items-center overflow-hidden border-b-[3px] border-ink-900 px-2 pt-3 lg:pt-5">
            {/* One line at 390 at every hour of the year, the longest a summer
                evening's; balanced where a narrower phone breaks it. */}
            <p className="relative z-10 text-balance rounded-2xl bg-white px-3 py-1.5 text-sm font-semibold leading-snug lg:text-base">
              {findLine(now.moment)}
              <span aria-hidden="true" className="absolute inset-x-0 -bottom-1 mx-auto size-3 rotate-45 rounded-[2px] bg-white" />
            </p>
            <span className="relative mb-1.5 mt-3.5 grid size-25 place-items-center lg:mt-5 lg:size-36">
              <span className="absolute -inset-4.5 rounded-full bg-sun-300 lg:-inset-6" />
              {/* eslint-disable-next-line @next/next/no-img-element -- static export, no image optimiser */}
              <img
                src="/find/shouq-face.jpg"
                alt=""
                width={320}
                height={320}
                fetchPriority="high"
                className="relative size-full rounded-full object-cover ring-4 ring-white"
              />
            </span>
          </div>
          <div className="bg-sea-400 px-4 pb-3 pt-2.5 lg:pb-5 lg:pt-4">
            <h1 className="font-display text-3xl font-bold lg:text-4xl">
              {WAIN_AI_COPY.name}
              <span className="sr-only"> — {WAIN_AI_COPY.centre}</span>
            </h1>
            <p className="text-sm lg:text-base">{WAIN_AI_COPY.role}</p>
            {/* True by construction: it asks what the tap itself asks. */}
            <p className="mt-2 flex justify-center">
              <span
                data-reachable={now.reachable || undefined}
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-semibold"
              >
                {now.reachable ? (
                  <>
                    <span aria-hidden="true" className="size-2 rounded-full bg-palm-500" />
                    متاحة الحين
                  </>
                ) : (
                  <>
                    <IconSearch className="size-3.5" />
                    ترد عليك من دليل وين
                  </>
                )}
              </span>
            </p>
            <div className="mt-3 flex flex-col items-center gap-1.5">
              <ShouqCallButton size="call" onTapped={onCall === "search" ? () => router.push("/search") : undefined} />
              <span className="font-display text-base font-semibold leading-tight">اتصال</span>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4">
          {/* One row on a phone. At large text, or on a phone zoomed in, his two
              buttons go under his name: in one row that could not break they
              lay over it, outside the card. */}
          <section aria-label="اكتب" className="flex flex-wrap items-center gap-3 rounded-3xl border border-line bg-white p-4 shadow-xs sm:p-5">
            <div className="flex min-w-0 flex-[1_1_7rem] items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- static export, no image optimiser */}
              <img
                src="/find/salem-face.jpg"
                alt=""
                width={144}
                height={144}
                className="size-13 shrink-0 rounded-full object-cover ring-3 ring-sun-300"
              />
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-lg font-semibold leading-tight text-ink-900">{SALEM_NAME}</h2>
                <p className="text-balance text-xs text-ink-600">يرد عليك كتابة أو صوت</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/salem/"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-ink-900 px-4 text-sm font-semibold text-white transition hover:bg-ink-700"
              >
                <IconChat className="hidden size-4 sm:block" aria-hidden="true" />
                اكتب له
              </Link>
              <ShouqCallButton persona="salem" size="pill" />
            </div>
          </section>

          <section aria-labelledby="centre-keys">
            <h2 id="centre-keys" ref={keysHeading} tabIndex={-1} className="mb-2 flex items-center gap-2 px-1 text-base font-semibold text-ink-900 outline-none">
              <IconKeypad className="size-5" />
              ما تبي تتكلم؟ اختار رقم
            </h2>
            <CallKeys tall onKey={(q) => askShouq(q, router.push)} />
          </section>

          {now.calls.length > 0 && (
            <section aria-labelledby="centre-calls" data-recent-calls="">
              <div className="mb-1 flex items-center justify-between px-1">
                <h2 id="centre-calls" className="flex items-center gap-2 text-base font-semibold text-ink-900">
                  <IconRecent className="size-5" />
                  مكالماتك الأخيرة
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    haptic("select");
                    clearCalls();
                    // The button goes with the list, and focus would fall to the
                    // page's body with it.
                    keysHeading.current?.focus({ preventScroll: true });
                  }}
                  className="min-h-tap rounded-lg px-2 text-sm font-semibold text-ink-900 underline decoration-sun-300 decoration-2 underline-offset-4 transition hover:decoration-current"
                >
                  امسحها
                </button>
              </div>
              <ul
                role="list"
                className="divide-y divide-line rounded-3xl border border-line bg-white shadow-xs *:first:*:rounded-t-3xl *:last:*:rounded-b-3xl"
              >
                {now.calls.map((call) => (
                  <li key={call.at}>
                    <CallRow call={call} now={now.at} onAgain={() => again(call)} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {/* The two ways on the old page had, for whoever came to look and not to ask. */}
      <p className="mt-6 flex flex-wrap items-center justify-center gap-x-6 text-sm">
        <Link href="/search/" className="link inline-flex min-h-tap items-center font-semibold">
          أو دوّر بالكتابة
        </Link>
        <Link href="/explore/" className="link inline-flex min-h-tap items-center font-semibold">
          شوف كل الأماكن
        </Link>
      </p>
    </div>
  );
}

/** One call. A press asks the same thing of the same one again; a call nothing
 *  was asked on has nothing to press for. */
function CallRow({ call, now, onAgain }: { call: LoggedCall; now: number; onAgain: () => void }) {
  const line = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- static export, no image optimiser */}
      <img
        src={call.who === "salem" ? "/find/salem-face.jpg" : "/find/shouq-face.jpg"}
        alt=""
        width={144}
        height={144}
        loading="lazy"
        className="size-9 shrink-0 rounded-full object-cover"
      />
      <span className="min-w-0 flex-1">
        {/* Two lines of it: what tells one question from the next is often past
            the first, and at large text «مكالمة بدون سؤال» was cut as well. */}
        <span className={`line-clamp-2 text-sm wrap-anywhere ${call.q ? "font-semibold text-ink-900" : "text-ink-600"}`}>
          {call.q ? (
            <>
              <span className="sr-only">اسأل مرة ثانية: </span>
              {call.q}
            </>
          ) : (
            "مكالمة بدون سؤال"
          )}
        </span>
        <span className="block text-xs text-ink-600">
          {call.who === "salem" ? SALEM_NAME : WAIN_AI_COPY.name} · {callWhen(call.at, now)}
        </span>
      </span>
    </>
  );
  const row = "flex min-h-14 w-full items-center gap-3 px-3 py-2 text-start";
  if (!call.q) return <div className={row}>{line}</div>;
  return (
    // ring-inset: the site's focus ring is drawn outside what it is on, which here
    // is under the rows beside it.
    <button type="button" onClick={onAgain} className={`${row} ring-inset transition hover:bg-sand-100`}>
      {line}
      <IconRepeat className="size-4.5 shrink-0 text-ink-500" />
    </button>
  );
}
