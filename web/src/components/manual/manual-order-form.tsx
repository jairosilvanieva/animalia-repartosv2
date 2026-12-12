"use client";

import { useEffect, useState } from "react";
import { ClipboardPaste, Plus, Trash2 } from "lucide-react";
import { ProductInput, type SystemProduct } from "@/components/manual/product-input";
import { api, ApiError } from "@/lib/api";
import { defaultDeliveryDate, PAYMENT_METHODS } from "@/lib/orders";
import { parsePaste } from "@/lib/paste";
import { PICKUP_STORES } from "@/lib/pickups";

type Catalog = { total: number; synced_at: string | null; configured: boolean; error: string | null };
type Row = { key: number; product_id: number | null; product_code: string | null; product_name: string; quantity: number; unit_price: number };

let rowKey = 0;
const emptyRow = (): Row => ({ key: ++rowKey, product_id: null, product_code: null, product_name: "", quantity: 1, unit_price: 0 });

const emptyForm = () => ({
  cliente: "",
  dni: "",
  store_id: "",
  fecha_reparto: defaultDeliveryDate(),
  telefono: "",
  domicilio: "",
  entre_calles: "",
  forma_pago: "",
  pagado: false,
  rango_horario_desde: "",
  rango_horario_hasta: "",
  observaciones: "",
  estado: "pendiente",
});

