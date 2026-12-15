import { AulaVirtual } from '../../infrastructure/database/models/AulaVirtual.js';
import { ActividadLaboral } from '../../infrastructure/database/models/ActividadLaboral.js';
import { FormularioPendiente } from '../../infrastructure/database/models/FormularioPendiente.js';
import { ESTADOS_ACTIVIDAD, ESTADOS_AULA, MODALIDADES } from '../../domain/constants/practicasConstants.js';
import { errorHttp } from '../../domain/utils/errorHttp.js';
import { validarJornadaLaboral } from '../../domain/utils/validarActividad.js';
import { obtenerFechaHoyEcuadorISO, obtenerFechaISO } from '../../domain/utils/fechaEcuador.js';

function redondearHoras(valor) {
  return Math.round(Number(valor || 0) * 100) / 100;
}

export const actividadService = {
  async calcularHorasAula(aulaId) {
    const aula = await AulaVirtual.findById(aulaId);
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    const registro = await ActividadLaboral.findOne({ aulaVirtual: aulaId });
    const actividades = registro?.actividades || [];

    let horasAprobadas = 0;
    let horasPendientes = 0;
    let horasRechazadas = 0;

    for (const act of actividades) {
      if (act.estadoAprobacion === ESTADOS_ACTIVIDAD.APROBADO) {
        horasAprobadas += act.horas;
      } else if (act.estadoAprobacion === ESTADOS_ACTIVIDAD.PENDIENTE) {
        horasPendientes += act.horas;
      } else if (act.estadoAprobacion === ESTADOS_ACTIVIDAD.RECHAZADO) {
        horasRechazadas += act.horas;
      }
    }

    horasAprobadas = redondearHoras(horasAprobadas);
    horasPendientes = redondearHoras(horasPendientes);
    horasRechazadas = redondearHoras(horasRechazadas);

    const porcentaje = Math.min(100, Math.round((horasAprobadas / aula.horasRequeridas) * 100));

    return {
      horasAprobadas,
      horasPendientes,
      horasRechazadas,
      totalRegistradas: redondearHoras(horasAprobadas + horasPendientes),
      horasRequeridas: aula.horasRequeridas,
      horasRestantes: redondearHoras(Math.max(0, aula.horasRequeridas - horasAprobadas)),
      porcentajeCompletado: porcentaje,
      cumplioRequisito: horasAprobadas >= aula.horasRequeridas
    };
  },

  async crearActividadLaboral(estudianteId, aulaId, datos) {
    const aula = await AulaVirtual.findById(aulaId);
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    if (aula.estudiante?.toString() !== estudianteId.toString()) {
      throw errorHttp('No tienes permiso para registrar actividades en esta aula virtual', 403);
    }

    if (aula.modalidad !== MODALIDADES.LABORAL) {
      throw errorHttp('Esta aula virtual no pertenece a la modalidad de Practicas Laborales', 400);
    }

    if (aula.estado !== ESTADOS_AULA.ABIERTA) {
      throw errorHttp('El aula virtual se encuentra cerrada; no se permiten nuevos registros', 400);
    }

    if (aula.expedienteEntregado) {
      throw errorHttp('El expediente ya fue entregado a revision; no se pueden anadir/modificar actividades', 403);
    }

    const formulario = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
    if (!formulario?.horarioSemanal?.horasSemanales || formulario.horarioSemanal.horasSemanales <= 0) {
      throw errorHttp(
        'Primero debes configurar tu horario semanal de practicas antes de registrar actividades en la bitacora',
        400
      );
    }

    const resumenPrevio = await this.calcularHorasAula(aulaId);
    const datosValidados = validarJornadaLaboral(datos, aula, resumenPrevio);
    const fechaIsoNueva = datosValidados.fechaStr;

    let registro = await ActividadLaboral.findOne({ aulaVirtual: aulaId });
    const duplicada = (registro?.actividades || []).some(
      (a) => obtenerFechaISO(a.fecha) === fechaIsoNueva
    );

    if (duplicada) {
      throw errorHttp(
        `Ya existe una jornada laboral registrada para la fecha ${fechaIsoNueva}`,
        400
      );
    }

    if (!registro) {
      registro = new ActividadLaboral({
        aulaVirtual: aulaId,
        estudiante: estudianteId,
        actividades: []
      });
    }

    registro.actividades.push({
      fecha: datosValidados.fechaObj,
      horaEntrada: datosValidados.horaEntrada,
      horaSalida: datosValidados.horaSalida,
      horasAlmuerzo: datosValidados.horasAlmuerzo,
      horas: datosValidados.horas,
      descripcion: datosValidados.descripcion,
      estadoAprobacion: ESTADOS_ACTIVIDAD.PENDIENTE,
      observacionesDocente: ''
    });

    await registro.save();
    const nuevaActividad = registro.actividades[registro.actividades.length - 1];
    const resumenActualizado = await this.calcularHorasAula(aulaId);

    return {
      success: true,
      message: 'Jornada laboral registrada exitosamente en la bitacora',
      actividad: nuevaActividad,
      resumenHoras: resumenActualizado
    };
  },

  async listarActividadesLaborales(aulaId, filtros = {}) {
    const registro = await ActividadLaboral.findOne({ aulaVirtual: aulaId });
    let actividades = [...(registro?.actividades || [])];

    if (filtros.estado && Object.values(ESTADOS_ACTIVIDAD).includes(filtros.estado)) {
      actividades = actividades.filter((a) => a.estadoAprobacion === filtros.estado);
    }

    actividades.sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
    const resumen = await this.calcularHorasAula(aulaId);

    return {
      success: true,
      total: actividades.length,
      actividades,
      resumenHoras: resumen
    };
  },

  async listarActividadesPendientesDocente(aulaId, docenteId) {
    const aula = await AulaVirtual.findById(aulaId);
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    if (aula.modalidad !== MODALIDADES.LABORAL) {
      throw errorHttp('Esta aula virtual no pertenece a la modalidad de Practicas Laborales', 400);
    }

    if (aula.docenteTutor?.toString() !== docenteId.toString()) {
      throw errorHttp('No estas autorizado para consultar actividades de esta aula virtual', 403);
    }

    const registro = await ActividadLaboral.findOne({ aulaVirtual: aulaId });
    const pendientes = (registro?.actividades || [])
      .filter((a) => a.estadoAprobacion === ESTADOS_ACTIVIDAD.PENDIENTE)
      .sort((a, b) => new Date(a.fecha) - new Date(b.fecha));

    const horasPendientes = redondearHoras(
      pendientes.reduce((acc, a) => acc + Number(a.horas || 0), 0)
    );
    const resumenHoras = await this.calcularHorasAula(aulaId);

    return {
      success: true,
      totalPendientes: pendientes.length,
      horasPendientes,
      actividades: pendientes,
      resumenHoras
    };
  },

  async actualizarActividadLaboral(estudianteId, actividadId, datos) {
    const registro = await ActividadLaboral.findOne({ 'actividades._id': actividadId });
    if (!registro) throw errorHttp('Actividad laboral no encontrada', 404);

    const actividad = typeof registro.actividades?.id === 'function'
      ? registro.actividades.id(actividadId)
      : (registro.actividades || []).find((a) => a._id?.toString() === actividadId.toString());
    if (!actividad) throw errorHttp('Actividad laboral no encontrada', 404);

    if (registro.estudiante?.toString() !== estudianteId.toString()) {
      throw errorHttp('No tienes permiso para modificar esta actividad laboral', 403);
    }

    if (actividad.estadoAprobacion === ESTADOS_ACTIVIDAD.APROBADO) {
      throw errorHttp('No se puede modificar una actividad que ya ha sido aprobada', 400);
    }

    const aula = await AulaVirtual.findById(registro.aulaVirtual);
    if (!aula || aula.estado !== ESTADOS_AULA.ABIERTA) {
      throw errorHttp('El aula virtual se encuentra cerrada; no se permiten modificaciones', 400);
    }

    if (aula.expedienteEntregado) {
      throw errorHttp('El expediente ya fue entregado a revision; no se pueden anadir/modificar actividades', 403);
    }

    const fechaBase = datos.fecha || obtenerFechaISO(actividad.fecha);
    const almuerzoInput =
      datos.horasAlmuerzo !== undefined
        ? datos.horasAlmuerzo
        : datos.horaAlmuerzo !== undefined
          ? datos.horaAlmuerzo
          : (actividad.horasAlmuerzo ?? 0);

    const datosParaValidar = {
      fecha: fechaBase,
      horaEntrada: datos.horaEntrada || actividad.horaEntrada,
      horaSalida: datos.horaSalida || actividad.horaSalida,
      horasAlmuerzo: almuerzoInput,
      descripcion: datos.descripcion || actividad.descripcion
    };

    const resumenPrevio = await this.calcularHorasAula(aula._id);
    const datosValidados = validarJornadaLaboral(datosParaValidar, aula, resumenPrevio);
    const fechaIsoEditada = datosValidados.fechaStr;

    const duplicada = registro.actividades.some(
      (a) =>
        a._id?.toString() !== actividadId.toString() &&
        obtenerFechaISO(a.fecha) === fechaIsoEditada
    );

    if (duplicada) {
      throw errorHttp(
        `Ya existe otra jornada laboral registrada para la fecha ${fechaIsoEditada}`,
        400
      );
    }

    actividad.fecha = datosValidados.fechaObj;
    actividad.horaEntrada = datosValidados.horaEntrada;
    actividad.horaSalida = datosValidados.horaSalida;
    actividad.horasAlmuerzo = datosValidados.horasAlmuerzo;
    actividad.horas = datosValidados.horas;
    actividad.descripcion = datosValidados.descripcion;
    actividad.estadoAprobacion = ESTADOS_ACTIVIDAD.PENDIENTE;
    actividad.observacionesDocente = '';

    await registro.save();
    const resumenActualizado = await this.calcularHorasAula(aula._id);

    return {
      success: true,
      message: 'Jornada laboral actualizada exitosamente',
      actividad,
      resumenHoras: resumenActualizado
    };
  },

  async evaluarActividadLaboral(actividadId, docenteId, datos) {
    const registro = await ActividadLaboral.findOne({ 'actividades._id': actividadId });
    if (!registro) throw errorHttp('Actividad laboral no encontrada', 404);

    const actividad = typeof registro.actividades?.id === 'function'
      ? registro.actividades.id(actividadId)
      : (registro.actividades || []).find((a) => a._id?.toString() === actividadId.toString());
    if (!actividad) throw errorHttp('Actividad laboral no encontrada', 404);

    const aula = await AulaVirtual.findById(registro.aulaVirtual);
    if (!aula || aula.docenteTutor?.toString() !== docenteId.toString()) {
      throw errorHttp('No estas autorizado para evaluar actividades de esta aula virtual', 403);
    }

    const { estado, observacionesDocente } = datos;
    if (!estado || ![ESTADOS_ACTIVIDAD.APROBADO, ESTADOS_ACTIVIDAD.RECHAZADO].includes(estado)) {
      throw errorHttp("El estado de evaluacion debe ser 'aprobado' o 'rechazado'", 400);
    }

    if (estado === ESTADOS_ACTIVIDAD.APROBADO) {
      const fechaActStr = obtenerFechaISO(actividad.fecha);
      const hoyEcuadorStr = obtenerFechaHoyEcuadorISO();
      if (fechaActStr && fechaActStr > hoyEcuadorStr) {
        throw errorHttp(
          `No se puede aprobar una actividad con fecha futura (${fechaActStr}; hoy es ${hoyEcuadorStr})`,
          400
        );
      }
    }

    actividad.estadoAprobacion = estado;
    actividad.observacionesDocente = observacionesDocente ? observacionesDocente.trim() : '';
    await registro.save();

    const resumen = await this.calcularHorasAula(registro.aulaVirtual);

    return {
      success: true,
      message: `Actividad laboral ${estado === ESTADOS_ACTIVIDAD.APROBADO ? 'aprobada' : 'rechazada'} exitosamente`,
      actividad,
      resumenHoras: resumen
    };
  },

  async evaluarActividadesPendientesDocente(aulaId, docenteId, datos = {}) {
    const aula = await AulaVirtual.findById(aulaId);
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    if (aula.modalidad !== MODALIDADES.LABORAL) {
      throw errorHttp('Esta aula virtual no pertenece a la modalidad de Practicas Laborales', 400);
    }

    if (aula.docenteTutor?.toString() !== docenteId.toString()) {
      throw errorHttp('No estas autorizado para evaluar actividades de esta aula virtual', 403);
    }

    if (aula.estado !== ESTADOS_AULA.ABIERTA) {
      throw errorHttp('El aula virtual se encuentra cerrada; no se pueden evaluar actividades', 400);
    }

    const registro = await ActividadLaboral.findOne({ aulaVirtual: aulaId });
    const pendientes = (registro?.actividades || []).filter(
      (a) => a.estadoAprobacion === ESTADOS_ACTIVIDAD.PENDIENTE
    );

    if (!registro || pendientes.length === 0) {
      throw errorHttp('No existen actividades laborales pendientes por calificar en esta aula', 400);
    }

    const rechazadasRaw =
      datos?.rechazadas !== undefined ? datos.rechazadas : datos?.actividadesRechazadas;

    if (rechazadasRaw !== undefined && !Array.isArray(rechazadasRaw)) {
      throw errorHttp("El campo 'rechazadas' debe ser un arreglo de objetos { actividadId, observacionesDocente }", 400);
    }

    const mapaPendientes = new Map(pendientes.map((a) => [a._id.toString(), a]));
    const mapaRechazos = new Map();

    for (const item of rechazadasRaw || []) {
      const idRaw = String(item?.actividadId ?? item?.id ?? '').trim();
      if (!idRaw) {
        throw errorHttp("Cada elemento en 'rechazadas' debe incluir el campo 'actividadId'", 400);
      }
      if (!mapaPendientes.has(idRaw)) {
        throw errorHttp(
          `La actividad '${idRaw}' no existe o no se encuentra en estado pendiente dentro de esta aula`,
          400
        );
      }
      if (mapaRechazos.has(idRaw)) {
        throw errorHttp(`La actividad '${idRaw}' esta repetida en la lista de rechazadas`, 400);
      }
      const obsRechazo = String(
        item?.observacionesDocente ?? item?.observaciones ?? item?.motivo ?? ''
      ).trim();
      if (!obsRechazo) {
        throw errorHttp(
          `Debe ingresar 'observacionesDocente' para explicar el rechazo de la actividad '${idRaw}'`,
          400
        );
      }
      mapaRechazos.set(idRaw, obsRechazo);
    }

    const hoyEcuadorStr = obtenerFechaHoyEcuadorISO();
    const obsAprobacion =
      String(
        datos?.observacionesDocente ?? datos?.observaciones ?? datos?.observacionesAprobacion ?? ''
      ).trim() || 'Actividades revisadas y aprobadas en lote por el docente tutor.';

    for (const act of pendientes) {
      const idStr = act._id.toString();
      if (!mapaRechazos.has(idStr)) {
        const fechaActStr = obtenerFechaISO(act.fecha);
        if (fechaActStr && fechaActStr > hoyEcuadorStr) {
          throw errorHttp(
            `No se puede aprobar una actividad con fecha futura (${fechaActStr}; hoy es ${hoyEcuadorStr})`,
            400
          );
        }
      }
    }

    const actividadesAprobadas = [];
    const actividadesRechazadas = [];

    for (const act of pendientes) {
      const idStr = act._id.toString();
      if (mapaRechazos.has(idStr)) {
        act.estadoAprobacion = ESTADOS_ACTIVIDAD.RECHAZADO;
        act.observacionesDocente = mapaRechazos.get(idStr);
        actividadesRechazadas.push(act);
      } else {
        act.estadoAprobacion = ESTADOS_ACTIVIDAD.APROBADO;
        act.observacionesDocente = obsAprobacion;
        actividadesAprobadas.push(act);
      }
    }

    await registro.save();
    const resumenHoras = await this.calcularHorasAula(aulaId);

    const horasAprobadasLote = redondearHoras(
      actividadesAprobadas.reduce((acc, a) => acc + Number(a.horas || 0), 0)
    );
    const horasRechazadasLote = redondearHoras(
      actividadesRechazadas.reduce((acc, a) => acc + Number(a.horas || 0), 0)
    );

    const message =
      actividadesRechazadas.length === 0
        ? `Se aprobaron todas las actividades pendientes (${actividadesAprobadas.length})`
        : `Evaluacion en lote completada: ${actividadesAprobadas.length} aprobada(s) y ${actividadesRechazadas.length} rechazada(s)`;

    return {
      success: true,
      message,
      resumenLote: {
        totalPendientesProcesadas: pendientes.length,
        totalAprobadas: actividadesAprobadas.length,
        horasAprobadasLote,
        totalRechazadas: actividadesRechazadas.length,
        horasRechazadasLote
      },
      actividadesAprobadas,
      actividadesRechazadas,
      resumenHoras
    };
  }
};
