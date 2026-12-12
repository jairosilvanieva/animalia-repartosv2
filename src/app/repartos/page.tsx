"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, MapPin, Printer, RefreshCw, Search, Star } from "lucide-react";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Tabs, TabsList, TabsTab } from "@ui-sdk/react/tabs";
import { OrderDrawer } from "@/components/orders/order-drawer";
import { ProductSummary } from "@/components/orders/product-summary";
import { api, ApiError, query, type Order, type Route } from "@/lib/api";
import { defaultDeliveryDate, mapsUrl, money, orderNumber, orderTotal, shortDate, STATUSES, timeRange } from "@/lib/orders";
import { cn } from "@/lib/utils";

const FILTERS = [
  { value: "todos", label: "Todos" },
  { value: "pendiente_reparto", label: "Pendiente de reparto" },
  { value: "en_camino", label: "En camino" },
  { value: "finalizados", label: "Finalizados" },
];

const COLUMNS = ["Fecha", "Cliente", "Domicilio", "", "Tel", "Productos", "Hora", "Pago", "Valor", "A cobrar", "Estado", "Sistema", "Origen"];

export default function RepartosPage() {
  const [date, setDate] = useState(defaultDeliveryDate);
  const [status, setStatus] = useState("todos");
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [openRoutes, setOpenRoutes] = useState<Route[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [targetRoute, setTargetRoute] = useState("");
  const [editing, setEditing] = useState<Order | null>(null);
  const [message, setMessage] = useState("");
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const current = ++sequence.current;
    try {
      const [list, drafts, active] = await Promise.all([
        api<Order[]>(`/orders?${query({ date, status, search })}`),
        api<Route[]>("/routes?status=borrador"),
        api<Route[]>("/routes?status=activa"),
      ]);
      if (current !== sequence.current) return;
      setOrders(list);
      setOpenRoutes([...drafts, ...active]);
      const visible = new Set(list.map((order) => order.id));
      setSelected((previous) => new Set([...previous].filter((id) => visible.has(id))));
    } catch (problem) {
      if (current === sequence.current) setMessage(problem instanceof ApiError ? problem.message : "Sin conexión con el servidor.");
    }
  }, [date, status, search]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 10000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  const toggle = (id: number) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  async function sendToRoute() {
    setMessage("");
    const order_ids = [...selected];
    try {
      const route = targetRoute
        ? await api<Route>(`/routes/${targetRoute}/stops`, { method: "POST", body: { order_ids } })
        : await api<Route>("/routes", { method: "POST", body: { route_date: date, name: `Reparto ${date}`, order_ids } });
      setSelected(new Set());
      setTargetRoute("");
      setMessage(`Listo: ${order_ids.length} pedido(s) en la ruta #${targetRoute || route.id}. La ruta se maneja por ahora en la app actual.`);
      load();
    } catch (problem) {
      setMessage(problem instanceof ApiError ? problem.message : "No se pudo armar la ruta.");
    }
  }

  async function toggleSystem(order: Order) {
    const value = !order.facturado;
    const apply = (facturado: boolean) =>
      setOrders((list) => list?.map((other) => (other.id === order.id ? { ...other, facturado } : other)) ?? null);
    apply(value);
    try {
      await api(`/orders/${order.id}/system-entry`, { method: value ? "POST" : "DELETE" });
    } catch (problem) {
      apply(!value);
      setMessage(problem instanceof ApiError ? problem.message : 'No se pudo actualizar "pasado a sistema".');
    }
  }

  async function open(order: Order) {
    try {
      setEditing(await api<Order>(`/orders/${order.id}`));
    } catch (problem) {
      setMessage(problem instanceof ApiError ? problem.message : "No se pudo abrir el pedido.");
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Pedidos</h1>
        <span className="rounded-full border border-line bg-panel-2 px-2.5 py-0.5 text-xs font-semibold text-muted">{orders?.length ?? "…"}</span>
        <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-muted uppercase">
          <span className="size-1.5 animate-pulse rounded-full bg-ok" /> en vivo
        </span>
        <button type="button" className="btn btn-ghost ml-auto p-2" onClick={load} aria-label="Actualizar ahora">
          <RefreshCw size={15} />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel p-2.5">
        <input type="date" className="field-input w-auto" value={date} onChange={(e) => setDate(e.target.value)} />
        <label className="relative min-w-60 flex-1">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input
            className="field-input pl-9"
            placeholder="Buscar cliente, teléfono o domicilio… (Enter)"
            value={searchText}
            onChange={(e) => {
              setSearchText(e.target.value);
              if (!e.target.value) setSearch("");
            }}
            onKeyDown={(e) => e.key === "Enter" && setSearch(searchText)}
          />
        </label>
        <Tabs value={status} onValueChange={(value) => setStatus(String(value))}>
          <TabsList aria-label="Filtrar por estado">
            {FILTERS.map((filter) => <TabsTab key={filter.value} value={filter.value}>{filter.label}</TabsTab>)}
          </TabsList>
        </Tabs>
      </div>

      {(selected.size > 0 || message) && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand/30 bg-brand/10 px-4 py-3">
          <div className="flex-1">
            {selected.size > 0 && <p className="font-bold">{selected.size} seleccionado(s)</p>}
            {message && <p className="text-sm text-ink-2" role="status">{message}</p>}
          </div>
          {selected.size > 0 && (
            <>
              {openRoutes.length > 0 && (
                <select className="field-input w-auto min-w-56" value={targetRoute} onChange={(e) => setTargetRoute(e.target.value)}>
                  <option value="">Ruta nueva</option>
                  {openRoutes.map((route) => (
                    <option key={route.id} value={route.id}>
                      #{route.id} · {route.name} · {route.status === "activa" ? "En camioneta" : "Preparada"}
                    </option>
                  ))}
                </select>
              )}
              <button type="button" className="btn" onClick={sendToRoute}>{targetRoute ? "Agregar a la ruta" : "Armar ruta"}</button>
            </>
          )}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-line bg-panel">
        <table className="w-full min-w-[1100px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-line bg-panel-2 text-left text-[11px] tracking-wider text-muted uppercase">
              <th className="w-10 px-3 py-2.5"><span className="sr-only">Elegir</span></th>
              {COLUMNS.map((column, index) => (
                <th key={index} className={cn("px-2.5 py-2.5 font-semibold whitespace-nowrap", (column === "Valor" || column === "A cobrar") && "text-right", column === "Productos" && "w-full")}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {orders?.map((order) => {
              const inRoute = Boolean(order.current_route_id);
              const badge = STATUSES[order.status];
              const paid = order.payment_status === "cobrado";
              return (
                <tr
                  key={order.id}
                  onClick={() => open(order)}
                  className={cn(
                    "cursor-pointer border-b border-l-[3px] border-line border-l-transparent last:border-b-0 hover:bg-panel-2",
                    selected.has(order.id) && "bg-brand/5",
                    Boolean(order.priority) && "border-l-warn",
                    order.current_route_status === "borrador" && "border-l-warn bg-warn/5",
                    order.current_route_status === "activa" && "border-l-info bg-info/5",
                  )}
                >
                  <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      className="size-4 accent-brand"
                      aria-label={`Elegir pedido ${orderNumber(order)}`}
                      checked={selected.has(order.id)}
                      disabled={inRoute}
                      title={inRoute ? `Ya está en la ruta #${order.current_route_id}` : ""}
                      onChange={() => toggle(order.id)}
                    />
                  </td>
                  <td className="px-2.5 tabular-nums">{shortDate(order.scheduled_delivery_date)}</td>
                  <td className="px-2.5 whitespace-nowrap">
                    <button type="button" className="cursor-pointer text-left font-semibold">
                      {Boolean(order.priority) && <Star size={12} className="mr-1 inline fill-warn text-warn" />}
                      {order.customer_name}
                    </button>
                    <div className="text-[11px] text-muted">{orderNumber(order)}{order.dni ? ` · DNI ${order.dni}` : ""}</div>
                  </td>
                  <td className="min-w-40 px-2.5">
                    {order.address}
                    {order.between_streets && <div className="text-[11px] text-muted">e/ {order.between_streets}</div>}
                  </td>
                  <td className="px-1 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <a className="btn btn-ghost p-1.5" href={mapsUrl(order)} target="_blank" rel="noopener" title="Abrir en Google Maps"><MapPin size={14} /></a>{" "}
                    <a className="btn btn-ghost p-1.5" href={`http://localhost:4200/imprimir/pedido/${order.id}`} target="_blank" rel="noopener" title="Imprimir recibo"><Printer size={14} /></a>
                  </td>
                  <td className="px-2.5 text-xs tabular-nums">{order.phone || "—"}</td>
                  <td className="w-full max-w-0 px-2.5"><ProductSummary summary={order.products_summary} /></td>
                  <td className="px-2.5 text-xs whitespace-nowrap tabular-nums">{timeRange(order)}</td>
                  <td className="px-2.5 text-xs">{order.payment_method || "—"}</td>
                  <td className="px-2.5 text-right whitespace-nowrap tabular-nums">{money(orderTotal(order))}</td>
                  <td className={cn("px-2.5 text-right font-semibold whitespace-nowrap tabular-nums", paid ? "text-ok" : "text-warn")}>
                    {paid ? <Check size={15} className="ml-auto" aria-label="Cobrado" /> : money(order.amount_to_collect)}
                  </td>
                  <td className="px-2.5">
                    <span className={cn("inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", badge?.className)}>
                      {badge?.label ?? order.status}
                    </span>
                  </td>
                  <td className="px-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                    <Checkbox checked={Boolean(order.facturado)} onCheckedChange={() => toggleSystem(order)} aria-label="Pasado a sistema">
                      <CheckboxIndicator><Check size={13} aria-hidden="true" /></CheckboxIndicator>
                    </Checkbox>
                  </td>
                  <td className="px-2.5 text-xs text-muted">{order.origin === "woocommerce" ? "Web" : "Manual"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {orders?.length === 0 && <p className="p-8 text-center text-muted">Sin pedidos para los filtros seleccionados.</p>}
      </div>

      {editing && (
        <OrderDrawer
          key={editing.id}
          order={editing}
          fallbackDate={date}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </div>
  );
}
