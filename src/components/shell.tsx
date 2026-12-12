"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { clearSession, isStaff, useUser } from "@/lib/auth";
import { cn } from "@/lib/utils";

const STAFF_LINKS = [
  { href: "/repartos", label: "Pedidos" },
  { href: "/cargar", label: "Carga manual" },
  { href: "/rutas", label: "Rutas" },
  { href: "/informes", label: "Informes" },
  { href: "/retiros", label: "Retiros" },
];

// Dentro de Retiros el menú sigue el mismo orden que el de Repartos.
const PICKUP_LINKS = [
  { href: "/retiros", label: "Pedidos" },
  { href: "/retiros/cargar", label: "Carga manual" },
  { href: "/retiros/informes", label: "Informes" },
  { href: "/repartos", label: "Ir a Repartos" },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const user = useUser();
  const pathname = usePathname();
  const router = useRouter();

  const inLogin = pathname === "/login";
  const printing = pathname.startsWith("/imprimir");
  const inDriver = pathname.startsWith("/chofer");
  // El chofer solo tiene sus pantallas; Usuarios es solo para administradores.
  const redirect =
    user === null && !inLogin ? "/login"
    : user?.role === "chofer" && !inDriver && !inLogin ? "/chofer"
    : pathname === "/usuarios" && user && user.role !== "administrador" ? "/repartos"
    : null;

  useEffect(() => {
    if (redirect) router.replace(redirect);
  }, [redirect, router]);

  if (inLogin) return <main>{children}</main>;
  if (!user || redirect) return null;
  if (printing) return <main>{children}</main>;

  const inPickups = pathname.startsWith("/retiros");
  const links = [
    ...(isStaff(user) ? (inPickups ? PICKUP_LINKS : STAFF_LINKS) : []),
    ...(user.role === "administrador" ? [{ href: "/usuarios", label: "Usuarios" }] : []),
    ...(inPickups ? [] : [{ href: "/chofer", label: "Vista chofer" }]),
  ];

  return (
    <>
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-line bg-bg/85 px-4 py-2.5 backdrop-blur">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <Link href="/" aria-label="Inicio"><img src="/logo-horizontal.png" alt="Animalia" className="h-8 w-auto" /></Link>
        <nav className="flex flex-wrap items-center gap-1 text-[13px] font-medium">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                "rounded-md px-3 py-1.5 text-ink-2 hover:bg-panel-2 hover:text-ink",
                (link.href === "/retiros" ? pathname === link.href : pathname.startsWith(link.href)) && "bg-panel-2 text-ink",
              )}
            >
              {link.label}
            </Link>
          ))}
          <span className="ml-3 hidden text-muted sm:inline">{user.name}</span>
          <button type="button" className="btn btn-ghost ml-2 py-1.5" onClick={clearSession}>
            <LogOut size={14} /> Salir
          </button>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-[1600px] p-4 md:p-5">{children}</main>
    </>
  );
}
