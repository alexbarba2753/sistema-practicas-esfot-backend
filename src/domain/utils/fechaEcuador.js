import { errorHttp } from './errorHttp.js';

export const ZONA_HORARIA_ECUADOR = 'America/Guayaquil';

function esMedianocheUtc(date) {
  return (
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  );
}

export function obtenerFechaHoyEcuadorISO(referencia = new Date()) {
  const fecha = referencia instanceof Date ? referencia : new Date(referencia);
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_HORARIA_ECUADOR,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(fecha);

  const anio = partes.find((p) => p.type === 'year')?.value;
  const mes = partes.find((p) => p.type === 'month')?.value;
  const dia = partes.find((p) => p.type === 'day')?.value;
  return `${anio}-${mes}-${dia}`;
}

export function obtenerFechaCalendarioHoyEcuador(referencia = new Date()) {
  return new Date(`${obtenerFechaHoyEcuadorISO(referencia)}T00:00:00.000Z`);
}

export function obtenerFechaISO(valor) {
  if (!valor) return '';

  if (typeof valor === 'string') {
    const limpio = valor.trim();
    const matchIso = limpio.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (matchIso) return limpio;

    const matchLatam = limpio.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (matchLatam) {
      const d = String(Number(matchLatam[1])).padStart(2, '0');
      const m = String(Number(matchLatam[2])).padStart(2, '0');
      return `${matchLatam[3]}-${m}-${d}`;
    }
  }

  const fecha = valor instanceof Date ? valor : new Date(valor);
  if (isNaN(fecha.getTime())) return '';

  if (esMedianocheUtc(fecha)) {
    const y = fecha.getUTCFullYear();
    const m = String(fecha.getUTCMonth() + 1).padStart(2, '0');
    const d = String(fecha.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return obtenerFechaHoyEcuadorISO(fecha);
}

export function parsearFechaCalendarioISO(fechaRaw, campo = 'fecha') {
  if (fechaRaw instanceof Date) {
    if (isNaN(fechaRaw.getTime())) {
      throw errorHttp(`La ${campo} proporcionada no es valida (YYYY-MM-DD)`, 400);
    }
    const fechaStr = obtenerFechaISO(fechaRaw);
    return {
      fechaStr,
      fechaObj: new Date(`${fechaStr}T00:00:00.000Z`)
    };
  }

  const limpio = String(fechaRaw || '').trim();
  const match = limpio.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    throw errorHttp(`La ${campo} proporcionada no tiene un formato valido (YYYY-MM-DD)`, 400);
  }

  const anio = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);
  const fechaObj = new Date(Date.UTC(anio, mes - 1, dia));

  if (
    fechaObj.getUTCFullYear() !== anio ||
    fechaObj.getUTCMonth() !== mes - 1 ||
    fechaObj.getUTCDate() !== dia
  ) {
    throw errorHttp(`La ${campo} ingresada (${limpio}) no existe en el calendario`, 400);
  }

  return {
    fechaStr: limpio,
    fechaObj
  };
}

export function formatearFechaLargaEcuador(valor = new Date()) {
  const fecha = valor instanceof Date ? valor : new Date(valor);
  if (isNaN(fecha.getTime())) return '';

  return fecha.toLocaleDateString('es-EC', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: esMedianocheUtc(fecha) ? 'UTC' : ZONA_HORARIA_ECUADOR
  });
}
