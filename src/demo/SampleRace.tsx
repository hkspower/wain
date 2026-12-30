"use client";

// The sample race on the website: one rival, two kilometres, the game's own
// engine, and no account. The engine is loaded the way the full game loads it,
// on the first press of the start button, so the page itself stays light.
// Everything the engine would keep goes to the sample's memory store
// (src/demo/sandbox.ts), never to the visitor's saves.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { GameEngine, HudData, RaceResult } from "@/game/engine";
import { DEMO_COPY, type Lang } from "./copy";
import {
  SAMPLE_DISTANCE_ID,
  SAMPLE_RIVAL_KMH,
  keepSampleStorageInMemory,
  resetSampleStorage,
} from "./sandbox";

type Phase = "ready" | "loading" | "race" | "result" | "error";

const FULL_GAME = "/race";

/** m:ss.hh, the way the results card reads a time. */
function clock(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(2).padStart(5, "0")}`;
}

export default function SampleRace({ lang }: { lang: Lang }) {
  const t = DEMO_COPY[lang];
  const [phase, setPhase] = useState<Phase>("ready");
  const [error, setError] = useState<string>("");
  const [runId, setRunId] = useState(0);
  const [hud, setHud] = useState<HudData | null>(null);
  const [banner, setBanner] = useState<{ title: string; sub?: string } | null>(null);
  const [result, setResult] = useState<RaceResult | null>(null);
  const [paused, setPaused] = useState(false);
  const [touch, setTouch] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const runRef = useRef(0);
  const busy = useRef(false);
  const hudRef = useRef<HudData | null>(null);
  const pausedRef = useRef(false);
  const doneRef = useRef(false);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setTouch(window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0);
    try {
      keepSampleStorageInMemory();
    } catch (err) {
      console.error(err);
      setError(t.noStorage);
      setPhase("error");
    }
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
    };
    // The copy is fixed per page, so it is read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The engine publishes its HUD every frame. The page reads it ten times a
  // second, which is plenty for a speedometer and keeps React out of the loop.
  useEffect(() => {
    if (phase !== "race") return;
    const id = setInterval(() => setHud(hudRef.current), 100);
    return () => clearInterval(id);
  }, [phase]);

  const showBanner = useCallback((title: string, sub?: string) => {
    setBanner({ title, sub });
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setBanner(null), 2600);
  }, []);

  const setPauseState = useCallback((next: boolean) => {
    pausedRef.current = next;
    engineRef.current?.setPaused(next);
    setPaused(next);
  }, []);

  // Escape and P pause the race, as they do in the game. The engine has no
  // key for it of its own; its pause request comes from the controller's Start.
  useEffect(() => {
    if (phase !== "race") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key.toLowerCase() !== "p") return;
      if (doneRef.current) return;
      setPauseState(!pausedRef.current);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, setPauseState]);

  const start = useCallback(async () => {
    if (busy.current || engineRef.current) return;
    busy.current = true;
    const run = ++runRef.current;
    doneRef.current = false;
    pausedRef.current = false;
    hudRef.current = null;
    // The canvas must be in the page before the engine can draw into it.
    flushSync(() => {
      setPhase("loading");
      setRunId(run);
      setResult(null);
      setHud(null);
      setBanner(null);
      setPaused(false);
    });
    try {
      await resetSampleStorage();
      const { GameEngine } = await import("@/game/engine");
      const canvas = canvasRef.current;
      if (!canvas) throw new Error("The race canvas is not on the page.");
      const engine = new GameEngine(canvas, {
        onHud: (d) => {
          if (run === runRef.current) hudRef.current = d;
        },
        onMessage: (title, sub) => {
          if (run === runRef.current) showBanner(title, sub);
        },
        onBump: () => {},
        onDefeat: () => {},
        onChampion: () => {},
        onLimiterHit: () => {},
        onPaintRequest: () => {},
        onSizeUpRequest: () => {},
        // Escape and P come through here. Once the race is over, the result
        // screen owns the page, so a pause request is ignored.
        onPauseRequest: () => {
          if (!doneRef.current) setPauseState(!pausedRef.current);
        },
        onResult: (r) => {
          if (run !== runRef.current) return;
          doneRef.current = true;
          pausedRef.current = true;
          setResult(r);
          setPhase("result");
        },
      });
      engineRef.current = engine;
      engine.resize();
      engine.start();
      // The same night for every visitor, whatever the hour is in Kuwait: the
      // sky is held at night and the clock does not run on under the race.
      engine.setSky("night");
      engine.startSampleRace({ distanceId: SAMPLE_DISTANCE_ID, rivalKmh: SAMPLE_RIVAL_KMH });
      setPhase("race");
    } catch (err) {
      console.error(err);
      engineRef.current?.dispose();
      engineRef.current = null;
      setError(t.noWebgl);
      setPhase("error");
    } finally {
      busy.current = false;
    }
  }, [showBanner, setPauseState, t.noWebgl]);

  const again = useCallback(() => {
    engineRef.current?.dispose();
    engineRef.current = null;
    void start();
  }, [start]);

  // Touch controls: each pad sets only its own input, and the engine keeps the
  // rest, so a thumb on the throttle and a thumb on the wheel do not fight.
  const input = (v: Partial<{ throttle: number; brake: number; steer: number }>) =>
    engineRef.current?.setTouchInput(v);
  const pad = (
    label: string,
    className: string,
    down: () => void,
    up: () => void,
    glyph: React.ReactNode,
  ) => (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        down();
      }}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onContextMenu={(e) => e.preventDefault()}
      className={`tap grn-panel grn-label grid place-items-center select-none text-white/85 active:bg-white/20 ${className}`}
    >
      {glyph}
    </button>
  );

  const inRace = phase === "race";
  const showCanvas = phase === "loading" || phase === "race" || phase === "result";
  const battle = hud?.battle ?? null;
  const progress = battle && battle.raceKm > 0 ? Math.min(1, Math.max(0, 1 - battle.leftKm / battle.raceKm)) : 0;

  return (
    <div className="comfort-scope mx-auto w-full max-w-5xl px-4 pb-10 pt-6 sm:px-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="grn-display text-xl text-white sm:text-2xl">{t.title}</h1>
        <Link href={FULL_GAME} className="grn-btn grn-btn-ghost tap px-4 py-2 text-sm">
          {t.fullGame}
        </Link>
      </header>

      <div
        className="relative w-full touch-none overflow-hidden rounded-2xl border border-white/10"
        style={{
          height: "clamp(260px, calc(100svh - 9rem), 720px)",
          background: "var(--color-night-950)",
          WebkitTouchCallout: "none",
        }}
      >
        {phase === "ready" && (
          <div className="absolute inset-0 overflow-y-auto">
            <div className="mx-auto flex min-h-full w-full max-w-xl flex-col justify-center gap-4 p-4 sm:p-8">
              <div className="grn-panel px-5 py-5">
                <p className="text-base text-white/85">{t.lead}</p>
                <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-5 gap-y-3 text-sm">
                  <dt className="grn-label text-2xs text-white/74">{t.yourCar}</dt>
                  <dd className="grn-display text-white">{t.car}</dd>
                  <dt className="grn-label text-2xs text-white/74">{t.rival}</dt>
                  <dd className="text-white">
                    <span className="grn-display">Abu Shanab</span>
                    <span className="block text-white/74">{t.rivalCrew}</span>
                  </dd>
                  <dt className="grn-label text-2xs text-white/74">{t.length}</dt>
                  <dd className="grn-display text-white">{t.lengthValue}</dd>
                </dl>
              </div>
              <button
                type="button"
                onClick={start}
                className="grn-btn grn-btn-primary tap w-full py-3 text-lg"
              >
                {t.start}
              </button>
              <p className="text-center text-sm text-white/85">{t.controls}</p>
              <p className="text-center text-sm text-white/74">{t.touch}</p>
              <p className="text-center text-sm text-white/74">{t.keep}</p>
            </div>
          </div>
        )}

        {showCanvas && (
          <canvas
            key={runId}
            ref={canvasRef}
            aria-label={t.title}
            className="absolute inset-0 block h-full w-full"
          />
        )}

        {phase === "loading" && (
          <div className="absolute inset-0 grid place-items-center text-sm text-white/85">{t.loading}</div>
        )}

        {inRace && hud && (
          <>
            <div className="pointer-events-none absolute left-3 top-3 w-[min(17rem,62%)] grn-panel px-3 py-2">
              <div className="flex items-baseline gap-1.5">
                <span className="grn-display tnum text-3xl leading-none text-white">{Math.round(hud.speedKmh)}</span>
                <span className="grn-label text-2xs text-white/74">{t.kmh}</span>
              </div>
              {battle && (
                <>
                  <div className="grn-meter mt-2 h-2">
                    <div className="h-full bg-gradient-to-r from-gulf-500 to-gulf-300" style={{ width: `${Math.round(progress * 100)}%` }} />
                  </div>
                  <div className="tnum mt-1 text-xs text-white/85">
                    {battle.leftKm.toFixed(2)} km {t.toGo}
                  </div>
                  <div className="mt-2 grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1 text-2xs">
                    <span className="grn-label text-white/85">{t.you}</span>
                    <div className="grn-meter h-1.5">
                      <div className="h-full bg-gulf-400" style={{ width: `${Math.round(battle.playerSp)}%` }} />
                    </div>
                    <span className="grn-label truncate text-white/85">{lang === "ar" ? battle.rivalArabic : battle.rivalName}</span>
                    <div className="grn-meter h-1.5">
                      <div className="h-full bg-sodium-400" style={{ width: `${Math.round(battle.rivalSp)}%` }} />
                    </div>
                  </div>
                </>
              )}
            </div>

            {!result && (
              <button
                type="button"
                onClick={() => setPauseState(!pausedRef.current)}
                className="tap pointer-events-auto grn-btn grn-btn-ghost absolute right-3 top-3 px-3 py-2 text-xs"
              >
                {paused ? t.resume : t.pause}
              </button>
            )}
          </>
        )}

        {banner && phase === "race" && (
          <div role="status" className="pointer-events-none absolute inset-x-0 top-[32%] px-4 text-center">
            <div className="grn-display text-xl text-white [text-shadow:0_2px_10px_rgba(0,0,0,0.9)]">{banner.title}</div>
            {banner.sub && <div className="mt-1 text-sm text-white/85 [text-shadow:0_2px_8px_rgba(0,0,0,0.9)]">{banner.sub}</div>}
          </div>
        )}

        {inRace && touch && !paused && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
            <div className="pointer-events-auto flex gap-2">
              {pad(t.steerLeft, "size-[4.25rem] text-2xl", () => input({ steer: -1 }), () => input({ steer: 0 }), "\u25c0")}
              {pad(t.steerRight, "size-[4.25rem] text-2xl", () => input({ steer: 1 }), () => input({ steer: 0 }), "\u25b6")}
            </div>
            <div className="pointer-events-auto flex gap-2">
              {pad(t.brake, "h-[4.25rem] w-24 text-xs font-bold", () => input({ brake: 1 }), () => input({ brake: 0 }), t.brake)}
              {pad(t.throttle, "h-[4.25rem] w-32 text-xs font-bold text-emerald-300", () => input({ throttle: 1 }), () => input({ throttle: 0 }), t.throttle)}
            </div>
          </div>
        )}

        {inRace && paused && !result && (
          <div className="absolute inset-0 grid place-items-center bg-black/55 p-4">
            <div className="grn-panel flex flex-col items-center gap-3 px-6 py-5">
              <button type="button" onClick={() => setPauseState(false)} className="grn-btn grn-btn-primary tap w-full px-6 py-3">
                {t.resume}
              </button>
              <Link href={FULL_GAME} className="grn-btn grn-btn-ghost tap w-full px-6 py-3 text-center">
                {t.fullGame}
              </Link>
            </div>
          </div>
        )}

        {phase === "result" && result && (
          <div className="absolute inset-0 grid place-items-center overflow-y-auto bg-black/60 p-4">
            <div className="grn-panel w-full max-w-md px-5 py-5 text-center">
              <p className="grn-label text-2xs text-white/74">{result.outcome === "win" ? t.won : t.lost}</p>
              <p className="grn-display mt-1 text-3xl text-white">{t.place(result.position)}</p>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="grn-label text-2xs text-white/74">{t.time}</dt>
                  <dd className="grn-display tnum text-xl text-white">{clock(result.stats.durationMs)}</dd>
                </div>
                <div>
                  <dt className="grn-label text-2xs text-white/74">{t.topSpeed}</dt>
                  <dd className="grn-display tnum text-xl text-white">
                    {Math.round(result.stats.topSpeedKmh)} {t.kmh}
                  </dd>
                </div>
              </dl>
              <p className="mt-4 text-sm text-white/85">{t.resultLine}</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button type="button" onClick={again} className="grn-btn grn-btn-primary tap px-5 py-3">
                  {t.tryAgain}
                </button>
                <Link href={FULL_GAME} className="grn-btn grn-btn-ghost tap px-5 py-3">
                  {t.fullGame}
                </Link>
              </div>
            </div>
          </div>
        )}

        {phase === "error" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            <div className="grn-panel max-w-md px-5 py-5">
              <p className="text-base text-white/85">{error}</p>
              <Link href={FULL_GAME} className="grn-btn grn-btn-primary tap mt-4 inline-block px-5 py-3">
                {t.fullGame}
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
