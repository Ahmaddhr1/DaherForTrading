"use client";
// "New online order" while the dashboard is open: checks every 30 seconds,
// and when an order arrives shows a pop-up with a chime (and a phone /
// computer notification if the owner allowed them on this device). The same
// numbers drive the badges on Orders and Drafts.
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import axios from "axios";
import { useModule } from "@/modules/ModulesProvider";
import { useT } from "@/core/shared/i18n/LangProvider";
import { toast } from "@/core/shared/i18n/toast";

const SEEN_KEY = "invento-online-orders-seen";

export function useOnlineOrders() {
  const on = useModule("store");
  const { data } = useQuery({
    queryKey: ["online-orders"],
    queryFn: async () => (await axios.get("/api/modules/store/new-orders")).data,
    enabled: on,
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
    staleTime: 20_000,
  });
  return on ? data || { count: 0, latest: [] } : { count: 0, latest: [] };
}

// A soft two-note chime, made on the spot (no sound file to load).
function chime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const t0 = ctx.currentTime + i * 0.16;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
      o.connect(g).connect(ctx.destination);
      o.start(t0);
      o.stop(t0 + 0.5);
    });
    setTimeout(() => ctx.close(), 1200);
  } catch {}
}

const readSeen = () => {
  try {
    return localStorage.getItem(SEEN_KEY) || "";
  } catch {
    return "";
  }
};
const writeSeen = (v) => {
  try {
    localStorage.setItem(SEEN_KEY, v);
  } catch {}
};

export default function OnlineOrderAlerts() {
  const t = useT();
  const router = useRouter();
  const { latest } = useOnlineOrders();

  useEffect(() => {
    if (!latest?.length) return;
    const seen = readSeen();
    // Orders newer than the last one this device was told about.
    const fresh = seen ? latest.filter((o) => o.createdAt > seen) : [];
    writeSeen(latest[0].createdAt > seen ? latest[0].createdAt : seen);
    // First load on a new device: just remember where we are, no alert storm.
    if (!seen) return;
    if (!fresh.length) return;
    const o = fresh[0];
    const money = `$${Number(o.total).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const title = fresh.length > 1 ? t("{0} new online orders", { 0: fresh.length }) : t("New online order");
    const body = `${o.name} · ${money}`;
    chime();
    toast.success(title, {
      description: body,
      duration: 12_000,
      action: { label: t("Open"), onClick: () => router.push(fresh.length > 1 ? "/dashboard/drafts" : `/dashboard/orders/${o.id}`) },
    });
    if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.visibilityState !== "visible") {
      try {
        const n = new Notification(title, { body, tag: "invento-online-order", icon: "/icons/icon-192.png" });
        n.onclick = () => {
          window.focus();
          router.push(`/dashboard/orders/${o.id}`);
        };
      } catch {}
    }
  }, [latest, router, t]);

  return null;
}

// Button for Settings -> Website: allow notifications on this device.
export function NotificationPermissionButton({ className = "" }) {
  const t = useT();
  if (typeof Notification === "undefined") return null;
  const ask = async () => {
    const r = await Notification.requestPermission();
    if (r === "granted") {
      chime();
      new Notification(t("Alerts are on"), { body: t("You'll be told here when an online order arrives."), icon: "/icons/icon-192.png" });
    } else toast.info(t("Notifications are blocked - allow them in the browser settings for this site."));
  };
  return (
    <button type="button" onClick={ask} className={className}>
      {Notification.permission === "granted" ? t("Notifications are on for this device - test") : t("Allow notifications on this device")}
    </button>
  );
}
