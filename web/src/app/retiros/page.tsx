"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Printer, RefreshCw, Search, Undo2 } from "lucide-react";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Tabs, TabsList, TabsTab } from "@ui-sdk/react/tabs";
import { ProductSummary } from "@/components/orders/product-summary";
import { PickupDrawer } from "@/components/pickups/pickup-drawer";
import { api, ApiError, query, type Order } from "@/lib/api";
import { money, orderNumber, orderTotal, shortDate } from "@/lib/orders";
import { canRetire, PICKUP_STATUSES, PICKUP_STORES, storeLabel, type Pickup } from "@/lib/pickups";
import { cn } from "@/lib/utils";

const FILTERS = [
  { value: "todos", label: "Todos" },
  { value: "pendiente_reparto", label: "Pendientes" },
  { value: "entregado", label: "Retirados" },
];

// Mismo orden que la tabla de Repartos.
const COLUMNS = ["Fecha", "Cliente", "Local", "", "Tel", "Productos", "Pago", "Valor", "A cobrar", "Estado", "Sistema", "Retiro", "Origen"];

export default function PickupsPage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [status, setStatus] = useState("todos");
  const [storeId, setStoreId] = useState("");
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [orders, setOrders] = useState<Pickup[] | null>(null);
  const [editing, setEditing] = useState<Order | null>(null);
  const [message, setMessage] = useState("");
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const current = ++sequence.current;
    try {
      const list = await api<Pickup[]>(`/orders?${query({ tipo: "retiro", month, status, search, store_id: storeId })}`);
      if (current === sequence.current) setOrders(list);
    } catch (problem) {
      if (current === sequence.current) setMessage(problem instanceof ApiError ? problem.message : "Sin conexión con el servidor.");
    }
  }, [month, status, search, storeId]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 10000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  async function change(path: string, method: string, body?: unknown) {
    setMessage("");
    try {
      await api(path, { method, body });
    } catch (problem) {
      setMessage(problem instanceof ApiError ? problem.message : "No se pudo actualizar.");
    }
    load();
  }

  const toggleSystem = (order: Pickup) => change(`/orders/${order.id}/system-entry`, order.facturado ? "DELETE" : "POST");

  function retire(order: Pickup) {
    if (!canRetire(order)) return setMessage(`Primero pasá a sistema el pedido de ${order.customer_name} (casilla "Sistema").`);
    change(`/orders/${order.id}`, "PATCH", { status: "entregado" });
  }

  async function open(order: Pickup) {
    try {
      setEditing(await api<Order>(`/orders/${order.id}`));
    } catch (problem) {
      setMessage(problem instanceof ApiError ? problem.message : "No se pudo abrir el pedido.");
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Retiros en local</h1>
        <span className="rounded-full border border-line bg-panel-2 px-2.5 py-0.5 text-xs font-semibold text-muted">{orders?.length ?? "…"}</span>
        <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-muted uppercase">
          <span className="size-1.5 animate-pulse rounded-full bg-ok" /> en vivo
        </span>
        <button type="button" className="btn btn-ghost ml-auto p-2" onClick={load} aria-label="Actualizar ahora">
          <RefreshCw size={15} />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel p-2.5">
        <input type="month" className="field-input w-auto" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Mes" />
        <label className="relative min-w-60 flex-1">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input
            className="field-input pl-9"
            placeholder="Buscar cliente o teléfono… (Enter)"
            value={searchText}
            onChange={(e) => {
              setSearchText(e.target.value);
              if (!e.target.value) setSearch("");
            }}
            onKeyDown={(e) => e.key === "Enter" && setSearch(searchText)}
          />
        </label>
        <select className="field-input w-auto" value={storeId} onChange={(e) => setStoreId(e.target.value)} aria-label="Local">
          <option value="">Todos los locales</option>
          {PICKUP_STORES.map((store) => <option key={store.id} value={store.id}>{store.label}</option>)}
        </select>
        <Tabs value={status} onValueChange={(value) => setStatus(String(value))}>
          <TabsList aria-label="Filtrar por estado">
            {FILTERS.map((filter) => <TabsTab key={filter.value} value={filter.value}>{filter.label}</TabsTab>)}
          </TabsList>
        </Tabs>
      </div>

      {message && (
        <div className="rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-sm" role="status">{message}</div>
      )}

      <div className="overflow-x-auto rounded-xl border border-line bg-panel">
        <table className="w-full min-w-[1100px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-line bg-panel-2 text-left text-[11px] tracking-wider text-muted uppercase">
              {COLUMNS.map((column, index) => (
                <th key={index} className={cn("px-2.5 py-2.5 font-semibold whitespace-nowrap", (column === "Valor" || column === "A cobrar") && "text-right", column === "Productos" && "w-full")}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {orders?.map((order) => {
              const badge = PICKUP_STATUSES[order.status] ?? PICKUP_STATUSES.pendiente;
              const paid = order.payment_status === "cobrado";
              const done = order.status === "entregado";
              return (
                <tr
                  key={order.id}
                  onClick={() => open(order)}
                  className={cn(
                    "cursor-pointer border-b border-l-[3px] border-line border-l-transparent last:border-b-0 hover:bg-panel-2",
                    order.status === "faltan_productos" && "border-l-faltan",
                    done && "border-l-ok",
                  )}
                >
                  <td className="px-2.5 py-2.5 tabular-nums">{shortDate(order.scheduled_delivery_date)}</td>
                  <td className="px-2.5 whitespace-nowrap">
                    <button type="button" className="cursor-pointer text-left font-semibold">{order.customer_name}</button>
                    <div className="text-[11px] text-muted">{orderNumber(order)}{order.dni ? ` · DNI ${order.dni}` : ""}</div>
                  </td>
                  <td className="px-2.5 whitespace-nowrap">{storeLabel(order.store_id)}</td>
                  <td className="px-1 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <a className="btn btn-ghost p-1.5" href={`/imprimir/pedido/${order.id}`} target="_blank" rel="noopener" title="Imprimir recibo"><Printer size={14} /></a>
                  </td>
                  <td className="px-2.5 text-xs tabular-nums">{order.phone || "—"}</td>
                  <td className="w-full max-w-0 px-2.5"><ProductSummary summary={order.products_summary} /></td>
                  <td className="px-2.5 text-xs">{order.payment_method || "—"}</td>
                  <td className="px-2.5 text-right whitespace-nowrap tabular-nums">{money(orderTotal(order))}</td>
                  <td className={cn("px-2.5 text-right font-semibold whitespace-nowrap tabular-nums", paid ? "text-ok" : "text-warn")}>
                    {paid ? <Check size={15} className="ml-auto" aria-label="Cobrado" /> : money(order.amount_to_collect)}
                  </td>
                  <td className="px-2.5">
                    <span className={cn("inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", badge.className)}>{badge.label}</span>
                  </td>
                  <td className="px-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                    <Checkbox checked={Boolean(order.facturado)} onCheckedChange={() => toggleSystem(order)} aria-label="Pasado a sistema">
                      <CheckboxIndicator><Check size={13} aria-hidden="true" /></CheckboxIndicator>
                    </Checkbox>
                  </td>
                  <td className="px-2.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    {done ? (
                      <button type="button" className="btn btn-ghost py-1 text-xs" onClick={() => change(`/orders/${order.id}`, "PATCH", { status: "pendiente" })}>
                        <Undo2 size={13} /> Deshacer
                      </button>
                    ) : order.status !== "cancelado" && (
                      <button type="button" className={cn("btn py-1 text-xs", !canRetire(order) && "btn-ghost opacity-50")} aria-disabled={!canRetire(order)} onClick={() => retire(order)}>
                        <Check size={13} /> Retirado
                      </button>
                    )}
                  </td>
                  <td className="px-2.5 text-xs text-muted">{order.origin === "woocommerce" ? "Web" : "Manual"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {orders?.length === 0 && <p className="p-8 text-center text-muted">Sin retiros para los filtros seleccionados.</p>}
      </div>

      {editing && (
        <PickupDrawer
          key={editing.id}
          order={editing}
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
