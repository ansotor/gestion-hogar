-- ============================================================================
-- gestion-hogar · 03 · Datos iniciales de los catálogos
-- Son solo un punto de partida: se pueden renombrar, desactivar o ampliar
-- desde la aplicación sin tocar el esquema.
-- ============================================================================

INSERT INTO api.monedas (codigo, nombre, simbolo) VALUES
  ('EUR', 'Euro', '€'),
  ('GBP', 'Libra esterlina', '£');

INSERT INTO api.categorias (ambito, nombre) VALUES
  -- Documentos
  ('documento', 'Identidad'),
  ('documento', 'Vehículo'),
  ('documento', 'Vivienda'),
  ('documento', 'Seguro'),
  ('documento', 'Salud'),
  ('documento', 'Trabajo'),
  ('documento', 'Fiscal'),
  ('documento', 'Garantía y factura'),
  ('documento', 'Otro'),
  -- Inventario
  ('inventario', 'Electrónica'),
  ('inventario', 'Electrodomésticos'),
  ('inventario', 'Muebles'),
  ('inventario', 'Herramientas'),
  ('inventario', 'Ropa y calzado'),
  ('inventario', 'Cocina'),
  ('inventario', 'Deporte'),
  ('inventario', 'Documentación física'),
  ('inventario', 'Otro'),
  -- Gastos
  ('gasto', 'Vivienda'),
  ('gasto', 'Suministros'),
  ('gasto', 'Alimentación'),
  ('gasto', 'Restaurantes'),
  ('gasto', 'Transporte'),
  ('gasto', 'Vehículo'),
  ('gasto', 'Salud'),
  ('gasto', 'Seguros'),
  ('gasto', 'Suscripciones'),
  ('gasto', 'Ocio'),
  ('gasto', 'Ropa'),
  ('gasto', 'Hogar'),
  ('gasto', 'Viajes'),
  ('gasto', 'Impuestos y tasas'),
  ('gasto', 'Transferencias'),
  ('gasto', 'Otro');

INSERT INTO api.metodos_pago (nombre, tipo, moneda) VALUES
  ('Revolut EUR', 'tarjeta', 'EUR'),
  ('Revolut GBP', 'tarjeta', 'GBP'),
  ('Efectivo',    'efectivo', NULL);
