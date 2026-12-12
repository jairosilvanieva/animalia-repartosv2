"use client";

import Link from "next/link";
import { CalendarClock, MessageCircle, Store, Truck, Users } from "lucide-react";
import { useUser } from "@/lib/auth";

// Vencimientos y Turnos son apps aparte en el mismo dominio: van con <a>, no con <Link>.
const MODULES = [
  { href: "/repartos", icon: Truck, title: "Repartos", text: "Pedidos a domicilio, armado de rutas y vista del chofer." },
  { href: "/retiros", icon: Store, title: "Retiros en local", text: "Pedidos que el cliente retira por la sucursal." },
  { href: "/vencimientos/", icon: CalendarClock, title: "Vencimientos", text: "Control de stock de fecha corta por local.", external: true },
  { href: "/recordatorio-turnos/", icon: MessageCircle, title: "Recordatorio de turnos", text: "Aviso por WhatsApp del turno de peluquería del día siguiente.", external: true },
  { href: "/usuarios", icon: Users, title: "Usuarios", text: "Alta, baja y modificación de usuarios del sistema.", admin: true },
];

export default function HomePage() {
  const user = useUser();

  return (
    <div className="mx-auto grid max-w-3xl gap-8 py-8">
      <header className="grid justify-items-center gap-3 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-animalia.png" alt="Animalia - Veterinaria & Boutique" className="w-56 max-w-[70%]" />
        <p className="text-sm text-muted">Elegí el módulo que querés operar.</p>
      </header>
      <div className="grid gap-3">
        {MODULES.filter((module) => !module.admin || user?.role === "administrador").map((module) => {
          const className = "flex items-center gap-5 rounded-xl border border-line bg-panel p-5 transition hover:border-brand hover:bg-panel-2";
          const content = (
            <>
              <module.icon size={28} className="shrink-0 text-brand" />
              <span>
                <strong className="block text-[15px]">{module.title}</strong>
                <span className="text-[13px] text-muted">{module.text}</span>
              </span>
            </>
          );
          return module.external
            ? <a key={module.href} href={module.href} className={className}>{content}</a>
            : <Link key={module.href} href={module.href} className={className}>{content}</Link>;
        })}
      </div>
    </div>
  );
}
