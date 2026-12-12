import type { Order } from "./api";

export const PAYMENT_METHODS = [
  "Efectivo",
  "Tarjeta 1 pago",
  "Mercado Pago / Transf.",
  "Tarjeta 3 cuotas",
  "MODO - 15%",
  "Cuenta DNI",
  "Bco. Provincia credito",
  "Galicia tarjeta fisica",
  "Galicia + MODO",
  "BBVA tarjeta - 40%",
  "BBVA 10% + 3 cuotas",
  "BBVA + MODO",
  "Pago en local",
];

export const STATUSES: Record<string, { label: string; className: string }> = {
  pendiente: { label: "Pendiente", className: "text-warn border-warn/40 bg-warn/10" },
  en_camino: { label: "En camino", className: "text-info border-info/40 bg-info/10" },
  entregado: { label: "Entregado", className: "text-ok border-ok/40 bg-ok/10" },
  no_entregado: { label: "No entregado", className: "text-yellow-400 border-yellow-400/40 bg-yellow-400/10" },
  faltan_productos: { label: "Faltan productos", className: "text-faltan border-faltan/40 bg-faltan/10" },
  cancelado: { label: "Cancelado", className: "text-brand border-brand/40 bg-brand/10" },
};

const STORE_PREFIX: Record<number, string> = { 1: "MC", 2: "MS", 3: "MG" };

export function orderNumber(order: Order) {
  if (order.origin === "woocommerce" && order.order_number) return `W-${order.order_number}`;
  return `${(order.store_id && STORE_PREFIX[order.store_id]) || "M"}-${order.id}`;
}

export const money = (value: unknown) =>
  `$ ${Number(value || 0).toLocaleString("es-AR", { maximumFractionDigits: 0 })}`;

export const orderTotal = (order: Order) => Number(order.total || order.amount_to_collect || 0);

export const shortDate = (value?: string) => {
  const parts = value?.slice(0, 10).split("-");
  return parts?.length === 3 ? `${parts[2]}/${parts[1]}` : "—";
};

export const shortTime = (value?: string | null) => (value ? value.slice(0, 5) : "");

// "14:00 a 16:00", "desde 14:00", "hasta 16:00" o vacío.
export function timeText(from?: string | null, to?: string | null) {
  const start = shortTime(from);
  const end = shortTime(to);
  if (start && end) return `${start} a ${end}`;
  return start ? `desde ${start}` : end ? `hasta ${end}` : "";
}

export function timeRange(order: Order) {
  const start = shortTime(order.time_window_start);
  const end = shortTime(order.time_window_end);
  if (start && end) return `${start}–${end}`;
  if (start) return `≥${start}`;
  return end ? `≤${end}` : "—";
}

// Saca aclaraciones ("piso 2", "dejar al portero") que confunden al mapa.
const STOP_WORDS =
  /\s+(piso|pisos|depto|dpto|depart|casa|ph|timbre|portero|portera|deja|dejar|tocar|llamar|avisar|mencionar|edificio|frente|fondo|block|galpon|subsuelo|planta|altos|arriba|cuello|baulera|cochera|cocheras|unidad|oficina)\b.*$/i;

export function mapsUrl(order: Order) {
  const address = String(order.address || "").split(/[,;:()\-—–]/)[0].trim().replace(STOP_WORDS, "").trim();
  const search = `${address}, ${order.city || "Mar del Plata"}, Argentina`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(search)}`;
}

// api.whatsapp.com y no wa.me: wa.me rompe los emojis del mensaje.
export function whatsappUrl(phone: string | null | undefined, stopOrder?: number | null) {
  const digits = String(phone || "").replace(/\D/g, "");
  const number = digits.startsWith("54") ? digits : `54${digits.startsWith("0") ? digits.slice(1) : digits}`;
  const message = [
    "Hola, ¿cómo estás? \u{1F43E}",
    "",
    "\u{1F69A} Tu pedido ya salió del local y está en camino",
    ...(stopOrder ? [`\u{1F4CD} Sos la ${stopOrder}ª entrega del recorrido.`] : []),
    "",
    "\u{1F449} \u{1F4F1} *Este canal se utiliza únicamente para notificaciones automáticas*.",
    "Si necesitás comunicarte con nosotros, podés escribirnos al siguiente WhatsApp:",
    "",
    "https://wa.me/5492235503897",
    "",
    "¡Gracias por elegir Animalia! \u{2764}\u{FE0F}",
  ].join("\n");
  return `https://api.whatsapp.com/send?phone=${number}&text=${encodeURIComponent(message)}`;
}

// Misma fecha por defecto que la app actual (hora UTC): después de las 21 ya muestra
// el día siguiente, que es la regla del local. No cambiar sin definir ese corte.
export const defaultDeliveryDate = () => new Date().toISOString().slice(0, 10);
