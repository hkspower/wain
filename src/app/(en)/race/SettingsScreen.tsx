"use client";

// The settings screen: one place for every setting the game stores.
//
// Built from four controls only, so every setting looks and behaves the
// same way: a switch, a slider, a choice, and a read-out. Each one is a
// real button or input, so the keyboard and screen readers get it for
// free; the gamepad is a small bridge on top (see useSettingsPad).
//
// The words and the layout live in settingsLayout.ts. This file draws
// them and wires the controls to the game through onPatch.

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { DEFAULT_SETTINGS, type Settings } from "@/game/settings";
import { RESOLUTIONS, formatBuffer } from "@/game/render";
import { VIEWS } from "@/game/views";
import { PAD_ACTIONS, padLabel, type PadBrand } from "@/game/pads";
import { cloudEnabled } from "@/game/cloud";
import { copyrightLine } from "@/lib/site";
import CloudChip from "./CloudChip";
import AccountPanel from "./AccountPanel";
import {
  CAMERA_AR,
  CAMERA_HINT_AR,
  CLUSTER_OPTIONS,
  COMFORT_OPTIONS,
  COPY,
  DETAILS,
  FRAME_OPTIONS,
  fullscreenLabel,
  GROUPS,
  KEY_REFERENCE,
  PAD_AR,
  QUALITY_OPTIONS,
  RESOLUTION_AR,
  RESOLUTION_HINT_AR,
  SENTENCES,
  SKY_OPTIONS,
  SPEED_OPTIONS,
  WEATHER_OPTIONS,
  rowCopy,
  type Bi,
  type GroupDef,
  type GroupId,
  type Opt,
} from "./settingsLayout";

/** The render read-out RaceClient keeps while the screen is open. */
export interface RenderReadout {
  buffer: [number, number];
  css: [number, number];
  display: [number, number];
  fullscreen: boolean;
}

export interface SettingsScreenProps {
  settings: Settings;
  /** Applies a change to one or more settings, and the game follows. */
  onPatch: (patch: Partial<Settings>) => void;
  onClose: () => void;
  renderInfo: RenderReadout | null;
  onFullscreen: () => void;
  /** The connected pad's brand, or null when no pad is connected. */
  pad: PadBrand | null;
}

// ---------------------------------------------------------------- pieces

const decimals = (step: number) => (String(step).split(".")[1] ?? "").length;

/** Arabic, set as Arabic: no tracking, its own direction. */
function Ar({ children, block }: { children: ReactNode; block?: boolean }) {
  return (
    <span className={block ? "grn-ar block" : "grn-ar"} lang="ar">
      {children}
    </span>
  );
}

/** A row's label, with its Arabic beside it. */
function Label({ id, t }: { id: string; t: Bi }) {
  return (
    <span id={id} className="set-label">
      {t.en} · <Ar>{t.ar}</Ar>
    </span>
  );
}

/** A one-line explanation, with the Arabic on the line under it. */
function Hint({ id, t }: { id: string; t: Bi }) {
  return (
    <span id={id} className="set-hint">
      <span>{t.en}</span>
      <Ar block>{t.ar}</Ar>
    </span>
  );
}

function Switch({
  id,
  label,
  hint,
  checked,
  onToggle,
  dim,
  note,
}: {
  id: string;
  label: Bi;
  hint: Bi;
  checked: boolean;
  onToggle: () => void;
  dim?: boolean;
  note?: Bi;
}) {
  const lid = `${id}-label`;
  const hid = `${id}-hint`;
  return (
    <div className={`set-row${dim ? " is-dim" : ""}`} data-setting={id}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={lid}
        aria-describedby={hid}
        onClick={onToggle}
        className="set-switch tap"
      >
        <span className="set-text">
          <Label id={lid} t={label} />
          <Hint id={hid} t={hint} />
        </span>
        <span className="set-state" aria-hidden="true">
          {checked ? COPY.on.en : COPY.off.en}
          <Ar>{checked ? COPY.on.ar : COPY.off.ar}</Ar>
        </span>
        <span className="set-track" aria-hidden="true">
          <span className="set-knob" />
        </span>
      </button>
      {note && (
        <p className="set-note">
          {note.en}
          <Ar block>{note.ar}</Ar>
        </p>
      )}
    </div>
  );
}

