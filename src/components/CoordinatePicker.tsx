"use client";

import { useEffect, useMemo, useState } from "react";
import { IconMinus, IconPlus } from "@/components/icons";
import { IconLocate } from "@/components/icons-rare";
import LogoPin, { PinRing } from "@/components/LogoPin";
import { haptic } from "@/lib/haptics";
import {
  embedUrl,
  fitFrame,
  project,
  type MapFrame,
} from "@/lib/map-frame";
import { pinTip } from "@/lib/map-marks";
import { centreFrame, stepFrame, unproject, zoomFrame } from "@/lib/map-picker";
import { myLocation } from "@/lib/my-location";
import { useFrameWidth } from "@/lib/useFrameWidth";

/**
 * Set a location by pointing at it.
 *
 * Coordinates were typed as two decimal numbers, which is exactly how a place
 * ends up a kilometre from where it is: nobody can tell 47.9857 from 47.9957
 * by reading it, and nothing on the form disagrees.
 *
 * Clicking maps back to a real coordinate rather than an approximation,
 * because the bbox and the frame are the same shape by construction — the same
 * property the result pins depend on. The numbers stay visible and editable;
 * this is a second way in, not a replacement.
 */

const DEFAULT_CENTRE = { lat: 29.3759, lng: 47.9774 }; // Mubarakiya
const ASPECT = 1.6;
/** The marker, the size the place's own pin will be on its page. The icon it
 *  used to be ends short of its box, so it stood 5px above the tapped spot. */
const PIN_PX = 40;
const TIP = pinTip(PIN_PX);

export default function CoordinatePicker({
  lat,
  lng,
  onPick,
  label = "اضغط على الخريطة وحدّد موقعك",
}: {
  lat: number | null;
  lng: number | null;
  onPick: (at: { lat: number; lng: number }) => void;
  label?: string;
}) {
  const has = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);
  // Memoised so the object identity is stable while the numbers are. Built
  // fresh each render it was a new object every time, which the marker's
  // useMemo below had to work around by depending on point.lat and point.lng
  // instead of point — correct, but only as long as nothing else in the object
  // ever matters, and not something the compiler can check.
  const point = useMemo(
    () => (has ? { lat: lat as number, lng: lng as number } : DEFAULT_CENTRE),
    [has, lat, lng]
  );

  const [frame, setFrame] = useState<MapFrame>(() =>
    // A single point gives a street-level view; a wide one would make a click
    // land hundreds of metres from where it looked.
    fitFrame([point], { maxAspect: ASPECT, minAspect: ASPECT })
  );
  const [online, setOnline] = useState(true);
  // A click is read off the frame's own scale, so the map under it has to be at
  // that scale: a whole step for the width it is drawn at (`wholeStep`).
  const [boxRef, frameW] = useFrameWidth<HTMLDivElement>();
  useEffect(() => {
    if (frameW > 0) setFrame((f) => stepFrame(f, frameW));
  }, [frameW]);

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    addEventListener("online", sync);
    addEventListener("offline", sync);
    return () => {
      removeEventListener("online", sync);
      removeEventListener("offline", sync);
    };
  }, []);

  // Follow the numbers when they are edited by hand, so the two inputs and the
  // map never disagree about where the place is.
  const key = has ? `${lat},${lng}` : "";
  useEffect(() => {
    if (!has) return;
    setFrame((f) => centreFrame(f, { lat: lat as number, lng: lng as number }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the pair
  }, [key]);

  const marker = useMemo(() => (has ? project(frame, point) : null), [frame, has, point]);

  function pick(e: React.MouseEvent<HTMLDivElement>) {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box) return;
    const x = (e.clientX - box.left) / box.width;
    const y = (e.clientY - box.top) / box.height;
    const at = unproject(frame, x, y);
    haptic("select");
    onPick({ lat: +at.lat.toFixed(5), lng: +at.lng.toFixed(5) });
  }

  const [trouble, setTrouble] = useState("");
  async function toMe() {
    setTrouble("");
    const at = await myLocation();
    if (typeof at === "string") setTrouble(at);
    else onPick(at);
  }

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink-500">{label}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFrame((f) => zoomFrame(f, 0.5))}
            aria-label="تكبير"
            className="grid size-10 place-items-center rounded-xl border border-line-control bg-white text-ink-900 transition hover:border-ink-900"
          >
            <IconPlus className="size-5" />
          </button>
          <button
            type="button"
            onClick={() => setFrame((f) => zoomFrame(f, 2))}
            aria-label="تصغير"
            className="grid size-10 place-items-center rounded-xl border border-line-control bg-white text-ink-900 transition hover:border-ink-900"
          >
            <IconMinus className="size-5" />
          </button>
          <button
            type="button"
            onClick={toMe}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line-control bg-white px-3 text-xs font-semibold text-ink-900 transition hover:border-ink-900"
          >
            <IconLocate className="size-4" />
            موقعي
          </button>
        </div>
        {trouble && <p role="alert" className="w-full text-xs font-semibold text-coral-700">{trouble}</p>}
      </div>

      <div
        ref={boxRef}
        onClick={pick}
        style={{ aspectRatio: String(frame.aspect) }}
        className="relative w-full cursor-crosshair overflow-hidden rounded-2xl border border-line bg-sand-100"
      >
        {online && frameW > 0 && (
          <iframe
            // A new frame for each press of + and −: see SearchMap.
            key={embedUrl(frame)}
            src={embedUrl(frame)}
            title="اختار الموقع"
            loading="lazy"
            tabIndex={-1}
            aria-hidden="true"
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 block h-full w-full border-0"
          />
        )}

        {marker && (
          <span
            aria-hidden="true"
            data-marker=""
            style={{ left: `${marker.x * 100}%`, top: `${marker.y * 100}%`, translate: `${-TIP.x}px ${-TIP.y}px` }}
            className="pointer-events-none absolute z-10 drop-shadow-md"
          >
            <PinRing size={PIN_PX} />
            <LogoPin size={PIN_PX} eye />
          </span>
        )}

        {!has && (
          <span className="pointer-events-none absolute inset-0 grid place-items-center">
            <span className="rounded-full bg-ink-900 px-3 py-1.5 text-xs font-semibold text-white">
              اضغط على مكانك
            </span>
          </span>
        )}
      </div>

      {has && (
        <p dir="ltr" className="mt-1.5 text-center text-xs text-ink-500">
          {(lat as number).toFixed(5)}, {(lng as number).toFixed(5)}
        </p>
      )}
    </div>
  );
}
