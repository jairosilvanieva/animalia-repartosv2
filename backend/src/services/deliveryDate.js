// Fecha de reparto de un pedido de la web, segun la hora en que entra (hora de Argentina):
// despues de las 21:00 (cierre del local) va al dia siguiente, y nunca a un domingo (pasa al lunes).
// Si el cliente eligio una fecha mas adelante, se respeta.
const CLOSING_HOUR = 21;

const argentinaClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23'
});

function addDay(date) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

function skipSunday(date) {
  return new Date(`${date}T00:00:00Z`).getUTCDay() === 0 ? addDay(date) : date;
}

export function webDeliveryDate(requested, now = new Date()) {
  const parts = Object.fromEntries(argentinaClock.formatToParts(now).map((p) => [p.type, p.value]));
  let earliest = `${parts.year}-${parts.month}-${parts.day}`;
  if (Number(parts.hour) >= CLOSING_HOUR) earliest = addDay(earliest);

  const chosen = /^\d{4}-\d{2}-\d{2}$/.test(requested || '') && requested > earliest ? requested : earliest;
  return skipSunday(chosen);
}
