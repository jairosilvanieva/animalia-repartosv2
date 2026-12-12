#!/usr/bin/env bash
# Vuelve a mostrar la app anterior (Angular). No toca la base de datos ni el backend.
set -euo pipefail

SITE=reparto.animalia.com.ar
BACKUP=/root/nginx-reparto.bak

[ -f "$BACKUP" ] || { echo "No hay respaldo de nginx: la app nueva nunca se publico."; exit 1; }
CONF=$(readlink -f "$(grep -Rl "$SITE" /etc/nginx/sites-enabled /etc/nginx/conf.d 2>/dev/null | head -1)")
cp "$BACKUP" "$CONF"
nginx -t
systemctl reload nginx
pm2 stop animalia-repartos-web || true
pm2 save
echo "Listo: se ve la app anterior. Recargar con Ctrl+F5."
