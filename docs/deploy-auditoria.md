# Deploy en paralelo: la app nueva al lado de la actual

Todos los comandos se corren **en el VPS** (`ssh root@2.25.163.61`), de a uno.
No pegues claves ni contraseñas en el chat.

| Dirección | Antes de pasar | Después de pasar |
|---|---|---|
| `https://reparto.animalia.com.ar` | la actual | la nueva |
| `https://2.25.163.61:8443` | la nueva | la nueva |

Las dos usan **la misma base**: lo que entra o se cambia en una se ve en la otra. La nueva es real, no de prueba.
Lo que se haga desde la actual no queda en el historial ni aplica las reglas de "pasado a sistema".

**Cuándo instalar:** con poco movimiento y, mejor, sin rutas en camioneta (una ruta cargada antes no exige "pasado a sistema").

## 0. Chequeo previo (no cambia nada)

```bash
node -v; mysql --version; pm2 ls; ss -ltn | grep -E ':(3001|4300|8443)' || echo "puertos libres"
```

```bash
cd /var/www/panel-animalia && git log --oneline -3 && git status -sb && docker compose ps
```

```bash
cd /var/www/animalia-repartos && git log --oneline -1 && git status -sb
```

La app nueva pide Node 20.9 o más.

## 1. Panel de horarios

Clave para que Repartos sepa quién está de cajero (se genera y se guarda sola):

```bash
printf '\nCAJA_API_KEY=%s\n' "$(openssl rand -hex 32)" >> /var/www/panel-animalia/.env
```

```bash
cd /var/www/panel-animalia && bash deploy/update.sh
```

## 2. Instalar la app nueva

```bash
cd /var/www/animalia-repartos && git fetch && git show origin/main:deploy/paralelo.sh > /root/paralelo.sh
```

```bash
bash /root/paralelo.sh
```

Pregunta el usuario y la contraseña de la API del sistema (lista de productos). Hace solo: carpeta aparte
(`/var/www/animalia-repartos-nuevo`), copia de la configuración, **copia de seguridad de la base** en `/root/`,
cambios en la base, servidor nuevo (3001), pantalla nueva (4300) y puerto 8443. Si se corta, se puede correr de nuevo.

Al final todas las líneas tienen que decir `200`. Si desde tu PC no abre `https://2.25.163.61:8443`, hay que
habilitar el puerto **8443 TCP** en el firewall del panel de Hostinger.

El navegador avisa que la conexión "no es privada" porque el certificado es del dominio, no de la IP:
**Avanzado → Continuar**. La conexión va cifrada igual.

## 3. Probar en la nueva

1. Entrar (se inicia sesión aparte) y ver que están los pedidos del día.
2. Con un pedido de prueba: armar ruta, cargar, entregar, finalizar, pasar a sistema y cerrar.
3. Imprimir en la térmica, abrir la vista del chofer en un celular, pegar un WhatsApp en Carga manual,
   crear un usuario y bajar un Excel.

Para traer correcciones que se suban después: `bash /var/www/animalia-repartos-nuevo/deploy/paralelo.sh`

## 4. Pasar a la nueva

```bash
bash /var/www/animalia-repartos-nuevo/deploy/pasar-a-nueva.sh
```

**Volver a la actual** (un minuto, sin tocar la base):

```bash
bash /var/www/animalia-repartos-nuevo/deploy/volver-a-vieja.sh
```

## 5. WooCommerce: snippets nuevos y cambio de clave

Solo después de pasar a la nueva y comprobar que los pedidos de la web siguen entrando.

1. `bash /var/www/animalia-repartos-nuevo/deploy/cambiar-clave.sh` (muestra la clave nueva; la anterior sigue sirviendo).
2. En WordPress, reemplazar cada snippet por `docs/woocommerce-nuevo-reparto.php` y `docs/woocommerce-nuevo-retiros.php`,
   pegando la clave en `CLAVE_AQUI`.
3. Un pedido de prueba de cada uno: tienen que entrar, con el código del producto.
4. `bash /var/www/animalia-repartos-nuevo/deploy/cambiar-clave.sh cerrar`

Después de cambiar la clave, para volver a la app anterior además hay que copiarle la clave nueva a su `.env`
o volver a poner los snippets viejos: la anterior no conoce la clave nueva.

## Cuando ya esté firme (unos días después)

El servidor viejo queda encendido por si hay que volver. Para apagarlo: `pm2 stop animalia-repartos; pm2 save`.
La carpeta vieja no se borra.

## Clave para leer datos (Sebastián)

Para copiarla y dársela por un canal privado:

```bash
grep '^READ_API_KEY=' /var/www/animalia-repartos-nuevo/backend/.env
```
