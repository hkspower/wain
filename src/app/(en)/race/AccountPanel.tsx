"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import {
  CLOUD_SERVER_STATE,
  cloudEnabled,
  getCloudState,
  signOut,
  startLink,
  startLogin,
  subscribeCloud,
  verifyLink,
  verifyLogin,
  type AuthError,
  type AuthResult,
} from "@/game/cloud";

type Bi = { en: string; ar: string };
const T = {
  title: { en: "Account", ar: "الحساب" },
  guest: {
    en: "Guest profile. It is saved on our server under a random id. Link an email to keep it if you change device or clear your browser.",
    ar: "ملف ضيف محفوظ على خادمنا برقم عشوائي. اربط بريدك الإلكتروني لتحتفظ به إذا غيّرت الجهاز أو مسحت المتصفح.",
  },
  keep: { en: "KEEP MY PROFILE", ar: "احفظ ملفي" },
  have: { en: "I ALREADY HAVE AN ACCOUNT", ar: "عندي حساب" },
  email: { en: "Email", ar: "البريد الإلكتروني" },
  code: { en: "6-digit code", ar: "الرمز المكوّن من ٦ أرقام" },
  send: { en: "SEND CODE", ar: "أرسل الرمز" },
  verify: { en: "VERIFY", ar: "تحقق" },
  back: { en: "BACK", ar: "رجوع" },
  next: { en: "CONTINUE", ar: "تابع" },
  warn: {
    en: "Signing in replaces this device's progress with your account's.",
    ar: "تسجيل الدخول يستبدل تقدم هذا الجهاز بتقدم حسابك.",
  },
  signedIn: { en: "Signed in", ar: "مسجّل الدخول" },
  linkedNote: {
    en: "Your profile is kept on your account. Sign in with this email on any device to get it back.",
    ar: "ملفك محفوظ في حسابك. سجّل الدخول بهذا البريد على أي جهاز لاسترجاعه.",
  },
  signOut: { en: "SIGN OUT OF THIS DEVICE", ar: "سجّل الخروج من هذا الجهاز" },
} satisfies Record<string, Bi>;

const ERR: Record<AuthError, Bi> = {
  invalid: { en: "That email doesn't look right.", ar: "هذا البريد غير صحيح." },
  invalid_code: { en: "That code is wrong or has expired.", ar: "الرمز خطأ أو انتهت صلاحيته." },
  rate_limited: { en: "Too many tries. Wait a little and try again.", ar: "محاولات كثيرة. انتظر قليلا ثم أعد المحاولة." },
  conflict: {
    en: "That email is already linked to another account. Use “I already have an account”.",
    ar: "هذا البريد مرتبط بحساب آخر. استخدم «عندي حساب».",
  },
  email_disabled: { en: "Email sign-in isn't available right now.", ar: "تسجيل الدخول بالبريد غير متاح حاليا." },
  offline: { en: "Can't reach the server. Try again in a moment.", ar: "تعذّر الوصول إلى الخادم. حاول بعد قليل." },
  banned: { en: "This account is suspended.", ar: "هذا الحساب موقوف." },
  other: { en: "Something went wrong. Try again.", ar: "حدث خطأ. حاول مرة أخرى." },
};

const maskEmail = (e: string) => {
  const [u, d] = e.split("@");
  return d ? `${u.slice(0, 2)}${"•".repeat(Math.max(1, Math.min(6, u.length - 2)))}@${d}` : e;
};

type Step = "home" | "link-email" | "link-code" | "login-warn" | "login-email" | "login-code";

const inputCls =
  "tap w-full rounded-xl border border-white/15 bg-night-900 px-4 py-3 text-white outline-none placeholder:text-white/40 focus:border-gulf-400";

function Both({ t }: { t: Bi }) {
  return (
    <>
      {t.en} · <span className="grn-ar" lang="ar">{t.ar}</span>
    </>
  );
}

