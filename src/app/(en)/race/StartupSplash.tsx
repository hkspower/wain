"use client";

// A short startup screen shown before the game: the Almuhallab Code logo and
// its copyright line. It fades out on its own, or at the first tap or key.

import { useEffect, useState } from "react";

const SHOW_MS = 2600;

export default function StartupSplash() {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const t = window.setTimeout(() => setOpen(false), SHOW_MS);
    const skip = () => setOpen(false);
    window.addEventListener("keydown", skip);
    window.addEventListener("pointerdown", skip);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", skip);
      window.removeEventListener("pointerdown", skip);
    };
  }, []);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-label="Startup"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black text-white"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/brand/almuhallab-code-main-clean.svg" alt="Almuhallab Code" className="w-72 max-w-[70vw]" />
      <div className="mt-10 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/brand/night-racers-mark.svg" alt="" width={44} height={44} className="size-11" />
        <div className="leading-tight">
          <div className="text-xl font-bold italic tracking-wide">NIGHT <span className="text-[#ffbb33]">RACERS</span></div>
          <div className="text-sm text-white/75" dir="rtl" lang="ar">متسابقو الليل</div>
        </div>
      </div>
      <p className="mt-8 text-xs tracking-wide text-white/75">© 2026 Almuhallab Code. All rights reserved.</p>
    </div>
  );
}
