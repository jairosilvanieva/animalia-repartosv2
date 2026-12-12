"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { api } from "@/lib/api";
import { setSession, type User } from "@/lib/auth";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setLoading(true);
    setError("");
    try {
      const data = await api<{ token: string; user: User }>("/auth/login", {
        method: "POST",
        body: { email: form.get("email"), password: form.get("password") },
      });
      setSession(data.token, data.user);
      router.replace(data.user.role === "chofer" ? "/chofer" : "/repartos");
    } catch {
      setError("Email o contraseña incorrectos.");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={login} className="mx-auto mt-[12vh] grid w-full max-w-sm gap-4 rounded-2xl border border-line bg-panel p-7">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-horizontal.png" alt="Animalia" className="h-10 w-auto justify-self-center" />
      <h1 className="text-center text-xl font-bold">Ingresar</h1>
      <label className="label">
        Email
        <input className="field-input" type="email" name="email" required autoComplete="username" />
      </label>
      <label className="label">
        Contraseña
        <span className="relative">
          <input className="field-input pr-10" type={showPassword ? "text" : "password"} name="password" required autoComplete="current-password" />
          <button
            type="button"
            className="absolute inset-y-0 right-0 grid w-10 cursor-pointer place-items-center text-muted"
            onClick={() => setShowPassword(!showPassword)}
            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </span>
      </label>
      <button className="btn" disabled={loading}>{loading ? "Ingresando…" : "Entrar"}</button>
      {error && <p className="text-center text-sm text-brand">{error}</p>}
    </form>
  );
}
