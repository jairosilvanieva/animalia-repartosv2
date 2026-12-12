# Deploy: auditoría, cierre de caja, informes y API

Todos los comandos se corren **en el VPS** (`ssh root@2.25.163.61`), paso por paso.
No pegues claves ni contraseñas en el chat.

**Cuándo:** después de las 21:00 y sin rutas en camioneta. Una ruta cargada antes del deploy no exige "pasado a sistema".

## 0. Chequeo previo (no cambia nada)

```bash
node -v; mysql --version; timedatectl | grep "Time zone"
cd /var/www/panel-animalia && git log --oneline -3 && git status -sb && docker compose ps
cd /var/www/animalia-repartos && git log --oneline -1 && git status -sb
```

Para la app nueva (no cambia nada, pasar la salida antes del deploy):

```bash
free -h; df -h /var/www; ss -ltnp | grep -E ':(3000|4300|8000) '; grep '^PORT=' /var/www/animalia-repartos/backend/.env; grep -rl "reparto.animalia" /etc/nginx/ | xargs cat
```

Esperado: MySQL 8, Repartos en `88b3cb7`. La app nueva necesita **Node 20.9 o más** (la actual, 18). Si el servidor tiene menos, no actualizar Node sin revisar antes las otras apps de PM2.

## 1. Panel de horarios (primero)

Clave compartida entre las dos apps (se genera y se guarda sola, no se muestra):

```bash
K=$(openssl rand -hex 32)
printf '\nCAJA_API_KEY=%s\n' "$K" >> /var/www/panel-animalia/.env
printf '\nPANEL_URL=http://127.0.0.1:8000\nPANEL_CAJA_API_KEY=%s\n' "$K" >> /var/www/animalia-repartos/backend/.env
unset K
```

```bash
cd /var/www/panel-animalia && bash deploy/update.sh
```

Verificar (tiene que responder con `motivo`):

```bash
curl -s -H "X-API-Key: $(grep '^CAJA_API_KEY=' /var/www/panel-animalia/.env | cut -d= -f2)" http://127.0.0.1:8000/api/caja/responsable; echo
```

## 2. Repartos: respaldo

```bash
cp /var/www/animalia-repartos/backend/.env /root/repartos.env.bak
mysqldump --no-tablespaces -u animalia -p animalia_repartos > /root/repartos_antes_auditoria.sql
ls -lh /root/repartos_antes_auditoria.sql
```

El archivo tiene que pesar más que 0.

## 3. Repartos: traer el código

```bash
cd /var/www/animalia-repartos
git stash push -m "cambios vps antes de auditoria"
git pull origin main
git log --oneline -1
```

## 4. Repartos: migraciones (una sola vez cada una)

```bash
cd /var/www/animalia-repartos
mysql -u animalia -p animalia_repartos < database/migrations/007_order_events.sql
mysql -u animalia -p animalia_repartos < database/migrations/008_system_entry_and_route_close.sql
mysql -u animalia -p animalia_repartos < database/migrations/009_system_products.sql
```

## 5. Repartos: clave de la API de lectura

```bash
printf 'READ_API_KEY=%s\n' "$(openssl rand -hex 32)" >> /var/www/animalia-repartos/backend/.env
```

Para copiarla y dársela a Sebastián por un canal privado:

```bash
grep '^READ_API_KEY=' /var/www/animalia-repartos/backend/.env
```

## 5b. Repartos: usuario de la API del sistema (lista de productos)

Abrir el archivo y agregar al final las dos líneas, con la contraseña entre comillas simples:

```bash
nano /var/www/animalia-repartos/backend/.env
```

```
SYSTEM_API_USER=el_usuario
SYSTEM_API_PASSWORD='la_contraseña'
```

Guardar con Ctrl+O, Enter, y salir con Ctrl+X. La lista se baja sola al reiniciar.

## 5c. Regla de Retiros

No hay que configurar nada. Un retiro no se puede marcar como "Retirado" sin pasarlo a sistema (los pagados quedan marcados solos), y las dos apps (actual y nueva) tienen la casilla. Si hiciera falta apagar la regla: `RETIROS_EXIGE_SISTEMA=no` en `backend/.env` y reiniciar.

## 6. Repartos: compilar y reiniciar

```bash
cd /var/www/animalia-repartos/frontend && NG_CLI_ANALYTICS=false npm run build
pm2 restart animalia-repartos && pm2 logs animalia-repartos --lines 15 --nostream
```

## 7. Probar

1. Entrar a https://reparto.animalia.com.ar y recargar con Ctrl+F5.
2. Ver que abre **Informes** y que los pedidos del día se ven.
3. Con un pedido de prueba: armar ruta, cargar, entregar, finalizar, pasar a sistema y cerrar.
4. En Informes, tocar el pedido: el historial tiene que mostrar "caja: <nombre>".

## 7b. App nueva (Next)

Se hace **después** de comprobar que la actual anda (pasos 6 y 7). Hasta cambiar nginx, nadie ve la nueva.

Instalar, compilar y dejarla corriendo aparte (puerto 4300):

```bash
cd /var/www/animalia-repartos/web
npx --yes pnpm@12.25.1 install --frozen-lockfile
npx --yes pnpm@12.25.1 build
pm2 start ecosystem.config.cjs
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4300/login
```

Tiene que responder `200`. El aviso "Packages awaiting approval" es normal.

Cambiar nginx. Primero el respaldo del archivo del sitio (el que mostró el chequeo previo):

```bash
cp /etc/nginx/sites-available/EL_ARCHIVO /root/nginx-reparto.bak
```

En ese archivo, **solo** el bloque `location /` del sitio `reparto.animalia.com.ar` pasa a ser:

```nginx
location / {
    proxy_pass http://127.0.0.1:4300;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Los bloques `/api`, `/vencimientos/` y `/recordatorio-turnos/` quedan como están.

```bash
nginx -t && systemctl reload nginx && pm2 save
```

**Volver a la app actual** (un minuto, sin tocar la base):

```bash
cp /root/nginx-reparto.bak /etc/nginx/sites-available/EL_ARCHIVO && nginx -t && systemctl reload nginx
```

## 8. WooCommerce: mandar el SKU

En el snippet que está activo en WordPress, agregar el `sku` en la línea de productos:

```php
$productos[] = ['sku'=>$item->get_product() ? $item->get_product()->get_sku() : '','nombre'=>$item->get_name(),'cantidad'=>$item->get_quantity(),'precio_unitario'=>$order->get_item_subtotal($item,false),'total'=>$item->get_total()];
```

## Volver atrás

```bash
cd /var/www/animalia-repartos
pm2 delete animalia-repartos-web
cp /root/nginx-reparto.bak /etc/nginx/sites-available/EL_ARCHIVO && nginx -t && systemctl reload nginx
git checkout 88b3cb7 && git stash apply
cd frontend && NG_CLI_ANALYTICS=false npm run build && pm2 restart animalia-repartos
```

Las columnas y la tabla nuevas pueden quedar en la base: la versión anterior las ignora.
