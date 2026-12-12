-- Registro de auditoria de pedidos. Solo se agrega: nunca se edita ni se borra.
-- occurred_at se guarda en hora de Argentina (America/Argentina/Buenos_Aires, UTC-3), calculada por la app.
-- order_id / route_id sin FOREIGN KEY a proposito: el historial debe sobrevivir si se borra una ruta o parada.
CREATE TABLE IF NOT EXISTS order_events (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NULL,
  route_id INT NULL,
  event_type VARCHAR(40) NOT NULL,
  actor_user_id INT NULL,
  actor_name VARCHAR(160) NOT NULL,
  actor_role VARCHAR(40) NULL,
  occurred_at DATETIME(3) NOT NULL,
  -- Responsable de caja (cajero de Sarmiento segun el Panel de horarios) al momento del evento.
  -- cashier_status: ok | conflicto | sin_cajero | sin_semana | sin_sede | sin_dato (Panel no disponible) | no_aplica
  cashier_employee_id INT NULL,
  cashier_name VARCHAR(160) NULL,
  cashier_status VARCHAR(20) NULL,
  data_before JSON NULL,
  data_after JSON NULL,
  note VARCHAR(500) NULL,
  INDEX idx_order_events_order (order_id, occurred_at),
  INDEX idx_order_events_route (route_id, occurred_at),
  INDEX idx_order_events_type_date (event_type, occurred_at),
  INDEX idx_order_events_actor (actor_user_id, occurred_at)
);
