"use client";

import { useState } from "react";
import CoordinatePicker from "@/components/CoordinatePicker";
import { fieldDenseClass, hintClass, labelClass } from "@/lib/form-classes";
import { formatKwd, normalisePhone, parseKwd, type MenuItem } from "@/lib/orders";
import {
  DEFAULT_PREP_MINUTES,
  DEFAULT_SERVICE_MINUTES,
  MAX_PREP_MINUTES,
  MAX_SERVICE_MINUTES,
  MIN_PREP_MINUTES,
  MIN_SERVICE_MINUTES,
  categories,
  clampPrepMinutes,
  clampServiceMinutes,
  toArabicDigits,
  type CategoryId,
} from "@/lib/place-kit";
import type { Place } from "@/lib/places";

export interface EditablePlace extends Place {
  id?: string;
  published?: boolean;
  sortOrder?: number;
}

const EMPTY: EditablePlace = {
  slug: "",
  name: "",
  nameAr: "",
  category: "landmarks",
  area: "",
  areaAr: "",
  lat: 29.3759,
  lng: 47.9774,
  rating: 4.5,
  priceLevel: 2,
  emoji: "📍",
  taglineAr: "",
  descriptionAr: "",
  highlightsAr: [],
  bestTimeAr: "",
  setting: "mixed",
  seasonAr: "",
  tagsAr: [],
  featured: false,
  published: true,
  sortOrder: 0,
};

const label = labelClass;
const input = fieldDenseClass;
const hint = hintClass;

/**
 * The menu as one editable block: "اسم الصنف | 0.250", one per line, with an
 * optional "خلص" to mark something unavailable today.
 *
 * A line whose price will not parse is dropped rather than saved as zero — a
 * silent free item is worse than a missing one, and the preview underneath
 * shows the count and total so a dropped line is visible immediately.
 */
export function parseMenu(text: string): MenuItem[] {
  const out: MenuItem[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const [namePart, pricePart = ""] = line.split("|");
    const nameAr = namePart.trim();
    if (!nameAr) continue;
    const soldOut = /خلص|نفد/.test(pricePart);
    const priceFils = parseKwd(pricePart.replace(/خلص|نفد/g, ""));
    if (priceFils === null) continue;
    out.push({
      id: `m${out.length + 1}`,
      nameAr: nameAr.slice(0, 80),
      priceFils,
      ...(soldOut ? { soldOut: true } : {}),
    });
    if (out.length >= 60) break;
  }
  return out;
}

export function menuToText(menu: MenuItem[] | undefined): string {
  return (menu ?? [])
    .map((m) => `${m.nameAr} | ${(m.priceFils / 1000).toFixed(3)}${m.soldOut ? " خلص" : ""}`)
    .join("\n");
}

/** Validation mirrors the database CHECK constraints so errors surface here. */
export function validate(p: EditablePlace): string[] {
  const errs: string[] = [];
  if (!/^[a-z0-9-]+$/.test(p.slug)) errs.push("المعرّف (slug) لازم يكون حروف إنجليزية صغيرة وأرقام وشرطات بس.");
  if (!p.nameAr.trim()) errs.push("اكتب الاسم بالعربي.");
  if (!p.name.trim()) errs.push("اكتب الاسم بالإنجليزي.");
  if (!p.areaAr.trim()) errs.push("اكتب المنطقة بالعربي.");
  if (!p.taglineAr.trim()) errs.push("اكتب سطر يوصف المكان.");
  if (!p.descriptionAr.trim()) errs.push("اكتب الوصف الكامل.");
  if (!p.bestTimeAr.trim()) errs.push("اكتب أحسن وقت للزيارة.");
  // An empty rating is valid — it means nobody has judged the place yet.
  if (p.rating !== undefined && (p.rating < 0 || p.rating > 5))
    errs.push("التقييم لازم يكون بين ٠ و٥.");
  if (p.priceLevel < 1 || p.priceLevel > 3) errs.push("مستوى السعر لازم يكون ١ أو ٢ أو ٣.");
  if (p.lat < -90 || p.lat > 90) errs.push("خط العرض مو مضبوط.");
  if (p.lng < -180 || p.lng > 180) errs.push("خط الطول مو مضبوط.");
  return errs;
}