/** Sign-in for the player: keep a guest profile by linking an email, or sign in on a new device. */
export default function AccountPanel() {
  const s = useSyncExternalStore(subscribeCloud, getCloudState, () => CLOUD_SERVER_STATE);
  const [step, setStep] = useState<Step>("home");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ e: AuthError; retryAfter?: number } | null>(null);
  if (!cloudEnabled() || s.status === "off") return null;

  const fail = (r: AuthResult) => {
    if (!r.ok) setErr({ e: r.error, retryAfter: r.retryAfter });
  };
  const go = (to: Step) => {
    setStep(to);
    setErr(null);
    setCode("");
  };
  const run = async (e: FormEvent, job: () => Promise<AuthResult>, then: () => void) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await job();
      if (r.ok) then();
      else fail(r);
    } finally {
      setBusy(false);
    }
  };

  const linked = !!s.account?.linked;
  const cleanEmail = email.trim().toLowerCase();

  return (
    <div className="grn-panel mt-3 p-4" data-account={linked ? "linked" : "guest"}>
      <div className="grn-label text-xs">
        <Both t={T.title} />
      </div>

      {linked && step === "home" && (
        <div className="mt-2">
          <div className="text-sm text-white/85">
            <Both t={T.signedIn} />: <span dir="ltr" className="tnum">{maskEmail(s.account?.email ?? "")}</span>
          </div>
          <p className="mt-1 text-sm text-white/75">
            {T.linkedNote.en}
            <br />
            <span className="grn-ar" lang="ar">{T.linkedNote.ar}</span>
          </p>
          <button onClick={() => void signOut()} className="tap grn-btn mt-3 bg-white/10 px-4 py-2 text-sm hover:bg-white/20">
            {T.signOut.en} · <span className="grn-ar" lang="ar">{T.signOut.ar}</span>
          </button>
        </div>
      )}

      {!linked && step === "home" && (
        <div className="mt-2">
          <p className="text-sm text-white/75">
            {T.guest.en}
            <br />
            <span className="grn-ar" lang="ar">{T.guest.ar}</span>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => go("link-email")} className="tap grn-btn bg-white px-4 py-2 text-sm text-black hover:bg-white/85">
              {T.keep.en} · <span className="grn-ar" lang="ar">{T.keep.ar}</span>
            </button>
            <button onClick={() => go("login-warn")} className="tap grn-btn bg-white/10 px-4 py-2 text-sm hover:bg-white/20">
              {T.have.en} · <span className="grn-ar" lang="ar">{T.have.ar}</span>
            </button>
          </div>
        </div>
      )}

      {(step === "link-email" || step === "login-email") && (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) =>
            run(
              e,
              () => (step === "link-email" ? startLink(cleanEmail) : startLogin(cleanEmail)),
              () => go(step === "link-email" ? "link-code" : "login-code")
            )
          }
        >
          <label className="block">
            <span className="grn-label text-2xs"><Both t={T.email} /></span>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={`${inputCls} mt-1`}
              placeholder="you@example.com"
            />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="tap grn-btn bg-white px-4 py-2 text-sm text-black hover:bg-white/85 disabled:opacity-50">
              <Both t={T.send} />
            </button>
            <button type="button" onClick={() => go("home")} className="tap grn-btn bg-white/10 px-4 py-2 text-sm hover:bg-white/20">
              <Both t={T.back} />
            </button>
          </div>
        </form>
      )}

      {step === "login-warn" && (
        <div className="mt-3">
          <p className="text-sm text-sodium-300">
            {T.warn.en}
            <br />
            <span className="grn-ar" lang="ar">{T.warn.ar}</span>
          </p>
          <div className="mt-3 flex gap-2">
            <button onClick={() => go("login-email")} className="tap grn-btn bg-white px-4 py-2 text-sm text-black hover:bg-white/85">
              <Both t={T.next} />
            </button>
            <button onClick={() => go("home")} className="tap grn-btn bg-white/10 px-4 py-2 text-sm hover:bg-white/20">
              <Both t={T.back} />
            </button>
          </div>
        </div>
      )}

      {(step === "link-code" || step === "login-code") && (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) =>
            run(
              e,
              () => (step === "link-code" ? verifyLink(cleanEmail, code) : verifyLogin(cleanEmail, code)),
              () => {
                go("home");
                setEmail("");
              }
            )
          }
        >
          <p className="text-sm text-white/85">
            <span dir="ltr">{maskEmail(cleanEmail)}</span>
          </p>
          <label className="block">
            <span className="grn-label text-2xs"><Both t={T.code} /></span>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className={`${inputCls} tnum mt-1 text-center text-xl tracking-[0.5em]`}
              placeholder="······"
            />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={busy || code.length !== 6} className="tap grn-btn bg-white px-4 py-2 text-sm text-black hover:bg-white/85 disabled:opacity-50">
              <Both t={T.verify} />
            </button>
            <button type="button" onClick={() => go(step === "link-code" ? "link-email" : "login-email")} className="tap grn-btn bg-white/10 px-4 py-2 text-sm hover:bg-white/20">
              <Both t={T.back} />
            </button>
          </div>
        </form>
      )}

      {err && (
        <div role="alert" className="mt-3 text-sm text-sodium-300" data-account-error={err.e}>
          {ERR[err.e].en}
          {err.e === "rate_limited" && err.retryAfter ? ` (${err.retryAfter}s)` : ""}
          <br />
          <span className="grn-ar" lang="ar">{ERR[err.e].ar}</span>
        </div>
      )}
    </div>
  );
}
