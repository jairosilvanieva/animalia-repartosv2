"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { clearSession, isStaff, useUser } from "@/lib/auth";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/repartos", label: "Pedidos", ready: true },
  { href: "/cargar", label: "Carga manual", ready: false },
  { href: "/rutas", label: "Rutas", ready: false },
  { href: "/informes", label: "Informes", ready: false },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const user = useUser();
  const pathname = usePathname();
  const router = useRouter();
  const inLogin = pathname === "/login";

  useEffect(() => {
    if (user === null && !inLogin) router.replace("/login");
  }, [user, inLogin, router]);

  if (inLogin) return <main>{children}</main>;
  if (!user) return null;

  return (
    <>
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-bg/85 px-5 py-2.5 backdrop-blur">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-horizontal.png" alt="Animalia" className="h-8 w-auto" />
        <nav className="flex flex-wrap items-center gap-1 text-[13px] font-medium">
          {LINKS.map((link) =>
            link.ready ? (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "rounded-md px-3 py-1.5 text-ink-2 hover:bg-panel-2 hover:text-ink",
                  pathname === link.href && "bg-panel-2 text-ink",
                )}
              >
                {link.label}
              </Link>
            ) : (
              <span key={link.href} className="cursor-default px-3 py-1.5 text-muted/60" title="Todavía en la app actual">
                {link.label}
              </span>
            ),
          )}
          <span className="ml-3 text-muted">{user.name}</span>
          <button type="button" className="btn btn-ghost ml-2 py-1.5" onClick={clearSession}>
            <LogOut size={14} /> Salir
          </button>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-[1600px] p-5">
        {isStaff(user) ? children : <p className="text-muted">La vista del chofer todavía está en la app actual.</p>}
      </main>
    </>
  );
}