export default function PlaceForm({
  initial,
  busy,
  onSave,
  onUpdateLocation,
  onCancel,
}: {
  initial?: EditablePlace;
  busy: boolean;
  onSave: (p: EditablePlace) => void;
  /** Optional: writes ONLY lat/lng, immediately, for an existing place — see
   *  the button beside CoordinatePicker below. Omitted entirely disables it,
   *  which is how a caller with no such backend (there is none outside
   *  AdminApp today) gets the plain form back with no dead button in it. */
  onUpdateLocation?: (
    id: string,
    lat: number,
    lng: number
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  onCancel: () => void;
}) {
  const [p, setP] = useState<EditablePlace>(initial ?? EMPTY);
  const [errs, setErrs] = useState<string[]>([]);
  // The pin's own save state — deliberately separate from `busy`/`errs` above.
  // Those belong to the whole-form submit; this button skips that submit
  // entirely, so sharing state would either grey out "حفظ" for a click that
  // never touched it, or clear a coordinate error the moment an unrelated
  // field changes.
  const [locBusy, setLocBusy] = useState(false);
  const [locMsg, setLocMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [menuText, setMenuText] = useState(() => menuToText(initial?.menuAr));
  const parsedMenu = parseMenu(menuText);
  const menuPreview =
    menuText.trim() === ""
      ? ""
      : `— ${parsedMenu.length} صنف، أغلى واحد ${formatKwd(Math.max(0, ...parsedMenu.map((m) => m.priceFils)))}`;
  const set = <K extends keyof EditablePlace>(k: K, v: EditablePlace[K]) =>
    setP((prev) => ({ ...prev, [k]: v }));
  /** Both coordinates at once — setting them one at a time would move the pin
   *  through a location that is not either of them. */
  const setAll = (patch: Partial<EditablePlace>) => setP((prev) => ({ ...prev, ...patch }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validate(p);
    setErrs(found);
    if (found.length === 0) onSave(p);
  }

  /**
   * "تحديث الآن" — the coordinate, on its own, right now.
   *
   * Deliberately re-checks just the two coordinate bounds rather than calling
   * validate(p): validate() also demands the Arabic name, the description, a
   * price level — none of which this button touches, and none of which should
   * be able to block a location fix on a place that is otherwise mid-edit.
   */
  async function updateLocationNow() {
    if (!p.id || !onUpdateLocation) return;
    if (p.lat < -90 || p.lat > 90 || p.lng < -180 || p.lng > 180) {
      setLocMsg({ ok: false, text: "الإحداثيات مو مضبوطة." });
      return;
    }
    setLocBusy(true);
    setLocMsg(null);
    const res = await onUpdateLocation(p.id, p.lat, p.lng);
    setLocBusy(false);
    setLocMsg(res.ok ? { ok: true, text: "تحدّث الموقع." } : { ok: false, text: res.message });
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {errs.length > 0 && (
        <ul role="list" className="rounded-2xl border border-coral-200 bg-coral-50 p-4 text-sm text-coral-800">
          {errs.map((e) => (
            <li key={e}>• {e}</li>
          ))}
        </ul>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="f-nameAr">الاسم بالعربي</label>
          <input id="f-nameAr" className={input} value={p.nameAr} onChange={(e) => set("nameAr", e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="f-name">الاسم بالإنجليزي</label>
          <input id="f-name" dir="ltr" className={input} value={p.name} onChange={(e) => set("name", e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="f-slug">المعرّف في الرابط (slug)</label>
          <input id="f-slug" dir="ltr" className={input} value={p.slug} onChange={(e) => set("slug", e.target.value)} placeholder="kuwait-towers" />
        </div>
        <div>
          <label className={label} htmlFor="f-cat">التصنيف</label>
          <select id="f-cat" className={input} value={p.category} onChange={(e) => set("category", e.target.value as CategoryId)}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.ar}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={label} htmlFor="f-areaAr">المنطقة بالعربي</label>
          <input id="f-areaAr" className={input} value={p.areaAr} onChange={(e) => set("areaAr", e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="f-area">المنطقة بالإنجليزي</label>
          <input id="f-area" dir="ltr" className={input} value={p.area} onChange={(e) => set("area", e.target.value)} />
        </div>
      </div>

      <div>
        <label className={label} htmlFor="f-tag">وصف مختصر</label>
        <input id="f-tag" className={input} value={p.taglineAr} onChange={(e) => set("taglineAr", e.target.value)} />
      </div>

      <div>
        <label className={label} htmlFor="f-desc">الوصف الكامل</label>
        <textarea id="f-desc" rows={4} className={input} value={p.descriptionAr} onChange={(e) => set("descriptionAr", e.target.value)} />
      </div>

      <div>
        <label className={label} htmlFor="f-high">أبرز ما فيه — سطر لكل نقطة</label>
        <textarea
          id="f-high"
          rows={3}
          className={input}
          value={p.highlightsAr.join("\n")}
          onChange={(e) => set("highlightsAr", e.target.value.split("\n").map((s) => s.trim()).filter(Boolean))}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="f-setting">داخلي ولا برا؟</label>
          <select
            id="f-setting"
            className={input}
            value={p.setting}
            onChange={(e) => set("setting", e.target.value as "indoor" | "outdoor" | "mixed")}
          >
            <option value="indoor">مكيّف / داخلي</option>
            <option value="outdoor">برا / مكشوف</option>
            <option value="mixed">الاثنين</option>
          </select>
        </div>
        <div>
          <label className={label} htmlFor="f-season">الموسم المناسب</label>
          <input id="f-season" className={input} value={p.seasonAr}
            onChange={(e) => set("seasonAr", e.target.value)} placeholder="من أكتوبر لأبريل" />
        </div>
      </div>

      <div>
        <label className={label} htmlFor="f-tags">كلمات البحث — سطر لكل وحدة</label>
        <textarea
          id="f-tags"
          rows={3}
          className={input}
          value={p.tagsAr.join("\n")}
          onChange={(e) => set("tagsAr", e.target.value.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 30))}
        />
      </div>

      {/* --- طلب مسبق ------------------------------------------------- */}
      <div className="rounded-2xl border border-line bg-sand-100 p-4">
        <label className="flex items-center gap-2 text-sm font-semibold text-ink-800">
          <input
            type="checkbox"
            checked={!!p.acceptsOrders}
            onChange={(e) => set("acceptsOrders", e.target.checked)}
            className="size-4 accent-coral-600"
          />
          يستقبل طلبات مسبقة (الدفع عند الاستلام)
        </label>
        <p className={hint}>
          وين ما تمسك أي مبلغ — الطلب يوصل للمكان والزبون يدفع لهم وقت الاستلام.
        </p>

        <label className={label} htmlFor="f-menu" style={{ marginTop: "1rem" }}>
          القائمة — سطر لكل صنف: الاسم | السعر
        </label>
        <textarea
          id="f-menu"
          rows={5}
          dir="rtl"
          className={input}
          value={menuText}
          onChange={(e) => setMenuText(e.target.value)}
          onBlur={() => set("menuAr", parseMenu(menuText))}
          placeholder={"چاي كرك | 0.250\nقهوة عربية | 0.500\nكيك | 1.750"}
        />
        <p className={hint}>
          السعر بالدينار بثلاث خانات (٠٫٢٥٠). اكتب «خلص» بعد السعر إذا الصنف
          مو متوفر اليوم. {menuPreview}
        </p>

        <label className={label} htmlFor="f-prep" style={{ marginTop: "0.75rem" }}>
          كم تحتاج وقت لتجهيز الطلب؟ (بالدقائق)
        </label>
        <input
          id="f-prep"
          type="number"
          inputMode="numeric"
          min={MIN_PREP_MINUTES}
          max={MAX_PREP_MINUTES}
          step={5}
          className={input}
          value={p.orderPrepMinutes ?? DEFAULT_PREP_MINUTES}
          onChange={(e) => set("orderPrepMinutes", clampPrepMinutes(Number(e.target.value)))}
        />
        <p className={hint}>
          أول وقت استلام يُعرض على الزبون يبدأ بعد هذي المدة. الافتراضي{" "}
          {toArabicDigits(DEFAULT_PREP_MINUTES)} دقيقة، والمسموح بين{" "}
          {toArabicDigits(MIN_PREP_MINUTES)} و{toArabicDigits(MAX_PREP_MINUTES)}.
        </p>

        <label className={label} htmlFor="f-ordernote" style={{ marginTop: "0.75rem" }}>
          ملاحظة للزبون عند الطلب
        </label>
        <input
          id="f-ordernote"
          className={input}
          value={p.orderNoteAr ?? ""}
          maxLength={300}
          onChange={(e) => set("orderNoteAr", e.target.value || undefined)}
          placeholder="الاستلام من الكاشير، ونحتاج ١٥ دقيقة."
        />

        <label className={label} htmlFor="f-wa" style={{ marginTop: "0.75rem" }}>
          رقم واتساب للطلبات
        </label>
        <input
          id="f-wa"
          dir="ltr"
          inputMode="numeric"
          className={input}
          value={p.orderWhatsApp ?? ""}
          maxLength={20}
          onChange={(e) => set("orderWhatsApp", e.target.value || undefined)}
          // Stored as the eight bare digits the link needs; anything else
          // («+965 …», Arabic digits) is normalised on the way out of the box,
          // and a number that is not Kuwaiti is dropped rather than kept wrong.
          onBlur={(e) => set("orderWhatsApp", normalisePhone(e.target.value) ?? undefined)}
          placeholder="5xxxxxxx"
        />
        <p className={hint}>
          بدون قاعدة بيانات، الطلب يوصل المكان كرسالة واتساب على هذا الرقم. ثمان أرقام كويتية بس.
        </p>
      </div>

      {/* --- الطابور ---------------------------------------------------- */}
      <div className="rounded-2xl border border-line bg-sand-100 p-4">
        <label className={label} htmlFor="f-salonkind">نوع الصالون</label>
        <select
          id="f-salonkind"
          className={input}
          value={p.salonKind ?? ""}
          onChange={(e) =>
            set("salonKind", (e.target.value || undefined) as Place["salonKind"])
          }
        >
          <option value="">مو صالون</option>
          <option value="men">صالون رجالي</option>
          <option value="women">صالون نسائي</option>
        </select>
        <p className={hint}>
          الصالون رجالي أو نسائي، مو الاثنين — والزبون يشوف النوع قبل ما ياخذ دور.
        </p>

        <label className="mt-4 flex items-center gap-2 text-sm font-semibold text-ink-800">
          <input
            type="checkbox"
            checked={!!p.takesQueue}
            disabled={!p.salonKind}
            onChange={(e) => set("takesQueue", e.target.checked)}
            className="size-4 accent-coral-600 disabled:opacity-40"
          />
          يستقبل أدوار (طابور)
        </label>
        <p className={hint}>
          {p.salonKind
            ? "الزبون ياخذ رقم من صفحة الصالون ويتابع دوره، وأنت تضيف اللي يجي للمحل من تبويب «الطابور»."
            : "اختر نوع الصالون أول — الطابور للصالونات."}
        </p>

        <label className={label} htmlFor="f-service" style={{ marginTop: "0.75rem" }}>
          كم ياخذ الزبون الواحد؟ (بالدقائق)
        </label>
        <input
          id="f-service"
          type="number"
          inputMode="numeric"
          min={MIN_SERVICE_MINUTES}
          max={MAX_SERVICE_MINUTES}
          step={5}
          className={input}
          value={p.queueServiceMinutes ?? DEFAULT_SERVICE_MINUTES}
          onChange={(e) => set("queueServiceMinutes", clampServiceMinutes(Number(e.target.value)))}
        />
        <p className={hint}>
          يُستخدم بس لتقدير الانتظار، ودايماً يُعرض كتقريب مو كوعد. الافتراضي{" "}
          {toArabicDigits(DEFAULT_SERVICE_MINUTES)} دقيقة.
        </p>
      </div>

      <div>
        <label className={label} htmlFor="f-products">المنتجات والخدمات — سطر لكل وحدة</label>
        <textarea
          id="f-products"
          rows={3}
          className={input}
          value={(p.productsAr ?? []).join("\n")}
          onChange={(e) => set("productsAr", e.target.value.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 20))}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className={label} htmlFor="f-phone">تلفون المكان</label>
          <input id="f-phone" dir="ltr" className={input} value={p.phone ?? ""} onChange={(e) => set("phone", e.target.value || undefined)} />
        </div>
        <div>
          <label className={label} htmlFor="f-insta">إنستقرام</label>
          <input id="f-insta" dir="ltr" className={input} value={p.instagram ?? ""} onChange={(e) => set("instagram", e.target.value.replace(/^@/, "") || undefined)} />
        </div>
        <div>
          <label className={label} htmlFor="f-web">الموقع الإلكتروني</label>
          <input id="f-web" dir="ltr" className={input} value={p.website ?? ""} onChange={(e) => set("website", e.target.value || undefined)} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="f-best">أحسن وقت للزيارة</label>
          <input id="f-best" className={input} value={p.bestTimeAr} onChange={(e) => set("bestTimeAr", e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="f-emoji">الرمز</label>
          <input id="f-emoji" className={input} value={p.emoji} onChange={(e) => set("emoji", e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="f-lat">خط العرض (lat)</label>
          <input id="f-lat" dir="ltr" type="number" step="0.0001" className={input} value={p.lat} onChange={(e) => set("lat", Number(e.target.value))} />
        </div>
        <div>
          <label className={label} htmlFor="f-lng">خط الطول (lng)</label>
          <input id="f-lng" dir="ltr" type="number" step="0.0001" className={input} value={p.lng} onChange={(e) => set("lng", Number(e.target.value))} />
        </div>
        <div className="sm:col-span-2">
          {/* Two numbers nobody can sanity-check by reading them is how a pin
              ends up a kilometre out. The map is the check. */}
          <CoordinatePicker
            lat={p.lat}
            lng={p.lng}
            onPick={(at) => setAll({ lat: at.lat, lng: at.lng })}
            label="اضغط على الخريطة وظبّط الموقع بالضبط"
          />
          {/* Only for a place that already has a row — a brand-new, unsaved
              place has no id to PATCH, and offering the button here would be
              a click that fails every time with no way to explain why. Save
              the place once first; after that, a fix to the pin does not have
              to wait on the rest of the form. */}
          {onUpdateLocation && p.id && (
            <div className="mt-2 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void updateLocationNow()}
                disabled={locBusy}
                className="inline-flex min-h-tap items-center gap-1.5 rounded-xl border border-line-control bg-white px-3.5 text-xs font-semibold text-ink-700 transition hover:border-ink-900 disabled:opacity-60"
              >
                {locBusy ? "نحدّث…" : "تحديث الآن"}
              </button>
              {locMsg && (
                <span className={`text-xs font-semibold ${locMsg.ok ? "text-palm-700" : "text-coral-700"}`}>
                  {locMsg.text}
                </span>
              )}
            </div>
          )}
        </div>
        <div>
          <label className={label} htmlFor="f-rating">التقييم (٠–٥)</label>
          <input id="f-rating" dir="ltr" type="number" step="0.1" min="0" max="5" className={input} value={p.rating ?? ""} onChange={(e) => set("rating", e.target.value === "" ? undefined : Number(e.target.value))} />
        </div>
        <div>
          <label className={label} htmlFor="f-price">مستوى السعر</label>
          <select id="f-price" className={input} value={p.priceLevel} onChange={(e) => set("priceLevel", Number(e.target.value) as 1 | 2 | 3)}>
            <option value={1}>اقتصادي</option>
            <option value={2}>متوسط</option>
            <option value={3}>راقي</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap gap-5">
        <label className="flex items-center gap-2 text-sm font-semibold text-ink-800">
          <input type="checkbox" className="size-4 accent-coral-600" checked={!!p.featured} onChange={(e) => set("featured", e.target.checked)} />
          مميّز في الصفحة الرئيسية
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold text-ink-800">
          <input type="checkbox" className="size-4 accent-palm-600" checked={p.published !== false} onChange={(e) => set("published", e.target.checked)} />
          منشور
        </label>
      </div>

      <div className="flex gap-3 border-t border-line pt-5">
        <button
          type="submit"
          disabled={busy}
          className="rounded-xl bg-coral-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-coral-700 disabled:opacity-60"
        >
          {busy ? "نحفظ…" : "حفظ"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border border-line-control bg-white px-5 py-2.5 text-sm font-semibold text-ink-700 transition hover:border-ink-900"
        >
          إلغاء
        </button>
      </div>
    </form>
  );
}
