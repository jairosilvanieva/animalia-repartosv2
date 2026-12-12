import { clearSession, getToken } from "./auth";

export type OrderItem = {
  id?: number;
  product_id?: number | null;
  product_code?: string | null;
  product_name: string;
  quantity?: number | string;
  unit_price?: number | string;
  total?: number | string;
};

export type Order = {
  id: number;
  origin?: "manual" | "woocommerce";
  order_number?: string | null;
  facturado?: boolean | number;
  scheduled_delivery_date?: string;
  current_route_id?: number | null;
  current_route_status?: "borrador" | "activa" | null;
  current_route_stop_order?: number | null;
  customer_name: string;
  phone?: string | null;
  dni?: string | null;
  address: string;
  between_streets?: string | null;
  city?: string | null;
  customer_note?: string | null;
  internal_notes?: string | null;
  payment_method?: string | null;
  payment_status?: string;
  amount_to_collect: number | string;
  total?: number | string;
  status: string;
  time_condition?: string | null;
  time_window_start?: string | null;
  time_window_end?: string | null;
  priority: boolean | number;
  store_id?: number | null;
  items_count?: number;
  products_summary?: string | null;
  items?: OrderItem[];
};

export type Route = { id: number; name: string; status: string };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = getToken();
  const response = await fetch(`/api${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });

  if (!response.ok) {
    // Token vencido: se cierra la sesión y la app vuelve al login.
    if (response.status === 401 && token) clearSession();
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(data?.error ?? `Error ${response.status}`, response.status);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export const query = (filters: Record<string, string>) => {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => value && params.set(key, value));
  return params.toString();
};

export async function downloadFile(path: string, filename: string) {
  const response = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${getToken()}` }, cache: "no-store" });
  if (!response.ok) throw new ApiError("No se pudo exportar.", response.status);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
