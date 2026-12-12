-- Fase 2: "pasado a sistema" por pedido y cierre final de ruta por local.
-- orders.facturado ya existia (checkbox "Fact."): pasa a significar "pasado a sistema".
-- requires_system_entry se congela al cargar la ruta a camioneta: 1 si el pedido NO salio como cobrado.
ALTER TABLE orders
  ADD COLUMN requires_system_entry TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN system_entered_at DATETIME(3) NULL,
  ADD COLUMN system_entered_by INT NULL,
  ADD COLUMN system_entered_by_name VARCHAR(160) NULL,
  ADD COLUMN system_cashier_name VARCHAR(160) NULL;

-- Cierre final de la ruta (despues de que el chofer la finaliza).
ALTER TABLE delivery_routes
  ADD COLUMN closed_at DATETIME(3) NULL,
  ADD COLUMN closed_by INT NULL,
  ADD COLUMN closed_by_name VARCHAR(160) NULL,
  ADD COLUMN closed_cashier_name VARCHAR(160) NULL;

-- Los repartos todavia abiertos que ya estan cobrados quedan marcados como pasados a sistema.
UPDATE orders
   SET facturado = 1, system_entered_at = updated_at, system_entered_by_name = 'Automático (entró pago)'
 WHERE tipo = 'reparto' AND payment_status = 'cobrado' AND facturado = 0 AND status IN ('pendiente', 'en_camino', 'no_entregado', 'faltan_productos');

-- Las rutas ya finalizadas antes de este control se consideran cerradas, para que no aparezcan pendientes.
UPDATE delivery_routes
   SET closed_at = updated_at, closed_by_name = '(anterior al control de cierre)'
 WHERE status = 'finalizada' AND closed_at IS NULL;
