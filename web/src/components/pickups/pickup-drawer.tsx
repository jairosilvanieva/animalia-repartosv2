"use client";

import { useState } from "react";
import { Plus, Printer, Trash2, X } from "lucide-react";
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { api, ApiError, type Order } from "@/lib/api";
import { orderNumber, orderTotal, PAYMENT_METHODS } from "@/lib/orders";
import { PICKUP_STATUSES, PICKUP_STORES } from "@/lib/pickups";
import { cn } from "@/lib/utils";

type Row = { key: number; product_name: string; product_code?: string | null; quantity: number };

let rowKey = 0;
const emptyRow = (): Row => ({ key: ++rowKey, product_name: "", quantity: 1 });

export function PickupDrawer({ order, onClose, onSaved }: { order: Order; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    status: order.status ?? "pendiente",
    store_id: order.store_id ?? (null as number | null),
    scheduled_delivery_date: order.scheduled_delivery_date?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    customer_name: order.customer_name ?? "",
    phone: order.phone ?? "",
    dni: order.dni ?? "",
    payment_method: order.payment_method ?? "",
    total: order ? orderTotal(order) : 0,
    paid: order.payment_status === "cobrado",
    internal_notes: order.internal_notes ?? "",
  });
  const [rows, setRows] = useState<Row[]>(() =>
    order.items?.length
      ? order.items.map((item) => ({ key: ++rowKey, product_name: item.product_name, product_code: item.product_code, quantity: Number(item.quantity || 1) }))
      : [emptyRow()],
  );
  const [saving, setSaving] = useState(false);
  const [entered, setEntered] = useState(Boolean(order.facturado));
  const [error, setError] = useState("");

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const setRow = (key: number, changes: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...changes } : row)));

  // Se guarda en el momento, igual que la casilla de la tabla.
  async function toggleSystem() {
    setError("");
    try {
      await api(`/orders/${order.id}/system-entry`, { method: entered ? "DELETE" : "POST" });
      setEntered(!entered);
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : "No se pudo actualizar el sistema.");
    }
  }

  function chooseStatus(status: string) {
    if (status === "entregado" && !entered && !form.paid) return setError("Primero pasalo a sistema: después se puede marcar como retirado.");
    setError("");
    set("status", status);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form.customer_name.trim()) return setError("El nombre del cliente es obligatorio.");
    if (!form.store_id) return setError("Seleccioná el local de retiro.");
    setSaving(true);
    setError("");
    const total = Number(form.total || 0);
    const items = rows
      .map((row) => ({ product_name: row.product_name.trim(), quantity: Number(row.quantity || 1) }))
      .filter((row) => row.product_name);
    try {
      const { paid, ...fields } = form;
      await api(`/orders/${order.id}`, {
        method: "PATCH",
        body: { ...fields, total, amount_to_collect: paid ? 0 : total, payment_status: paid ? "cobrado" : "a_cobrar", items },
      });
      onSaved();
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : "No se pudo guardar.");
      setSaving(false);
    }
  }

  const text = (label: string, key: "customer_name" | "phone" | "dni") => (
    <label className="label">
      {label}
      <input className="field-input" value={form[key]} onChange={(e) => set(key, e.target.value)} />
    </label>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogBackdrop />
      <DialogContent
        initialFocus="content"
        className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-[min(560px,100vw)] max-w-none translate-x-0 translate-y-0 overflow-y-auto rounded-none border-l border-line bg-panel p-0"
      >
        <form onSubmit={save} className="grid gap-5 p-6">
          <div className="flex items-start justify-between border-b border-line pb-4">
            <div>
              <p className="text-[11px] font-semibold tracking-wider text-muted uppercase">Pedido {orderNumber(order)}</p>
              <DialogTitle className="text-lg font-bold">Editar retiro</DialogTitle>
            </div>
            <button type="button" className="btn btn-ghost p-2" onClick={onClose} aria-label="Cerrar"><X size={16} /></button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {Object.entries(PICKUP_STATUSES).map(([value, status]) => (
              <button
                key={value}
                type="button"
                aria-pressed={form.status === value}
                className={cn("cursor-pointer rounded-full border border-line px-3 py-1 text-xs font-semibold text-ink-2", form.status === value && status.className)}
                onClick={() => chooseStatus(value)}
              >
                {status.label}
              </button>
            ))}
            <button type="button" className={cn("btn ml-auto py-1 text-xs", entered && "btn-ghost text-ok")} onClick={toggleSystem}>
              {entered ? "✓ Pasado a sistema" : "Pasar a sistema"}
            </button>
          </div>

          {error && <p className="rounded-lg border border-brand/40 bg-brand/10 px-3 py-2 text-sm" role="alert">{error}</p>}

          <section className="grid gap-3 sm:grid-cols-2">
            <label className="label">
              Local de retiro *
              <select className="field-input" value={form.store_id ?? ""} onChange={(e) => set("store_id", e.target.value ? Number(e.target.value) : null)}>
                <option value="">Seleccioná</option>
                {PICKUP_STORES.map((store) => <option key={store.id} value={store.id}>{store.label}</option>)}
              </select>
            </label>
            <label className="label">
              Fecha de retiro
              <input className="field-input" type="date" value={form.scheduled_delivery_date} onChange={(e) => set("scheduled_delivery_date", e.target.value)} />
            </label>
            {text("Cliente *", "customer_name")}
            {text("Teléfono", "phone")}
            {text("DNI", "dni")}
          </section>
          {form.phone && <a className="btn btn-ghost justify-self-start" href={`tel:${form.phone}`}>Llamar</a>}

          <section className="grid gap-3 sm:grid-cols-2">
            <label className="label">
              Forma de pago
              <select className="field-input" value={form.payment_method} onChange={(e) => set("payment_method", e.target.value)}>
                <option value="">Sin definir</option>
                {PAYMENT_METHODS.map((method) => <option key={method}>{method}</option>)}
              </select>
            </label>
            <label className="label">
              Total del pedido
              <input className="field-input" type="number" step="0.01" value={form.total} onChange={(e) => set("total", Number(e.target.value))} />
            </label>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="size-4 accent-brand" checked={form.paid} onChange={(e) => set("paid", e.target.checked)} />
              Ya está pagado
            </label>
          </section>

          <section className="grid gap-2">
            <p className="text-xs font-bold tracking-wider text-muted uppercase">Productos</p>
            {rows.map((row) => (
              <div key={row.key} className="grid grid-cols-[72px_1fr_40px] items-center gap-2">
                <input className="field-input" type="number" min={1} aria-label="Cantidad" value={row.quantity} onChange={(e) => setRow(row.key, { quantity: Number(e.target.value) })} />
                <div>
                  <input className="field-input" aria-label="Producto" value={row.product_name} onChange={(e) => setRow(row.key, { product_name: e.target.value, product_code: null })} />
                  {row.product_code && <p className="mt-1 text-xs text-muted">Código <code className="text-info">{row.product_code}</code></p>}
                </div>
                <button type="button" className="btn btn-ghost p-2.5" disabled={rows.length === 1} onClick={() => setRows(rows.filter((other) => other.key !== row.key))} aria-label="Eliminar producto"><Trash2 size={15} /></button>
              </div>
            ))}
            <button type="button" className="btn btn-ghost justify-self-start" onClick={() => setRows([...rows, emptyRow()])}><Plus size={15} /> Agregar producto</button>
          </section>

          {order.customer_note && (
            <div className="rounded-lg border border-warn/30 bg-warn/10 p-3 text-sm whitespace-pre-wrap">💬 {order.customer_note}</div>
          )}
          <label className="label">
            Observaciones internas
            <textarea className="field-input" rows={3} value={form.internal_notes} onChange={(e) => set("internal_notes", e.target.value)} />
          </label>

          <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-line bg-panel py-3">
            <button className="btn" disabled={saving}>{saving ? "Guardando…" : "Guardar cambios"}</button>
            <a className="btn btn-ghost" href={`/imprimir/pedido/${order.id}`} target="_blank" rel="noopener"><Printer size={14} /> Imprimir</a>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
