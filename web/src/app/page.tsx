"use client";

import Link from "next/link";
import { useUser } from "@/lib/auth";

// Vencimientos y Turnos son apps aparte en el mismo dominio: van con <a>, no con <Link>.
// El título de cada tarjeta viene dibujado en su imagen (public/inicio).
const MODULES = [
  { href: "/repartos", image: "repartos", title: "Repartos: pedidos y rutas" },
  { href: "/retiros", image: "retiros", title: "Retiros: retiran en el local" },
  { href: "/vencimientos/", image: "vencimientos", title: "Vencimientos: fecha corta", external: true },
  { href: "/recordatorio-turnos/", image: "turnos", title: "Turnos: avisos de peluquería", external: true },
  { href: "/usuarios", image: "usuarios", title: "Usuarios: altas y bajas", admin: true },
];

export default function HomePage() {
  const user = useUser();

  return (
    <div className="mx-auto grid max-w-6xl gap-7 py-4 md:py-8">
      <header className="grid justify-items-center gap-2 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-animalia.png" alt="Animalia - Veterinaria & Boutique" className="w-52 max-w-[65%]" />
        <h1 className="text-2xl font-bold md:text-3xl">Hola, {user?.name}</h1>
        <p className="text-muted">¿Qué vas a hacer?</p>
      </header>
      <div className="flex flex-wrap justify-center gap-3 sm:gap-4">
        {MODULES.filter((module) => !module.admin || user?.role === "administrador").map((module) => {
          const className = "block aspect-square w-[calc(50%-6px)] overflow-hidden rounded-[8%] transition hover:-translate-y-1 hover:brightness-110 focus-visible:outline-3 focus-visible:outline-white sm:w-52";
          // eslint-disable-next-line @next/next/no-img-element
          const content = <img src={`/inicio/${module.image}.webp`} alt={module.title} className="size-full" />;
          return module.external
            ? <a key={module.href} href={module.href} className={className}>{content}</a>
            : <Link key={module.href} href={module.href} className={className}>{content}</Link>;
        })}
      </div>
    </div>
  );
}
