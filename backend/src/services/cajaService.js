import { env } from '../config/env.js';

// Responsable de caja = cajero de la sede en este momento, segun el Panel de horarios.
// Sin sede se usa la de repartos (PANEL_CAJA_SEDE).
// Nunca lanza error ni frena la operacion: si el Panel no responde devuelve status 'sin_dato'.
const TTL_MS = 60 * 1000;
const FAIL_TTL_MS = 30 * 1000;
const cache = new Map(); // sede -> { at, ttl, value }

// Sede del Panel de horarios segun el local del retiro.
export const PICKUP_SEDES = { 1: 'Constitución', 2: 'Sarmiento', 3: 'Güemes' };

export async function getCashierNow(sede) {
  const { baseUrl, cajaApiKey, timeoutMs } = env.panel;
  const cajaSede = sede || env.panel.cajaSede;
  if (!baseUrl || !cajaApiKey) return noData();

  const hit = cache.get(cajaSede);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value;

  let value;
  let ttl = TTL_MS;
  try {
    const response = await fetch(
      `${baseUrl}/api/caja/responsable?sede=${encodeURIComponent(cajaSede)}`,
      { headers: { 'X-API-Key': cajaApiKey }, signal: AbortSignal.timeout(timeoutMs) }
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    value = {
      employeeId: data.responsable?.empleado_id ?? null,
      name: data.responsable?.nombre ?? (data.cajeros?.length ? data.cajeros.map((c) => c.nombre).join(' / ') : null),
      status: data.motivo || 'sin_dato'
    };
  } catch (error) {
    console.error('[caja] no se pudo consultar el Panel:', error.message);
    value = noData();
    ttl = FAIL_TTL_MS;
  }
  cache.set(cajaSede, { at: Date.now(), ttl, value });
  return value;
}

function noData() {
  return { employeeId: null, name: null, status: 'sin_dato' };
}

// Para pruebas.
export function _resetCajaCache() {
  cache.clear();
}
