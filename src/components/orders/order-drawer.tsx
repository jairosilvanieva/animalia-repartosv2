"use client";

import { useState } from "react";
import { Printer, Trash2, X } from "lucide-react";
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { api, ApiError, type Order } from "@/lib/api";
import { orderNumber, orderTotal, PAYMENT_METHODS, shortTime, STATUSES, whatsappUrl } from "@/lib/orders";
import { cn } from "@/lib/utils";

type Row = { key: number; product_name: string; product_code?: string | null; quantity: number };

let rowKey = 0;
const emptyRow = (): Row => ({ key: ++rowKey, product_name: "", quantity: 1 });

export function OrderDrawer({ order, fallbackDate, onClose, onSaved }: {
  order: Order;
  fallbackDate: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    status: order.status,
    scheduled_delivery_date: order.scheduled_delivery_date?.slice(0, 10) || fallbackDate,
    address: order.address ?? "",
    between_streets: order.between_streets ?? "",
    time_window_start: shortTime(order.time_window_start),
    time_window_end: shortTime(order.time_window_end),
    customer_name: order.customer_name ?? "",
    phone: order.phone ?? "",
    dni: order.dni ?? "",
    payment_method: order.payment_method ?? "",
    total: orderTotal(order),
    paid: order.payment_status === "cobrado",
    internal_notes: order.internal_notes ?? "",
    priority: Boolean(order.priority),
  });
  const [rows, setRows] = useState<Row[]>(() =>
    order.items?.length
      ? order.items.map((item) => ({
          key: ++rowKey,
          product_name: item.product_name,
          product_code: item.product_code,
          quantity: Number(item.quantity || 1),
        }))
      : [emptyRow()],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const setRow = (key: number, changes: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...changes } : row)));

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const { paid, total, ...fields } = form;
    try {
      await api(`/orders/${order.id}`, {
        method: "PATCH",
        body: {
          ...fields,
          total: Number(total || 0),
          amount_to_collect: paid ? 0 : Number(total || 0),
          payment_status: paid ? "cobrado" : "a_cobrar",
          // Sin precios: el backend conserva el precio y el código de los productos que no cambian.
          items: rows
            .map((row) => ({ product_name: row.product_name.trim(), quantity: Number(row.quantity || 1) }))
            .filter((row) => row.product_name),
          store_id: 2,
          time_condition: "",
        },
      });
      onSaved();
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : "No se pudo guardar.");
      setSaving(false);
    }
  }

  const text = (label: string, key: "address" | "between_streets" | "customer_name" | "phone" | "dni") => (
    <label className="label">
      {label}
      <input className="field-input" value={form[key]} onChange={(event) => set(key, event.target.value)} />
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
              <DialogTitle className="text-lg font-bold">Editar pedido</DialogTitle>
            </div>
            <button type="button" className="btn btn-ghost p-2" onClick={onClose} aria-label="Cerrar">
              <X size={16} />
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {Object.entries(STATUSES).map(([value, status]) => (
              <button
                key={value}
                type="button"
                aria-pressed={form.status === value}
                className={cn("cursor-pointer rounded-full border border-line px-3 py-1 text-xs font-semibold text-ink-2", form.status === value && status.className)}
                onClick={() => set("status", value)}
              >
                {status.label}
              </button>
            ))}
          </div>

          <section className="grid gap-3 sm:grid-cols-2">
            <label className="label">
              Fecha de reparto
              <input className="field-input" type="date" value={form.scheduled_delivery_date} onChange={(e) => set("scheduled_delivery_date", e.target.value)} />
            </label>
            {text("Domicilio", "address")}
            {text("Entre calles", "between_streets")}
            <div className="grid grid-cols-2 gap-3">
              <label className="label">
                Desde
                <input className="field-input" type="time" value={form.time_window_start} onChange={(e) => set("time_window_start", e.target.value)} />
              </label>
              <label className="label">
                Hasta
                <input className="field-input" type="time" value={form.time_window_end} onChange={(e) => set("time_window_end", e.target.value)} />
              </label>
            </div>
            {text("Cliente", "customer_name")}
            {text("Teléfono", "phone")}
            {text("DNI", "dni")}
            {form.phone && (
              <div className="flex items-end gap-2">
                <a className="btn btn-ghost" href={`tel:${form.phone}`}>Llamar</a>
                <a className="btn btn-ghost" target="_blank" rel="noopener" href={whatsappUrl(form.phone, order.current_route_stop_order)}>WhatsApp</a>
              </div>
            )}
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <label className="label">
              Forma de pago
              <select className="field-input" value={form.payment_method} onChange={(e) => set("payment_method", e.target.value)}>
                <option value="">Sin definir</option>
                {!PAYMENT_METHODS.includes(form.payment_method) && form.payment_method && <option>{form.payment_method}</option>}
                {PAYMENT_METHODS.map((method) => <option key={method}>{method}</option>)}
              </select>
            </label>
            <label className="label">
              Total del pedido
              <input className="field-input" type="number" value={form.total} onChange={(e) => set("total", Number(e.target.value))} />
            </label>
            <label className="flex items-center gap-2 font-medium">
              <input type="checkbox" className="size-4 accent-brand" checked={form.paid} onChange={(e) => set("paid", e.target.checked)} />
              Pagado
            </label>
          </section>

          <section className="grid gap-2 rounded-lg border border-line bg-panel-2 p-3">
            <div className="flex items-center justify-between">
              <strong className="text-sm">Productos</strong>
              <button type="button" className="btn btn-ghost py-1.5 text-xs" onClick={() => setRows([...rows, emptyRow()])}>Agregar producto</button>
            </div>
            {rows.map((row) => (
              <div key={row.key} className="grid grid-cols-[72px_1fr_auto] items-end gap-2">
                <label className="label">
                  Cant.
                  <input className="field-input" type="number" min={1} value={row.quantity} onChange={(e) => setRow(row.key, { quantity: Number(e.target.value) })} />
                </label>
                <label className="label">
                  <span>Producto {row.product_code && <code className="text-info">{row.product_code}</code>}</span>
                  <input className="field-input" value={row.product_name} onChange={(e) => setRow(row.key, { product_name: e.target.value, product_code: null })} />
                </label>
                <button type="button" className="btn btn-ghost p-2.5" disabled={rows.length === 1} onClick={() => setRows(rows.filter((other) => other.key !== row.key))} aria-label="Eliminar producto">
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </section>

          {order.customer_note && (
            <div className="rounded-lg border border-warn/30 bg-warn/10 p-3">
              <p className="text-[11px] font-semibold tracking-wider text-warn uppercase">Nota del cliente (desde la web)</p>
              <p className="text-sm whitespace-pre-wrap">{order.customer_note}</p>
            </div>
          )}

          <label className="label">
            Observaciones internas
            <textarea className="field-input" rows={4} value={form.internal_notes} onChange={(e) => set("internal_notes", e.target.value)} />
          </label>
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" className="size-4 accent-brand" checked={form.priority} onChange={(e) => set("priority", e.target.checked)} />
            Pedido prioritario
          </label>

          {error && <p className="text-sm text-brand">{error}</p>}
          <div className="sticky bottom-0 -mx-6 -mb-6 flex gap-2 border-t border-line bg-panel px-6 py-4">
            <button type="submit" className="btn" disabled={saving}>{saving ? "Guardando…" : "Guardar cambios"}</button>
            <a className="btn btn-ghost" target="_blank" rel="noopener" href={`http://localhost:4200/imprimir/pedido/${order.id}`}>
              <Printer size={14} /> Imprimir
            </a>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
