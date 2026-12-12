// Toma un pedido pegado de WhatsApp. Solo completa campos: nunca guarda.
export type Pasted = {
  cliente?: string;
  telefono?: string;
  dni?: string;
  store_id?: number;
  domicilio?: string;
  forma_pago?: string;
  total?: number;
  observaciones?: string;
  desde?: string;
  hasta?: string;
  fecha_reparto?: string;
  productos: { product_name: string; quantity: number }[];
  esRetiro: boolean;
};

export function parsePaste(text: string): Pasted {
  const grab = (pattern: RegExp) => text.match(pattern)?.[1].trim() ?? "";
  const domicilio = grab(/Direcci[oó]n:\s*(.+)/i);
  const notas = grab(/Notas\s*\/\s*Horario:\s*(.+)/i);

  // Forma de pago: la primera línea no vacía después del encabezado.
  const lines = text.split(/\r?\n/);
  const header = lines.findIndex((line) => /forma de pago/i.test(line));
  const payLine = header >= 0 ? (lines.slice(header + 1).find((line) => line.trim()) ?? "") : "";

  const rawTotal = grab(/Total estimado[^$]*\$?\s*([\d.,]+)/i);
  // Formato argentino: "." separa miles y "," decimales.
  const total = Number(rawTotal.replace(/\./g, "").replace(",", ".").replace(/[^0-9.]/g, "")) || 0;

  const range = notas.match(/(\d{1,2})\s*(?:-|a)\s*(\d{1,2})\s*h/i);
  const day = notas.match(/(\d{1,2})\/(\d{1,2})/);

  const productos: Pasted["productos"] = [];
  const pattern = /Producto:\s*(.+?)[\r\n]+\s*Cantidad:\s*(\d+)/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) productos.push({ product_name: match[1].trim(), quantity: Number(match[2]) || 1 });

  return {
    cliente: grab(/Nombre:\s*(.+)/i) || undefined,
    telefono: grab(/Tel[eé]fono:\s*(.+)/i) || undefined,
    domicilio: domicilio || undefined,
    dni: grab(/DNI:\s*(.+)/i) || undefined,
    store_id: detectStore(text),
    forma_pago: mapPayment(payLine) || undefined,
    total: total || undefined,
    observaciones: notas || undefined,
    desde: range ? `${range[1].padStart(2, "0")}:00` : undefined,
    hasta: range ? `${range[2].padStart(2, "0")}:00` : undefined,
    fecha_reparto: day ? `${new Date().getFullYear()}-${day[2].padStart(2, "0")}-${day[1].padStart(2, "0")}` : undefined,
    productos,
    esRetiro: /retira en/i.test(text) && !domicilio,
  };
}

// "Retira en Suc Constitución" -> id de sucursal. Mismo criterio que el backend.
function detectStore(text: string) {
  const t = text.toLowerCase();
  if (t.includes("constituc")) return 1;
  if (t.includes("sarmiento") || t.includes("garay")) return 2;
  if (t.includes("guemes") || t.includes("güemes") || t.includes("roca")) return 3;
  return undefined;
}

function mapPayment(line: string) {
  const t = line.toLowerCase();
  if (!t) return "";
  if (t.includes("bbva") && t.includes("modo")) return "BBVA + MODO";
  if (t.includes("bbva") && t.includes("40")) return "BBVA tarjeta - 40%";
  if (t.includes("bbva") && t.includes("10%")) return "BBVA 10% + 3 cuotas";
  if (t.includes("galicia") && t.includes("modo")) return "Galicia + MODO";
  if (t.includes("galicia")) return "Galicia tarjeta fisica";
  if (t.includes("cuenta dni")) return "Cuenta DNI";
  if (t.includes("provincia")) return "Bco. Provincia credito";
  if (t.includes("modo")) return "MODO - 15%";
  if (t.includes("efectivo")) return "Efectivo";
  if (t.includes("transferencia") || t.includes("mercado pago")) return "Mercado Pago / Transf.";
  if (t.includes("1 pago")) return "Tarjeta 1 pago";
  if (t.includes("3 cuota")) return "Tarjeta 3 cuotas";
  if (t.includes("local")) return "Pago en local";
  return "";
}
