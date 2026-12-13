#!/usr/bin/env bash
# Trae lo ultimo de GitHub a la app nueva y la reinicia. Tambien activa HTTP/2 (una sola vez).
# Mientras compila la pantalla (unos minutos) la app puede fallar a ratos: correr fuera de horario.
set -euo pipefail

principal() {
  git -C "$APP" pull --ff-only
  # shellcheck source=comun.sh
  source "$APP/deploy/comun.sh"

  echo "== Servidor"
  (cd "$APP/backend" && npm ci --omit=dev)
  pm2 restart animalia-repartos-nuevo >/dev/null
  esperar http://127.0.0.1:3001/api/health

  echo "== Pantalla"
  local PNPM="npx --yes pnpm@12.25.1"
  (cd "$APP/web" && $PNPM install --frozen-lockfile && API_URL=http://127.0.0.1:3001 $PNPM build)
  pm2 restart animalia-repartos-web >/dev/null
  esperar http://127.0.0.1:4300/login

  echo "== HTTP/2"
  activar_http2

  echo "$(codigo "https://$SITE/login")  /login"
  echo "$(codigo "https://$SITE/api/health")  /api/health"
  echo "Listo."
}

# Agrega "http2" a las lineas "listen 443 ssl" de la configuracion de reparto.
activar_http2() {
  local CONF COPIA="$RESPALDOS/nginx-antes-http2.bak"
  CONF=$(conf_principal)
  if grep -qE '^[[:space:]]*listen[^;#]*443 ssl[^;#]*http2' "$CONF"; then
    echo "Ya estaba activado."
    return 0
  fi
  cp "$CONF" "$COPIA"
  sed -i -E 's/^([[:space:]]*listen[[:space:]]+(\[::\]:)?443 ssl)([^;]*);/\1 http2\3;/' "$CONF"
  if ! nginx -t; then
    cp "$COPIA" "$CONF"
    echo "nginx no acepto el cambio: se dejo como estaba."
    return 0
  fi
  systemctl reload nginx
  echo "Activado."
}

APP=$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)
principal
exit 0
