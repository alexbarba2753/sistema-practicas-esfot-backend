import express from 'express';
import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import {
  uploadConvalidacionArchivos,
  MAX_FILE_SIZE_BYTES
} from '../src/presentation/middlewares/uploadMiddleware.js';
import { errorHandler } from '../src/presentation/middlewares/errorHandler.js';

const crearAppPrueba = () => {
  const app = express();
  app.post('/upload', uploadConvalidacionArchivos, (req, res) => {
    res.status(200).json({
      success: true,
      formulario: req.files?.formularioFcp001a?.length || 0,
      certificado: req.files?.certificado?.length || 0
    });
  });
  app.use(errorHandler);
  return app;
};

describe('uploadMiddleware - limite de 5 MB y un solo archivo por campo', () => {
  const app = crearAppPrueba();

  it('permite subir un solo archivo por campo dentro del limite de 5 MB', async () => {
    const res = await request(app)
      .post('/upload')
      .attach('formularioFcp001a', Buffer.from('excel-demo'), 'fcp.xlsx')
      .attach('certificado', Buffer.from('pdf-demo'), 'cert.pdf');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, formulario: 1, certificado: 1 });
  });

  it('rechaza subir dos archivos en el campo formularioFcp001a sin exponer stack', async () => {
    const res = await request(app)
      .post('/upload')
      .attach('formularioFcp001a', Buffer.from('excel-1'), 'fcp1.xlsx')
      .attach('formularioFcp001a', Buffer.from('excel-2'), 'fcp2.xlsx')
      .attach('certificado', Buffer.from('pdf-demo'), 'cert.pdf');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain("Solo se permite subir un archivo en el campo 'formularioFcp001a'");
    expect(res.body.stack).toBeUndefined();
  });

  it('rechaza subir dos archivos en el campo certificado', async () => {
    const res = await request(app)
      .post('/upload')
      .attach('formularioFcp001a', Buffer.from('excel-1'), 'fcp1.xlsx')
      .attach('certificado', Buffer.from('pdf-1'), 'cert1.pdf')
      .attach('certificado', Buffer.from('pdf-2'), 'cert2.pdf');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain("Solo se permite subir un archivo en el campo 'certificado'");
  });

  it('rechaza un archivo que supere los 5 MB', async () => {
    const bufferGrande = Buffer.alloc(MAX_FILE_SIZE_BYTES + 1024, 1);

    const res = await request(app)
      .post('/upload')
      .attach('formularioFcp001a', bufferGrande, 'grande.xlsx')
      .attach('certificado', Buffer.from('pdf-demo'), 'cert.pdf');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('5 MB');
    expect(res.body.stack).toBeUndefined();
  });
});
