import { errorHttp } from '../../domain/utils/errorHttp.js';
import { esObjectIdValido } from '../../domain/utils/validadoresEntrada.js';

export function registrarValidacionObjectId(router, nombresParametros = ['id', 'aulaId', 'actividadId']) {
  for (const nombre of nombresParametros) {
    router.param(nombre, (req, res, next, valor) => {
      if (!esObjectIdValido(valor)) {
        return next(errorHttp(`El parametro '${nombre}' no tiene un identificador valido`, 400));
      }
      return next();
    });
  }
}
