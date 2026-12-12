"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Map, MapPin, MessageCircle, Navigation, Phone } from "lucide-react";
import { api, ApiError, type Order } from "@/lib/api";
import { isStaff, useUser } from "@/lib/auth";
import { mapsUrl, money, shortDate, timeText } from "@/lib/orders";
import { directionsUrl, OPEN_STOP, wazeUrl, type RouteDetail, type Stop } from "@/lib/routes";
import { cn } from "@/lib/utils";

// El chofer abre el chat directo, sin mensaje prearmado.
const chatUrl = (phone: string) => {
  const digits = phone.replace(/\D/g, "");
  return `https://wa.me/${digits.startsWith("54") ? digits : `54${digits.replace(/^0/, "")}`}`;
};

export default function DriverPage() {
  const { routeId } = useParams<{ routeId: string }>();
  const router = useRouter();
  const user = useUser();
  const [route, setRoute] = useState<RouteDetail | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setRoute(await api<RouteDetail>(`/routes/${routeId}`));
    } catch (problem) {
      setMessage(problem instanceof ApiError ? problem.message : "Sin conexión.");
    }
  }, [routeId]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 20000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  async function act(path: string, method: string, body?: unknown) {
    setBusy(true);
    setMessage("");
    let ok = true;
    try {
      await api(path, { method, body });
    } catch (problem) {
      ok = false;
      // Sin señal en la calle: tiene que quedar claro que NO se registró.
      setMessage(problem instanceof ApiError ? problem.message : "Sin conexión: no se guardó. Probá de nuevo.");
    }
    await load();
    setBusy(false);
    return ok;
  }

  // Al marcarla, la parada desaparece de la lista: se confirma para evitar toques sin querer.
  function mark(stop: Stop, status: "entregado" | "no_entregado") {
    const charge = stop.payment_status === "cobrado" ? "Ya está pagado." : `Cobrar ${money(stop.amount_to_collect)}.`;
    const question = status === "entregado" ? `¿Marcar como ENTREGADO?\n\n${stop.address}\n${charge}` : `¿Marcar como NO ENTREGADO?\n\n${stop.address}`;
    if (confirm(question)) act(`/routes/${routeId}/stops/${stop.id}`, "PATCH", { status });
  }

  const back = <Link href="/chofer" className="text-sm text-muted">← Volver a rutas</Link>;
  const notice = (title: string, text: string) => (
    <div className="mx-auto grid max-w-xl gap-2 rounded-xl border border-line bg-panel p-6">
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="text-sm text-ink-2">{text}</p>
      {back}
    </div>
  );

  if (!route) return <p className="text-muted">{message || "Cargando…"}</p>;
  if (route.status !== "activa") return notice("Ruta no disponible", "Puede estar preparada, finalizada o cancelada.");

  const staff = isStaff(user);
  if (!staff && route.driver_id && route.driver_id !== user?.id) return notice("Ruta tomada por otro chofer", "Elegí otra ruta disponible.");

  if (!staff && route.driver_id !== user?.id) {
    return (
      <div className="mx-auto grid max-w-xl gap-3 rounded-xl border border-info bg-panel p-6">
        <h1 className="text-xl font-bold">{route.name}</h1>
        <p className="text-ink-2">{route.stops.length} paradas · {shortDate(route.route_date)}</p>
        <p className="text-sm text-muted">Si comenzás esta ruta no vas a poder tomar otra hasta finalizarla.</p>
        {message && <p className="text-sm text-brand">{message}</p>}
        <button type="button" className="btn py-3" disabled={busy} onClick={() => act(`/routes/${route.id}/claim`, "POST")}>Comenzar ruta</button>
        {back}
      </div>
    );
  }

  const open = route.stops.filter((stop) => OPEN_STOP.includes(stop.status));
  const action = "btn btn-ghost min-w-0 flex-col gap-1 px-1 py-2 text-xs";

  return (
    <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)] gap-3 pb-24">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{route.name}</h1>
          <p className="text-sm text-muted">{open.length} pendientes de {route.stops.length}</p>
        </div>
        <a className="btn btn-ghost shrink-0" href={directionsUrl(open)} target="_blank" rel="noopener"><Map size={15} /> Mapa</a>
      </div>

      {message && <p className="sticky top-16 z-20 rounded-lg border border-brand bg-panel p-3 text-sm font-semibold text-brand" role="alert">{message}</p>}

      {open.map((stop) => {
        const paid = stop.payment_status === "cobrado";
        return (
          <article key={stop.id} className="grid gap-3 rounded-xl border border-line bg-panel p-4">
            <div className="flex items-start gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-panel-2 text-sm font-bold">{stop.stop_order}</span>
              <div className="min-w-0 flex-1">
                <p className="text-lg leading-snug font-bold">{stop.address}</p>
                {stop.between_streets && <p className="text-sm text-ink-2">entre {stop.between_streets}</p>}
                <p className="text-sm text-ink-2">{stop.customer_name}</p>
                {timeText(stop.time_window_start, stop.time_window_end) && (
                  <p className="text-sm font-semibold text-info">Horario {timeText(stop.time_window_start, stop.time_window_end)}</p>
                )}
              </div>
            </div>
            <div className={cn("flex flex-wrap items-baseline justify-between gap-2 rounded-lg border px-3 py-2", paid ? "border-ok/40 bg-ok/10 text-ok" : "border-warn/40 bg-warn/10 text-warn")}>
              <strong className="text-lg">{paid ? "✓ Pagado" : `Cobrar ${money(stop.amount_to_collect)}`}</strong>
              <span className="text-xs text-ink-2">{stop.payment_method || "Sin medio de pago"}</span>
            </div>
            {stop.customer_note && <p className="rounded-lg border border-line bg-panel-2 p-2.5 text-sm">💬 {stop.customer_note}</p>}
            {stop.internal_notes && <p className="rounded-lg border border-line bg-panel-2 p-2.5 text-sm">📝 {stop.internal_notes}</p>}
            <div className="grid auto-cols-fr grid-flow-col gap-2">
              <a className={action} href={mapsUrl(stop as unknown as Order)} target="_blank" rel="noopener"><MapPin size={14} /> Maps</a>
              <a className={action} href={wazeUrl(stop)} target="_blank" rel="noopener"><Navigation size={14} /> Waze</a>
              {stop.phone && <a className={action} href={`tel:${stop.phone}`}><Phone size={14} /> Llamar</a>}
              {stop.phone && <a className={action} href={chatUrl(stop.phone)} target="_blank" rel="noopener"><MessageCircle size={14} /> WA</a>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="btn bg-ok py-3.5 text-black hover:!bg-ok/80"
                disabled={busy}
                onClick={() => mark(stop, "entregado")}
              >
                Entregado
              </button>
              <button
                type="button"
                className="btn btn-ghost py-3.5"
                disabled={busy}
                onClick={() => mark(stop, "no_entregado")}
              >
                No entregado
              </button>
            </div>
          </article>
        );
      })}

      {open.length === 0 && (
        <>
          <p className="rounded-xl border border-line bg-panel p-8 text-center text-muted">No quedan entregas pendientes.</p>
          <button
            type="button"
            className="btn bg-ok py-4 text-base text-black hover:!bg-ok/80"
            disabled={busy}
            onClick={async () => {
              if (confirm("¿Finalizar esta ruta?") && (await act(`/routes/${route.id}/finish`, "POST"))) router.replace("/chofer");
            }}
          >
            Finalizar ruta
          </button>
        </>
      )}
    </div>
  );
}
