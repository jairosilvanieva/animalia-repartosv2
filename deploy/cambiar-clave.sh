#!/usr/bin/env bash
# Cambia la clave que usa WooCommerce para mandar pedidos, sin cortar la entrada.
# Se corre DESPUES de pasar a la app nueva.
#   bash cambiar-clave.sh          crea la clave nueva (la anterior sigue sirviendo)
#   bash cambiar-clave.sh cerrar   da de baja la anterior, cuando los dos snippets ya usan la nueva
set -euo pipefail
source "$(dirname "$(readlink -f "$0")")/comun.sh"

ENV="$NUEVA/backend/.env"

grep -q 'proxy_pass http://127.0.0.1:4300;' "$(conf_principal)" \
  || { echo "Primero hay que pasar a la app nueva (pasar-a-nueva.sh): la web todavia entra por la vieja."; exit 1; }

actual() { grep "^$1=" "$ENV" | tail -1 | cut -d= -f2- | tr -d '\r' || true; }
quitar() { sed -i "/^$1=/d" "$ENV"; }
agregar() { [ -z "$(tail -c1 "$ENV")" ] || echo >> "$ENV"; echo "$1=$2" >> "$ENV"; }

cp "$ENV" "$RESPALDOS/env-repartos.bak"
chmod 600 "$RESPALDOS/env-repartos.bak"

if [ "${1:-}" = "cerrar" ]; then
  quitar INTERNAL_API_KEY_ANTERIOR
  pm2 restart animalia-repartos-nuevo >/dev/null
  echo "Listo: la clave anterior ya no sirve."
  exit 0
fi

if [ -n "$(actual INTERNAL_API_KEY_ANTERIOR)" ]; then
  echo "Ya hay un cambio de clave sin cerrar. La nueva es:"
  actual INTERNAL_API_KEY
  exit 0
fi

VIEJA_CLAVE=$(actual INTERNAL_API_KEY)
[ -n "$VIEJA_CLAVE" ] || { echo "No encontre INTERNAL_API_KEY en $ENV"; exit 1; }
NUEVA_CLAVE=$(openssl rand -hex 32)

quitar INTERNAL_API_KEY
agregar INTERNAL_API_KEY "$NUEVA_CLAVE"
agregar INTERNAL_API_KEY_ANTERIOR "$VIEJA_CLAVE"
pm2 restart animalia-repartos-nuevo >/dev/null

echo "Clave nueva (pegala en los dos snippets de WordPress, no la mandes por chat):"
echo "$NUEVA_CLAVE"