function Slider({
  id,
  label,
  hint,
  value,
  min,
  max,
  step,
  nudge,
  def,
  format,
  onChange,
}: {
  id: string;
  label: Bi;
  hint: Bi;
  value: number;
  min: number;
  max: number;
  step: number;
  /** How far the − and + buttons move; a touch needs bigger steps. */
  nudge: number;
  def: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const dec = decimals(step);
  const set = (v: number) => onChange(Number(Math.min(max, Math.max(min, v)).toFixed(dec)));
  const pct = ((value - min) / (max - min)) * 100;
  const isDefault = Math.abs(value - def) < step / 2;
  const lid = `${id}-label`;
  const hid = `${id}-hint`;
  const rid = `${id}-range`;
  return (
    <div className="set-row" data-setting={id}>
      <div className="set-head">
        <label id={lid} htmlFor={rid} className="set-label">
          {label.en} · <Ar>{label.ar}</Ar>
        </label>
        <span className="set-value">
          {format(value)}
          {isDefault && (
            <span className="set-default">
              {COPY.defaultTag.en} · <Ar>{COPY.defaultTag.ar}</Ar>
            </span>
          )}
        </span>
      </div>
      <div className="set-slider">
        {/* The buttons are for a finger and a mouse. The keyboard and the
            pad reach the slider itself, so these are kept out of the tab order. */}
        <button type="button" tabIndex={-1} aria-hidden="true" className="set-step tap" onClick={() => set(value - nudge)}>
          −
        </button>
        <input
          id={rid}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => set(Number(e.target.value))}
          aria-labelledby={lid}
          aria-describedby={hid}
          aria-valuetext={format(value)}
          className="set-range"
          style={{ "--fill": `${pct}%` } as CSSProperties}
        />
        <button type="button" tabIndex={-1} aria-hidden="true" className="set-step tap" onClick={() => set(value + nudge)}>
          +
        </button>
      </div>
      <p id={hid} className="set-hint">
        <span>{hint.en}</span>
        <Ar block>{hint.ar}</Ar>
      </p>
    </div>
  );
}

/** A row of choices. Arrow keys move and choose, Home and End jump, and
 *  only the chosen one is in the tab order, as for any radio group. */
