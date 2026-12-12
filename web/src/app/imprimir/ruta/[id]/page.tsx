"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Ticket } from "@/components/ticket";
import { api } from "@/lib/api";
import type { RouteDetail } from "@/lib/routes";

export default function PrintRoutePage() {
  const { id } = useParams<{ id: string }>();
  const [route, setRoute] = useState<RouteDetail | null>(null);

  useEffect(() => {
    api<RouteDetail>(`/routes/${id}`).then(setRoute).catch(() => {});
  }, [id]);

  return (
    <Ticket ready={Boolean(route)}>
      {route && (
        <>
          <h1>{route.name} - {route.route_date.slice(0, 10).split("-").reverse().join("/")} - {route.stops.length} paradas</h1>
          {route.stops.map((stop, index) => (
            <div key={stop.id} className="mb-1 break-inside-avoid">
              <div>{index + 1}. {stop.address}</div>
              {stop.between_streets && <div className="pl-3">e/ {stop.between_streets}</div>}
              <div className="pl-3">{stop.customer_name}</div>
              {Boolean(stop.priority) && <div className="pl-3">⭐ PRIORIDAD</div>}
            </div>
          ))}
        </>
      )}
    </Ticket>
  );
}
