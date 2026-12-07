import multer from 'multer';
import { errorHttp } from '../../domain/utils/errorHttp.js';

const storage = multer.memoryStorage();

export const MAX_FILE_SIZE_MB = 5;
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

export const uploadDocumento = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES
  }
});

const crearMiddlewareArchivos = (campos) => {
  const middleware = uploadDocumento.fields(campos);
  const nombresPermitidos = campos.map((campo) => campo.name);

  return (req, res, next) => {
    middleware(req, res, (err) => {
      if (!err) return next();

      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          const campoTexto = err.field ? ` en el campo '${err.field}'` : '';
          return next(
            errorHttp(
              `El archivo${campoTexto} supera el tamano maximo permitido de ${MAX_FILE_SIZE_MB} MB`,
              400
            )
          );
        }

        if (err.code === 'LIMIT_UNEXPECTED_FILE') {
          if (err.field && nombresPermitidos.includes(err.field)) {
            return next(
              errorHttp(`Solo se permite subir un archivo en el campo '${err.field}'`, 400)
            );
          }
          return next(
            errorHttp(
              `Campo de archivo no permitido${err.field ? ` ('${err.field}')` : ''}. Campos validos: ${nombresPermitidos.join(', ')}`,
              400
            )
          );
        }

        if (err.code === 'LIMIT_FILE_COUNT') {
          return next(errorHttp('Solo se permite subir un archivo por campo', 400));
        }

        return next(errorHttp(`Error al procesar los archivos adjuntos: ${err.message}`, 400));
      }

      return next(err);
    });
  };
};

export const uploadAulasArchivos = crearMiddlewareArchivos([
  { name: 'cartaAceptacion', maxCount: 1 },
  { name: 'SolicitudPracticas', maxCount: 1 }
]);

export const uploadConvalidacionArchivos = crearMiddlewareArchivos([
  { name: 'formularioFcp001a', maxCount: 1 },
  { name: 'certificado', maxCount: 1 }
]);

// Middleware para procesar archivos normativos (markdown) por multipart/form-data o json
export const procesarArchivoNormativo = async (req, res, next) => {
  try {
    const contentType = req.headers['content-type'] || '';

    // Si la peticion viene como json
    if (contentType.includes('application/json')) {
      req.body = { ...req.query, ...req.body };
      return next();
    }

    if (!contentType.includes('multipart/form-data')) {
      throw errorHttp('Debe enviar los datos en formato multipart/form-data o application/json', 400);
    }

    const boundaryMatch = contentType.match(/boundary=([^;]+)/);
    if (!boundaryMatch) {
      throw errorHttp('Formato de formulario multipart no valido', 400);
    }

    const boundary = boundaryMatch[1].trim().replace(/^["']|["']$/g, '');
    const chunks = [];
    let tamanoTotal = 0;

    for await (const chunk of req) {
      tamanoTotal += chunk.length;
      if (tamanoTotal > MAX_FILE_SIZE_BYTES) {
        throw errorHttp(`El archivo supera el tamano maximo permitido de ${MAX_FILE_SIZE_MB} MB`, 400);
      }
      chunks.push(chunk);
    }

    const buffer = Buffer.concat(chunks);
    const parts = buffer.toString('utf-8').split('--' + boundary);

    req.body = { ...req.query };
    let archivosRecibidos = 0;

    for (const part of parts) {
      if (!part || part.trim() === '' || part.trim() === '--') continue;
      const headerEnd = part.indexOf('\r\n\r\n');
      if (headerEnd === -1) continue;

      const headers = part.slice(0, headerEnd);
      const content = part.slice(headerEnd + 4).replace(/\r\n$/, '');
      const filenameMatch = headers.match(/filename="([^"]+)"/);

      if (filenameMatch) {
        archivosRecibidos += 1;
        if (archivosRecibidos > 1) {
          throw errorHttp('Solo se permite subir un archivo en esta solicitud', 400);
        }
        req.body.contenido = content.trim();
        req.body.nombreArchivo = filenameMatch[1];
      } else {
        const nameMatch = headers.match(/name="([^"]+)"/);
        if (nameMatch) {
          req.body[nameMatch[1]] = content.trim();
        }
      }
    }

    if (!req.body.contenido) {
      throw errorHttp('No se encontro el contenido del archivo o texto normativo', 400);
    }

    next();
  } catch (error) {
    next(error);
  }
};
