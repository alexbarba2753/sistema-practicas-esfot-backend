import dns from 'dns';
import mongoose from 'mongoose';
import { ENV } from '../config/env.js';

try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch {
  // entorno sin permisos para modificar dns
}

let connectionPromise = null;

export const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!ENV.MONGODB_URI) {
    const err = new Error('La variable MONGODB_URI no está configurada');
    if (process.env.VERCEL) throw err;
    console.error('[MongoDB Error]', err.message);
    process.exit(1);
  }

  try {
    if (!connectionPromise) {
      connectionPromise = mongoose.connect(ENV.MONGODB_URI);
    }
    const conn = await connectionPromise;
    console.log(`[MongoDB] Conectado a: ${conn.connection.host}`);
    console.log(`[MongoDB] Base de datos activa: ${conn.connection.name}`);
    return conn;
  } catch (error) {
    connectionPromise = null;
    console.error('[MongoDB Error]', error.message);
    if (process.env.VERCEL) throw error;
    process.exit(1);
  }
};

export const disconnectDB = async () => {
  connectionPromise = null;
  await mongoose.disconnect();
};
