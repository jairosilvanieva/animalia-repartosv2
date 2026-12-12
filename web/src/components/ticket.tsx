"use client";

import { useEffect } from "react";

// Ticket térmico de 80 mm. Abre el diálogo de impresión apenas están los datos.
export function Ticket({ ready, children }: { ready: boolean; children: React.ReactNode }) {
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => window.print(), 500);
    return () => clearTimeout(timer);
  }, [ready]);

  if (!ready) return <p className="p-4 text-muted">Cargando…</p>;

  return (
    <section className="ticket">
      {children}
      <div className="mt-5 flex justify-center gap-2 print:hidden">
        <button type="button" className="btn" onClick={() => window.print()}>Reimprimir</button>
        <button type="button" className="btn" onClick={() => window.close()}>Cerrar</button>
      </div>
    </section>
  );
}
