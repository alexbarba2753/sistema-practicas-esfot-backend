import { errorHttp } from './errorHttp.js';
import {
  obtenerFechaHoyEcuadorISO,
  obtenerFechaISO,
  parsearFechaCalendarioISO
} from './fechaEcuador.js';

export function validarJornadaLaboral(datos, aula, resumenActual, fechaReferencia = new Date()) {
  const { fecha, horaEntrada, horaSalida, descripcion } = datos || {};
  const almuerzoRaw =
    datos?.horasAlmuerzo !== undefined ? datos.horasAlmuerzo : datos?.horaAlmuerzo;

  if (!fecha || !horaEntrada || !horaSalida || !descripcion) {
    throw errorHttp(
      'Fecha, hora de entrada, hora de salida y descripcion tecnica son obligatorios',
      400
    );
  }

  const formatoHoraRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const entradaTrim = String(horaEntrada).trim();
  const salidaTrim = String(horaSalida).trim();

  if (!formatoHoraRegex.test(entradaTrim) || !formatoHoraRegex.test(salidaTrim)) {
    throw errorHttp('El formato de hora debe ser HH:mm en 24 horas (ejemplo: 08:00, 16:30)', 400);
  }

  const [hE, mE] = entradaTrim.split(':').map(Number);
  const [hS, mS] = salidaTrim.split(':').map(Number);

  if (mE % 10 !== 0 || mS % 10 !== 0) {
    throw errorHttp(
      'La hora de entrada y la hora de salida deben ingresarse en bloques de 10 minutos (ejemplo: 07:40, 07:50, 08:00, 08:10)',
      400
    );
  }

  const minEntrada = hE * 60 + mE;
  const minSalida = hS * 60 + mS;

  if (minSalida <= minEntrada) {
    throw errorHttp('La hora de salida debe ser posterior a la hora de entrada', 400);
  }

  let horasAlmuerzo = 0;
  if (almuerzoRaw !== undefined && almuerzoRaw !== null && String(almuerzoRaw).trim() !== '') {
    horasAlmuerzo = Number(almuerzoRaw);
    if (!Number.isFinite(horasAlmuerzo) || horasAlmuerzo < 0) {
      throw errorHttp('Las horas de almuerzo deben ser un numero mayor o igual a 0', 400);
    }
  }

  const minutosAlmuerzoExactos = horasAlmuerzo * 60;
  const minutosAlmuerzo = Math.round(minutosAlmuerzoExactos);
  if (
    Math.abs(minutosAlmuerzoExactos - minutosAlmuerzo) > 0.01 ||
    minutosAlmuerzo % 10 !== 0
  ) {
    throw errorHttp(
      'Las horas de almuerzo deben corresponder a bloques de 10 minutos (ejemplo: 0, 0.5, 1, 1.5, 2)',
      400
    );
  }

  const minutosTranscurridos = minSalida - minEntrada;
  const minutosNetos = minutosTranscurridos - minutosAlmuerzo;

  if (minutosNetos <= 0) {
    throw errorHttp(
      'Las horas de almuerzo no pueden ser iguales o mayores al tiempo entre la hora de entrada y la hora de salida',
      400
    );
  }

  const numHoras = Math.round((minutosNetos / 60) * 100) / 100;

  if (minutosNetos < 30 || minutosNetos > 480) {
    throw errorHttp(
      `El total calculado de horas trabajadas (${numHoras}h) debe estar entre 0.5 y 8 horas diarias reglamentarias`,
      400
    );
  }

  const { fechaObj, fechaStr } = parsearFechaCalendarioISO(fecha, 'fecha');
  const hoyEcuadorStr = obtenerFechaHoyEcuadorISO(fechaReferencia);

  if (fechaStr > hoyEcuadorStr) {
    throw errorHttp(
      `No se pueden registrar actividades con fechas futuras a la fecha actual (${hoyEcuadorStr})`,
      400
    );
  }

  if (aula?.fechaInicio) {
    const inicioStr = obtenerFechaISO(aula.fechaInicio);
    if (inicioStr && fechaStr < inicioStr) {
      throw errorHttp(
        `La fecha de la actividad no puede ser anterior al inicio del aula virtual (${inicioStr})`,
        400
      );
    }
  }

  if (aula?.fechaFin) {
    const finStr = obtenerFechaISO(aula.fechaFin);
    if (finStr && fechaStr > finStr) {
      throw errorHttp(
        `La fecha de la actividad no puede ser posterior a la fecha fin del aula virtual (${finStr})`,
        400
      );
    }
  }

  const descripcionTrim = String(descripcion).trim();
  if (descripcionTrim.length < 15) {
    throw errorHttp('La descripcion tecnica debe tener al menos 15 caracteres detallando las tareas desarrolladas', 400);
  }
  if (descripcionTrim.length > 1000) {
    throw errorHttp('La descripcion tecnica no puede superar los 1000 caracteres', 400);
  }

  return {
    fechaObj,
    fechaStr,
    horaEntrada: entradaTrim,
    horaSalida: salidaTrim,
    horasAlmuerzo: Math.round((minutosAlmuerzo / 60) * 100) / 100,
    horas: numHoras,
    descripcion: descripcionTrim
  };
}
