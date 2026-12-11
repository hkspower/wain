"use client";

import { useSyncExternalStore } from "react";
import { cloudEnabled, getCloudState, subscribeCloud, syncNow } from "@/game/cloud";

const server = { status: "off", publicId: null, lastSync: null, note: null } as const;

/** Where the profile is kept: this device, or the player's account in the data center. */
export default function CloudChip() {
  const s = useSyncExternalStore(subscribeCloud, getCloudState, () => server);
  if (!cloudEnabled()) return null;
  const online = s.status === "online";
  const time = s.lastSync ? new Date(s.lastSync).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <div className="grn-panel mt-6 flex items-center justify-between gap-4 p-4" data-cloud={s.status}>
      <div>
        <div className="grn-label text-xs">
          {online ? "Saved to your account" : s.status === "connecting" ? "Connecting…" : "Offline — saved on this device"}
          {" · "}
          <span className="grn-ar" lang="ar">
            {online ? "محفوظ في حسابك" : s.status === "connecting" ? "جار الاتصال" : "دون اتصال — محفوظ على جهازك"}
          </span>
        </div>
        <div className="mt-1 text-sm text-white/60">
          {s.publicId ? `Driver ID ${s.publicId}` : "Guest profile"}
          {time ? ` · synced ${time}` : ""}
        </div>
        {s.note && <div className="mt-1 text-sm text-sodium-300">{s.note}</div>}
      </div>
      <button onClick={syncNow} className="tap grn-btn bg-white/10 px-4 py-2 text-sm hover:bg-white/20">
        SYNC
      </button>
    </div>
  );
}
