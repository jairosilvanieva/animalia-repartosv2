import { STATUSES } from "./orders";

export const PICKUP_STORES = [
  { id: 1, label: "Constitución", className: "text-sky-400 border-sky-400/30 bg-sky-400/10" },
  { id: 2, label: "Sarmiento", className: "text-brand border-brand/30 bg-brand/10" },
  { id: 3, label: "Güemes", className: "text-ok border-ok/30 bg-ok/10" },
];

// En retiros "entregado" se llama "Retirado".
export const PICKUP_STATUSES: Record<string, { label: string; className: string }> = {
  pendiente: STATUSES.pendiente,
  entregado: { ...STATUSES.entregado, label: "Retirado" },
  faltan_productos: STATUSES.faltan_productos,
  cancelado: STATUSES.cancelado,
};
