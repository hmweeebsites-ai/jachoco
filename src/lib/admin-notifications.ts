import { useCallback } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { flushNotifications } from "./notify.functions";
import { resolveNotificationSettings, type NotificationData, type NotificationSettings } from "./notify";

export type AdminNotification = {
  id: string;
  kind: string;
  data: NotificationData;
  order_id: string | null;
  product_id: string | null;
  read_at: string | null;
  created_at: string;
  orders: { order_number: string; customer_name: string; total: number; status: string } | null;
  products: { name_en: string; name_ar: string; stock: number } | null;
};

const COLUMNS = "id, kind, data, order_id, product_id, read_at, created_at, orders(order_number, customer_name, total, status), products(name_en, name_ar, stock)";

export async function fetchNotifications(limit: number, unreadOnly: boolean): Promise<AdminNotification[]> {
  let query = supabase.from("notifications").select(COLUMNS);
  if (unreadOnly) query = query.is("read_at", null);
  const { data, error } = await query.order("created_at", { ascending: false }).order("id").limit(limit);
  if (error) throw error;
  return data as unknown as AdminNotification[];
}

export async function fetchUnreadCount(): Promise<number> {
  const { count, error } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  if (error) throw error;
  return count ?? 0;
}

export async function markRead(id: string) {
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null);
  if (error) throw error;
}

export async function markAllRead() {
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (error) throw error;
}

export async function deleteNotification(id: string) {
  const { error } = await supabase.from("notifications").delete().eq("id", id);
  if (error) throw error;
}

export async function clearNotifications() {
  const { error } = await supabase.from("notifications").delete().lte("created_at", new Date().toISOString());
  if (error) throw error;
}

export async function fetchNotificationSettings(): Promise<NotificationSettings> {
  const { data, error } = await supabase.from("notification_settings").select("data").eq("id", 1).maybeSingle();
  if (error) throw error;
  return resolveNotificationSettings(data?.data);
}

export async function saveNotificationSettings(settings: NotificationSettings) {
  const { error } = await supabase.from("notification_settings").update({ data: settings as unknown as NonNullable<Json> }).eq("id", 1);
  if (error) throw error;
}

export type DeliveryRow = { id: string; kind: string; channel: string; audience: string; status: string; attempts: number; last_error: string | null; payload: NotificationData; created_at: string };

export async function fetchDeliveries(): Promise<DeliveryRow[]> {
  const { data, error } = await supabase
    .from("notification_deliveries")
    .select("id, kind, channel, audience, status, attempts, last_error, payload, created_at")
    .order("created_at", { ascending: false })
    .order("id")
    .limit(25);
  if (error) throw error;
  return data as unknown as DeliveryRow[];
}

/** Sends waiting alerts right after the admin changes an order or stock. A failure here is retried by the server later. */
export function useFlushNotifications() {
  const flush = useServerFn(flushNotifications);
  return useCallback(() => {
    void flush().catch(() => undefined);
  }, [flush]);
}
