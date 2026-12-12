"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";
import { useUser } from "@/lib/auth";
import { defaultDeliveryDate, shortDate } from "@/lib/orders";
import type { RouteSummary } from "@/lib/routes";
import { cn } from "@/lib/utils";

export default function DriverRoutesPage() {
  const user = useUser();
  const [date, setDate] = useState(defaultDeliveryDate);
  const [routes, setRoutes] = useState<RouteSummary[] | null>(null);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      setRoutes(await api<RouteSummary[]>(`/routes?route_date=${date}&driver_view=1`));
      setMessage("");
    } catch (problem) {
      setMessage(problem instanceof ApiError ? problem.message : "Sin conexión.");
    }
  }, [date]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 20000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  return (
    <div className="mx-auto grid max-w-xl gap-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Rutas del día</h1>
          <p className="text-sm text-muted">Activas y con entregas pendientes.</p>
        </div>
        <input type="date" className="field-input w-auto" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Fecha" />
      </div>
      {message && <p className="text-sm text-brand">{message}</p>}
      {routes?.map((route) => {
        const mine = route.driver_id === user?.id;
        return (
          <Link key={route.id} href={`/chofer/${route.id}`} className={cn("grid gap-1 rounded-xl border border-line bg-panel p-4", mine && "border-info")}>
            <strong className="text-lg">{route.name}</strong>
            <span className="text-sm text-muted">{route.workable_count} pendientes · {route.stops_count} pedidos · {shortDate(route.route_date)}</span>
            {mine && <span className="text-xs font-bold text-info">⚡ En curso (tu ruta)</span>}
            {!route.driver_id && <span className="text-xs font-bold text-ok">Disponible</span>}
            <span className="btn mt-2 py-3">{mine ? "Continuar" : "Ver / Comenzar"}</span>
          </Link>
        );
      })}
      {routes?.length === 0 && <p className="rounded-xl border border-line bg-panel p-8 text-center text-muted">No hay rutas activas para esta fecha.</p>}
    </div>
  );
}
