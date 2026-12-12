#!/usr/bin/env bash
# Hace que la direccion de siempre muestre la app nueva. La vieja queda encendida para volver.
set -euo pipefail
source "$(dirname "$(readlink -f "$0")")/comun.sh"

CONF=$(conf_principal)
esperar http://127.0.0.1:3001/api/health
esperar http://127.0.0.1:4300/login

if grep -q 'proxy_pass http://127.0.0.1:4300;' "$CONF"; then
  echo "La direccion de siempre ya muestra la app nueva."
  exit 0
fi
cp "$CONF" "$BACKUP"
if ! node "$NUEVA/deploy/nginx-paralelo.cjs" pasar "$CONF" || ! nginx -t; then
  cp "$BACKUP" "$CONF"
  echo "No se pudo cambiar: se dejo como estaba."
  exit 1
fi
systemctl reload nginx

for path in /login /retiros /api/health /vencimientos/ /recordatorio-turnos/; do
  echo "$(codigo "https://$SITE$path")  $path"
done
echo "Listo: https://$SITE es la nueva. Para volver: bash $NUEVA/deploy/volver-a-vieja.sh"
