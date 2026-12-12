import { STATUSES } from "./orders";

export type ReportOrder = {
  id: number;
  number: string;
  delivery_date?: string;
  customer_name: string;
  address: string;
  store_name?: string | null;
  store_id?: number | null;
  phone?: string | null;
  items: { product_code?: string | null; product_name: string; quantity: number; unit_price: number }[];
  total: number | string;
  amount_to_collect: number | string;
  payment_method?: string | null;
  payment_status: string;
  status: string;
  route_id?: number | null;
  route_name?: string | null;
  route_status?: string | null;
  driver_name?: string | null;
  departed_at?: string | null;
  delivered_at?: string | null;
  failed_at?: string | null;
  system_entered_at?: string | null;
  system_entered_by_name?: string | null;
  facturado?: boolean | number;
  requires_system_entry?: boolean | number;
  closed_at?: string | null;
  closed_by_name?: string | null;
  closed_cashier_name?: string | null;
};

export type HistoryEvent = {
  id: number;
  event_type: string;
  action: string;
  occurred_at: string;
  actor_name?: string | null;
  cashier_name?: string | null;
  data_before?: Record<string, unknown> | null;
  data_after?: Record<string, unknown> | null;
  note?: string | null;
};

export const PAYMENT_LABELS: Record<string, string> = { cobrado: "Cobrado", a_cobrar: "A cobrar", corroborar_pago: "Corroborar" };

const FIELD_LABELS: Record<string, string> = {
  customer_name: "Cliente",
  address: "Domicilio",
  phone: "Teléfono",
  total: "Total",
  amount_to_collect: "A cobrar",
  payment_method: "Medio de pago",
  payment_status: "Condición de cobro",
  status: "Estado",
  stop_status: "Estado en ruta",
  scheduled_delivery_date: "Fecha de reparto",
  time_window_start: "Desde",
  time_window_end: "Hasta",
  internal_notes: "Observaciones",
  items: "Productos",
  facturado: "Pasado a sistema",
};

// '2026-12-12 09:22' -> '12/12 09:22' (ya viene en hora de Argentina).
export function shortStamp(value?: string | null) {
  const match = /^\d{4}-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/.exec(value || "");
  return match ? `${match[2]}/${match[1]} ${match[3]}` : (value ?? "");
}

function describe(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "vacío";
  if (field === "items") {
    return (value as ReportOrder["items"])
      .map((item) => `${item.quantity} x ${item.product_name}${item.product_code ? ` [${item.product_code}]` : ""} ($${item.unit_price})`)
      .join(", ");
  }
  if (field === "status" || field === "stop_status") return STATUSES[String(value)]?.label ?? String(value);
  if (field === "payment_status") return PAYMENT_LABELS[String(value)] ?? String(value);
  if (field === "facturado") return value ? "sí" : "no";
  if (field === "scheduled_delivery_date") return String(value).slice(0, 10);
  return String(value);
}

// Líneas "campo: antes → después" de una edición.
export function changes(event: HistoryEvent) {
  if (!["editado", "cancelado", "estado_parada"].includes(event.event_type)) return [];
  const before = event.data_before ?? {};
  const after = event.data_after ?? {};
  return Object.keys(after).map((field) => `${FIELD_LABELS[field] ?? field}: ${describe(field, before[field])} → ${describe(field, after[field])}`);
}

export const argentinaDate = (offsetDays: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(Date.now() + offsetDays * 86400000));
