"use client";

import { useEffect, useRef } from "react";
import { menuSound, menuSoundLog, wakeMenuSounds } from "@/game/menusound";

/** Anything in a menu a player can land on. */
const ITEM = "button, a[href], input, select, summary, [role='tab'], [role='option'], [role='radio'], [data-part]";
const REFUSED = "button:disabled, [aria-disabled='true']";
/** The main menu keeps its place in state, not in focus. */
const MAIN = "nav[aria-label='Main menu'] [aria-current='true']";

/**
 * The menus' sounds, wired once.
 *
 * Every menu in the game says where the player is in one of three ways:
 * focus (keyboard, and a gamepad in the garage, which moves focus), the mouse
 * over an item, or the main menu's own aria-current. This listens for all
 * three on the document and remembers one place, so arriving at the same item
 * twice is silent and a new one is one sound, whichever language or input it
 * came by. Nothing is attached to a button.
 *
 * `screens` names the screens open over the game, so one replacing another is
 * still a screen opening. `sure` is the player having committed (the game
 * starting, a challenge sent), which is the confirm. `live` is whether there is
 * a menu to move in at all: with none, the on-screen pedals are not items.
 */
export function useMenuSounds({ live, screens, sure }: { live: boolean; screens: string; sure: boolean }): void {
  const liveRef = useRef(live);
  liveRef.current = live;
  const screensRef = useRef(screens);
  screensRef.current = screens;

  const was = useRef({ screens, sure });
  useEffect(() => {
    const before = was.current.screens.split(" "), now = screens.split(" ");
    const committed = sure && !was.current.sure;
    was.current = { screens, sure };
    if (committed) menuSound("confirm");
    else if (now.some((s) => s && !before.includes(s))) menuSound("open");
    else if (before.some((s) => s && !now.includes(s))) menuSound("back");
  }, [screens, sure]);

  useEffect(() => {
    let here: Element | null = null;
    let finger = false; // a touch is down: the press itself makes the sound, not the focus it brings
    const itemOf = (t: EventTarget | null) => (t instanceof Element ? t.closest(ITEM) : null);
    const move = (el: Element | null) => {
      if (!liveRef.current || !el || el === here) return;
      here = el;
      if (!finger) menuSound("move");
    };
    const down = (e: PointerEvent) => {
      wakeMenuSounds();
      finger = e.pointerType !== "mouse";
      // A disabled button swallows its own click, so a press on one is found by where it landed.
      if (liveRef.current && document.elementsFromPoint(e.clientX, e.clientY)[0]?.closest(REFUSED)) menuSound("refuse");
    };
    const up = () => { finger = false; };
    // A screen that opens under a mouse at rest sends it over something new. The mouse did not move, so nobody did.
    let x = -1, y = -1;
    const over = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const still = e.clientX === x && e.clientY === y;
      x = e.clientX; y = e.clientY;
      const el = itemOf(e.target);
      if (still) { here = el ?? here; return; }
      move(el);
    };
    const focus = (e: FocusEvent) => move(itemOf(e.target));
    // One press, one sound: whatever it did asks for its own, and this is the least it makes.
    const click = (e: MouseEvent) => {
      if (!liveRef.current) return;
      const el = itemOf(e.target);
      if (!el) return;
      here = el;
      menuSound("move");
    };
    const key = () => {
      wakeMenuSounds();
      // After React has moved the selection, not before.
      requestAnimationFrame(() => {
        if (!screensRef.current) move(document.querySelector(MAIN));
      });
    };
    // Where the main menu already is, so the first key is a move away from it and not on to it.
    const place = requestAnimationFrame(() => { here ??= document.querySelector(MAIN); });
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    document.addEventListener("pointerover", over, true);
    document.addEventListener("focusin", focus);
    document.addEventListener("click", click, true);
    document.addEventListener("touchend", wakeMenuSounds, { capture: true, passive: true }); // older iPhones only unlock here
    window.addEventListener("keydown", key);
    (window as unknown as { __grnMenuSounds?: string[] }).__grnMenuSounds = menuSoundLog;
    return () => {
      cancelAnimationFrame(place);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
      document.removeEventListener("pointerover", over, true);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("click", click, true);
      document.removeEventListener("touchend", wakeMenuSounds, true);
      window.removeEventListener("keydown", key);
      delete (window as unknown as { __grnMenuSounds?: string[] }).__grnMenuSounds;
    };
  }, []);
}
