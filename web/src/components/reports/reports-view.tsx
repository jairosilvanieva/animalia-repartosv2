"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Download } from "lucide-react";
import { PICKUP_STATUSES, PICKUP_STORES, storeLabel } from "@/lib/pickups";
import { api, ApiError, downloadFile, query } from "@/lib/api";
import { money, shortDate, STATUSES } from "@/lib/orders";
import { argentinaDate, changes, PAYMENT_LABELS, shortStamp, type HistoryEvent, type ReportOrder } from "@/lib/reports";
import { cn } from "@/lib/utils";

const GROUP_STATE: Record<string, { label: string; className: string }> = {
  sin_ruta: { label: "Sin armar", className: "text-muted border-line" },
  borrador: { label: "Preparada", className: "text-warn border-warn/40" },
  activa: { label: "En camioneta", className: "text-info border-info/40" },
  finalizada: { label: "Falta cierre de caja", className: "text-warn border-warn/40 bg-warn/10" },
  cerrada: { label: "Cerrada", className: "text-ok border-ok/40" },
};

// Retiros agrupados por día y local, lo más nuevo primero.
function groupByDayAndStore(orders: ReportOrder[]) {
  const map = new Map<string, ReportOrder[]>();
  for (const order of orders) {
    const key = `${order.delivery_date ?? ""}|${storeLabel(order.store_id)}`;
    map.set(key, [...(map.get(key) ?? []), order]);
  }
  return [...map.entries()].sort(([a], [b]) => b.localeCompare(a));
}

// Pedidos agrupados por su última ruta. Los que no tienen ruta van primero.
function groupByRoute(orders: ReportOrder[]) {
  const map = new Map<number, ReportOrder[]>();
  for (const order of orders) {
    const key = order.route_id ?? 0;
    map.set(key, [...(map.get(key) ?? []), order]);
  }
  return [...map.entries()].sort(([a], [b]) => (a === 0 ? -1 : b === 0 ? 1 : b - a));
}

