"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Plus, Printer, RefreshCw, Undo2 } from "lucide-react";
import { PickupDrawer } from "@/components/pickups/pickup-drawer";
import { api, ApiError, query, type Order } from "@/lib/api";
import { money, orderNumber, shortDate } from "@/lib/orders";
import { PICKUP_STATUSES, PICKUP_STORES } from "@/lib/pickups";
import { cn } from "@/lib/utils";

type Pickup = Order & { store_name?: string; products_summary?: string; items_count?: number };

export default function PickupsPage() {
  const [filters, setFilters] = useState(() => ({
    month: new Date().toISOString().slice(0, 7),
    search: "",
    store_id: null as number | null,
    status: "", // "" = pendientes
  }));
  const [searchText, setSearchText] = useState("");
  const [orders, setOrders] = useState<Pickup[] | null>(null);
  const [editing, setEditing] = useState<{ order: Order | null } | null>(null);
  const [message, setMessage] = useState("");
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const current = ++sequence.current;
    try {
      const list = await api<Pickup[]>(`/orders?${query({ tipo: "retiro", ...filters, store_id: filters.store_id ? String(filters.store_id) : "" })}`);
      if (current !== sequence.current) return;
      setOrders(list);
      setMessage("");
    } catch (problem) {
      if (current === sequence.current) setMessage(problem instanceof ApiError ? problem.message : "Sin conexión con el servidor.");
    }
  }, [filters]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 30000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  const set = <K extends keyof typeof filters>(key: K, value: (typeof filters)[K]) => setFilters((current) => ({ ...current, [key]: value }));

  async function setStatus(order: Pickup, status: string) {
    try {
      await api(`/orders/${order.id}`, { method: "PATCH", body: { status } });
    } catch (problem) {
      setMessage(problem instanceof ApiError ? problem.message : "No se pudo actualizar.");
    }
    load();
  }

  async function open(order: Pickup) {
    try {
      // La lista no trae los productos: se pide el pedido completo antes de editar.
      setEditing({ order: await api<Order>(`/orders/${order.id}`) });
    } catch {
      setMessage("No se pudo abrir el pedido.");
    }
  }

  const chip = (active: boolean) =>
    cn("cursor-pointer rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-panel-2", active && "border-brand/50 bg-brand/15 text-brand");

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-bold tracking-tight">Retiros en local</h1>
          <span className="text-sm text-muted">{orders?.length ?? 0}</span>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-ghost p-2" onClick={load} aria-label="Actualizar"><RefreshCw size={15} /></button>
          <button type="button" className="btn" onClick={() => setEditing({ order: null })}><Plus size={15} /> Carga manual</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel p-3">
        <input type="month" className="field-input w-auto" value={filters.month} onChange={(e) => set("month", e.target.value)} aria-label="Mes" />
        <input
          className="field-input min-w-52 flex-1"
          placeholder="Buscar cliente o teléfono (Enter)"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && set("search", searchText)}
        />
        <div className="flex flex-wrap gap-1">
          {[{ id: null as number | null, label: "Todos" }, ...PICKUP_STORES].map((store) => (
            <button key={store.label} type="button" className={chip(filters.store_id === store.id)} onClick={() => set("store_id", store.id)}>{store.label}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          {[["todos", "Todos"], ["", "Pendientes"], ["entregado", "Retirados"]].map(([value, label]) => (
            <button key={label} type="button" className={chip(filters.status === value)} onClick={() => set("status", value)}>{label}</button>
          ))}
        </div>
      </div>

      {message && <p className="text-sm text-brand">{message}</p>}

      <div className="overflow-x-auto rounded-xl border border-line bg-panel">
        <table className="w-full min-w-[900px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-line bg-panel-2 text-left text-[11px] tracking-wider text-muted uppercase">
              {["Fecha", "Cliente", "Local", "Teléfono", "Productos", "Pago", "Total", "A cobrar", "Estado", ""].map((column) => (
                <th key={column} className="px-3 py-2.5 font-semibold">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {orders?.map((order) => {
              const status = PICKUP_STATUSES[order.status] ?? PICKUP_STATUSES.pendiente;
              const paid = order.payment_status === "cobrado";
              const done = order.status === "entregado";
              return (
                <tr key={order.id} className={cn("cursor-pointer border-b border-line last:border-b-0 hover:bg-panel-2", done && "opacity-55")} onClick={() => open(order)}>
                  <td className="px-3 py-2.5 tabular-nums">{shortDate(order.scheduled_delivery_date)}</td>
                  <td className="px-3 py-2.5"><strong>{order.customer_name}</strong><div className="text-[11px] text-muted">{orderNumber(order)}</div></td>
                  <td className="px-3 py-2.5">
                    <span className={cn("rounded-md border px-2 py-0.5 text-[11px] font-semibold", PICKUP_STORES.find((s) => s.id === order.store_id)?.className ?? "border-line")}>
                      {order.store_name || "—"}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 tabular-nums">{order.phone || "—"}</td>
                  <td className="max-w-64 truncate px-3 py-2.5 text-ink-2" title={order.products_summary || ""}>{order.products_summary || "—"}</td>
                  <td className="px-3 py-2.5">{order.payment_method || "—"}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">{money(order.total)}</td>
                  <td className={cn("px-3 py-2.5 font-semibold whitespace-nowrap tabular-nums", paid ? "text-ok" : "text-warn")}>{paid ? "✓" : money(order.amount_to_collect)}</td>
                  <td className="px-3 py-2.5"><span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", status.className)}>{status.label}</span></td>
                  <td className="px-3 py-2.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <a className="btn btn-ghost p-1.5" href={`/imprimir/pedido/${order.id}`} target="_blank" rel="noopener" aria-label="Imprimir" title="Imprimir"><Printer size={14} /></a>{" "}
                    {!done && order.status !== "cancelado" && (
                      <button type="button" className="btn btn-ghost p-1.5 hover:text-ok" onClick={() => setStatus(order, "entregado")} aria-label="Marcar como retirado" title="Marcar como retirado"><Check size={14} /></button>
                    )}
                    {done && (
                      <button type="button" className="btn btn-ghost p-1.5" onClick={() => setStatus(order, "pendiente")} aria-label="Deshacer" title="Deshacer"><Undo2 size={14} /></button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {orders?.length === 0 && <p className="p-8 text-center text-muted">No hay retiros para esos filtros.</p>}
      </div>

      {editing && (
        <PickupDrawer
          key={editing.order?.id ?? "nuevo"}
          order={editing.order}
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
