-- Copia local de los productos del sistema de ventas (API de Animalia) y codigo en cada item de pedido.
-- Aplicar una sola vez.
CREATE TABLE IF NOT EXISTS system_products (
  id_producto INT NOT NULL PRIMARY KEY,
  codigo VARCHAR(40) NULL,
  barcodes TEXT NULL,
  nombre VARCHAR(255) NOT NULL,
  precio_venta DECIMAL(12,2) NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1,
  synced_at DATETIME NOT NULL,
  KEY idx_system_products_codigo (codigo)
) DEFAULT CHARSET=utf8mb4;

ALTER TABLE order_items
  ADD COLUMN product_id INT NULL AFTER order_id,
  ADD COLUMN product_code VARCHAR(40) NULL AFTER product_id;
