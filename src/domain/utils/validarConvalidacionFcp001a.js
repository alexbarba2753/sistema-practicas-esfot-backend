import { errorHttp } from './errorHttp.js';
import { MODALIDADES } from '../constants/practicasConstants.js';
import { validarCedula } from './validarCedula.js';
import {
  validarCelular,
  validarCorreo,
  validarRuc,
  validarSoloLetras,
  validarTelefono
} from './validadoresEntrada.js';

export const CELDAS_SECCION1Y2_LABORAL = ['A14', 'A15', 'A16', 'A17', 'A18', 'A19', 'A23'];
export const CELDAS_SECCION1Y2_COMUNITARIO = ['F14', 'F15', 'F16', 'F17', 'F18', 'F19', 'F20'];

const PALABRAS_ES = new Set([
  'de', 'la', 'el', 'los', 'las', 'en', 'y', 'con', 'por', 'para', 'que', 'se',
  'certificado', 'certifica', 'constancia', 'horas', 'hora', 'practicas', 'preprofesionales',
  'servicio', 'comunitario', 'vinculacion', 'sociedad', 'estudiante', 'duracion',
  'escuela', 'universidad', 'facultad', 'nacional', 'politecnica', 'aprobacion',
  'completado', 'curso', 'realizado', 'otorga', 'presente', 'desarrollo', 'software'
]);

const PALABRAS_EN = new Set([
  'the', 'of', 'and', 'to', 'for', 'in', 'with', 'on', 'by', 'is', 'has', 'this',
  'certificate', 'certification', 'certifies', 'hereby', 'awarded', 'completion',
  'completed', 'successfully', 'course', 'hours', 'hour', 'total', 'training',
  'software', 'development', 'program', 'internship', 'project'
]);

