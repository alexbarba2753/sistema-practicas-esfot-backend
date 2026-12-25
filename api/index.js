import app from '../src/app.js';
import { connectDB } from '../src/infrastructure/database/db.js';
import { seedInitialAdmin } from '../src/infrastructure/database/scripts/initDB.js';

let initPromise = null;

async function ensureReady() {
  if (!initPromise) {
    initPromise = (async () => {
      await connectDB();
      await seedInitialAdmin();
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}

export default async function handler(req, res) {
  if (req.url === '/api/health' || req.url?.startsWith('/api/health?')) {
    return app(req, res);
  }

  try {
    await ensureReady();
  } catch (err) {
    console.error('[Vercel Init Error]', err.message);
    return res.status(500).json({
      success: false,
      message: 'No se pudo inicializar la conexión con la base de datos.'
    });
  }

  return app(req, res);
}
