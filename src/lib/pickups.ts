import type { Order } from "./api";
import { STATUSES } from "./orders";

export const PICKUP_STORES = [
  { id: 1, label: "Constitución", className: "text-info border-info/50 bg-info/15" },
  { id: 2, label: "Sarmiento", className: "text-pink border-pink/50 bg-pink/15" },
  { id: 3, label: "Güemes", className: "text-ok border-ok/50 bg-ok/15" },
];

export const storeLabel = (id?: number | null) => PICKUP_STORES.find((store) => store.id === id)?.label ?? "Sin local";

// En retiros "entregado" se llama "Retirado".
export const PICKUP_STATUSES: Record<string, { label: string; className: string }> = {
  pendiente: STATUSES.pendiente,
  entregado: { ...STATUSES.entregado, label: "Retirado" },
  faltan_productos: STATUSES.faltan_productos,
  cancelado: STATUSES.cancelado,
};

export type Pickup = Order & { store_name?: string; products_summary?: string };

// Solo se puede retirar lo que ya está en sistema (los pagados quedan marcados solos).
export const canRetire = (order: { facturado?: boolean | number; payment_status?: string }) =>
  Boolean(order.facturado) || order.payment_status === "cobrado";
