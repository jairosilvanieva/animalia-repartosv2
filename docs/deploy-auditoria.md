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

Esperado: Node 18 o más, MySQL 8, Repartos en `88b3cb7`.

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

## 5c. Repartos: regla de Retiros

Con la app nueva no hay que configurar nada: un retiro no se puede marcar como "Retirado" sin pasarlo a sistema (los pagados quedan marcados solos).

**Si el lunes sale la app actual (Angular)**, hay que desactivar la regla, porque esa pantalla no tiene el boton de sistema en Retiros y no se podria retirar nada sin pagar:

```bash
printf 'RETIROS_EXIGE_SISTEMA=no\n' >> /var/www/animalia-repartos/backend/.env
```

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

## 8. WooCommerce: mandar el SKU

En el snippet que está activo en WordPress, agregar el `sku` en la línea de productos:

```php
$productos[] = ['sku'=>$item->get_product() ? $item->get_product()->get_sku() : '','nombre'=>$item->get_name(),'cantidad'=>$item->get_quantity(),'precio_unitario'=>$order->get_item_subtotal($item,false),'total'=>$item->get_total()];
```

## Volver atrás

```bash
cd /var/www/animalia-repartos
git checkout 88b3cb7 && git stash apply
cd frontend && NG_CLI_ANALYTICS=false npm run build && pm2 restart animalia-repartos
```

Las columnas y la tabla nuevas pueden quedar en la base: la versión anterior las ignora.
