"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

// The one cookie this site sets: it remembers that the notice was dismissed.
// It is strictly necessary for that, so no consent is needed for it.
const NAME = "nr_cookie_notice";
const DAYS = 365;

function dismissed(): boolean {
  try {
    return document.cookie.split("; ").some((c) => c.startsWith(`${NAME}=`));
  } catch {
    return true; // if cookies are blocked, do not nag
  }
}

export default function CookieNotice({ lang }: { lang: "en" | "ar" }) {
  const ar = lang === "ar";
  const [show, setShow] = useState(false);
  // The game screens are full-screen play surfaces with their own controls at
  // the bottom edge; the notice is for the website pages and would sit over
  // the HUD and block taps there.
  const path = usePathname() ?? "";
  const onGame = /^\/(race|hub|dev)(\/|$)/.test(path);

  useEffect(() => {
    setShow(!dismissed());
  }, []);

  if (!show || onGame) return null;

  const accept = () => {
    try {
      document.cookie = `${NAME}=1; Max-Age=${DAYS * 24 * 60 * 60}; Path=/; SameSite=Lax; Secure`;
    } catch {
      // Blocked: the notice simply returns next visit.
    }
    setShow(false);
  };

  return (
    <div
      role="region"
      aria-label={ar ? "ملاحظة الكوكيز" : "Cookie notice"}
      dir={ar ? "rtl" : "ltr"}
      lang={ar ? "ar" : "en"}
      className="fixed inset-x-0 bottom-0 z-[70] border-t border-white/15 bg-night-900/95 px-4 py-2.5 text-sm text-white/85 shadow-2xl backdrop-blur sm:px-6 sm:py-3 sm:text-sm"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <p className="max-w-3xl">
          {ar
            ? "يستخدم هذا الموقع كوكيز ضرورية فقط، لتذكّر إخفاء هذا الإشعار. لا نستخدم كوكيز تتبّع أو إعلانات."
            : "This site uses only one necessary cookie, to remember that you dismissed this notice. We do not use tracking or advertising cookies."}
        </p>
        <button
          type="button"
          onClick={accept}
          className="shrink-0 rounded-lg bg-accent-600 px-4 py-1.5 text-sm font-semibold text-accent-950 transition hover:bg-accent-500 sm:px-5 sm:py-2"
        >
          {ar ? "حسنا" : "OK"}
        </button>
      </div>
    </div>
  );
}
