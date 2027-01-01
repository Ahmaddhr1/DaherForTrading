"use client";
// Delivery schedule: scheduled deliveries by day (overdue first), with the
// time window, address, driver and status - for furniture, appliances or any
// order delivered on an agreed day.
import PageShell from "@/components/PageShell";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { CalendarDays, MapPin, Truck, Phone, AlertTriangle } from "lucide-react";
import { useT } from "@/core/shared/i18n/LangProvider";
import { dateLocale } from "@/core/shared/i18n";
import { Card, CardContent } from "@/components/ui/card";
import { ListSkeleton } from "@/components/ui/skeleton-patterns";
import { deliveryInfo } from "@/core/orders/delivery";

const dayKey = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
const startOfToday = () => new Date(new Date().toDateString());

export default function DeliveriesPage() {
  const t = useT();
  const [preset, setPreset] = useState("7");
  const [customFrom, setCustomFrom] = useState(dayKey(new Date()));
  const [customTo, setCustomTo] = useState(dayKey(new Date(Date.now() + 14 * 864e5)));
  const from = useMemo(() => (preset === "custom" && customFrom ? new Date(`${customFrom}T00:00:00`) : startOfToday()), [preset, customFrom]);
  const to = useMemo(() => {
    if (preset === "custom") return customTo ? new Date(`${customTo}T00:00:00`) : new Date(from.getTime() + 14 * 864e5);
    const days = preset === "today" ? 0 : Number(preset) - 1;
    return new Date(from.getTime() + days * 864e5);
  }, [preset, customTo, from]);
  const { data, isLoading } = useQuery({
    queryKey: ["deliveries", dayKey(from), dayKey(to)],
    queryFn: async () => (await axios.get("/api/orders/deliveries", { params: { from: dayKey(from), to: dayKey(to) } })).data,
  });
  const PRESETS = [
    ["today", "Today"],
    ["7", "Next 7 days"],
    ["30", "Next 30 days"],
    ["custom", "Custom"],
  ];

  const today = dayKey(new Date());
  const groups = useMemo(() => {
    const map = new Map();
    for (const o of data?.orders || []) {
      const k = dayKey(o.deliveryDate);
      const overdue = k < dayKey(from);
      const key = overdue ? "overdue" : k;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(o);
    }
    return [...map.entries()].sort(([a], [b]) => (a === "overdue" ? -1 : b === "overdue" ? 1 : a.localeCompare(b)));
  }, [data, from]);

  const dayTitle = (k) => {
    if (k === "overdue") return t("Overdue - not delivered yet");
    const d = new Date(`${k}T00:00:00`);
    const label = d.toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long" });
    if (k === today) return `${t("Today")} · ${label}`;
    if (k === dayKey(new Date(Date.now() + 864e5))) return `${t("Tomorrow")} · ${label}`;
    return label;
  };

  return (
    <PageShell>
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl sm:text-2xl font-bold">
            <CalendarDays className="h-6 w-6" /> {t("Deliveries")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">{t("Scheduled deliveries by day. Set the day, time and address on the order's Delivery card.")}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap rounded-lg border p-0.5 text-sm">
          {PRESETS.map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => setPreset(v)}
              className={`px-3 py-1 rounded-md transition-colors ${preset === v ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >
              {t(l)}
            </button>
          ))}
        </div>
        {preset === "custom" && (
          <div className="flex items-center gap-2 text-sm">
            <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="rounded-md border px-2 py-1 bg-background" />
            <span>–</span>
            <input type="date" value={customTo} min={customFrom} onChange={(e) => setCustomTo(e.target.value)} className="rounded-md border px-2 py-1 bg-background" />
          </div>
        )}
      </div>

      {isLoading ? (
        <ListSkeleton rows={4} />
      ) : !groups.length ? (
        <Card>
          <CardContent className="py-12 text-center text-gray-500">
            <Truck className="mx-auto mb-3 h-10 w-10 text-gray-300" />
            {t("No deliveries scheduled in this period.")}
          </CardContent>
        </Card>
      ) : (
        groups.map(([k, orders]) => (
          <section key={k} className="space-y-2">
            <h2 className={`flex items-center gap-2 text-sm font-semibold ${k === "overdue" ? "text-red-600" : k === today ? "text-primary" : ""}`}>
              {k === "overdue" && <AlertTriangle className="h-4 w-4" />}
              {dayTitle(k)} <span className="font-normal text-gray-500">({orders.length})</span>
            </h2>
            {orders.map((o) => {
              const info = deliveryInfo(o.deliveryStatus);
              const items = (o.products || []).map((p) => `${p.quantity}× ${p.name}`).join(", ");
              return (
                <Link key={o._id} href={`/dashboard/invoices/${o._id}`} className="block">
                  <Card className="transition-shadow hover:shadow-md">
                    <CardContent className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-semibold">
                          {o.customer?.fullName || o.customerNameText || t("Customer")}
                          <span className="ms-2 text-xs font-normal text-gray-500">#{String(o._id).slice(-6).toUpperCase()}</span>
                        </p>
                        <p className="truncate text-sm text-gray-600 dark:text-gray-400">{items}</p>
                        {o.deliveryAddress && (
                          <p className="flex items-start gap-1.5 text-sm">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-400" />
                            <span className="whitespace-pre-line">{o.deliveryAddress}</span>
                          </p>
                        )}
                        {o.customer?.phoneNumber && (
                          <p className="flex items-center gap-1.5 text-xs text-gray-500 ltr-text">
                            <Phone className="h-3 w-3" /> {o.customer.phoneNumber}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1 text-sm">
                        {o.deliverySlot && <span className="font-medium">{o.deliverySlot}</span>}
                        {o.deliveryPerson && (
                          <span className="flex items-center gap-1 text-xs text-gray-500">
                            <Truck className="h-3 w-3" /> {o.deliveryPerson}
                          </span>
                        )}
                        {info && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${info.style}`}>{t(info.label)}</span>}
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </section>
        ))
      )}
    </div>
    </PageShell>
  );
}