function Choice<V extends string | number>({
  id,
  label,
  hint,
  value,
  options,
  onPick,
  cols,
  dataKey,
  children,
}: {
  id: string;
  label: Bi;
  hint: Bi;
  value: V;
  options: readonly (Opt<V> & { hint?: Bi })[];
  onPick: (v: V) => void;
  /** Tailwind grid classes, phone first. */
  cols: string;
  /** Adds data-<dataKey>="<value>" to each choice, for the tests. */
  dataKey?: string;
  children?: ReactNode;
}) {
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  const sel = Math.max(0, options.findIndex((o) => o.value === value));
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const cur = btns.current.indexOf(e.target as HTMLButtonElement);
    if (cur < 0) return;
    const n = options.length;
    let next: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (cur + 1) % n;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (cur - 1 + n) % n;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    if (next === null) return;
    e.preventDefault();
    onPick(options[next].value);
    btns.current[next]?.focus();
  };
  return (
    <div className="set-row" data-setting={id}>
      <div className="set-head">
        <span id={`${id}-label`} className="set-label">
          {label.en} · <Ar>{label.ar}</Ar>
        </span>
      </div>
      <p id={`${id}-hint`} className="set-hint">
        <span>{hint.en}</span>
        <Ar block>{hint.ar}</Ar>
      </p>
      <div role="radiogroup" aria-labelledby={`${id}-label`} onKeyDown={onKey} className={`mt-3 grid gap-2 ${cols}`}>
        {options.map((o, i) => {
          const on = o.value === value;
          const extra = dataKey ? { [`data-${dataKey}`]: String(o.value) } : {};
          return (
            <button
              key={String(o.value)}
              ref={(el) => {
                btns.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={i === sel ? 0 : -1}
              onClick={() => onPick(o.value)}
              className="set-choice tap"
              {...extra}
            >
              <span className="set-choice-name">
                {o.swatch && <span className="set-swatch" style={{ background: o.swatch, boxShadow: `0 0 8px ${o.swatch}` }} aria-hidden="true" />}
                {o.en} <Ar>{o.ar}</Ar>
              </span>
              {o.hint && (
                <span className="set-choice-hint">
                  <span>{o.hint.en}</span>
                  <Ar block>{o.hint.ar}</Ar>
                </span>
              )}
            </button>
          );
        })}
      </div>
      {children}
    </div>
  );
}

function More({ text }: { text: Bi }) {
  return (
    <details className="set-more">
      <summary>
        {COPY.more.en} · <Ar>{COPY.more.ar}</Ar>
      </summary>
      <p>{text.en}</p>
      <p className="grn-ar" lang="ar">
        {text.ar}
      </p>
    </details>
  );
}

// ------------------------------------------------------------- the screen

const FOCUSABLE = "button:not(:disabled):not([tabindex='-1']), input[type='range']:not(:disabled), summary";

/** What a player can reach with Tab, a finger or the D-pad, in order. */
function visibleFocusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);
}

