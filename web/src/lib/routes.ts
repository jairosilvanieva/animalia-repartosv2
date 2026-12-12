export type Stop = {
  id: number;
  order_id: number;
  stop_order: number;
  status: string;
  delivered_at?: string | null;
  customer_name: string;
  phone?: string | null;
  address: string;
  city?: string | null;
  between_streets?: string | null;
  payment_method?: string | null;
  payment_status?: string;
  amount_to_collect: number | string;
  total?: number | string;
  internal_notes?: string | null;
  customer_note?: string | null;
  time_window_start?: string | null;
  time_window_end?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  facturado?: boolean | number;
  requires_system_entry?: boolean | number;
  system_entered_by_name?: string | null;
  system_entered_at?: string | null;
  priority?: boolean | number;
};

export type RouteDetail = {
  id: number;
  name: string;
  status: string;
  route_date: string;
  driver_id?: number | null;
  closed_at?: string | null;
  closed_by_name?: string | null;
  closed_cashier_name?: string | null;
  stops: Stop[];
};

export type RouteSummary = {
  id: number;
  name: string;
  status: string;
  route_date: string;
  driver_id?: number | null;
  closed_at?: string | null;
  stops_count: number;
  delivered_count: number;
  not_delivered_count: number;
  workable_count: number;
};

export const OPEN_STOP = ["pendiente", "en_camino"];

const ORIGIN = "Sarmiento 2790, Mar del Plata, Buenos Aires";

export function directionsUrl(stops: Stop[]) {
  const address = (stop: Stop) => `${stop.address}, Mar del Plata, Buenos Aires`;
  const params = new URLSearchParams({
    api: "1",
    origin: ORIGIN,
    destination: stops.length ? address(stops[stops.length - 1]) : ORIGIN,
    travelmode: "driving",
  });
  const waypoints = stops.slice(0, -1).map(address).join("|");
  if (waypoints) params.set("waypoints", waypoints);
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function wazeUrl(stop: Stop) {
  if (stop.latitude && stop.longitude) return `https://waze.com/ul?ll=${stop.latitude},${stop.longitude}&navigate=yes`;
  const address = stop.address.split(/[,;:()\-—–]/)[0].trim();
  return `https://waze.com/ul?q=${encodeURIComponent(`${address}, ${stop.city || "Mar del Plata"}, Argentina`)}`;
}

// Fecha y hora en horario de Argentina: "12/12 09:22".
export function dateTime(value?: string | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Argentina/Buenos_Aires",
  })
    .format(new Date(value))
    .replace(",", "");
}
