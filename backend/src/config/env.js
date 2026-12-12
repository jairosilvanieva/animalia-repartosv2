import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:4200',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret',
  internalApiKey: process.env.INTERNAL_API_KEY || 'dev-api-key',
  // Solo mientras se cambia la clave en WooCommerce: la anterior sigue sirviendo.
  internalApiKeyPrevious: process.env.INTERNAL_API_KEY_ANTERIOR || '',
  // API de solo lectura (/api/lectura). Sin clave configurada queda deshabilitada.
  readApiKey: process.env.READ_API_KEY || '',
  // Retiros: no se puede marcar "Retirado" sin pasar a sistema. Con 'no' se desactiva
  // (para el frontend viejo, que no tiene el boton de sistema en Retiros).
  pickupRequiresSystemEntry: process.env.RETIROS_EXIGE_SISTEMA !== 'no',
  orsApiKey: process.env.ORS_API_KEY || '',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'animalia_repartos'
  },
  // Panel de horarios: consulta de solo lectura de quien esta de cajero (para auditoria).
  // Si falta la URL o la clave, el responsable queda como "sin_dato" y no se frena nada.
  panel: {
    baseUrl: (process.env.PANEL_URL || '').replace(/\/$/, ''),
    cajaApiKey: process.env.PANEL_CAJA_API_KEY || '',
    cajaSede: process.env.PANEL_CAJA_SEDE || 'Sarmiento',
    timeoutMs: Number(process.env.PANEL_TIMEOUT_MS || 2500)
  },
  // API del sistema de ventas (solo productos). Sin usuario y clave no se actualiza la lista.
  systemApi: {
    baseUrl: (process.env.SYSTEM_API_URL || 'https://animalia.api.sharessoftware.cloud').replace(/\/$/, ''),
    user: process.env.SYSTEM_API_USER || '',
    password: process.env.SYSTEM_API_PASSWORD || ''
  },
  // Integracion WhatsApp via Aoki (Reminder API Service).
  // Si falta apiKey o templateName, la notificacion se saltea (no rompe nada).
  aoki: {
    apiKey: process.env.AOKI_API_KEY || '',
    baseUrl: process.env.AOKI_BASE_URL || 'https://calendar-service.aokitech.com.ar',
    channelAlias: process.env.AOKI_CHANNEL_ALIAS || '1982164931879555',
    templateName: process.env.AOKI_TEMPLATE_NAME || 'aviso_pedido_en_ruta',
    templateLang: process.env.AOKI_TEMPLATE_LANG || 'es_AR'
  }
};
