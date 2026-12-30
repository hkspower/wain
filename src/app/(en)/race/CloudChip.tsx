"use client";

import { useSyncExternalStore } from "react";
import { CLOUD_SERVER_STATE, cloudEnabled, getCloudState, subscribeCloud, syncNow } from "@/game/cloud";

/** Where the profile is kept: this device, or the player's account in the data center. */
export default function CloudChip() {
  const s = useSyncExternalStore(subscribeCloud, getCloudState, () => CLOUD_SERVER_STATE);
  if (!cloudEnabled()) return null;
  const online = s.status === "online";
  const time = s.lastSync ? new Date(s.lastSync).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <div className="set-card mt-3 flex items-center justify-between gap-4 p-4" data-cloud={s.status}>
      <div>
        <div className="grn-label text-xs">
          {online ? "Saved to your account" : s.status === "connecting" ? "Connecting…" : "Offline — saved on this device"}
          {" · "}
          <span className="grn-ar" lang="ar">
            {online ? "محفوظ في حسابك" : s.status === "connecting" ? "جار الاتصال" : "دون اتصال — محفوظ على جهازك"}
          </span>
        </div>
        <div className="mt-1 text-sm text-white/85">
          {s.publicId ? (
            <>
              Driver ID {s.publicId} · <span className="grn-ar" lang="ar">رقم السائق</span>
            </>
          ) : (
            <>
              Guest profile · <span className="grn-ar" lang="ar">ملف ضيف</span>
            </>
          )}
          {time && (
            <>
              {" · "}synced {time} · <span className="grn-ar" lang="ar">تمت المزامنة</span>
            </>
          )}
        </div>
        {s.note && <div className="mt-1 text-sm text-sodium-300">{s.note}</div>}
      </div>
      <button onClick={syncNow} className="tap grn-btn shrink-0 bg-white/10 px-4 py-2 text-sm hover:bg-white/20">
        SYNC · <span className="grn-ar" lang="ar">مزامنة</span>
      </button>
    </div>
  );
}
