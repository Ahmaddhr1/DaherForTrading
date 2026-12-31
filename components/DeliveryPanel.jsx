"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { Truck, Loader2, Save } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/core/shared/i18n/toast";
import { useT } from "@/core/shared/i18n/LangProvider";
import { useHasPermission } from "@/core/platform/useHasPermission";
import { DELIVERY_STATUSES, DELIVERY_SLOTS, deliveryInfo } from "@/core/orders/delivery";

const dayValue = (d) => (d ? String(d).slice(0, 10) : "");

// Optional delivery on an order: status (separate from payment), the
// delivery person, and the scheduled day / time window / address.
// Editable with canManageDeliveries; read-only otherwise.
export default function DeliveryPanel({ order }) {
  const t = useT();
  const queryClient = useQueryClient();
  const { hasPermission: canManage } = useHasPermission("canManageDeliveries");
  const [status, setStatus] = useState(order.deliveryStatus || "");
  const [person, setPerson] = useState(order.deliveryPerson || "");
  const [date, setDate] = useState(dayValue(order.deliveryDate));
  const [slot, setSlot] = useState(order.deliverySlot || "");
  const [address, setAddress] = useState(order.deliveryAddress || order.contactAddress || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStatus(order.deliveryStatus || "");
    setPerson(order.deliveryPerson || "");
    setDate(dayValue(order.deliveryDate));
    setSlot(order.deliverySlot || "");
    setAddress(order.deliveryAddress || order.contactAddress || "");
  }, [order.deliveryStatus, order.deliveryPerson, order.deliveryDate, order.deliverySlot, order.deliveryAddress, order.contactAddress]);

  const { data: people } = useQuery({
    queryKey: ["delivery-people"],
    queryFn: async () => (await axios.get("/api/orders/delivery-people")).data.people || [],
    enabled: canManage,
    staleTime: 60_000,
  });

  // A draft can be scheduled while it's being confirmed; it goes out once finalized.
  const isDraft = order.status === "draft";
  const info = deliveryInfo(order.deliveryStatus);
  const dirty =
    status !== (order.deliveryStatus || "") ||
    person.trim() !== (order.deliveryPerson || "") ||
    date !== dayValue(order.deliveryDate) ||
    slot.trim() !== (order.deliverySlot || "") ||
    address.trim() !== (order.deliveryAddress || order.contactAddress || "");

  const save = async () => {
    setSaving(true);
    try {
      await axios.patch(`/api/orders/${order._id}/delivery`, {
        deliveryStatus: status,
        deliveryPerson: person,
        deliveryDate: date,
        deliverySlot: slot,
        deliveryAddress: address,
      });
      toast.success("Delivery updated");
      queryClient.invalidateQueries();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update delivery");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="shadow-sm border-gray-200 dark:border-gray-800">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between gap-2 text-lg">
          <span className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-primary" />
            {t("Delivery")}
          </span>
          {info ? <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${info.style}`}>{t(info.label)}</span> : <span className="text-xs font-normal text-gray-500">{t("No delivery")}</span>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {canManage ? (
          <>
            <div className="space-y-1">
              <Label htmlFor="delivery-status" className="text-xs">{t("Delivery status")}</Label>
              <select
                id="delivery-status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm dark:bg-gray-900"
              >
                <option value="">{t("No delivery")}</option>
                {DELIVERY_STATUSES.filter((s) => !isDraft || s.value === "preparing").map((s) => (
                  <option key={s.value} value={s.value}>{t(s.label)}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="delivery-person" className="text-xs">{t("Delivery person")}</Label>
              <Input id="delivery-person" list="delivery-people" value={person} maxLength={60} onChange={(e) => setPerson(e.target.value)} placeholder={t("Driver's name")} />
              <datalist id="delivery-people">
                {(people || []).map((p) => <option key={p} value={p} />)}
              </datalist>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-2">
              <div className="space-y-1">
                <Label htmlFor="delivery-date" className="text-xs">{t("Delivery date")}</Label>
                <Input id="delivery-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="delivery-slot" className="text-xs">{t("Time")}</Label>
                <Input id="delivery-slot" list="delivery-slots" value={slot} maxLength={40} onChange={(e) => setSlot(e.target.value)} placeholder={t("Any time")} />
                <datalist id="delivery-slots">
                  {DELIVERY_SLOTS.map((s) => <option key={s} value={t(s)} />)}
                </datalist>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="delivery-address" className="text-xs">{t("Delivery address")}</Label>
              <textarea id="delivery-address" rows={2} value={address} maxLength={300} onChange={(e) => setAddress(e.target.value)} placeholder={t("Street, building, floor - and any notes for the driver")} className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm dark:bg-input/30" />
            </div>
            {isDraft && <p className="text-xs text-gray-500 dark:text-gray-400">{t("You can plan the delivery now - it can go out once the order is finalized.")}</p>}
            <Button onClick={save} disabled={!dirty || saving} className="w-full flex items-center gap-2" data-keep-label>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {t("Save delivery")}
            </Button>
          </>
        ) : (
          <div className="space-y-1 text-sm">
            <p className="flex justify-between gap-2"><span className="text-gray-500">{t("Delivery person")}</span><span className="font-medium">{order.deliveryPerson || "—"}</span></p>
            {order.deliveryDate && (
              <p className="flex justify-between gap-2"><span className="text-gray-500">{t("Delivery date")}</span><span className="font-medium">{new Date(order.deliveryDate).toLocaleDateString()} {order.deliverySlot ? `· ${order.deliverySlot}` : ""}</span></p>
            )}
            {order.deliveryAddress && <p className="text-gray-700 dark:text-gray-300 whitespace-pre-line">{order.deliveryAddress}</p>}
          </div>
        )}
        {order.deliveredAt && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {t("Delivered on")} {new Date(order.deliveredAt).toLocaleString()}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
