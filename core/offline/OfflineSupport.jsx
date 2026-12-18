"use client";
// Mounted once in the dashboard layout. It turns on the offline service
// worker, keeps the offline copy of products/customers fresh, sends waiting
// draft orders when the connection is back, and shows a small status button
// (offline / N drafts waiting) with a panel to sync or discard them.
import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { useQueryClient } from "@tanstack/react-query";
import { CloudOff, Cloud, RefreshCw, Trash2, X } from "lucide-react";
import { useT } from "@/core/shared/i18n/LangProvider";
import { toast } from "@/core/shared/i18n/toast";
import { Button } from "@/components/ui/button";
import { listQueue, flushQueue, removeDraft, retryDraft, QUEUE_EVENT } from "./queue";
import { refreshSnapshot, snapshotInfo, imagesEnabled, setImagesEnabled } from "./snapshot";

const send = ({ url, body }) => axios.post(url, body);

export default function OfflineSupport() {
  const t = useT();
  const queryClient = useQueryClient();
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState([]);
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState(null);
  const [images, setImages] = useState(true);
  const [busy, setBusy] = useState(false);

  const reloadQueue = useCallback(() => setQueue(listQueue()), []);

  const sync = useCallback(
    async ({ quiet = false } = {}) => {
      if (!listQueue().some((d) => !d.error)) return;
      setBusy(true);
      const r = await flushQueue(send);
      setBusy(false);
      reloadQueue();
      if (r.sent > 0) {
        queryClient.invalidateQueries({ queryKey: ["orders", "draft"] });
        toast.success(r.sent === 1 ? "1 offline draft was sent" : `${r.sent} offline drafts were sent`);
      }
      if (r.failed > 0) toast.error("Some offline drafts could not be sent - open the offline panel to see why");
      else if (!quiet && r.stopped === "login") toast.error("Log in again to send your offline drafts");
    },
    [queryClient, reloadQueue]
  );

  // Service worker (production only, so development isn't served stale files).
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    try { navigator.storage?.persist?.(); } catch {}
    setImages(imagesEnabled());
  }, []);

  // Connection state, offline copy refresh and draft sending.
  useEffect(() => {
    setOnline(navigator.onLine);
    reloadQueue();
    const refresh = async (force) => {
      await refreshSnapshot({ force });
      setInfo(await snapshotInfo());
    };
    const goOnline = () => { setOnline(true); refresh(false); sync({ quiet: true }); };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    window.addEventListener(QUEUE_EVENT, reloadQueue);
    if (navigator.onLine) {
      refresh(false);
      sync({ quiet: true });
      // Visit the offline pages once so the service worker saves them.
      for (const p of ["/dashboard/products", "/dashboard/drafts"]) fetch(p, { headers: { Accept: "text/html" }, credentials: "same-origin" }).catch(() => {});
    } else snapshotInfo().then(setInfo);
    const timer = setInterval(() => {
      if (!navigator.onLine) return;
      refresh(false);
      sync({ quiet: true });
    }, 60 * 1000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener(QUEUE_EVENT, reloadQueue);
    };
  }, [reloadQueue, sync]);

  useEffect(() => {
    if (open) snapshotInfo().then(setInfo);
  }, [open]);

  const waiting = queue.filter((d) => !d.error).length;
  const failed = queue.filter((d) => d.error).length;
  const attention = !online || waiting > 0 || failed > 0;

  return (
    <div className="fixed bottom-20 start-3 z-40 lg:bottom-5 lg:start-auto lg:end-24">
      {open && (
        <div className="mb-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border bg-white p-3 text-sm shadow-xl dark:bg-gray-900">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-semibold">{online ? t("Online") : t("Offline")}</span>
            <button type="button" onClick={() => setOpen(false)} aria-label={t("Close")}><X className="h-4 w-4" /></button>
          </div>
          <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">
            {info
              ? t("Saved on this device: {0} products, {1} customers.", { 0: info.products, 1: info.customers })
              : t("Nothing saved on this device yet. Stay online for a moment.")}
          </p>
          {queue.length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-gray-400">{t("No drafts waiting to be sent.")}</p>
          ) : (
            <ul className="max-h-48 space-y-2 overflow-y-auto">
              {queue.map((d) => (
                <li key={d.clientId} className="rounded-lg border p-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{d.customerName || t("Draft")}</span>
                    <button type="button" onClick={() => removeDraft(d.clientId)} aria-label={t("Discard")} className="text-red-600"><Trash2 className="h-4 w-4" /></button>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {t("{0} items", { 0: d.products?.length || 0 })} · {new Date(d.createdAt).toLocaleString()}
                  </p>
                  {d.error && (
                    <p className="mt-1 text-xs text-red-600">
                      {d.error}{" "}
                      <button type="button" className="underline" onClick={() => { retryDraft(d.clientId); sync(); }}>{t("Try again")}</button>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Button size="sm" className="mt-3 w-full" disabled={!online || busy || waiting === 0} onClick={() => sync()}>
            <RefreshCw className={`me-1 h-4 w-4 ${busy ? "animate-spin" : ""}`} />
            {t("Send now")}
          </Button>
          <label className="mt-3 flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
            <input type="checkbox" checked={images} onChange={(e) => { setImages(e.target.checked); setImagesEnabled(e.target.checked); }} />
            {t("Save product photos for offline")}
          </label>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t("Offline status")}
        className={`ms-auto flex h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-medium shadow-md ${
          !online ? "border-red-300 bg-red-600 text-white" : attention ? "border-amber-300 bg-amber-500 text-white" : "bg-white text-gray-500 dark:bg-gray-900 dark:text-gray-400"
        }`}
      >
        {online ? <Cloud className="h-4 w-4" /> : <CloudOff className="h-4 w-4" />}
        {!online && <span>{t("Offline")}</span>}
        {waiting + failed > 0 && <span>{t("{0} waiting", { 0: waiting + failed })}</span>}
      </button>
    </div>
  );
}