// La misma pantalla sirve para repartos y para retiros en local.
export function ReportsView({ pickup = false }: { pickup?: boolean }) {
  const [filters, setFilters] = useState(() => ({
    from: argentinaDate(-7),
    to: argentinaDate(1),
    search: "",
    status: "",
    payment_status: "",
    payment_method: "",
    driver_id: "",
    store_id: "",
    control: "",
    tipo: pickup ? "retiro" : "",
  }));
  const [searchText, setSearchText] = useState("");
  const [orders, setOrders] = useState<ReportOrder[] | null>(null);
  const [options, setOptions] = useState<{ drivers: { id: number; name: string }[]; paymentMethods: string[] }>({ drivers: [], paymentMethods: [] });
  const [collapsed, setCollapsed] = useState<Set<number | string>>(new Set());
  const [openId, setOpenId] = useState<number | null>(null);
  const [history, setHistory] = useState<HistoryEvent[] | null>(null);
  const [message, setMessage] = useState("");
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const current = ++sequence.current;
    try {
      const list = await api<ReportOrder[]>(`/reports/orders?${query(filters)}`);
      if (current !== sequence.current) return;
      setOrders(list);
      setOpenId(null);
      setMessage("");
    } catch (problem) {
      if (current === sequence.current) setMessage(problem instanceof ApiError ? problem.message : "No se pudo cargar el informe.");
    }
  }, [filters]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  useEffect(() => {
    api<typeof options>(`/reports/options${pickup ? "?tipo=retiro" : ""}`).then(setOptions).catch(() => {});
  }, [pickup]);

  const set = (key: keyof typeof filters, value: string) => setFilters((current) => ({ ...current, [key]: value }));

  async function toggle(order: ReportOrder) {
    if (openId === order.id) return setOpenId(null);
    setOpenId(order.id);
    setHistory(null);
    try {
      setHistory(await api<HistoryEvent[]>(`/reports/orders/${order.id}/history`));
    } catch {
      setMessage("No se pudo cargar el historial.");
    }
  }

  const download = (kind: "orders" | "history") =>
    downloadFile(`/reports/${kind}.csv?${query(filters)}`, `${kind === "orders" ? "pedidos" : "historial"}${pickup ? "_retiros" : ""}_${filters.from}_${filters.to}.csv`)
      .catch(() => setMessage("No se pudo exportar."));

  const groups: [number | string, ReportOrder[]][] = pickup ? groupByDayAndStore(orders ?? []) : groupByRoute(orders ?? []);
  const statuses = pickup ? PICKUP_STATUSES : STATUSES;
  const count = (status: string) => orders?.filter((order) => order.status === status).length ?? 0;

  const select = (label: string, key: keyof typeof filters, values: [string, string][]) => (
    <label className="label">
      {label}
      <select className="field-input" value={filters[key]} onChange={(e) => set(key, e.target.value)}>
        {values.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
  );

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{pickup ? "Informes de retiros" : "Informes"}</h1>
        <div className="flex gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => download("orders")}><Download size={14} /> Pedidos (Excel)</button>
          <button type="button" className="btn btn-ghost" onClick={() => download("history")}><Download size={14} /> Historial (Excel)</button>
        </div>
      </div>

      <div className="grid gap-3 rounded-xl border border-line bg-panel p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
        <label className="label">Desde<input type="date" className="field-input" value={filters.from} onChange={(e) => set("from", e.target.value)} /></label>
        <label className="label">Hasta<input type="date" className="field-input" value={filters.to} onChange={(e) => set("to", e.target.value)} /></label>
        <label className="label">
          Buscar (Enter)
          <input
            className="field-input"
            placeholder="Cliente, tel., N°"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onBlur={() => searchText !== filters.search && set("search", searchText)}
            onKeyDown={(e) => e.key === "Enter" && set("search", searchText)}
          />
        </label>
        {select("Estado", "status", pickup
          ? [["", "Todos"], ["pendiente", "Pendiente"], ["faltan_productos", "Faltan productos"], ["entregado", "Retirado"], ["cancelado", "Cancelado"]]
          : [["", "Todos"], ["pendiente_reparto", "Pendiente de reparto"], ["en_camino", "En camino"], ["entregado", "Entregado"], ["cancelado", "Cancelado"]])}
        {select("Cobro", "payment_status", [["", "Todos"], ...Object.entries(PAYMENT_LABELS)])}
        {select("Medio de pago", "payment_method", [["", "Todos"], ...options.paymentMethods.map((m): [string, string] => [m, m])])}
        {pickup
          ? select("Local", "store_id", [["", "Todos"], ...PICKUP_STORES.map((s): [string, string] => [String(s.id), s.label])])
          : select("Chofer", "driver_id", [["", "Todos"], ...options.drivers.map((d): [string, string] => [String(d.id), d.name])])}
        {select("Control", "control", pickup
          ? [["", "Sin filtro"], ["not_registered", "Sin pasar a sistema"]]
          : [["", "Sin filtro"], ["pending_system", "Entregados sin pasar a sistema"], ["pending_close", "Rutas sin cierre de caja"], ["not_registered", "Todo lo no registrado"]])}
      </div>

      {message && <p className="text-sm text-brand">{message}</p>}

      <div className="flex flex-wrap gap-2">
        {[
          ["Pedidos", orders?.length ?? 0],
          ...(pickup
            ? [["Retirados", count("entregado")], ["Pendientes", count("pendiente") + count("faltan_productos")]]
            : [["Rutas", groups.filter(([key]) => key).length], ["Entregados", count("entregado")], ["No entregados", count("no_entregado")]]),
          ["Cancelados", count("cancelado")],
        ].map(([label, value]) => (
          <div key={label} className="flex items-baseline gap-2 rounded-lg border border-line bg-panel px-4 py-2">
            <strong className="text-lg">{value}</strong>
            <span className="text-xs text-muted">{label}</span>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-panel">
        <table className="w-full min-w-[1000px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-line bg-panel-2 text-left text-[11px] tracking-wider text-muted uppercase">
              {["Pedido", "Cliente", "Productos", "Importe", "Estado", pickup ? "Retiro" : "Reparto", "Sistema"].map((column) => (
                <th key={column} className="px-3 py-2.5 font-semibold">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map(([key, list]) => {
              const first = list[0];
              const state = pickup ? undefined : GROUP_STATE[!first.route_id ? "sin_ruta" : first.closed_at ? "cerrada" : (first.route_status ?? "")];
              const pendingSystem = list.filter((o) => (pickup
                ? o.status !== "cancelado" && !o.facturado
                : o.status === "entregado" && o.requires_system_entry && !o.facturado)).length;
              const departed = list.map((o) => o.departed_at).filter(Boolean).sort()[0];
              const isCollapsed = collapsed.has(key);
              return (
                <Fragment key={key}>
                  <tr
                    className="cursor-pointer border-b border-line bg-panel-2/60"
                    onClick={() => setCollapsed((current) => {
                      const next = new Set(current);
                      if (!next.delete(key)) next.add(key);
                      return next;
                    })}
                  >
                    <td colSpan={7} className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
                        {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                        <strong className="text-sm text-ink">{pickup ? `${shortDate(first.delivery_date)} · ${storeLabel(first.store_id)}` : key ? `${first.route_name} · N° ${key}` : "Pedidos sin ruta"}</strong>
                        {state && <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase", state.className)}>{state.label}</span>}
                        {departed && <span>Salió {shortStamp(departed)}</span>}
                        <span>{list.length} pedido(s) · {list.filter((o) => o.status === "entregado").length} {pickup ? "retirados" : "entregados"}</span>
                        <span>Total {money(list.reduce((sum, o) => sum + Number(o.total || 0), 0))} · a cobrar {money(list.reduce((sum, o) => sum + Number(o.amount_to_collect || 0), 0))}</span>
                        {pendingSystem > 0 && <span className="font-semibold text-warn">{pendingSystem} sin pasar a sistema</span>}
                        {first.driver_name && <span>Chofer: {first.driver_name}</span>}
                        {first.closed_at && <span>Cerrada {shortStamp(first.closed_at)} · {first.closed_by_name}{first.closed_cashier_name ? ` · caja: ${first.closed_cashier_name}` : ""}</span>}
                        {typeof key === "number" && key > 0 && <Link className="font-semibold text-info" href={`/ruta/${key}`} onClick={(e) => e.stopPropagation()}>Abrir ruta</Link>}
                      </div>
                    </td>
                  </tr>
                  {!isCollapsed && list.map((o) => (
                    <Fragment key={o.id}>
                      <tr className={cn("cursor-pointer border-b border-line align-top hover:bg-panel-2", openId === o.id && "bg-panel-2")} onClick={() => toggle(o)}>
                        <td className="px-3 py-2"><strong>{o.number}</strong><div className="text-[11px] text-muted">{shortDate(o.delivery_date)}</div></td>
                        <td className="px-3 py-2"><strong>{o.customer_name}</strong><div className="text-[11px] text-muted">{pickup ? storeLabel(o.store_id) : o.address}{o.phone ? ` · ${o.phone}` : ""}</div></td>
                        <td className="px-3 py-2">
                          {o.items.map((item, index) => (
                            <div key={index}>
                              <b>{item.quantity}×</b>{" "}
                              {item.product_code && <code className="mr-1 rounded bg-panel-2 px-1.5 text-[11px] text-info">{item.product_code}</code>}
                              {item.product_name}
                            </div>
                          ))}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <strong>{money(o.total)}</strong>
                          <div className="text-[11px] text-muted">{o.payment_method || "Sin medio"} · {PAYMENT_LABELS[o.payment_status] ?? o.payment_status}</div>
                        </td>
                        <td className="px-3 py-2">
                          <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", statuses[o.status]?.className)}>{statuses[o.status]?.label ?? o.status}</span>
                        </td>
                        <td className="px-3 py-2 text-[11px] text-muted">
                          {o.departed_at && <div>Salió {shortStamp(o.departed_at)}</div>}
                          {o.status === "entregado" && o.delivered_at && <div>{pickup ? "Retirado" : "Entregado"} {shortStamp(o.delivered_at)}</div>}
                          {o.failed_at && <div>Intento fallido {shortStamp(o.failed_at)}</div>}
                        </td>
                        <td className="px-3 py-2 text-[11px]">
                          {o.system_entered_at
                            ? <span className="text-ok">✓ {o.system_entered_by_name} · {shortStamp(o.system_entered_at)}</span>
                            : o.facturado
                              ? <span className="text-ok">✓ Pasado a sistema</span>
                              : o.status !== "cancelado" && <span className="text-warn">Sin pasar a sistema</span>}
                        </td>
                      </tr>
                      {openId === o.id && (
                        <tr className="border-b border-line bg-bg">
                          <td colSpan={7} className="px-6 py-3 text-xs">
                            {!history && <p className="text-muted">Cargando historial…</p>}
                            {history?.length === 0 && <p className="text-muted">Sin registro de acciones (pedido anterior al control).</p>}
                            <ol className="grid gap-1.5">
                              {history?.map((event) => (
                                <li key={event.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                                  <span className="text-muted tabular-nums">{shortStamp(event.occurred_at)}</span>
                                  <strong>{pickup && event.action === "Entregado" ? "Retirado" : event.action}</strong>
                                  <span>{event.actor_name}{event.cashier_name ? ` · caja: ${event.cashier_name}` : ""}</span>
                                  {changes(event).map((line) => <span key={line} className="w-full pl-24 text-ink-2">{line}</span>)}
                                  {event.note && <span className="text-ink-2">“{event.note}”</span>}
                                </li>
                              ))}
                            </ol>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {orders?.length === 0 && <p className="p-8 text-center text-muted">No hay pedidos para esos filtros.</p>}
      </div>
    </div>
  );
}
