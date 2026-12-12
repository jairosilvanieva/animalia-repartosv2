"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { shortDate } from "@/lib/orders";
import type { RouteSummary } from "@/lib/routes";
import { cn } from "@/lib/utils";

const STATES: Record<string, { label: string; className: string; border: string }> = {
  borrador: { label: "Preparada", className: "text-warn border-warn/40 bg-warn/10", border: "border-l-warn" },
  activa: { label: "En camioneta", className: "text-info border-info/40 bg-info/10", border: "border-l-info" },
  finalizada: { label: "Falta cierre de caja", className: "text-warn border-warn/40 bg-warn/10", border: "border-l-warn" },
};

export default function RoutesPage() {
  const [routes, setRoutes] = useState<RouteSummary[] | null>(null);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const [drafts, active, finished] = await Promise.all(
        ["borrador", "activa", "finalizada"].map((status) => api<RouteSummary[]>(`/routes?status=${status}`)),
      );
      setRoutes([...finished.filter((route) => !route.closed_at), ...drafts, ...active]);
    } catch (problem) {
      setMessage(problem instanceof ApiError ? problem.message : "Sin conexión con el servidor.");
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 15000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  async function remove(id: number) {
    if (!confirm("¿Eliminar esta ruta preparada?")) return;
    try {
      await api(`/routes/${id}`, { method: "DELETE" });
      load();
    } catch (problem) {
      setMessage(problem instanceof ApiError ? problem.message : "No se pudo eliminar.");
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Rutas</h1>
          <p className="text-sm text-muted">En curso y esperando cierre de caja. Las cerradas quedan en Informes.</p>
        </div>
        <button type="button" className="btn btn-ghost p-2" onClick={load} aria-label="Actualizar">
          <RefreshCw size={15} />
        </button>
      </div>

      {message && <p className="text-sm text-brand">{message}</p>}
      {routes?.length === 0 && <p className="rounded-xl border border-line bg-panel p-8 text-center text-muted">No hay rutas abiertas. Armá una desde Pedidos.</p>}

      {routes?.map((route) => {
        const state = STATES[route.status];
        return (
          <article key={route.id} className={cn("flex flex-wrap items-center justify-between gap-4 rounded-xl border border-l-4 border-line bg-panel p-4", state?.border)}>
            <div className="grid gap-1">
              <div className="flex items-center gap-3">
                <strong>{route.name} · N° {route.id}</strong>
                <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase", state?.className)}>{state?.label ?? route.status}</span>
              </div>
              <p className="flex flex-wrap gap-3 text-xs text-muted">
                <span>{shortDate(route.route_date)}</span>
                <span>{route.stops_count} paradas</span>
                <span className="text-ok">{route.delivered_count} entregadas</span>
                <span className="text-yellow-400">{route.not_delivered_count} no entregadas</span>
                <span>{route.workable_count} abiertas</span>
              </p>
            </div>
            <div className="flex gap-2">
              <Link className="btn" href={`/ruta/${route.id}`}>Abrir</Link>
              {route.status === "borrador" && (
                <button type="button" className="btn btn-ghost" onClick={() => remove(route.id)}>
                  <Trash2 size={14} /> Eliminar
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
