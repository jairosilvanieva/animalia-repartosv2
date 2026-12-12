# Datos y funciones que comparten los comandos de deploy. No se corre solo.
VIEJA=${VIEJA:-/var/www/animalia-repartos}
NUEVA=${NUEVA:-/var/www/animalia-repartos-nuevo}
PANEL=${PANEL:-/var/www/panel-animalia}
NGINX=${NGINX:-/etc/nginx}
RESPALDOS=${RESPALDOS:-/root}
SITE=reparto.animalia.com.ar
IP=2.25.163.61
CONF_NUEVA="$NGINX/conf.d/zz-repartos-nueva.conf"
BACKUP="$RESPALDOS/nginx-reparto.bak"

# Archivo de configuracion de nginx de reparto (sin contar el del puerto 8443).
conf_principal() {
  local archivo
  archivo=$(grep -Rl "$SITE" "$NGINX/sites-enabled" "$NGINX/conf.d" 2>/dev/null | grep -v 'zz-repartos-nueva' | head -1 || true)
  [ -n "$archivo" ] || { echo "No encontre la configuracion de nginx de $SITE." >&2; return 1; }
  readlink -f "$archivo"
}

# Espera hasta 30 segundos a que una direccion responda.
esperar() {
  local i
  for i in $(seq 1 30); do
    curl -fs -o /dev/null "$1" && return 0
    sleep 1
  done
  echo "No responde $1. Ver: pm2 logs"
  return 1
}

codigo() { curl -sk -o /dev/null -w '%{http_code}' "$1" || true; }
