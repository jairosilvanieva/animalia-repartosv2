"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, Pause, Pencil, Play, Plus, X } from "lucide-react";
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { api, ApiError } from "@/lib/api";
import { useUser } from "@/lib/auth";
import { cn } from "@/lib/utils";

type Role = "administrador" | "local" | "chofer";
type Row = { id: number; name: string; email: string; role: Role; store_id: number | null; active: boolean; created_at?: string };
type Form = { mode: "crear" | "editar" | "clave"; id?: number; name: string; email: string; role: Role; store_id: number | null; password: string };

const STORES = [{ id: 1, name: "Constitución" }, { id: 2, name: "Sarmiento" }, { id: 3, name: "Roca" }];
const ROLES: Record<Role, string> = { administrador: "Administrador", local: "Local", chofer: "Chofer" };

function randomPassword() {
  const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => chars[n % chars.length]).join("");
}

export default function UsersPage() {
  const me = useUser();
  const [users, setUsers] = useState<Row[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const fail = (problem: unknown) => setMessage(problem instanceof ApiError ? problem.message : "No se pudo completar la acción.");

  const load = useCallback(async () => {
    try {
      setUsers(await api<Row[]>("/users"));
    } catch (problem) {
      fail(problem);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    setMessage("");
    const { mode, id, password, ...data } = form;
    const store_id = data.role === "local" ? data.store_id : null;
    try {
      if (mode === "clave") await api(`/users/${id}/reset-password`, { method: "POST", body: { password } });
      else if (mode === "crear") await api("/users", { method: "POST", body: { ...data, store_id, password } });
      else await api(`/users/${id}`, { method: "PATCH", body: { ...data, store_id } });
      setForm(null);
      load();
    } catch (problem) {
      fail(problem);
    }
    setSaving(false);
  }

  async function toggleActive(user: Row) {
    try {
      await api(`/users/${user.id}`, { method: "PATCH", body: { active: !user.active } });
      load();
    } catch (problem) {
      fail(problem);
    }
  }

  const open = (mode: Form["mode"], user?: Row) => {
    setMessage("");
    setForm({ mode, id: user?.id, name: user?.name ?? "", email: user?.email ?? "", role: user?.role ?? "local", store_id: user?.store_id ?? null, password: "" });
  };
  const set = (changes: Partial<Form>) => setForm((current) => current && { ...current, ...changes });

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Usuarios</h1>
          <p className="text-sm text-muted">Cuentas y roles. Solo administradores.</p>
        </div>
        <button type="button" className="btn" onClick={() => open("crear")}><Plus size={15} /> Nuevo usuario</button>
      </div>
      {message && !form && <p className="text-sm text-brand">{message}</p>}

      <div className="overflow-x-auto rounded-xl border border-line bg-panel">
        <table className="w-full min-w-[640px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-line bg-panel-2 text-left text-[11px] tracking-wider text-muted uppercase">
              {["Nombre", "Email", "Rol", "Estado", ""].map((column) => <th key={column} className="px-3 py-2.5 font-semibold">{column}</th>)}
            </tr>
          </thead>
          <tbody>
            {users?.map((user) => (
              <tr key={user.id} className={cn("border-b border-line last:border-b-0", !user.active && "opacity-55")}>
                <td className="px-3 py-2.5 font-semibold">{user.name}</td>
                <td className="px-3 py-2.5 text-ink-2">{user.email}</td>
                <td className="px-3 py-2.5">{ROLES[user.role]}{user.store_id ? ` · ${STORES.find((s) => s.id === user.store_id)?.name}` : ""}</td>
                <td className="px-3 py-2.5">
                  <span className={cn("mr-1.5 inline-block size-2 rounded-full", user.active ? "bg-ok" : "bg-muted")} />
                  {user.active ? "Activo" : "Inactivo"}
                </td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  <button type="button" className="btn btn-ghost p-1.5" onClick={() => open("editar", user)} aria-label="Editar" title="Editar"><Pencil size={14} /></button>{" "}
                  <button type="button" className="btn btn-ghost p-1.5" onClick={() => open("clave", user)} aria-label="Cambiar clave" title="Cambiar clave"><KeyRound size={14} /></button>{" "}
                  <button type="button" className="btn btn-ghost p-1.5" disabled={me?.id === user.id} onClick={() => toggleActive(user)} aria-label={user.active ? "Desactivar" : "Activar"} title={user.active ? "Desactivar" : "Activar"}>
                    {user.active ? <Pause size={14} /> : <Play size={14} />}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {form && (
        <Dialog open onOpenChange={(value) => !value && setForm(null)}>
          <DialogBackdrop />
          <DialogContent className="w-[min(440px,94vw)]">
            <form onSubmit={save} className="grid gap-3">
              <div className="flex items-center justify-between">
                <DialogTitle className="text-lg font-bold">
                  {form.mode === "crear" ? "Nuevo usuario" : form.mode === "editar" ? "Editar usuario" : `Nueva clave para ${form.name}`}
                </DialogTitle>
                <button type="button" className="btn btn-ghost p-1.5" onClick={() => setForm(null)} aria-label="Cerrar"><X size={15} /></button>
              </div>
              {form.mode !== "clave" && (
                <>
                  <label className="label">Nombre completo<input className="field-input" required value={form.name} onChange={(e) => set({ name: e.target.value })} /></label>
                  <label className="label">Email<input className="field-input" type="email" required value={form.email} onChange={(e) => set({ email: e.target.value })} /></label>
                  <label className="label">
                    Rol
                    <select className="field-input" value={form.role} onChange={(e) => set({ role: e.target.value as Role })}>
                      {Object.entries(ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  {form.role === "local" && (
                    <label className="label">
                      Local
                      <select className="field-input" value={form.store_id ?? ""} onChange={(e) => set({ store_id: e.target.value ? Number(e.target.value) : null })}>
                        <option value="">Seleccionar</option>
                        {STORES.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
                      </select>
                    </label>
                  )}
                </>
              )}
              {form.mode !== "editar" && (
                <label className="label">
                  Clave (mínimo 6)
                  <span className="flex gap-2">
                    <input className="field-input" required minLength={6} autoComplete="off" value={form.password} onChange={(e) => set({ password: e.target.value })} />
                    <button type="button" className="btn btn-ghost" onClick={() => set({ password: randomPassword() })}>Generar</button>
                  </span>
                </label>
              )}
              {form.mode === "clave" && <p className="text-xs text-muted">Copiá la clave antes de guardar: no se vuelve a mostrar.</p>}
              {message && <p className="text-sm text-brand">{message}</p>}
              <button className="btn" disabled={saving}>{saving ? "Guardando…" : "Guardar"}</button>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
