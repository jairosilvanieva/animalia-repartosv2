#!/usr/bin/env bash
# Publica la app nueva. Se corre en el servidor, despues de actualizar el backend.
# Si algo falla antes del cambio de nginx, la app actual sigue funcionando igual.
set -euo pipefail

APP=/var/www/animalia-repartos
SITE=reparto.animalia.com.ar
BACKUP=/root/nginx-reparto.bak
PNPM="npx --yes pnpm@12.25.1"

node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>20||(a===20&&b>=9)?0:1)' \
  || { echo "Hace falta Node 20.9 o mas."; exit 1; }

PORT=$(grep '^PORT=' "$APP/backend/.env" | cut -d= -f2 | tr -d '\r' || true)

echo "== Instalar y compilar"
cd "$APP/web"
$PNPM install --frozen-lockfile
API_URL="http://127.0.0.1:${PORT:-3000}" $PNPM build

echo "== Encender la app nueva (todavia no la ve nadie)"
pm2 startOrRestart ecosystem.config.cjs
for i in $(seq 1 30); do
  curl -fs -o /dev/null http://127.0.0.1:4300/login && break
  [ "$i" = 30 ] && { echo "La app nueva no responde. Ver: pm2 logs animalia-repartos-web"; exit 1; }
  sleep 1
done

echo "== Apuntar nginx a la app nueva"
CONF=$(readlink -f "$(grep -Rl "$SITE" /etc/nginx/sites-enabled /etc/nginx/conf.d 2>/dev/null | head -1)")
if ! grep -q 'proxy_pass http://127.0.0.1:4300;' "$CONF"; then
  cp "$CONF" "$BACKUP"
  node "$APP/deploy/nginx-next.cjs" "$CONF"
  if ! nginx -t; then
    cp "$BACKUP" "$CONF"
    echo "La configuracion de nginx no paso la prueba: se dejo como estaba."
    exit 1
  fi
  systemctl reload nginx
fi
pm2 save

echo "== Comprobar"
for path in /login /retiros /api/health /vencimientos/ /recordatorio-turnos/; do
  echo "$(curl -s -o /dev/null -w '%{http_code}' "https://$SITE$path")  $path"
done
echo "Listo. Para volver a la app anterior: bash $APP/deploy/volver-angular.sh"
