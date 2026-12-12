#!/usr/bin/env bash
# Cambia la clave que usa WooCommerce para mandar pedidos, sin cortar la entrada.
#   bash cambiar-clave.sh          crea la clave nueva (la anterior sigue sirviendo)
#   bash cambiar-clave.sh cerrar   da de baja la anterior, cuando los dos snippets ya usan la nueva
set -euo pipefail

ENV=/var/www/animalia-repartos/backend/.env

actual() { grep "^$1=" "$ENV" | head -1 | cut -d= -f2- | tr -d '\r' || true; }
quitar() { sed -i "/^$1=/d" "$ENV"; }
agregar() { [ -z "$(tail -c1 "$ENV")" ] || echo >> "$ENV"; echo "$1=$2" >> "$ENV"; }

cp "$ENV" "/root/env-repartos.bak"
chmod 600 "/root/env-repartos.bak"

if [ "${1:-}" = "cerrar" ]; then
  quitar INTERNAL_API_KEY_ANTERIOR
  pm2 restart animalia-repartos --update-env >/dev/null
  echo "Listo: la clave anterior ya no sirve."
  exit 0
fi

if [ -n "$(actual INTERNAL_API_KEY_ANTERIOR)" ]; then
  echo "Ya hay un cambio de clave sin cerrar. La nueva es:"
  actual INTERNAL_API_KEY
  exit 0
fi

VIEJA=$(actual INTERNAL_API_KEY)
[ -n "$VIEJA" ] || { echo "No encontre INTERNAL_API_KEY en $ENV"; exit 1; }
NUEVA=$(openssl rand -hex 32)

quitar INTERNAL_API_KEY
agregar INTERNAL_API_KEY "$NUEVA"
agregar INTERNAL_API_KEY_ANTERIOR "$VIEJA"
pm2 restart animalia-repartos --update-env >/dev/null

echo "Clave nueva (pegala en los dos snippets de WordPress, no la mandes por chat):"
echo "$NUEVA"
