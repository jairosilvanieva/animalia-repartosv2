#!/usr/bin/env bash
# La direccion de siempre vuelve a mostrar la app anterior. No toca la base de datos.
set -euo pipefail
source "$(dirname "$(readlink -f "$0")")/comun.sh"

[ -f "$BACKUP" ] || { echo "No hay nada que deshacer: nunca se paso a la nueva."; exit 1; }
CONF=$(conf_principal)
cp "$BACKUP" "$CONF"
nginx -t
systemctl reload nginx
echo "$(codigo "https://$SITE/api/health")  /api/health"
echo "Listo: se ve la app anterior. Recargar con Ctrl+F5."