const CAMPOS_AMARILLOS_OBLIGATORIOS = [
  { key: 'carrera', seccion: 'CABECERA', etiqueta: 'Carrera', columna: 'C', fila: 5 },
  { key: 'estudianteNombre', seccion: 'Sección 3 - DATOS DEL ESTUDIANTE', etiqueta: 'Nombres y Apellidos', columna: 'C', fila: 26 },
  { key: 'cedula', seccion: 'Sección 3 - DATOS DEL ESTUDIANTE', etiqueta: 'Cédula de Identidad', columna: 'C', fila: 27 },
  { key: 'correo', seccion: 'Sección 3 - DATOS DEL ESTUDIANTE', etiqueta: 'Correo electrónico', columna: 'C', fila: 28 },
  { key: 'telefonoEstudiante', seccion: 'Sección 3 - DATOS DEL ESTUDIANTE', etiqueta: 'Teléfono', columna: 'H', fila: 28 },
  { key: 'celularEstudiante', seccion: 'Sección 3 - DATOS DEL ESTUDIANTE', etiqueta: 'Celular', columna: 'J', fila: 28 },
  { key: 'documentacionSoporte', seccion: 'Sección 4 - DOCUMENTACIÓN DE SOPORTE ADJUNTA', etiqueta: 'Documentación de soporte adjunta', columna: 'A', fila: 31 },
  { key: 'razonSocial', seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN', etiqueta: 'Razón Social', columna: 'C', fila: 34 },
  { key: 'ruc', seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN', etiqueta: 'RUC', columna: 'C', fila: 35 },
  { key: 'direccion', seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN', etiqueta: 'Dirección', columna: 'C', fila: 36 },
  { key: 'ciudad', seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN', etiqueta: 'Ciudad/País', columna: 'B', fila: 37 },
  { key: 'telefonoInst', seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN', etiqueta: 'Teléfono', columna: 'H', fila: 37 },
  { key: 'celularInst', seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN', etiqueta: 'Celular', columna: 'J', fila: 37 },
  { key: 'correoInst', seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN', etiqueta: 'Correo electrónico', columna: 'D', fila: 38 },
  { key: 'tipoInstitucion', seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN', etiqueta: 'Tipo de Institución', columna: 'D', fila: 39 },
  { key: 'campoAmplio', seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN', etiqueta: 'Campo Amplio', columna: 'D', fila: 40 },
  { key: 'campoEspecifico', seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN', etiqueta: 'Campo Específico', columna: 'D', fila: 41 },
  { key: 'codigoProyecto', seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN', etiqueta: 'Código de Proyecto/Convenio', columna: 'D', fila: 42 },
  { key: 'nombreProyecto', seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN', etiqueta: 'Nombre del Proyecto/Convenio', columna: 'H', fila: 42 },
  { key: 'resumenActividades', seccion: 'Sección 6 - INFORMACIÓN DE LAS ACTIVIDADES REALIZADAS', etiqueta: 'Breve resumen de las actividades realizadas', columna: 'A', fila: 48 },
  { key: 'contribucionConocimientos', seccion: 'Sección 6 - INFORMACIÓN DE LAS ACTIVIDADES REALIZADAS', etiqueta: 'Contribución al perfil de egreso', columna: 'A', fila: 50 },
  { key: 'resultadosAprendizaje', seccion: 'Sección 6 - INFORMACIÓN DE LAS ACTIVIDADES REALIZADAS', etiqueta: 'Resultados de aprendizaje del perfil de egreso', columna: 'A', fila: 52 },
  { key: 'asignaturasMalla', seccion: 'Sección 6 - INFORMACIÓN DE LAS ACTIVIDADES REALIZADAS', etiqueta: 'Asignaturas de la malla curricular y temáticas', columna: 'A', fila: 54 },
  { key: 'fechaInicioTexto', seccion: 'Sección 7 - INFORMACIÓN ADICIONAL', etiqueta: 'Fecha inicio', columna: 'C', fila: 58 },
  { key: 'fechaFinTexto', seccion: 'Sección 7 - INFORMACIÓN ADICIONAL', etiqueta: 'Fecha fin', columna: 'H', fila: 58 },
  { key: 'horasSolicitadasRaw', seccion: 'Sección 7 - INFORMACIÓN ADICIONAL', etiqueta: 'Horas solicitadas', columna: 'C', fila: 59 },
  { key: 'nombreResponsabilidad', seccion: 'Sección 8 - RESPONSABILIDAD DE LA INFORMACIÓN', etiqueta: 'Nombres y Apellidos', columna: 'B', fila: 63 },
  { key: 'cedulaResponsabilidad', seccion: 'Sección 8 - RESPONSABILIDAD DE LA INFORMACIÓN', etiqueta: 'Documento de identidad No.', columna: 'I', fila: 63 },
  { key: 'fechaDeclaracionTexto', seccion: 'Sección 8 - RESPONSABILIDAD DE LA INFORMACIÓN', etiqueta: 'Fecha', columna: 'B', fila: 65 }
];

export function normalizarSinTildes(texto = '') {
  return String(texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizarCedula(cedula = '') {
  return String(cedula).replace(/[-\s]/g, '').trim();
}

export function extraerNumeroHorasTexto(texto = '') {
  if (typeof texto === 'number') return Number.isFinite(texto) ? texto : 0;
  const limpio = String(texto || '').replace(',', '.');
  const match = limpio.match(/(-?\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : 0;
}

export function coincidenNombresPorTokens(nombreA = '', nombreB = '') {
  const tokensA = normalizarSinTildes(nombreA)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);
  const textoBNorm = normalizarSinTildes(nombreB).replace(/[^a-z0-9\s]/g, ' ');
  if (tokensA.length === 0 || !textoBNorm.trim()) return false;
  let coincidencias = 0;
  for (const token of tokensA) {
    if (textoBNorm.includes(token)) coincidencias++;
  }
  return coincidencias >= Math.min(2, tokensA.length);
}

export function contieneCorreoRegistrado(textoExcel = '', correoRegistrado = '') {
  const objetivo = String(correoRegistrado || '').trim().toLowerCase();
  if (!objetivo) return true;
  const texto = String(textoExcel || '').trim().toLowerCase();
  if (!texto) return false;
  const tokens = texto.split(/[\s,;/|()<>:"']+/).filter(Boolean);
  return tokens.includes(objetivo);
}

export function contieneTelefonoRegistrado(textoExcel = '', telefonoRegistrado = '') {
  const digitosDb = String(telefonoRegistrado || '').replace(/\D/g, '');
  if (!digitosDb) return true;
  const texto = String(textoExcel || '').trim();
  if (!texto) return false;

  const sinCeroInicial = digitosDb.startsWith('0') && digitosDb.length >= 9 ? digitosDb.slice(1) : '';
  const segmentos = texto.split(/[,;/|\n]+/).filter((s) => s.trim().length > 0);

  return segmentos.some((seg) => {
    const digitosSeg = seg.replace(/\D/g, '');
    if (!digitosSeg) return false;
    if (digitosSeg.includes(digitosDb)) return true;
    if (sinCeroInicial) {
      if (digitosSeg === sinCeroInicial || digitosSeg.includes(`593${sinCeroInicial}`)) {
        return true;
      }
    }
    return false;
  });
}

function validarCalendarioDDMMAAAA(dia, mes, anio) {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31 || anio < 1900 || anio > 2100) {
    return null;
  }
  const date = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    date.getUTCFullYear() !== anio ||
    date.getUTCMonth() !== mes - 1 ||
    date.getUTCDate() !== dia
  ) {
    return null;
  }
  return date;
}

export function parsearFechaDDMMAAAA(valor, campo = 'fecha') {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    throw errorHttp(`El campo ${campo} es obligatorio y debe tener formato DD/MM/AAAA`, 400);
  }

  if (typeof valor !== 'string') {
    throw errorHttp(`El campo ${campo} debe tener formato DD/MM/AAAA (ejemplo: 15/05/2026)`, 400);
  }

  const limpio = valor.trim();
  const match = limpio.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) {
    throw errorHttp(`El campo ${campo} debe tener formato DD/MM/AAAA (ejemplo: 15/05/2026)`, 400);
  }

  const dia = Number(match[1]);
  const mes = Number(match[2]);
  const anio = Number(match[3]);
  const date = validarCalendarioDDMMAAAA(dia, mes, anio);

  if (!date) {
    throw errorHttp(`La fecha ingresada en ${campo} (${limpio}) no existe en el calendario`, 400);
  }

  return { date, texto: limpio };
}

export function formatearFechaDDMMAAAA(valor) {
  if (!valor) return '';

  if (typeof valor === 'string') {
    const trim = valor.trim();
    const matchLatam = trim.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (matchLatam) {
      const d = Number(matchLatam[1]);
      const m = Number(matchLatam[2]);
      const y = Number(matchLatam[3]);
      if (validarCalendarioDDMMAAAA(d, m, y)) {
        return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
      }
      return '';
    }
  }

  const fecha = valor instanceof Date ? valor : new Date(valor);
  if (isNaN(fecha.getTime())) return '';

  const d = String(fecha.getUTCDate()).padStart(2, '0');
  const m = String(fecha.getUTCMonth() + 1).padStart(2, '0');
  const y = fecha.getUTCFullYear();
  return `${d}/${m}/${y}`;
}

const MESES_TEXTO_ES = {
  ene: 1,
  enero: 1,
  feb: 2,
  febrero: 2,
  mar: 3,
  marzo: 3,
  abr: 4,
  abril: 4,
  may: 5,
  mayo: 5,
  jun: 6,
  junio: 6,
  jul: 7,
  julio: 7,
  ago: 8,
  agosto: 8,
  sep: 9,
  sept: 9,
  set: 9,
  septiembre: 9,
  setiembre: 9,
  oct: 10,
  octubre: 10,
  nov: 11,
  noviembre: 11,
  dic: 12,
  diciembre: 12
};

export const PLACEHOLDERS_FCP001A = {
  carrera: 'INGRESAR CARRERA',
  estudianteNombre: 'INGRESAR NOMBRES Y APELLIDOS',
  cedula: 'INGRESAR CÉDULA',
  correo: 'INGRESAR CORREO ELECTRÓNICO',
  telefonoEstudiante: 'INGRESAR TELÉFONO',
  celularEstudiante: 'INGRESAR CELULAR',
  documentacionSoporte: 'INGRESAR DOCUMENTACIÓN DE SOPORTE',
  razonSocial: 'INGRESAR EMPRESA - ÁREA',
  ruc: 'INGRESAR RUC',
  direccion: 'INGRESAR DIRECCIÓN',
  ciudad: 'INGRESAR CIUDAD / PAÍS',
  telefonoInst: 'INGRESAR TELÉFONO',
  celularInst: 'INGRESAR CELULAR',
  correoInst: 'INGRESAR CORREO ELECTRÓNICO',
  tipoInstitucion: 'INGRESAR TIPO DE INSTITUCIÓN',
  campoAmplio: 'INGRESAR CAMPO AMPLIO',
  campoEspecifico: 'INGRESAR CAMPO ESPECÍFICO',
  codigoProyecto: 'INGRESAR CÓDIGO PROYECTO/CONVENIO',
  nombreProyecto: 'INGRESAR NOMBRE PROYECTO/CONVENIO',
  resumenActividades: 'INGRESAR RESUMEN DE ACTIVIDADES',
  contribucionConocimientos: 'INGRESAR CONTRIBUCIÓN AL PERFIL DE EGRESO',
  resultadosAprendizaje: 'INGRESAR RESULTADOS DE APRENDIZAJE',
  asignaturasMalla: 'INGRESAR ASIGNATURAS DE LA MALLA',
  fechaInicioTexto: 'DD/MM/AAAA',
  fechaFinTexto: 'DD/MM/AAAA',
  horasSolicitadasRaw: 'INGRESAR HORAS SOLICITADAS',
  nombreResponsabilidad: 'INGRESAR NOMBRES Y APELLIDOS',
  cedulaResponsabilidad: 'INGRESAR CÉDULA',
  fechaDeclaracionTexto: 'DD/MM/AAAA'
};

export function esValorVacioOPlaceholder(valor) {
  if (valor === undefined || valor === null) return true;
  const txt = String(valor).trim();
  if (!txt) return true;
  return /^(?:colocar(?:\s+.+)?|ingresar(?:\s+.+)?|dd\/mm\/aaaa)$/i.test(txt);
}

export function extraerEmpresaYArea(razonSocial = '', areaAsignada = '') {
  const razonLimpia = String(razonSocial || '').trim();
  const areaDirecta = String(areaAsignada || '').trim();

  if (esValorVacioOPlaceholder(razonLimpia)) {
    return {
      empresa: '',
      area: esValorVacioOPlaceholder(areaDirecta) ? '' : areaDirecta,
      completo: false,
      textoCombinado: ''
    };
  }

  const partes = razonLimpia.split(/\s*[-–—]\s*/).map((p) => p.trim()).filter(Boolean);
  let empresa = partes[0] || '';
  let area = partes.length >= 2 ? partes.slice(1).join(' - ').trim() : '';

  if (!area && !esValorVacioOPlaceholder(areaDirecta)) {
    area = areaDirecta;
  }

  if (esValorVacioOPlaceholder(area)) {
    area = '';
  }

  const completo = Boolean(empresa && area);
  const textoCombinado = completo ? `${empresa} - ${area}` : empresa;

  return { empresa, area, completo, textoCombinado };
}

export function normalizarFechaTolerante(valor) {
  if (valor === undefined || valor === null) {
    return { valida: false, date: null, texto: 'DD/MM/AAAA', motivo: 'vacio' };
  }

  if (valor instanceof Date && !isNaN(valor.getTime())) {
    return { valida: true, date: valor, texto: formatearFechaDDMMAAAA(valor) };
  }

  const raw = String(valor).trim();
  if (!raw || esValorVacioOPlaceholder(raw)) {
    return { valida: false, date: null, texto: 'DD/MM/AAAA', motivo: 'vacio' };
  }

  const matchIso = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (matchIso) {
    const anio = Number(matchIso[1]);
    const mes = Number(matchIso[2]);
    const dia = Number(matchIso[3]);
    const date = validarCalendarioDDMMAAAA(dia, mes, anio);
    if (date) {
      return {
        valida: true,
        date,
        texto: `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${anio}`
      };
    }
    return { valida: false, date: null, texto: 'DD/MM/AAAA', motivo: 'calendario', original: raw };
  }

  const matchLatam = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (matchLatam) {
    const dia = Number(matchLatam[1]);
    const mes = Number(matchLatam[2]);
    const anio = Number(matchLatam[3]);
    const date = validarCalendarioDDMMAAAA(dia, mes, anio);
    if (date) {
      return {
        valida: true,
        date,
        texto: `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${anio}`
      };
    }
    return { valida: false, date: null, texto: 'DD/MM/AAAA', motivo: 'calendario', original: raw };
  }

  const norm = normalizarSinTildes(raw)
    .replace(/[,]/g, ' ')
    .replace(/\b(el|del|de)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const matchTextoDmy = norm.match(/^(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})$/);
  if (matchTextoDmy) {
    const dia = Number(matchTextoDmy[1]);
    const mes = MESES_TEXTO_ES[matchTextoDmy[2]];
    const anio = Number(matchTextoDmy[3]);
    if (mes) {
      const date = validarCalendarioDDMMAAAA(dia, mes, anio);
      if (date) {
        return {
          valida: true,
          date,
          texto: `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${anio}`
        };
      }
    }
    return { valida: false, date: null, texto: 'DD/MM/AAAA', motivo: 'irreconocible', original: raw };
  }

  const matchTextoMdy = norm.match(/^([a-z]+)\.?\s+(\d{1,2})\s+(\d{4})$/);
  if (matchTextoMdy) {
    const mes = MESES_TEXTO_ES[matchTextoMdy[1]];
    const dia = Number(matchTextoMdy[2]);
    const anio = Number(matchTextoMdy[3]);
    if (mes) {
      const date = validarCalendarioDDMMAAAA(dia, mes, anio);
      if (date) {
        return {
          valida: true,
          date,
          texto: `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${anio}`
        };
      }
    }
    return { valida: false, date: null, texto: 'DD/MM/AAAA', motivo: 'irreconocible', original: raw };
  }

  return { valida: false, date: null, texto: 'DD/MM/AAAA', motivo: 'irreconocible', original: raw };
}

export function construirTextoSeccion4Estandar({
  modalidad,
  empresa,
  area,
  areaOEmpresa,
  tituloCertificado,
  horasCertificado
}) {
  const etiquetaModalidad =
    modalidad === MODALIDADES.COMUNITARIO
      ? 'Prácticas de Servicio Comunitario'
      : 'Prácticas Pre-Profesionales';

  const parsed = extraerEmpresaYArea(empresa || areaOEmpresa || '', area || '');
  let entidadTexto = '';
  if (parsed.completo) {
    entidadTexto = `${parsed.empresa} - ${parsed.area}`;
  } else if (parsed.empresa) {
    entidadTexto = parsed.empresa;
  } else if (parsed.area) {
    entidadTexto = parsed.area;
  } else {
    entidadTexto = 'Institución Formadora';
  }

  const tituloTexto = String(tituloCertificado || '').trim() || 'Certificado de Actividades';
  const numHoras = Number(horasCertificado);
  const sufijoHoras = Number.isFinite(numHoras) && numHoras > 0 ? ` (${numHoras} horas)` : '';
  return `Certificado de ${etiquetaModalidad} - ${entidadTexto} - ${tituloTexto}${sufijoHoras}`;
}

export function construirTextoSeccion7HorasEstandar(horas, modalidad) {
  const numHoras = extraerNumeroHorasTexto(horas);
  const etiquetaModalidad =
    modalidad === MODALIDADES.COMUNITARIO
      ? 'Prácticas de Servicio Comunitario'
      : 'Prácticas Pre-Profesionales';
  return `${numHoras} horas de ${etiquetaModalidad}`;
}

export function construirObservacionComisionEstandar(
  horas,
  modalidad,
  observacionExtra = '',
  { esPracticaLaboralFaa119 = false } = {}
) {
  const numHoras = extraerNumeroHorasTexto(horas);
  const etiqueta = esPracticaLaboralFaa119
    ? 'prácticas laborales'
    : modalidad === MODALIDADES.COMUNITARIO
      ? 'servicio comunitario'
      : 'prácticas preprofesionales';
  const prefijo =
    Number.isFinite(numHoras) && numHoras > 0
      ? `Se aprueban ${numHoras} horas de ${etiqueta}`
      : `Se aprueban las horas de ${etiqueta}`;
  const extra = String(observacionExtra || '').trim();
  if (!extra) return prefijo;
  if (normalizarSinTildes(extra).startsWith(normalizarSinTildes(prefijo))) {
    return extra;
  }
  return `${prefijo}. ${extra}`;
}

export function detectarIdiomaCertificado(texto = '') {
  const textoStr = String(texto || '');
  const sinTildes = normalizarSinTildes(textoStr);
  const palabras = sinTildes.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((p) => p.length >= 2);

  if (palabras.length < 4) {
    return { soportado: false, idioma: 'otro', coincidenciasEs: 0, coincidenciasEn: 0 };
  }

  let hitsEs = 0;
  let hitsEn = 0;
  for (const p of palabras) {
    if (PALABRAS_ES.has(p)) hitsEs++;
    if (PALABRAS_EN.has(p)) hitsEn++;
  }

  const totalHits = hitsEs + hitsEn;
  const ratio = totalHits / palabras.length;

  if (totalHits >= 2 && ratio >= 0.08) {
    const idioma = hitsEn > hitsEs ? 'en' : 'es';
    return { soportado: true, idioma, coincidenciasEs: hitsEs, coincidenciasEn: hitsEn };
  }

  return { soportado: false, idioma: 'otro', coincidenciasEs: hitsEs, coincidenciasEn: hitsEn };
}

function agruparPorSeccion(items) {
  const mapa = new Map();
  for (const { seccion, ...resto } of items) {
    if (!mapa.has(seccion)) {
      mapa.set(seccion, []);
    }
    mapa.get(seccion).push(resto);
  }
  const resultado = [];
  for (const [seccion, campos] of mapa.entries()) {
    resultado.push({ seccion, campos });
  }
  return resultado;
}

export function validarCamposAmarillosLlenos(datosRaw = {}) {
  const faltantes = [];
  const lineasPorSeccion = new Map();

  for (const def of CAMPOS_AMARILLOS_OBLIGATORIOS) {
    const valor = datosRaw[def.key];
    if (esValorVacioOPlaceholder(valor)) {
      faltantes.push({
        seccion: def.seccion,
        etiqueta: def.etiqueta,
        celda: `${def.columna}${def.fila}`
      });
      if (!lineasPorSeccion.has(def.seccion)) {
        lineasPorSeccion.set(def.seccion, []);
      }
      lineasPorSeccion.get(def.seccion).push(`${def.etiqueta} (Columna ${def.columna} Fila ${def.fila})`);
    }
  }

  const faltantesPorSeccion = agruparPorSeccion(faltantes);
  const lineas = ['Faltan campos obligatorios'];
  for (const [seccion, items] of lineasPorSeccion.entries()) {
    lineas.push(seccion);
    lineas.push(...items);
  }

  return {
    completo: faltantes.length === 0,
    faltantesPorSeccion,
    mensajeFormateado: faltantes.length > 0 ? lineas.join('\n') : ''
  };
}

function mapearFormularioACamposAmarillos(formulario, aula) {
  const de = formulario?.datosEstudiante || {};
  const er = formulario?.entidadReceptora || aula?.datosInstitucion || {};
  const ci = formulario?.contenidoIa || {};
  const fc = formulario?.fechasConvalidacion || {};
  const dr = formulario?.declaracionResponsabilidad || {};
  const estDb = aula?.estudiante && typeof aula.estudiante === 'object' ? aula.estudiante : {};

  const fechaInicioTexto =
    fc.fechaInicio ||
    formatearFechaDDMMAAAA(aula?.fechaInicio) ||
    '';
  const fechaFinTexto =
    fc.fechaFin ||
    formatearFechaDDMMAAAA(aula?.fechaFin) ||
    '';
  const fechaDeclTexto =
    dr.fecha ||
    formatearFechaDDMMAAAA(formulario?.fechaDeclaracion) ||
    '';
  const horasRaw =
    fc.horasSolicitadasRaw ||
    (formulario?.totalHoras > 0 ? String(formulario.totalHoras) : '') ||
    (aula?.horasRequeridas > 0 ? String(aula.horasRequeridas) : '');

  return {
    carrera: formulario?.carrera ?? aula?.carrera ?? '',
    estudianteNombre: de.nombresApellidos ?? (estDb.nombres ? `${estDb.nombres} ${estDb.apellidos || ''}`.trim() : ''),
    cedula: de.cedula ?? estDb.cedula ?? '',
    correo: de.correo ?? '',
    telefonoEstudiante: de.telefono ?? '',
    celularEstudiante: de.celular ?? '',
    documentacionSoporte: formulario?.documentacionSoporte ?? '',
    razonSocial: er.razonSocial ?? '',
    ruc: er.ruc ?? '',
    direccion: er.direccion ?? '',
    ciudad: er.ciudad ?? '',
    telefonoInst: er.telefono ?? er.telefonoInst ?? '',
    celularInst: er.celular ?? er.celularInst ?? '',
    correoInst: er.correo ?? er.correoInst ?? '',
    tipoInstitucion: er.tipoEntidad ?? er.tipoInstitucion ?? '',
    campoAmplio: er.campoAmplio ?? '',
    campoEspecifico: er.campoEspecifico ?? '',
    codigoProyecto: er.codigoProyecto ?? '',
    nombreProyecto: er.nombreProyecto ?? '',
    resumenActividades: ci.resumenActividades ?? '',
    contribucionConocimientos: ci.contribucionConocimientos ?? '',
    resultadosAprendizaje: ci.resultadosAprendizaje ?? '',
    asignaturasMalla: ci.asignaturasMalla ?? '',
    fechaInicioTexto,
    fechaFinTexto,
    horasSolicitadasRaw: horasRaw,
    nombreResponsabilidad: dr.nombresApellidos ?? '',
    cedulaResponsabilidad: dr.cedula ?? '',
    fechaDeclaracionTexto: fechaDeclTexto
  };
}

function agregarError(lista, { seccion, etiqueta, columna, fila, celda, mensaje }) {
  lista.push({
    seccion,
    etiqueta,
    celda: celda || (columna && fila ? `${columna}${fila}` : ''),
    mensaje
  });
}

function intentarParsearFechaEstricto(valor) {
  try {
    return { ok: true, ...parsearFechaDDMMAAAA(valor, 'fecha') };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export function validarFormularioConvalidacionCompleto({
  formulario,
  aula,
  estudianteDb = null,
  certificadoAnalisis = null,
  textoCertificado = ''
}) {
  const datosRaw = mapearFormularioACamposAmarillos(formulario, aula);
  const { faltantesPorSeccion } = validarCamposAmarillosLlenos(datosRaw);
  const errores = [];
  const advertencias = [];

  for (const grupo of faltantesPorSeccion) {
    for (const c of grupo.campos) {
      agregarError(errores, {
        seccion: grupo.seccion,
        etiqueta: c.etiqueta,
        celda: c.celda,
        mensaje: 'Campo obligatorio incompleto'
      });
    }
  }

  // Validacion de marcas de Seccion 1 y 2
  const marcas = Array.isArray(formulario?.seccion1y2Marcas) && formulario.seccion1y2Marcas.length > 0
    ? formulario.seccion1y2Marcas
    : Array.isArray(aula?.seccion1y2Marcas)
      ? aula.seccion1y2Marcas
      : [];
  const marcasLab = marcas.filter((m) => CELDAS_SECCION1Y2_LABORAL.includes(m));
  const marcasCom = marcas.filter((m) => CELDAS_SECCION1Y2_COMUNITARIO.includes(m));

  if (aula?.modalidad === 'laboral') {
    if (marcasLab.length === 0) {
      agregarError(errores, {
        seccion: 'Sección 1 y 2 - ACTIVIDADES DE CONVALIDACIÓN / RECONOCIMIENTO',
        etiqueta: 'Casillas de Convalidación Laboral',
        columna: 'A',
        fila: 14,
        mensaje: 'Debe marcar al menos una opción de convalidación laboral (A14:A19 o A23)'
      });
    }
    if (marcasCom.length > 0) {
      agregarError(errores, {
        seccion: 'Sección 1 y 2 - ACTIVIDADES DE CONVALIDACIÓN / RECONOCIMIENTO',
        etiqueta: 'Casillas de Servicio Comunitario',
        columna: 'F',
        fila: 14,
        mensaje: 'El aula es modalidad laboral; no debe marcar opciones de servicio comunitario (F14:F20)'
      });
    }
  } else if (aula?.modalidad === MODALIDADES.COMUNITARIO) {
    if (marcasCom.length === 0) {
      agregarError(errores, {
        seccion: 'Sección 1 - ACTIVIDADES DE SERVICIO COMUNITARIO',
        etiqueta: 'Casillas de Servicio Comunitario',
        columna: 'F',
        fila: 14,
        mensaje: 'Debe marcar al menos una opción de servicio comunitario (F14:F20)'
      });
    }
    if (marcasLab.length > 0) {
      agregarError(errores, {
        seccion: 'Sección 1 y 2 - ACTIVIDADES DE CONVALIDACIÓN / RECONOCIMIENTO',
        etiqueta: 'Casillas de Convalidación Laboral',
        columna: 'A',
        fila: 14,
        mensaje: 'El aula es modalidad comunitaria; no debe marcar opciones laborales (A14:A19 o A23)'
      });
    }
  }

  // Formatos Seccion 3
  if (!esValorVacioOPlaceholder(datosRaw.estudianteNombre)) {
    try {
      validarSoloLetras(datosRaw.estudianteNombre, { campo: 'Nombres y Apellidos', min: 2, max: 100 });
    } catch (e) {
      agregarError(errores, {
        seccion: 'Sección 3 - DATOS DEL ESTUDIANTE',
        etiqueta: 'Nombres y Apellidos',
        columna: 'C',
        fila: 26,
        mensaje: e.message
      });
    }
  }

  const cedulaNorm = !esValorVacioOPlaceholder(datosRaw.cedula) ? normalizarCedula(datosRaw.cedula) : '';
  if (cedulaNorm && !validarCedula(cedulaNorm)) {
    agregarError(errores, {
      seccion: 'Sección 3 - DATOS DEL ESTUDIANTE',
      etiqueta: 'Cédula de Identidad',
      columna: 'C',
      fila: 27,
      mensaje: 'Número de cédula ecuatoriana inválido'
    });
  }

  if (!esValorVacioOPlaceholder(datosRaw.correo)) {
    try {
      validarCorreo(datosRaw.correo, { campo: 'Correo electrónico', max: 120 });
    } catch (e) {
      agregarError(errores, {
        seccion: 'Sección 3 - DATOS DEL ESTUDIANTE',
        etiqueta: 'Correo electrónico',
        columna: 'C',
        fila: 28,
        mensaje: e.message
      });
    }
  }

  if (!esValorVacioOPlaceholder(datosRaw.telefonoEstudiante)) {
    try {
      validarTelefono(datosRaw.telefonoEstudiante, { campo: 'Teléfono', permitirNA: true });
    } catch (e) {
      agregarError(errores, {
        seccion: 'Sección 3 - DATOS DEL ESTUDIANTE',
        etiqueta: 'Teléfono',
        columna: 'H',
        fila: 28,
        mensaje: e.message
      });
    }
  }

  if (!esValorVacioOPlaceholder(datosRaw.celularEstudiante)) {
    try {
      validarCelular(datosRaw.celularEstudiante, { campo: 'Celular', permitirNA: true });
    } catch (e) {
      agregarError(errores, {
        seccion: 'Sección 3 - DATOS DEL ESTUDIANTE',
        etiqueta: 'Celular',
        columna: 'J',
        fila: 28,
        mensaje: e.message
      });
    }
  }

  // Formatos Seccion 5
  const areaAsignadaForm = formulario?.entidadReceptora?.areaAsignada || aula?.datosInstitucion?.areaAsignada || '';
  if (!esValorVacioOPlaceholder(datosRaw.razonSocial)) {
    const infoEmpresaArea = extraerEmpresaYArea(datosRaw.razonSocial, areaAsignadaForm);
    if (!infoEmpresaArea.completo) {
      agregarError(errores, {
        seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN',
        etiqueta: 'Razón Social (Empresa y Área)',
        columna: 'C',
        fila: 34,
        mensaje: 'Debe ingresar tanto la Empresa como el Área en el formato "Empresa - Área" (ej. Escuela Politécnica Nacional - Secretaría General)'
      });
    }
  }

  if (!esValorVacioOPlaceholder(datosRaw.ruc)) {
    try {
      validarRuc(datosRaw.ruc, { campo: 'RUC', permitirNA: true });
    } catch (e) {
      agregarError(errores, {
        seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN',
        etiqueta: 'RUC',
        columna: 'C',
        fila: 35,
        mensaje: e.message
      });
    }
  }

  if (!esValorVacioOPlaceholder(datosRaw.ciudad) && !/^n\/?a$/i.test(String(datosRaw.ciudad).trim())) {
    try {
      validarSoloLetras(datosRaw.ciudad, { campo: 'Ciudad/País', min: 2, max: 60, permitirCiudad: true });
    } catch (e) {
      agregarError(errores, {
        seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN',
        etiqueta: 'Ciudad/País',
        columna: 'B',
        fila: 37,
        mensaje: e.message
      });
    }
  }

  if (!esValorVacioOPlaceholder(datosRaw.telefonoInst)) {
    try {
      validarTelefono(datosRaw.telefonoInst, { campo: 'Teléfono', permitirNA: false });
    } catch (e) {
      agregarError(errores, {
        seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN',
        etiqueta: 'Teléfono',
        columna: 'H',
        fila: 37,
        mensaje: e.message
      });
    }
  }

  if (!esValorVacioOPlaceholder(datosRaw.celularInst)) {
    try {
      validarCelular(datosRaw.celularInst, { campo: 'Celular', permitirNA: false });
    } catch (e) {
      agregarError(errores, {
        seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN',
        etiqueta: 'Celular',
        columna: 'J',
        fila: 37,
        mensaje: e.message
      });
    }
  }

  if (!esValorVacioOPlaceholder(datosRaw.correoInst)) {
    try {
      validarCorreo(datosRaw.correoInst, { campo: 'Correo electrónico', max: 120, permitirNA: true });
    } catch (e) {
      agregarError(errores, {
        seccion: 'Sección 5 - INFORMACIÓN DE LA INSTITUCIÓN',
        etiqueta: 'Correo electrónico',
        columna: 'D',
        fila: 38,
        mensaje: e.message
      });
    }
  }

  // Fechas Seccion 7 (DD/MM/AAAA y orden cronologico)
  const resFIni = !esValorVacioOPlaceholder(datosRaw.fechaInicioTexto)
    ? intentarParsearFechaEstricto(datosRaw.fechaInicioTexto)
    : null;
  if (resFIni && !resFIni.ok) {
    agregarError(errores, {
      seccion: 'Sección 7 - INFORMACIÓN ADICIONAL',
      etiqueta: 'Fecha inicio',
      columna: 'C',
      fila: 58,
      mensaje: resFIni.error
    });
  }

  const resFFin = !esValorVacioOPlaceholder(datosRaw.fechaFinTexto)
    ? intentarParsearFechaEstricto(datosRaw.fechaFinTexto)
    : null;
  if (resFFin && !resFFin.ok) {
    agregarError(errores, {
      seccion: 'Sección 7 - INFORMACIÓN ADICIONAL',
      etiqueta: 'Fecha fin',
      columna: 'H',
      fila: 58,
      mensaje: resFFin.error
    });
  }

  if (resFIni?.ok && resFFin?.ok && resFFin.date < resFIni.date) {
    agregarError(errores, {
      seccion: 'Sección 7 - INFORMACIÓN ADICIONAL',
      etiqueta: 'Fecha fin',
      columna: 'H',
      fila: 58,
      mensaje: `La fecha fin (${resFFin.texto}) no puede ser anterior a la fecha inicio (${resFIni.texto})`
    });
  }

  // Horas Seccion 7
  const horasSolicitadas = !esValorVacioOPlaceholder(datosRaw.horasSolicitadasRaw)
    ? extraerNumeroHorasTexto(datosRaw.horasSolicitadasRaw)
    : 0;
  const topeModalidad = aula?.modalidad === 'laboral' ? 240 : 96;
  if (!esValorVacioOPlaceholder(datosRaw.horasSolicitadasRaw)) {
    if (!Number.isFinite(horasSolicitadas) || horasSolicitadas <= 0) {
      agregarError(errores, {
        seccion: 'Sección 7 - INFORMACIÓN ADICIONAL',
        etiqueta: 'Horas solicitadas',
        columna: 'C',
        fila: 59,
        mensaje: 'El número de horas solicitadas debe ser mayor a cero'
      });
    } else {
      if (horasSolicitadas < 10) {
        advertencias.push({
          seccion: 'Sección 7 - INFORMACIÓN ADICIONAL',
          celda: 'C59',
          mensaje: `Las horas solicitadas (${horasSolicitadas}h) son menores al mínimo sugerido de 10 horas; el docente tutor decidirá si aprueba esta solicitud.`
        });
      }
      if (horasSolicitadas > topeModalidad) {
        agregarError(errores, {
          seccion: 'Sección 7 - INFORMACIÓN ADICIONAL',
          etiqueta: 'Horas solicitadas',
          columna: 'C',
          fila: 59,
          mensaje: `Solo puede validar hasta un máximo reglamentario de ${topeModalidad} horas para modalidad ${aula?.modalidad || 'laboral'} (ingresó ${horasSolicitadas}h)`
        });
      }
    }
  }

  // Formatos Seccion 8 y consistencia Seccion 3 vs 8
  if (!esValorVacioOPlaceholder(datosRaw.nombreResponsabilidad)) {
    try {
      validarSoloLetras(datosRaw.nombreResponsabilidad, { campo: 'Nombres y Apellidos', min: 2, max: 100 });
    } catch (e) {
      agregarError(errores, {
        seccion: 'Sección 8 - RESPONSABILIDAD DE LA INFORMACIÓN',
        etiqueta: 'Nombres y Apellidos',
        columna: 'B',
        fila: 63,
        mensaje: e.message
      });
    }
  }

  const cedulaRespNorm = !esValorVacioOPlaceholder(datosRaw.cedulaResponsabilidad)
    ? normalizarCedula(datosRaw.cedulaResponsabilidad)
    : '';
  if (cedulaRespNorm && !validarCedula(cedulaRespNorm)) {
    agregarError(errores, {
      seccion: 'Sección 8 - RESPONSABILIDAD DE LA INFORMACIÓN',
      etiqueta: 'Documento de identidad No.',
      columna: 'I',
      fila: 63,
      mensaje: 'Número de cédula ecuatoriana inválido'
    });
  }

  if (!esValorVacioOPlaceholder(datosRaw.fechaDeclaracionTexto)) {
    const resFDecl = intentarParsearFechaEstricto(datosRaw.fechaDeclaracionTexto);
    if (!resFDecl.ok) {
      agregarError(errores, {
        seccion: 'Sección 8 - RESPONSABILIDAD DE LA INFORMACIÓN',
        etiqueta: 'Fecha',
        columna: 'B',
        fila: 65,
        mensaje: resFDecl.error
      });
    }
  }

  if (cedulaNorm && cedulaRespNorm && cedulaNorm !== cedulaRespNorm) {
    agregarError(errores, {
      seccion: 'Sección 8 - RESPONSABILIDAD DE LA INFORMACIÓN',
      etiqueta: 'Documento de identidad No.',
      columna: 'I',
      fila: 63,
      mensaje: `La cédula de la Sección 8 (${cedulaRespNorm}) no coincide con la de la Sección 3 (${cedulaNorm})`
    });
  }

  if (
    !esValorVacioOPlaceholder(datosRaw.estudianteNombre) &&
    !esValorVacioOPlaceholder(datosRaw.nombreResponsabilidad) &&
    !coincidenNombresPorTokens(datosRaw.estudianteNombre, datosRaw.nombreResponsabilidad)
  ) {
    agregarError(errores, {
      seccion: 'Sección 8 - RESPONSABILIDAD DE LA INFORMACIÓN',
      etiqueta: 'Nombres y Apellidos',
      columna: 'B',
      fila: 63,
      mensaje: `El nombre de la Sección 8 ("${datosRaw.nombreResponsabilidad}") no coincide con el de la Sección 3 ("${datosRaw.estudianteNombre}")`
    });
  }

  // Coincidencia con usuario registrado en BD
  if (estudianteDb) {
    const cedulaDb = normalizarCedula(estudianteDb.cedula || '');
    if (cedulaDb && cedulaNorm && cedulaNorm !== cedulaDb) {
      agregarError(errores, {
        seccion: 'Sección 3 - DATOS DEL ESTUDIANTE',
        etiqueta: 'Cédula de Identidad',
        columna: 'C',
        fila: 27,
        mensaje: `La cédula (${cedulaNorm}) no coincide con el usuario registrado (${cedulaDb})`
      });
    }

    const nombreDb = `${estudianteDb.nombres || ''} ${estudianteDb.apellidos || ''}`.trim();
    if (
      nombreDb &&
      !esValorVacioOPlaceholder(datosRaw.estudianteNombre) &&
      !coincidenNombresPorTokens(nombreDb, datosRaw.estudianteNombre)
    ) {
      agregarError(errores, {
        seccion: 'Sección 3 - DATOS DEL ESTUDIANTE',
        etiqueta: 'Nombres y Apellidos',
        columna: 'C',
        fila: 26,
        mensaje: `El nombre ("${datosRaw.estudianteNombre}") no coincide con el estudiante registrado ("${nombreDb}")`
      });
    }

    const correoDb = String(estudianteDb.correo || '').trim().toLowerCase();
    if (
      correoDb &&
      !esValorVacioOPlaceholder(datosRaw.correo) &&
      !contieneCorreoRegistrado(datosRaw.correo, correoDb)
    ) {
      agregarError(errores, {
        seccion: 'Sección 3 - DATOS DEL ESTUDIANTE',
        etiqueta: 'Correo electrónico',
        columna: 'C',
        fila: 28,
        mensaje: `El correo ("${datosRaw.correo}") no coincide ni contiene el correo registrado (${correoDb})`
      });
    }

    const telefonoDb = String(estudianteDb.telefono || '').trim();
    const tieneContactoForm =
      !esValorVacioOPlaceholder(datosRaw.celularEstudiante) ||
      !esValorVacioOPlaceholder(datosRaw.telefonoEstudiante);
    if (telefonoDb && tieneContactoForm) {
      const coincideContacto =
        contieneTelefonoRegistrado(datosRaw.celularEstudiante, telefonoDb) ||
        contieneTelefonoRegistrado(datosRaw.telefonoEstudiante, telefonoDb);
      if (!coincideContacto) {
        agregarError(errores, {
          seccion: 'Sección 3 - DATOS DEL ESTUDIANTE',
          etiqueta: 'Teléfono / Celular',
          columna: 'J',
          fila: 28,
          mensaje: `El teléfono/celular del formulario no coincide con el número registrado del estudiante (${telefonoDb})`
        });
      }
    }
  }

  // Validacion de certificado PDF (soporte español e inglés)
  if (textoCertificado && String(textoCertificado).trim().length > 0) {
    const idiomaInfo = detectarIdiomaCertificado(textoCertificado);
    if (!idiomaInfo.soportado) {
      advertencias.push({
        seccion: 'CERTIFICADO PDF ADJUNTO',
        celda: 'PDF',
        mensaje: 'El certificado PDF parece estar en un idioma distinto a español o inglés; no se pueden realizar las validaciones automáticas contra el certificado, aunque puede continuar bajo criterio del docente y administrador.'
      });
    } else if (certificadoAnalisis) {
      const nombreReferencia = estudianteDb
        ? `${estudianteDb.nombres || ''} ${estudianteDb.apellidos || ''}`.trim()
        : datosRaw.estudianteNombre;
      const coincideNombreCert =
        (nombreReferencia && coincidenNombresPorTokens(nombreReferencia, textoCertificado)) ||
        (datosRaw.estudianteNombre && coincidenNombresPorTokens(datosRaw.estudianteNombre, textoCertificado));

      if (!coincideNombreCert) {
        agregarError(errores, {
          seccion: 'Sección 3 - DATOS DEL ESTUDIANTE',
          etiqueta: 'Nombres y Apellidos',
          columna: 'C',
          fila: 26,
          mensaje: `El nombre del estudiante ("${datosRaw.estudianteNombre}") no concuerda con el certificado PDF adjunto`
        });
      }

      if (certificadoAnalisis.cedulaDetectada && cedulaNorm && certificadoAnalisis.cedulaDetectada !== cedulaNorm) {
        agregarError(errores, {
          seccion: 'Sección 3 - DATOS DEL ESTUDIANTE',
          etiqueta: 'Cédula de Identidad',
          columna: 'C',
          fila: 27,
          mensaje: `La cédula encontrada en el certificado (${certificadoAnalisis.cedulaDetectada}) no coincide con la del formulario (${cedulaNorm})`
        });
      }

      if (aula?.modalidad === 'laboral' && certificadoAnalisis.esComunitarioExplicito) {
        agregarError(errores, {
          seccion: 'Sección 1 y 2 - ACTIVIDADES DE CONVALIDACIÓN / RECONOCIMIENTO',
          etiqueta: 'Modalidad vs Certificado PDF',
          columna: 'A',
          fila: 14,
          mensaje: 'Inconsistencia de modalidad: el aula es laboral pero el certificado corresponde a servicio comunitario o vinculación'
        });
      } else if (
        aula?.modalidad === MODALIDADES.COMUNITARIO &&
        (certificadoAnalisis.esLaboralExplicito ||
          (certificadoAnalisis.esCursoPlataforma && !certificadoAnalisis.esComunitarioExplicito))
      ) {
        agregarError(errores, {
          seccion: 'Sección 1 - ACTIVIDADES DE SERVICIO COMUNITARIO',
          etiqueta: 'Modalidad vs Certificado PDF',
          columna: 'F',
          fila: 14,
          mensaje: 'Inconsistencia de modalidad: el aula es comunitaria pero el certificado corresponde a un curso profesional o práctica laboral'
        });
      }

      if (!certificadoAnalisis.horasDetectadas || certificadoAnalisis.horasDetectadas.length === 0) {
        advertencias.push({
          seccion: 'Sección 7 - INFORMACIÓN ADICIONAL',
          celda: 'C59',
          mensaje: 'No se pudo identificar automáticamente la cantidad de horas en el certificado PDF; verifique manualmente contra el respaldo.'
        });
      } else if (
        Number.isFinite(horasSolicitadas) &&
        horasSolicitadas > 0 &&
        certificadoAnalisis.horasMaximas &&
        horasSolicitadas > certificadoAnalisis.horasMaximas + 0.05
      ) {
        agregarError(errores, {
          seccion: 'Sección 7 - INFORMACIÓN ADICIONAL',
          etiqueta: 'Horas solicitadas',
          columna: 'C',
          fila: 59,
          mensaje: `Está intentando validar ${horasSolicitadas} horas, lo cual supera las ${certificadoAnalisis.horasMaximas} horas indicadas en el certificado PDF`
        });
      }
    }
  }

  const erroresPorSeccion = agruparPorSeccion(errores);

  return {
    valido: errores.length === 0,
    totalErrores: errores.length,
    totalAdvertencias: advertencias.length,
    erroresPorSeccion,
    advertencias
  };
}