/** Moves a range one step, the way its own arrow key would, and tells React. */
function stepRange(el: HTMLInputElement, dir: 1 | -1) {
  const step = Number(el.step) || 1;
  const v = Math.min(Number(el.max), Math.max(Number(el.min), Number(el.value) + dir * step));
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(el, v.toFixed(decimals(step)));
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

export default function SettingsScreen({
  settings: s,
  onPatch,
  onClose,
  renderInfo,
  onFullscreen,
  pad,
}: SettingsScreenProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  /** Which group is asking to reset, if any. One question at a time. */
  const [asking, setAsking] = useState<GroupId | null>(null);
  const [status, setStatus] = useState<{ group: GroupId; text: Bi } | null>(null);

  // Focus the screen when it opens, and give focus back to whatever opened
  // it when it closes, so a keyboard or pad player is never left lost.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (asking) cancelRef.current?.focus({ preventScroll: true });
  }, [asking]);

  // The gamepad. Polled per frame while the screen is open, and edge
  // detected so a held button is one press; a held direction repeats.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let raf = 0;
    const last: Record<string, boolean> = {};
    const again: Record<string, number> = {};
    const sections = () => Array.from(root.querySelectorAll<HTMLElement>("[data-set-section]"));
    const move = (dir: 1 | -1) => {
      const list = visibleFocusables(root);
      if (!list.length) return;
      const cur = document.activeElement as HTMLElement | null;
      const i = cur ? list.indexOf(cur) : -1;
      const j = i < 0 ? (dir > 0 ? 0 : list.length - 1) : Math.min(list.length - 1, Math.max(0, i + dir));
      list[j].focus({ preventScroll: true });
      list[j].scrollIntoView({ block: "nearest" });
    };
    const hop = (dir: 1 | -1) => {
      const secs = sections();
      if (!secs.length) return;
      const cur = document.activeElement as HTMLElement | null;
      const here = cur?.closest<HTMLElement>("[data-set-section]") ?? null;
      const idx = here ? secs.indexOf(here) : -1;
      const next = secs[Math.min(secs.length - 1, Math.max(0, idx + dir))];
      next.scrollIntoView({ block: "start" });
      (next.querySelector<HTMLElement>("h2") ?? next).focus({ preventScroll: true });
    };
    const nudge = (dir: 1 | -1) => {
      const el = document.activeElement as HTMLElement | null;
      if (el instanceof HTMLInputElement && el.type === "range") {
        stepRange(el, dir);
      } else if (el?.getAttribute("role") === "radio") {
        el.dispatchEvent(new KeyboardEvent("keydown", { key: dir > 0 ? "ArrowRight" : "ArrowLeft", bubbles: true }));
      }
    };
    const act = (k: string) => {
      if (k === "up") move(-1);
      else if (k === "down") move(1);
      else if (k === "left") nudge(-1);
      else if (k === "right") nudge(1);
      else if (k === "lb") hop(-1);
      else if (k === "rb") hop(1);
      else if (k === "a") {
        const el = document.activeElement as HTMLElement | null;
        if (el && el !== root && !(el instanceof HTMLInputElement)) el.click();
      } else if (k === "b" || k === "start") closeRef.current();
    };
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const pads = navigator.getGamepads?.() ?? [];
      const gp = Array.from(pads).find((p): p is Gamepad => !!p && p.connected);
      if (!gp) return;
      const b = (i: number) => !!gp.buttons[i]?.pressed;
      const ax = gp.axes[0] ?? 0;
      const ay = gp.axes[1] ?? 0;
      const now2: Record<string, boolean> = {
        up: b(12) || ay < -0.6,
        down: b(13) || ay > 0.6,
        left: b(14) || ax < -0.6,
        right: b(15) || ax > 0.6,
        a: b(0),
        b: b(1),
        lb: b(4),
        rb: b(5),
        start: b(9),
      };
      for (const k of Object.keys(now2)) {
        const down = now2[k];
        if (!down) {
          delete again[k];
          last[k] = false;
          continue;
        }
        const edge = !last[k];
        let fire = edge;
        if (!edge && (k === "up" || k === "down" || k === "left" || k === "right") && now >= (again[k] ?? Infinity)) fire = true;
        if (fire) again[k] = now + (edge ? 400 : 110);
        last[k] = true;
        if (fire) act(k);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    // Keys belong to this screen while it is open. Stopping them here keeps
    // the race's own key handler (steering, the horn, the camera) from
    // reacting to a key pressed on a setting. Escape still reaches the
    // window, where it closes the screen.
    if (e.key === "Tab") {
      const list = visibleFocusables(e.currentTarget);
      if (list.length) {
        const first = list[0];
        const last = list[list.length - 1];
        const cur = document.activeElement;
        if (e.shiftKey && (cur === first || cur === e.currentTarget)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && cur === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    if (e.key !== "Escape") e.stopPropagation();
  };

  const jump = (id: GroupId) => {
    const el = rootRef.current?.querySelector<HTMLElement>(`#set-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: s.reducedMotion ? "auto" : "smooth" });
    el.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  };

  const resetGroup = (g: GroupDef) => {
    const patch: Partial<Settings> = {};
    for (const k of g.keys) (patch as Record<string, unknown>)[k] = DEFAULT_SETTINGS[k];
    onPatch(patch);
    setAsking(null);
    setStatus({ group: g.id, text: SENTENCES.done(g.title) });
  };

  const atDefaults = (g: GroupDef) => g.keys.every((k) => s[k] === DEFAULT_SETTINGS[k]);
  const canVibrate = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
  const hapticsIdle = !canVibrate && !pad;
  const cloud = cloudEnabled();

  const content: Record<GroupId, ReactNode> = {
    sound: (
      <>
        <Slider
          id="musicVolume"
          label={rowCopy("musicVolume").label}
          hint={rowCopy("musicVolume").hint}
          value={Math.round(s.musicVolume * 100)}
          min={0}
          max={100}
          step={1}
          nudge={5}
          def={Math.round(DEFAULT_SETTINGS.musicVolume * 100)}
          format={(v) => `${v}%`}
          onChange={(v) => onPatch({ musicVolume: v / 100 })}
        />
        <Slider
          id="sfxVolume"
          label={rowCopy("sfxVolume").label}
          hint={rowCopy("sfxVolume").hint}
          value={Math.round(s.sfxVolume * 100)}
          min={0}
          max={100}
          step={1}
          nudge={5}
          def={Math.round(DEFAULT_SETTINGS.sfxVolume * 100)}
          format={(v) => `${v}%`}
          onChange={(v) => onPatch({ sfxVolume: v / 100 })}
        />
      </>
    ),

    picture: (
      <>
        <Choice<Settings["quality"]>
          id="quality"
          label={rowCopy("quality").label}
          hint={rowCopy("quality").hint}
          value={s.quality}
          options={QUALITY_OPTIONS}
          onPick={(v) => onPatch({ quality: v })}
          cols="grid-cols-2 sm:grid-cols-5"
          dataKey="quality-option"
        >
          <More text={DETAILS.quality} />
        </Choice>

        <Choice<Settings["resolution"]>
          id="resolution"
          label={rowCopy("resolution").label}
          hint={rowCopy("resolution").hint}
          value={s.resolution}
          options={RESOLUTIONS.map((r) => ({
            value: r.value,
            en: r.label,
            ar: RESOLUTION_AR[String(r.value)] ?? r.label,
            hint: { en: r.hint, ar: RESOLUTION_HINT_AR[String(r.value)] ?? "" },
          }))}
          onPick={(v) => onPatch({ resolution: v })}
          cols="grid-cols-1 sm:grid-cols-2"
          dataKey="resolution-option"
        >
          {renderInfo && (
            <div className="set-info">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="grn-label text-2xs">
                  {COPY.renderHead.en} · <Ar>{COPY.renderHead.ar}</Ar>
                </span>
                <span className="grn-display tnum text-lg leading-none text-sodium-400">
                  {formatBuffer(renderInfo.buffer[0], renderInfo.buffer[1])}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                <span>
                  {COPY.renderWindow.en} · <Ar>{COPY.renderWindow.ar}</Ar>{" "}
                  <span className="tnum">{formatBuffer(renderInfo.css[0], renderInfo.css[1])}</span>
                </span>
                <span>
                  {COPY.renderDisplay.en} · <Ar>{COPY.renderDisplay.ar}</Ar>{" "}
                  <span className="tnum">{formatBuffer(renderInfo.display[0], renderInfo.display[1])}</span>
                </span>
                <span>
                  <span className="tnum">{((renderInfo.buffer[0] * renderInfo.buffer[1]) / 1e6).toFixed(1)}</span>{" "}
                  {COPY.renderMegapixels.en} · <Ar>{COPY.renderMegapixels.ar}</Ar>
                </span>
              </div>
              {!renderInfo.fullscreen && renderInfo.buffer[1] < renderInfo.display[1] && s.resolution === "native" && (
                <button type="button" onClick={onFullscreen} className="set-action tap mt-3">
                  {fullscreenLabel(renderInfo.display[1]).en}
                  <Ar>{fullscreenLabel(renderInfo.display[1]).ar}</Ar>
                </button>
              )}
            </div>
          )}
          <More text={DETAILS.resolution} />
        </Choice>

        <Choice<Settings["frameCap"]>
          id="frameCap"
          label={rowCopy("frameCap").label}
          hint={rowCopy("frameCap").hint}
          value={s.frameCap}
          options={FRAME_OPTIONS}
          onPick={(v) => onPatch({ frameCap: v })}
          cols="grid-cols-4 sm:grid-cols-8"
          dataKey="frame-option"
        >
          <More text={DETAILS.frame} />
        </Choice>
      </>
    ),

    scene: (
      <>
        <div className="set-sub">
          <span className="grn-label text-2xs">
            {COPY.timeHead.en} · <Ar>{COPY.timeHead.ar}</Ar>
          </span>
        </div>
        <Choice<Settings["sky"]>
          id="sky"
          label={rowCopy("sky").label}
          hint={rowCopy("sky").hint}
          value={s.sky}
          options={SKY_OPTIONS}
          onPick={(v) => onPatch({ sky: v })}
          cols="grid-cols-1 sm:grid-cols-2"
          dataKey="sky-option"
        />
        <Choice<Settings["weather"]>
          id="weather"
          label={rowCopy("weather").label}
          hint={rowCopy("weather").hint}
          value={s.weather}
          options={WEATHER_OPTIONS}
          onPick={(v) => onPatch({ weather: v })}
          cols="grid-cols-1 sm:grid-cols-3"
          dataKey="weather-option"
        />

        <div className="set-sub">
          <span className="grn-label text-2xs">
            {COPY.colourHead.en} · <Ar>{COPY.colourHead.ar}</Ar>
          </span>
        </div>
        <Switch
          id="autoExposure"
          label={rowCopy("autoExposure").label}
          hint={rowCopy("autoExposure").hint}
          checked={s.autoExposure}
          onToggle={() => onPatch({ autoExposure: !s.autoExposure })}
        />
        <Slider
          id="exposure"
          label={rowCopy("exposure").label}
          hint={rowCopy("exposure").hint}
          value={s.exposure}
          min={-2}
          max={2}
          step={0.25}
          nudge={0.25}
          def={DEFAULT_SETTINGS.exposure}
          format={(v) => `${v > 0 ? "+" : ""}${v.toFixed(2)} EV`}
          onChange={(v) => onPatch({ exposure: v })}
        />
        <Slider
          id="brightness"
          label={rowCopy("brightness").label}
          hint={rowCopy("brightness").hint}
          value={s.brightness}
          min={0.7}
          max={1.5}
          step={0.02}
          nudge={0.04}
          def={DEFAULT_SETTINGS.brightness}
          format={(v) => v.toFixed(2)}
          onChange={(v) => onPatch({ brightness: v })}
        />
        <Slider
          id="contrast"
          label={rowCopy("contrast").label}
          hint={rowCopy("contrast").hint}
          value={s.contrast}
          min={0.7}
          max={1.5}
          step={0.02}
          nudge={0.04}
          def={DEFAULT_SETTINGS.contrast}
          format={(v) => v.toFixed(2)}
          onChange={(v) => onPatch({ contrast: v })}
        />
        <Slider
          id="highlights"
          label={rowCopy("highlights").label}
          hint={rowCopy("highlights").hint}
          value={s.highlights}
          min={-1}
          max={1}
          step={0.1}
          nudge={0.1}
          def={DEFAULT_SETTINGS.highlights}
          format={(v) => (v === 0 ? "neutral" : v < 0 ? `recover ${Math.abs(v).toFixed(1)}` : `push ${v.toFixed(1)}`)}
          onChange={(v) => onPatch({ highlights: v })}
        />
        <Slider
          id="saturation"
          label={rowCopy("saturation").label}
          hint={rowCopy("saturation").hint}
          value={s.saturation}
          min={0.6}
          max={1.4}
          step={0.02}
          nudge={0.04}
          def={DEFAULT_SETTINGS.saturation}
          format={(v) => v.toFixed(2)}
          onChange={(v) => onPatch({ saturation: v })}
        />
      </>
    ),

    driving: (
      <>
        <Choice<Settings["cameraView"]>
          id="cameraView"
          label={rowCopy("cameraView").label}
          hint={rowCopy("cameraView").hint}
          value={s.cameraView}
          options={VIEWS.map((v) => ({
            value: v.value,
            en: v.label,
            ar: CAMERA_AR[v.value],
            hint: { en: v.hint, ar: CAMERA_HINT_AR[v.value] },
          }))}
          onPick={(v) => onPatch({ cameraView: v })}
          cols="grid-cols-1 sm:grid-cols-2"
          dataKey="camera-option"
        >
          <More text={DETAILS.camera} />
        </Choice>
        <Choice<Settings["speedUnit"]>
          id="speedUnit"
          label={rowCopy("speedUnit").label}
          hint={rowCopy("speedUnit").hint}
          value={s.speedUnit}
          options={SPEED_OPTIONS}
          onPick={(v) => onPatch({ speedUnit: v })}
          cols="grid-cols-2"
          dataKey="speed-unit-option"
        />
        <Choice<Settings["clusterTheme"]>
          id="clusterTheme"
          label={rowCopy("clusterTheme").label}
          hint={rowCopy("clusterTheme").hint}
          value={s.clusterTheme}
          options={CLUSTER_OPTIONS}
          onPick={(v) => onPatch({ clusterTheme: v })}
          cols="grid-cols-1 sm:grid-cols-3"
          dataKey="cluster-theme-option"
        />
      </>
    ),

    controls: (
      <>
        <Switch
          id="haptics"
          label={rowCopy("haptics").label}
          hint={rowCopy("haptics").hint}
          checked={s.haptics}
          onToggle={() => onPatch({ haptics: !s.haptics })}
          dim={hapticsIdle}
          note={hapticsIdle ? COPY.hapticsIdle : undefined}
        />

        <div className="set-sub">
          <span className="grn-label text-2xs">
            {COPY.keyboardHead.en} · <Ar>{COPY.keyboardHead.ar}</Ar>
          </span>
        </div>
        <dl className="set-keys">
          {KEY_REFERENCE.map((k) => (
            <div key={k.keys} className="set-key">
              <dt>
                <kbd>{k.keys}</kbd>
              </dt>
              <dd>
                {k.en} · <Ar>{k.ar}</Ar>
              </dd>
            </div>
          ))}
        </dl>

        <div className="set-sub">
          <span className="grn-label text-2xs">
            {COPY.padHead.en} · <Ar>{COPY.padHead.ar}</Ar>
          </span>
        </div>
        {pad ? (
          <dl className="set-keys">
            {PAD_ACTIONS.map((a) => (
              <div key={a.id} className="set-key">
                <dt>
                  <kbd>{padLabel(a.id, pad)}</kbd>
                </dt>
                <dd>
                  {a.does} · <Ar>{PAD_AR[a.id]}</Ar>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="set-note-plain">
            {COPY.padNone.en}
            <Ar block>{COPY.padNone.ar}</Ar>
          </p>
        )}
      </>
    ),

    access: (
      <>
        <Switch
          id="reducedMotion"
          label={rowCopy("reducedMotion").label}
          hint={rowCopy("reducedMotion").hint}
          checked={s.reducedMotion}
          onToggle={() => onPatch({ reducedMotion: !s.reducedMotion })}
        />
        <Switch
          id="colorBlindSafe"
          label={rowCopy("colorBlindSafe").label}
          hint={rowCopy("colorBlindSafe").hint}
          checked={s.colorBlindSafe}
          onToggle={() => onPatch({ colorBlindSafe: !s.colorBlindSafe })}
        />
        <Switch
          id="largeHud"
          label={rowCopy("largeHud").label}
          hint={rowCopy("largeHud").hint}
          checked={s.largeHud}
          onToggle={() => onPatch({ largeHud: !s.largeHud })}
        />
        <Choice<Settings["comfort"]>
          id="comfort"
          label={rowCopy("comfort").label}
          hint={rowCopy("comfort").hint}
          value={s.comfort}
          options={COMFORT_OPTIONS}
          onPick={(v) => onPatch({ comfort: v })}
          cols="grid-cols-2"
          dataKey="comfort-option"
        />
      </>
    ),

    account: (
      <>
        {cloud ? (
          <div className="mt-3 space-y-3">
            <CloudChip />
            <AccountPanel />
          </div>
        ) : (
          <p className="set-note-plain">
            {COPY.cloudOff.en}
            <Ar block>{COPY.cloudOff.ar}</Ar>
          </p>
        )}
      </>
    ),
  };

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="set-title"
      tabIndex={-1}
      onKeyDown={onKey}
      className="comfort-scope set-screen menu-backdrop absolute inset-0 z-30 overflow-y-auto outline-none"
    >
      <header className="set-top">
        <div className="set-pad">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div id="set-title" className="grn-label text-xs tracking-[0.42em] text-gulf-400">
                {COPY.title.en}
              </div>
              <h2 className="grn-display mt-0.5 text-3xl italic">
                <Ar>{COPY.title.ar}</Ar>
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="tap grn-btn shrink-0 bg-white px-6 py-2.5 text-sm text-black hover:bg-white/85"
            >
              {COPY.done.en} <Ar>{COPY.done.ar}</Ar>
            </button>
          </div>
          <nav aria-label="Settings groups" className="set-jump">
            {GROUPS.map((g) => (
              <button key={g.id} type="button" onClick={() => jump(g.id)} className="set-jump-btn tap">
                {g.short.en} <Ar>{g.short.ar}</Ar>
              </button>
            ))}
          </nav>
        </div>
      </header>

      <div className="set-pad pb-[calc(var(--safe-b)+2.5rem)] pt-2">
        {GROUPS.map((g) => (
          <section
            key={g.id}
            id={`set-${g.id}`}
            data-set-section={g.id}
            aria-labelledby={`set-h-${g.id}`}
            className="set-section"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 id={`set-h-${g.id}`} tabIndex={-1} className="set-title outline-none">
                  {g.title.en} · <Ar>{g.title.ar}</Ar>
                </h2>
                <p className="set-intro">
                  {g.intro.en}
                  <Ar block>{g.intro.ar}</Ar>
                </p>
              </div>
              {g.keys.length > 0 && (
                <button
                  type="button"
                  disabled={atDefaults(g)}
                  aria-label={`Reset ${g.title.en} to defaults`}
                  onClick={() => {
                    setStatus(null);
                    setAsking(g.id);
                  }}
                  className="set-reset tap"
                >
                  {atDefaults(g) ? (
                    <>
                      {COPY.atDefaults.en} · <Ar>{COPY.atDefaults.ar}</Ar>
                    </>
                  ) : (
                    <>
                      {COPY.reset.en} · <Ar>{COPY.reset.ar}</Ar>
                    </>
                  )}
                </button>
              )}
            </div>

            {asking === g.id && (
              <div role="group" aria-label={`Reset ${g.title.en}`} className="set-confirm">
                <p>
                  {SENTENCES.confirm(g.title).en}
                  <Ar block>{SENTENCES.confirm(g.title).ar}</Ar>
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button ref={cancelRef} type="button" onClick={() => setAsking(null)} className="set-action tap">
                    {COPY.cancel.en} · <Ar>{COPY.cancel.ar}</Ar>
                  </button>
                  <button type="button" onClick={() => resetGroup(g)} className="set-action set-action-strong tap">
                    {COPY.reset.en} · <Ar>{COPY.reset.ar}</Ar>
                  </button>
                </div>
              </div>
            )}

            {status?.group === g.id && (
              <p role="status" className="set-status">
                {status.text.en}
                <Ar block>{status.text.ar}</Ar>
              </p>
            )}

            <div className="mt-2">{content[g.id]}</div>
          </section>
        ))}

        <p className="grn-label pb-2 pt-8 text-center text-2xs">{copyrightLine()}</p>
        <div className="set-keyhint">
          <p>
            {COPY.keys.en}
            <Ar block>{COPY.keys.ar}</Ar>
          </p>
          {pad && (
            <p>
              {COPY.pad.en}
              <Ar block>{COPY.pad.ar}</Ar>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
