"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Check, Map, Printer, X } from "lucide-react";
import { SortableStop, SortableStops } from "@/components/routes/sortable-stops";
import { api, ApiError, type Order } from "@/lib/api";
import { mapsUrl, money, shortDate, STATUSES, timeText, whatsappUrl } from "@/lib/orders";
import { dateTime, directionsUrl, OPEN_STOP, wazeUrl, type RouteDetail, type Stop } from "@/lib/routes";
import { cn } from "@/lib/utils";

const ROUTE_LABEL: Record<string, string> = { borrador: "Preparada", activa: "En camioneta", finalizada: "Finalizada", cancelada: "Cancelada" };

export default function RoutePage() {
  const { routeId } = useParams<{ routeId: string }>();
  const [route, setRoute] = useState<RouteDetail | null>(null);
  const [message, setMessage] = useState("");

  // Mientras se arrastra no se refresca, para que la lista no salte debajo del mouse.
  const dragging = useRef(false);
  const version = useRef(0);

  const load = useCallback(async () => {
    if (dragging.current) return;
    const current = ++version.current;
    try {
      const data = await api<RouteDetail>(`/routes/${routeId}`);
      if (current === version.current) setRoute(data);
    } catch (problem) {
      setMessage(problem instanceof ApiError ? problem.message : "Sin conexión con el servidor.");
    }
  }, [routeId]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    // El chofer va marcando desde el celular: se refresca solo.
    const timer = setInterval(load, 15000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  async function act(path: string, method = "POST", body?: unknown) {
    setMessage("");
    try {
      await api(path, { method, body });
      await load();
    } catch (problem) {
      setMessage(problem instanceof ApiError ? problem.message : "No se pudo completar la acción.");
      load();
    }
  }

  if (!route) return <p className="text-muted">{message || "Cargando ruta…"}</p>;

  const { stops, status } = route;
  const reorderable = status === "borrador" || status === "activa";
  const canFinish = status === "activa" && stops.length > 0 && !stops.some((stop) => OPEN_STOP.includes(stop.status));
  const needsSystem = (stop: Stop) => status !== "borrador" && stop.status === "entregado" && Boolean(stop.requires_system_entry) && !stop.facturado;
  const pending = stops.filter((stop) => stop.status === "entregado" && stop.requires_system_entry && !stop.facturado);

  function startDrag() {
    dragging.current = true;
    version.current++;
  }

  function cancelDrag() {
    dragging.current = false;
  }

  function reorder(next: Stop[]) {
    dragging.current = false;
    setRoute({ ...route!, stops: next.map((stop, position) => ({ ...stop, stop_order: position + 1 })) });
    act(`/routes/${route!.id}/reorder`, "PATCH", { stop_ids: next.map((stop) => stop.id) });
  }

  return (
    <div className="grid gap-3">
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-line bg-panel p-5">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-muted uppercase">Ruta N° {route.id} · {shortDate(route.route_date)}</p>
          <h1 className="text-2xl font-bold">{route.name}</h1>
          <p className="text-sm text-ink-2">{stops.length} pedidos · {ROUTE_LABEL[status] ?? status}</p>
          <p className="mt-1 text-xs text-muted">
            {status === "borrador" && "El chofer la ve recién cuando la cargás a camioneta."}
            {status === "activa" && "Esta ruta ya está cargada en camioneta."}
            {status === "finalizada" && !route.closed_at && "El chofer finalizó la ruta. Falta el cierre de caja."}
            {route.closed_at && `✓ Cerrada por ${route.closed_by_name} el ${dateTime(route.closed_at)}${route.closed_cashier_name ? ` · caja: ${route.closed_cashier_name}` : ""}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="btn btn-ghost" href={directionsUrl(stops)} target="_blank" rel="noopener"><Map size={14} /> Ver en Maps</a>
          <a className="btn btn-ghost" href={`/imprimir/ruta/${route.id}`} target="_blank" rel="noopener"><Printer size={14} /> Imprimir</a>
          {status === "borrador" && <button type="button" className="btn" onClick={() => act(`/routes/${route.id}/start`)}>Ruta cargada a camioneta</button>}
          {status === "activa" && (
            <>
              <Link className="btn btn-ghost" href={`/chofer/${route.id}`}>Vista chofer</Link>
              <button type="button" className="btn" disabled={!canFinish} onClick={() => act(`/routes/${route.id}/finish`)}>Finalizar ruta</button>
            </>
          )}
        </div>
        {message && <p className="w-full text-sm text-brand" role="alert">{message}</p>}
      </header>

      {status === "finalizada" && !route.closed_at && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-warn/50 bg-warn/10 p-4">
          <div>
            <strong>Cierre de caja</strong>
            <p className="text-sm text-ink-2">
              {pending.length
                ? `Faltan ${pending.length} pedido(s) por pasar a sistema: ${pending.map((stop) => stop.customer_name).join(", ")}`
                : "Todo pasado a sistema. Ya se puede cerrar la ruta."}
            </p>
          </div>
          <button type="button" className="btn" disabled={pending.length > 0} onClick={() => act(`/routes/${route.id}/close`)}>Cerrar ruta</button>
        </section>
      )}

      <SortableStops items={stops} onReorder={reorder} onDragStart={startDrag} onDragCancel={cancelDrag}>
      {stops.map((stop) => {
        const paid = stop.payment_status === "cobrado";
        const badge = STATUSES[stop.status];
        return (
          <SortableStop key={stop.id} id={stop.id} enabled={reorderable} className={cn("flex gap-3 rounded-xl border border-line bg-panel p-3", needsSystem(stop) && "border-warn bg-warn/5")}>
            <span className="grid size-7 shrink-0 place-items-center self-center rounded-full border border-line bg-panel-2 text-xs font-bold">{stop.stop_order}</span>
            <div className="grid min-w-0 flex-1 gap-3 md:grid-cols-3 md:items-center xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_200px_400px]">
              <div>
                <strong>{stop.customer_name}</strong>
                <p className="text-sm text-ink-2">{stop.address}</p>
                <p className="text-xs text-muted">
                  {timeText(stop.time_window_start, stop.time_window_end) || "Sin rango horario"}
                </p>
                {stop.customer_note && <p className="mt-1 rounded-md border border-warn/30 bg-warn/10 px-2 py-1 text-xs">💬 {stop.customer_note}</p>}
              </div>
              <div className="text-sm">
                <p className={cn("font-semibold", paid ? "text-ok" : "text-warn")}>{paid ? "✓ Pagado" : `Cobrar ${money(stop.amount_to_collect)}`}</p>
                <p className="text-xs text-muted">{stop.payment_method || "Sin medio de pago"} · total {money(stop.total || stop.amount_to_collect)}</p>
              </div>
              <div className="grid justify-items-start gap-1">
                <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", badge?.className)}>{badge?.label ?? stop.status}</span>
                {stop.status === "entregado" && stop.delivered_at && <span className="text-xs text-muted">Entregado {dateTime(stop.delivered_at)}</span>}
                {stop.status === "entregado" && Boolean(stop.requires_system_entry) && status !== "borrador" && (
                  <>
                    <button
                      type="button"
                      className={cn("btn py-1 text-xs", stop.facturado && "btn-ghost text-ok")}
                      onClick={() => act(`/orders/${stop.order_id}/system-entry`, stop.facturado ? "DELETE" : "POST")}
                    >
                      {stop.facturado ? <><Check size={13} /> Pasado a sistema</> : "Pasar a sistema"}
                    </button>
                    {Boolean(stop.facturado) && stop.system_entered_by_name && (
                      <span className="text-[11px] text-muted">{stop.system_entered_by_name} · {dateTime(stop.system_entered_at)}</span>
                    )}
                  </>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 md:col-span-3 xl:col-span-1 xl:justify-end">
                <a className="btn btn-ghost py-1 text-xs" target="_blank" rel="noopener" href={mapsUrl(stop as unknown as Order)}>Maps</a>
                <a className="btn btn-ghost py-1 text-xs" target="_blank" rel="noopener" href={wazeUrl(stop)}>Waze</a>
                {stop.phone && <a className="btn btn-ghost py-1 text-xs" href={`tel:${stop.phone}`}>Llamar</a>}
                {stop.phone && status !== "finalizada" && (
                  <a className="btn btn-ghost py-1 text-xs" target="_blank" rel="noopener" href={whatsappUrl(stop.phone, stop.stop_order)}>WhatsApp</a>
                )}
                {status === "borrador" && (
                  <button
                    type="button"
                    className="btn btn-ghost py-1 text-xs"
                    onClick={() => confirm("¿Sacar este pedido de la ruta? Vuelve al panel.") && act(`/routes/${route.id}/stops/${stop.id}`, "DELETE")}
                  >
                    <X size={12} /> Sacar
                  </button>
                )}
              </div>
            </div>
          </SortableStop>
        );
      })}
      </SortableStops>
    </div>
  );
}
