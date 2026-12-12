#!/usr/bin/env bash
# Instala la app nueva AL LADO de la actual, con la misma base de datos, en el puerto 8443.
# La actual no se toca: ni su carpeta, ni su proceso, ni su direccion.
# Se puede correr de nuevo: actualiza la nueva con lo ultimo de GitHub.
set -euo pipefail

principal() {
  local PNPM="npx --yes pnpm@12.25.1"

  node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>20||(a===20&&b>=9)?0:1)' \
    || { echo "Hace falta Node 20.9 o mas."; exit 1; }
  [ -f "$VIEJA_DIR/backend/.env" ] || { echo "No encontre $VIEJA_DIR/backend/.env"; exit 1; }

  echo "== 1. Traer el codigo en una carpeta aparte"
  local DESTINO=${NUEVA:-/var/www/animalia-repartos-nuevo}
  if [ -d "$DESTINO/.git" ]; then
    git -C "$DESTINO" pull --ff-only
  else
    git clone "$(git -C "$VIEJA_DIR" remote get-url origin)" "$DESTINO"
  fi
  # shellcheck source=comun.sh
  source "$DESTINO/deploy/comun.sh"
  local CONF ENV="$NUEVA/backend/.env"
  CONF=$(conf_principal)

  if ! pm2 describe animalia-repartos-nuevo >/dev/null 2>&1; then
    ! ss -ltn | grep -qE ':(3001|8443)[[:space:]]' || { echo "El puerto 3001 o el 8443 ya esta ocupado."; exit 1; }
  fi

  echo "== 2. Configuracion (copia de la actual)"
  if [ ! -f "$ENV" ]; then
    cp "$VIEJA/backend/.env" "$ENV"
    sed -i '/^PORT=/d' "$ENV"
    agregar PORT 3001
  fi
  chmod 600 "$ENV"
  [ -n "$(valor READ_API_KEY)" ] || agregar READ_API_KEY "$(openssl rand -hex 32)"
  if [ -z "$(valor PANEL_CAJA_API_KEY)" ] && [ -f "$PANEL/.env" ]; then
    local CAJA
    CAJA=$(grep '^CAJA_API_KEY=' "$PANEL/.env" | head -1 | cut -d= -f2- | tr -d '\r' || true)
    if [ -n "$CAJA" ]; then
      agregar PANEL_URL http://127.0.0.1:8000
      agregar PANEL_CAJA_API_KEY "$CAJA"
    else
      echo "   (El panel de horarios todavia no tiene la clave de caja: ver la guia.)"
    fi
  fi
  if [ -z "$(valor SYSTEM_API_USER)" ]; then
    local USUARIO CLAVE
    read -rp "   Usuario de la API del sistema (Enter para saltear): " USUARIO || USUARIO=""
    if [ -n "$USUARIO" ]; then
      read -rsp "   Contraseña (no se ve al escribir): " CLAVE; echo
      agregar SYSTEM_API_USER "$USUARIO"
      agregar SYSTEM_API_PASSWORD "'$CLAVE'"
    fi
  fi

  echo "== 3. Copia de seguridad de la base"
  local COPIA
  COPIA="$RESPALDOS/repartos_antes_nueva_$(date +%Y%m%d_%H%M%S).sql"
  export MYSQL_PWD
  MYSQL_PWD=$(valor DB_PASSWORD)
  mysqldump --no-tablespaces -h "$(valor DB_HOST localhost)" -P "$(valor DB_PORT 3306)" -u "$(valor DB_USER root)" "$(valor DB_NAME animalia_repartos)" > "$COPIA"
  [ -s "$COPIA" ] || { echo "La copia quedo vacia: se corta aca."; exit 1; }
  chmod 600 "$COPIA"
  echo "   $COPIA"

  echo "== 4. Cambios en la base (solo agregan)"
  migrar 007_order_events "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'order_events'"
  migrar 008_system_entry_and_route_close "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'orders' AND column_name = 'requires_system_entry'"
  migrar 009_system_products "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'order_items' AND column_name = 'product_code'"
  unset MYSQL_PWD

  echo "== 5. Servidor nuevo (puerto 3001)"
  (cd "$NUEVA/backend" && npm ci --omit=dev)
  if pm2 describe animalia-repartos-nuevo >/dev/null 2>&1; then
    pm2 restart animalia-repartos-nuevo >/dev/null
  else
    pm2 start "$NUEVA/backend/src/server.js" --name animalia-repartos-nuevo --cwd "$NUEVA/backend" >/dev/null
  fi
  esperar http://127.0.0.1:3001/api/health

  echo "== 6. Pantalla nueva (puede tardar unos minutos)"
  (cd "$NUEVA/web" && $PNPM install --frozen-lockfile && API_URL=http://127.0.0.1:3001 $PNPM build && pm2 startOrRestart ecosystem.config.cjs >/dev/null)
  esperar http://127.0.0.1:4300/login

  echo "== 7. Publicar en el puerto 8443"
  node "$NUEVA/deploy/nginx-paralelo.cjs" crear "$CONF" "$CONF_NUEVA"
  if ! nginx -t; then
    rm -f "$CONF_NUEVA"
    echo "La configuracion de nginx no paso la prueba: se quito y todo sigue como estaba."
    exit 1
  fi
  systemctl reload nginx
  if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then
    ufw allow 8443/tcp
  fi
  pm2 save

  echo "== 8. Comprobar (todo tiene que decir 200)"
  local path
  for path in /login /retiros /api/health /vencimientos/ /recordatorio-turnos/; do
    echo "$(codigo "https://127.0.0.1:8443$path")  nueva $path"
  done
  echo "$(codigo "https://$SITE/api/health")  actual /api/health"
  echo
  echo "Listo. La nueva:   https://$IP:8443   (el navegador avisa una vez: Avanzado > Continuar)"
  echo "La actual sigue:   https://$SITE"
  echo "Si la nueva no abre desde tu PC, falta habilitar el puerto 8443 en el firewall de Hostinger."
}

# Ultimo valor de una variable del .env nuevo, sin comillas.
valor() {
  local v
  v=$(grep "^$1=" "$NUEVA/backend/.env" | tail -1 | cut -d= -f2- | tr -d '\r' || true)
  v=${v#[\"\']}
  v=${v%[\"\']}
  echo "${v:-${2:-}}"
}

agregar() {
  local ENV="$NUEVA/backend/.env"
  [ -z "$(tail -c1 "$ENV")" ] || echo >> "$ENV"
  echo "$1=$2" >> "$ENV"
}

# Aplica una migracion solo si todavia no esta.
migrar() {
  local base=(mysql -h "$(valor DB_HOST localhost)" -P "$(valor DB_PORT 3306)" -u "$(valor DB_USER root)" "$(valor DB_NAME animalia_repartos)")
  local hecha
  hecha=$("${base[@]}" -N -e "$2" | tr -d '\r')
  if [ "$hecha" = "0" ]; then
    "${base[@]}" < "$NUEVA/database/migrations/$1.sql"
    echo "   $1: aplicada"
  else
    echo "   $1: ya estaba"
  fi
}

VIEJA_DIR=${VIEJA:-/var/www/animalia-repartos}
principal "$@"
exit 0