// La misma pantalla carga repartos y retiros en local.
export function ManualOrderForm({ pickup = false }: { pickup?: boolean }) {
  const [form, setForm] = useState(emptyForm);
  const [rows, setRows] = useState<Row[]>(() => [emptyRow()]);
  // null = el total se calcula con los productos; si se escribe a mano, no se pisa.
  const [typedTotal, setTypedTotal] = useState<number | null>(null);
  const [paste, setPaste] = useState("");
  const [pasteMessage, setPasteMessage] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    api<Catalog>("/products/status").then(setCatalog).catch(() => setCatalog(null));
  }, []);

  const total = typedTotal ?? Math.round(rows.reduce((sum, row) => sum + row.unit_price * row.quantity, 0) * 100) / 100;
  const set = <K extends keyof ReturnType<typeof emptyForm>>(key: K, value: ReturnType<typeof emptyForm>[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const setRow = (key: number, changes: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...changes } : row)));

  function autocomplete() {
    if (!paste.trim()) return setPasteMessage("Pegá primero el pedido de WhatsApp.");
    const data = parsePaste(paste);
    setForm((current) => ({
      ...current,
      cliente: data.cliente ?? current.cliente,
      dni: data.dni ?? current.dni,
      store_id: data.store_id ? String(data.store_id) : current.store_id,
      telefono: data.telefono ?? current.telefono,
      domicilio: data.domicilio ?? current.domicilio,
      forma_pago: data.forma_pago ?? current.forma_pago,
      observaciones: data.observaciones ?? current.observaciones,
      rango_horario_desde: data.desde ?? current.rango_horario_desde,
      rango_horario_hasta: data.hasta ?? current.rango_horario_hasta,
      fecha_reparto: data.fecha_reparto ?? current.fecha_reparto,
    }));
    if (data.total) setTypedTotal(data.total);
    if (data.productos.length) setRows(data.productos.map((product) => ({ ...emptyRow(), ...product })));
    const ready = `Listo: ${data.productos.length} producto(s). Revisá los campos y tocá Guardar.`;
    if (!pickup) return setPasteMessage(data.esRetiro ? "Es un RETIRO en sucursal: cargalo en Retiros." : ready);
    setPasteMessage(
      data.store_id
        ? ready
        : data.domicilio || /env[ií]o a domicilio/i.test(paste)
          ? "Parece un ENVÍO a domicilio: cargalo en la Carga manual de Repartos."
          : "No detecté la sucursal. Elegila a mano y revisá antes de guardar.",
    );
  }

  async function sync() {
    setSyncing(true);
    try {
      setCatalog(await api<Catalog>("/products/sync", { method: "POST" }));
    } catch (problem) {
      setMessage(problem instanceof ApiError ? problem.message : "No se pudo actualizar la lista.");
    }
    setSyncing(false);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const { dni, store_id, ...fields } = form;
      const delivery = pickup
        ? { tipo: "retiro", store_id: Number(store_id), domicilio: "Retiro en local", entre_calles: "", rango_horario_desde: "", rango_horario_hasta: "" }
        : {};
      const created = await api<{ id: number }>("/orders/manual", {
        method: "POST",
        body: {
          ...fields,
          ...delivery,
          total,
          productos: rows
            .filter((row) => row.product_name.trim())
            .map((row) => ({
              product_id: row.product_id,
              product_name: row.product_name.trim(),
              quantity: row.quantity || 1,
              unit_price: row.unit_price,
              total: row.unit_price * (row.quantity || 1),
            })),
        },
      });
      // El alta manual no recibe DNI: se guarda aparte para que no se pierda.
      if (dni.trim()) await api(`/orders/${created.id}`, { method: "PATCH", body: { dni: dni.trim() } });
      setForm(emptyForm());
      setRows([emptyRow()]);
      setTypedTotal(null);
      setPaste("");
      setPasteMessage("");
      setMessage("Pedido guardado.");
    } catch (problem) {
      setMessage(problem instanceof ApiError ? problem.message : "No hay conexión con el servidor.");
    }
    setSaving(false);
  }

  const text = (label: string, key: "cliente" | "dni" | "telefono" | "domicilio" | "entre_calles", required = false) => (
    <label className="label">
      {label}
      <input className="field-input" required={required} value={form[key]} onChange={(e) => set(key, e.target.value)} />
    </label>
  );

  return (
    <form onSubmit={save} className="grid gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Carga manual</h1>
        <p className="text-sm text-muted">
          {pickup ? "Pedidos que el cliente retira por una sucursal." : "Ventas telefónicas, WhatsApp o pedidos internos. Salen desde Sarmiento 2790."}
        </p>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[1fr_380px]">
        <div className="grid gap-5">
          <section className="grid gap-4 rounded-xl border border-line bg-panel p-5 md:grid-cols-2">
            <h2 className="text-xs font-bold tracking-wider text-muted uppercase md:col-span-2">{pickup ? "Cliente y retiro" : "Cliente y entrega"}</h2>
            {text("Cliente", "cliente", true)}
            {text("Teléfono", "telefono")}
            {pickup ? (
              <>
                {text("DNI", "dni")}
                <label className="label">
                  Local de retiro
                  <select className="field-input" required value={form.store_id} onChange={(e) => set("store_id", e.target.value)}>
                    <option value="">Seleccioná</option>
                    {PICKUP_STORES.map((store) => <option key={store.id} value={store.id}>{store.label}</option>)}
                  </select>
                </label>
                <label className="label">
                  Fecha de retiro
                  <input className="field-input" type="date" required value={form.fecha_reparto} onChange={(e) => set("fecha_reparto", e.target.value)} />
                </label>
              </>
            ) : (
              <>
                {text("Domicilio", "domicilio", true)}
                {text("Entre calles", "entre_calles")}
                <label className="label">
                  Fecha de reparto
                  <input className="field-input" type="date" required value={form.fecha_reparto} onChange={(e) => set("fecha_reparto", e.target.value)} />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="label">
                    Desde
                    <input className="field-input" type="time" value={form.rango_horario_desde} onChange={(e) => set("rango_horario_desde", e.target.value)} />
                  </label>
                  <label className="label">
                    Hasta
                    <input className="field-input" type="time" value={form.rango_horario_hasta} onChange={(e) => set("rango_horario_hasta", e.target.value)} />
                  </label>
                </div>
              </>
            )}
          </section>

          <section className="grid gap-3 rounded-xl border border-line bg-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold tracking-wider text-muted uppercase">Productos</h2>
              {catalog && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  {catalog.total ? `${catalog.total.toLocaleString("es-AR")} productos · actualizada ${catalog.synced_at}` : "Todavía no se bajó la lista de productos."}
                  {catalog.configured && (
                    <button type="button" className="btn btn-ghost py-1 text-xs" onClick={sync} disabled={syncing}>
                      {syncing ? "Actualizando…" : "Actualizar productos"}
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="hidden grid-cols-[80px_1fr_130px_40px] gap-3 text-xs font-semibold text-muted sm:grid">
              <span>Cantidad</span><span>Producto</span><span>Precio unitario</span><span />
            </div>
            {rows.map((row) => (
              <div key={row.key} className="grid items-start gap-3 sm:grid-cols-[80px_1fr_130px_40px]">
                <input className="field-input" type="number" min={1} aria-label="Cantidad" value={row.quantity} onChange={(e) => setRow(row.key, { quantity: Number(e.target.value) })} />
                <div>
                  <ProductInput
                    value={row.product_name}
                    onType={(product_name) => setRow(row.key, { product_name, product_id: null, product_code: null })}
                    onPick={(product: SystemProduct) =>
                      setRow(row.key, {
                        product_id: product.product_id,
                        product_code: product.product_code,
                        product_name: product.product_name,
                        unit_price: product.unit_price,
                      })
                    }
                  />
                  {row.product_code && <p className="mt-1 text-xs text-muted">Código <code className="text-info">{row.product_code}</code></p>}
                </div>
                <input className="field-input" type="number" min={0} step="0.01" aria-label="Precio unitario" value={row.unit_price} onChange={(e) => setRow(row.key, { unit_price: Number(e.target.value) })} />
                <button type="button" className="btn btn-ghost p-2.5" disabled={rows.length === 1} onClick={() => setRows(rows.filter((other) => other.key !== row.key))} aria-label="Eliminar producto">
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <button type="button" className="btn btn-ghost justify-self-start" onClick={() => setRows([...rows, emptyRow()])}>
              <Plus size={15} /> Agregar producto
            </button>
          </section>

          <section className="grid gap-4 rounded-xl border border-line bg-panel p-5 md:grid-cols-3">
            <h2 className="text-xs font-bold tracking-wider text-muted uppercase md:col-span-3">Pago</h2>
            <label className="label">
              Forma de pago
              <select className="field-input" value={form.forma_pago} onChange={(e) => set("forma_pago", e.target.value)}>
                <option value="">Sin definir</option>
                {PAYMENT_METHODS.map((method) => <option key={method}>{method}</option>)}
              </select>
            </label>
            <label className="label">
              Total del pedido
              <input className="field-input" type="number" step="0.01" value={total} onChange={(e) => setTypedTotal(Number(e.target.value))} />
            </label>
            <label className="label">
              Estado
              <select className="field-input" value={form.estado} onChange={(e) => set("estado", e.target.value)}>
                <option value="pendiente">Pendiente</option>
                {pickup ? (
                  <option value="faltan_productos">Faltan productos</option>
                ) : (
                  <>
                    <option value="en_camino">En camino</option>
                    <option value="entregado">Entregado</option>
                    <option value="no_entregado">No entregado</option>
                    <option value="cancelado">Cancelado</option>
                  </>
                )}
              </select>
            </label>
            <label className="flex items-center gap-2 font-medium">
              <input type="checkbox" className="size-4 accent-brand" checked={form.pagado} onChange={(e) => set("pagado", e.target.checked)} />
              Pagado
            </label>
            <label className="label md:col-span-3">
              Observaciones
              <textarea className="field-input" rows={3} value={form.observaciones} onChange={(e) => set("observaciones", e.target.value)} />
            </label>
          </section>

          <div className="flex items-center gap-4">
            <button className="btn px-6 py-2.5" disabled={saving}>{saving ? "Guardando…" : "Guardar pedido"}</button>
            {message && <p className="text-sm text-ink-2" role="status">{message}</p>}
          </div>
        </div>

        <aside className="grid gap-3 rounded-xl border border-line bg-panel p-5 xl:sticky xl:top-20">
          <h2 className="flex items-center gap-2 text-sm font-bold"><ClipboardPaste size={15} /> Pegar pedido de WhatsApp</h2>
          <p className="text-xs text-muted">Pegá el mensaje y tocá Autocompletar. Después revisá los campos.</p>
          <textarea
            className="field-input"
            rows={10}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder={"Nombre: ...\nTeléfono: ...\nDirección: ...\nForma de pago / promoción:\n...\nProductos:\n..."}
          />
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={autocomplete}>Autocompletar</button>
            <button type="button" className="btn btn-ghost" onClick={() => { setPaste(""); setPasteMessage(""); }}>Limpiar</button>
          </div>
          {pasteMessage && <p className="text-xs font-semibold text-warn">{pasteMessage}</p>}
        </aside>
      </div>
    </form>
  );
}
