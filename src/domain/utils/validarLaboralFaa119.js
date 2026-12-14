import { validarCedula } from './validarCedula.js';
import {
  validarCelular,
  validarCorreo,
  validarRuc,
  validarSoloLetras,
  validarTelefono
} from './validadoresEntrada.js';
import {
  extraerNumeroHorasTexto,
  formatearFechaDDMMAAAA,
  normalizarCedula,
  normalizarSinTildes,
  parsearFechaDDMMAAAA
} from './validarConvalidacionFcp001a.js';

const MODALIDADES_ESTUDIO_VALIDAS = ['PRESENCIAL', 'DUAL'];
const TIPOS_ENTIDAD_VALIDOS = [
  'PÚBLICA',
  'PUBLICA',
  'PRIVADA',
  'ORGANISMO INTERNACIONAL',
  'TERCER SECTOR',
  'OTRAS'
];
const NIVELES_EVALUACION_VALIDOS = ['Excelente', 'Muy Buena', 'Satisfactoria', 'Deficiente'];

function esVacioOPlaceholder(valor) {
  if (valor === undefined || valor === null) return true;
  const txt = String(valor).trim();
  if (!txt) return true;
  return /^(?:colocar(?:\s+nombre)?|ingresar(?:\s+datos)?|dd\/mm\/aaaa|hh:mm)$/i.test(txt);
}

function coincidenNombresPorTokens(nombreA = '', nombreB = '') {
  const tokensA = normalizarSinTildes(nombreA)
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  const normB = normalizarSinTildes(nombreB);
  if (tokensA.length === 0 || !normB) return false;
  const coincidencias = tokensA.filter((t) => normB.includes(t)).length;
  return coincidencias >= Math.min(2, tokensA.length);
}

function normalizarEmpresaTexto(valor = '') {
  return normalizarSinTildes(valor)
    .replace(/[.,;:'"()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function intentarParsearFecha(valor) {
  if (!valor) return null;
  if (valor instanceof Date && !isNaN(valor.getTime())) {
    const texto = formatearFechaDDMMAAAA(valor);
    return { ok: true, texto, date: valor };
  }
  const str = String(valor).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const d = new Date(`${str.slice(0, 10)}T00:00:00Z`);
    if (!isNaN(d.getTime())) {
      return { ok: true, texto: formatearFechaDDMMAAAA(d), date: d };
    }
  }
  try {
    return { ok: true, ...parsearFechaDDMMAAAA(str, 'fecha') };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function agregarError(lista, { seccion, etiqueta, celda, mensaje }) {
  lista.push({ seccion, etiqueta, celda: celda || '', mensaje });
}

function agruparPorSeccion(items) {
  const mapa = new Map();
  for (const { seccion, ...resto } of items) {
    if (!mapa.has(seccion)) mapa.set(seccion, []);
    mapa.get(seccion).push(resto);
  }
  return Array.from(mapa.entries()).map(([seccion, campos]) => ({ seccion, campos }));
}

export function validarFormularioLaboralCompleto({
  formulario,
  aula,
  estudianteDb = null,
  resumenHoras = null,
  evaluacionDocumentos = null
}) {
  const errores = [];
  const advertencias = [];

  const er = formulario?.entidadReceptora || aula?.datosEmpresa || {};
  const de = formulario?.datosEstudiante || {};
  const dr = formulario?.declaracionResponsabilidad || {};
  const ci = formulario?.contenidoIa || {};
  const hs = formulario?.horarioSemanal || {};
  const ec = formulario?.evaluacionCualitativa || {};
  const fp = formulario?.fechasPractica || {};
  const rel = formulario?.relacionPractica || {};

  const estNombreDb = estudianteDb
    ? `${estudianteDb.nombres || ''} ${estudianteDb.apellidos || ''}`.trim()
    : '';
  const cedulaDb = normalizarCedula(estudianteDb?.cedula || '');

  const carrera = formulario?.carrera ?? aula?.carrera ?? '';
  const modalidadEstudio = formulario?.modalidadEstudio ?? 'PRESENCIAL';

  // Cabecera
  if (esVacioOPlaceholder(carrera)) {
    agregarError(errores, {
      seccion: 'Encabezado - DATOS GENERALES',
      etiqueta: 'Carrera',
      celda: 'C5',
      mensaje: 'Campo obligatorio incompleto'
    });
  }
  if (esVacioOPlaceholder(modalidadEstudio)) {
    agregarError(errores, {
      seccion: 'Encabezado - DATOS GENERALES',
      etiqueta: 'Modalidad',
      celda: 'C6',
      mensaje: 'Campo obligatorio incompleto'
    });
  } else if (!MODALIDADES_ESTUDIO_VALIDAS.includes(String(modalidadEstudio).trim().toUpperCase())) {
    agregarError(errores, {
      seccion: 'Encabezado - DATOS GENERALES',
      etiqueta: 'Modalidad',
      celda: 'C6',
      mensaje: `Modalidad inválida ("${modalidadEstudio}"). Valores permitidos: PRESENCIAL o DUAL`
    });
  }

  // Seccion 1: Datos de la entidad receptora
  const sec1 = 'Sección 1 - DATOS DE LA ENTIDAD RECEPTORA';
  const camposSec1 = [
    ['razonSocial', 'Razón Social', 'C10'],
    ['ruc', 'RUC', 'C11'],
    ['direccion', 'Dirección', 'C12'],
    ['correo', 'Correo Electrónico', 'C13'],
    ['ciudad', 'Ciudad', 'B14'],
    ['telefono', 'Teléfono', 'H14'],
    ['celular', 'Celular', 'J14'],
    ['tipoEntidad', 'Tipo de Entidad Receptora', 'D15'],
    ['responsable', 'Responsable de la Entidad Receptora', 'D16']
  ];
  for (const [key, etiqueta, celda] of camposSec1) {
    if (esVacioOPlaceholder(er[key])) {
      agregarError(errores, { seccion: sec1, etiqueta, celda, mensaje: 'Campo obligatorio incompleto' });
    }
  }

  if (!esVacioOPlaceholder(er.ruc)) {
    try {
      validarRuc(er.ruc, { campo: 'RUC', permitirNA: false });
    } catch (e) {
      agregarError(errores, { seccion: sec1, etiqueta: 'RUC', celda: 'C11', mensaje: e.message });
    }
  }
  if (!esVacioOPlaceholder(er.correo)) {
    try {
      validarCorreo(er.correo, { campo: 'Correo Electrónico', max: 120 });
    } catch (e) {
      agregarError(errores, { seccion: sec1, etiqueta: 'Correo Electrónico', celda: 'C13', mensaje: e.message });
    }
  }
  if (!esVacioOPlaceholder(er.ciudad)) {
    try {
      validarSoloLetras(er.ciudad, { campo: 'Ciudad', min: 2, max: 60, permitirCiudad: true });
    } catch (e) {
      agregarError(errores, { seccion: sec1, etiqueta: 'Ciudad', celda: 'B14', mensaje: e.message });
    }
  }
  if (!esVacioOPlaceholder(er.telefono)) {
    try {
      validarTelefono(er.telefono, { campo: 'Teléfono', permitirNA: false });
    } catch (e) {
      agregarError(errores, { seccion: sec1, etiqueta: 'Teléfono', celda: 'H14', mensaje: e.message });
    }
  }
  if (!esVacioOPlaceholder(er.celular)) {
    try {
      validarCelular(er.celular, { campo: 'Celular', permitirNA: false });
    } catch (e) {
      agregarError(errores, { seccion: sec1, etiqueta: 'Celular', celda: 'J14', mensaje: e.message });
    }
  }
  if (!esVacioOPlaceholder(er.tipoEntidad)) {
    const tipoNorm = normalizarSinTildes(er.tipoEntidad).toUpperCase();
    const validosNorm = TIPOS_ENTIDAD_VALIDOS.map((v) => normalizarSinTildes(v).toUpperCase());
    if (!validosNorm.includes(tipoNorm)) {
      agregarError(errores, {
        seccion: sec1,
        etiqueta: 'Tipo de Entidad Receptora',
        celda: 'D15',
        mensaje: `Tipo de entidad inválido ("${er.tipoEntidad}"). Use: PÚBLICA, PRIVADA, ORGANISMO INTERNACIONAL, TERCER SECTOR u OTRAS`
      });
    }
  }
  if (!esVacioOPlaceholder(er.responsable)) {
    try {
      validarSoloLetras(er.responsable, { campo: 'Responsable de la Entidad Receptora', min: 3, max: 100, permitirPuntos: true });
    } catch (e) {
      agregarError(errores, { seccion: sec1, etiqueta: 'Responsable de la Entidad Receptora', celda: 'D16', mensaje: e.message });
    }
  }

  // Seccion 2: Datos del practicante
  const sec2 = 'Sección 2 - DATOS DEL PRACTICANTE';
  const nombrePrac = de.nombresApellidos !== undefined ? de.nombresApellidos : estNombreDb;
  const cedulaPrac = de.cedula !== undefined ? de.cedula : (estudianteDb?.cedula || '');
  const cedulaPracNorm = normalizarCedula(cedulaPrac);

  if (esVacioOPlaceholder(nombrePrac)) {
    agregarError(errores, { seccion: sec2, etiqueta: 'Nombres y Apellidos', celda: 'D21', mensaje: 'Campo obligatorio incompleto' });
  } else {
    try {
      validarSoloLetras(nombrePrac, { campo: 'Nombres y Apellidos', min: 2, max: 100 });
    } catch (e) {
      agregarError(errores, { seccion: sec2, etiqueta: 'Nombres y Apellidos', celda: 'D21', mensaje: e.message });
    }
    if (estNombreDb && !coincidenNombresPorTokens(estNombreDb, nombrePrac)) {
      agregarError(errores, {
        seccion: sec2,
        etiqueta: 'Nombres y Apellidos',
        celda: 'D21',
        mensaje: `El nombre ("${nombrePrac}") no coincide con el estudiante registrado ("${estNombreDb}")`
      });
    }
  }

  if (esVacioOPlaceholder(cedulaPrac)) {
    agregarError(errores, { seccion: sec2, etiqueta: 'Número de Documento de Identificación', celda: 'D22', mensaje: 'Campo obligatorio incompleto' });
  } else {
    if (!validarCedula(cedulaPracNorm)) {
      agregarError(errores, {
        seccion: sec2,
        etiqueta: 'Número de Documento de Identificación',
        celda: 'D22',
        mensaje: 'Número de cédula ecuatoriana inválido'
      });
    } else if (cedulaDb && cedulaPracNorm !== cedulaDb) {
      agregarError(errores, {
        seccion: sec2,
        etiqueta: 'Número de Documento de Identificación',
        celda: 'D22',
        mensaje: `La cédula (${cedulaPracNorm}) no coincide con el estudiante registrado (${cedulaDb})`
      });
    }
  }

  const creditosNum = Number(formulario?.creditosAprobados);
  if (formulario?.creditosAprobados === undefined || formulario?.creditosAprobados === null || formulario?.creditosAprobados === '') {
    agregarError(errores, { seccion: sec2, etiqueta: 'Créditos aprobados', celda: 'D23', mensaje: 'Campo obligatorio incompleto' });
  } else if (!Number.isInteger(creditosNum) || creditosNum <= 0 || creditosNum > 300) {
    agregarError(errores, {
      seccion: sec2,
      etiqueta: 'Créditos aprobados',
      celda: 'D23',
      mensaje: 'Los créditos aprobados deben ser un número entero entre 1 y 300'
    });
  }

  // Seccion 3: Responsabilidad y consentimiento
  const sec3 = 'Sección 3 - RESPONSABILIDAD DE LA INFORMACIÓN';
  const nombreDecl = dr.nombresApellidos !== undefined ? dr.nombresApellidos : nombrePrac;
  const cedulaDecl = dr.cedula !== undefined ? dr.cedula : cedulaPrac;
  const cedulaDeclNorm = normalizarCedula(cedulaDecl);

  if (esVacioOPlaceholder(nombreDecl)) {
    agregarError(errores, { seccion: sec3, etiqueta: 'Nombres y Apellidos', celda: 'B26', mensaje: 'Campo obligatorio incompleto' });
  } else if (nombrePrac && !coincidenNombresPorTokens(nombrePrac, nombreDecl)) {
    agregarError(errores, {
      seccion: sec3,
      etiqueta: 'Nombres y Apellidos',
      celda: 'B26',
      mensaje: `El nombre de la Sección 3 ("${nombreDecl}") no coincide con el de la Sección 2 ("${nombrePrac}")`
    });
  }

  if (esVacioOPlaceholder(cedulaDecl)) {
    agregarError(errores, { seccion: sec3, etiqueta: 'Documento de identidad No.', celda: 'I26', mensaje: 'Campo obligatorio incompleto' });
  } else {
    if (!validarCedula(cedulaDeclNorm)) {
      agregarError(errores, {
        seccion: sec3,
        etiqueta: 'Documento de identidad No.',
        celda: 'I26',
        mensaje: 'Número de cédula ecuatoriana inválido'
      });
    } else if (cedulaPracNorm && cedulaDeclNorm !== cedulaPracNorm) {
      agregarError(errores, {
        seccion: sec3,
        etiqueta: 'Documento de identidad No.',
        celda: 'I26',
        mensaje: `La cédula de la Sección 3 (${cedulaDeclNorm}) no coincide con la de la Sección 2 (${cedulaPracNorm})`
      });
    }
  }

  // Seccion 4: Informacion sobre las practicas
  const sec4 = 'Sección 4 - INFORMACIÓN SOBRE LAS PRÁCTICAS PREPROFESIONALES';
  if (esVacioOPlaceholder(er.campoAmplio)) {
    agregarError(errores, { seccion: sec4, etiqueta: 'Campo Amplio', celda: 'D31', mensaje: 'Campo obligatorio incompleto' });
  }
  if (esVacioOPlaceholder(er.campoEspecifico)) {
    agregarError(errores, { seccion: sec4, etiqueta: 'Campo Específico', celda: 'D32', mensaje: 'Campo obligatorio incompleto' });
  }

  const relaciones = [
    ['convenio', 'Convenio', 'F36', 'F37'],
    ['proyectoInvestigacion', 'Proyecto de Investigación', 'F38', 'F39'],
    ['proyectoVinculacion', 'Proyecto de Vinculación', 'F40', 'F41']
  ];
  for (const [key, etiqueta, celdaCod, celdaTit] of relaciones) {
    const item = rel[key];
    if (item?.aplica) {
      if (esVacioOPlaceholder(item.codigo)) {
        agregarError(errores, { seccion: sec4, etiqueta: `${etiqueta} - Código`, celda: celdaCod, mensaje: 'Debe ingresar el código al marcar SI' });
      }
      if (esVacioOPlaceholder(item.titulo)) {
        agregarError(errores, { seccion: sec4, etiqueta: `${etiqueta} - Título`, celda: celdaTit, mensaje: 'Debe ingresar el título al marcar SI' });
      }
    }
  }

  if (esVacioOPlaceholder(ci.asignaturasUtilidad)) {
    agregarError(errores, {
      seccion: sec4,
      etiqueta: 'Asignaturas de la carrera y temáticas',
      celda: 'A43',
      mensaje: 'Campo obligatorio incompleto (genere el borrador con IA o complételo manualmente)'
    });
  }

  // Seccion 5: Actividades realizadas por el estudiante
  const sec5 = 'Sección 5 - INFORMACIÓN SOBRE LAS ACTIVIDADES REALIZADAS';
  if (esVacioOPlaceholder(er.areaAsignada)) {
    agregarError(errores, { seccion: sec5, etiqueta: 'Área asignada', celda: 'C47', mensaje: 'Campo obligatorio incompleto' });
  }

  const fIniRaw = fp.fechaInicio || (aula?.fechaInicio ? formatearFechaDDMMAAAA(aula.fechaInicio) : '');
  const fFinRaw = fp.fechaFin || (aula?.fechaFin ? formatearFechaDDMMAAAA(aula.fechaFin) : '');
  const resFIni = fIniRaw ? intentarParsearFecha(fIniRaw) : null;
  const resFFin = fFinRaw ? intentarParsearFecha(fFinRaw) : null;

  if (!fIniRaw) {
    agregarError(errores, { seccion: sec5, etiqueta: 'Fecha inicio', celda: 'D49', mensaje: 'Campo obligatorio incompleto' });
  } else if (!resFIni?.ok) {
    agregarError(errores, { seccion: sec5, etiqueta: 'Fecha inicio', celda: 'D49', mensaje: resFIni.error });
  }

  if (!fFinRaw) {
    agregarError(errores, { seccion: sec5, etiqueta: 'Fecha terminación', celda: 'G49', mensaje: 'Campo obligatorio incompleto' });
  } else if (!resFFin?.ok) {
    agregarError(errores, { seccion: sec5, etiqueta: 'Fecha terminación', celda: 'G49', mensaje: resFFin.error });
  }

  if (resFIni?.ok && resFFin?.ok && resFFin.date <= resFIni.date) {
    agregarError(errores, {
      seccion: sec5,
      etiqueta: 'Fecha terminación',
      celda: 'G49',
      mensaje: `La fecha de terminación (${resFFin.texto}) debe ser posterior a la fecha de inicio (${resFIni.texto})`
    });
  }

  if (!hs || !Number(hs.horasSemanales) || Number(hs.horasSemanales) <= 0) {
    agregarError(errores, {
      seccion: sec5,
      etiqueta: 'Horario semanal',
      celda: 'I52',
      mensaje: 'Debe configurar el horario semanal del estudiante'
    });
  }

  const horasForm = extraerNumeroHorasTexto(formulario?.totalHoras);
  const horasRequeridas = Number(aula?.horasRequeridas || 240);
  if (!Number.isFinite(horasForm) || horasForm <= 0) {
    agregarError(errores, {
      seccion: sec5,
      etiqueta: 'Número total de horas de prácticas',
      celda: 'H54',
      mensaje: 'El número total de horas debe ser mayor a cero'
    });
  } else if (horasForm > 240) {
    agregarError(errores, {
      seccion: sec5,
      etiqueta: 'Número total de horas de prácticas',
      celda: 'H54',
      mensaje: `Las horas reportadas (${horasForm}h) superan el máximo reglamentario de 240 horas laborales`
    });
  }

  if (resumenHoras && !resumenHoras.cumplioRequisito) {
    agregarError(errores, {
      seccion: sec5,
      etiqueta: 'Bitácora de horas aprobadas',
      celda: 'H54',
      mensaje: `Aún no cumple el 100% de las horas pactadas en bitácora (${resumenHoras.horasAprobadas}/${horasRequeridas}h aprobadas)`
    });
  }

  if (esVacioOPlaceholder(ci.principalesActividades)) {
    agregarError(errores, { seccion: sec5, etiqueta: 'Principales actividades desarrolladas', celda: 'A56', mensaje: 'Campo obligatorio incompleto' });
  }
  if (esVacioOPlaceholder(ci.habilidadesAdquiridas)) {
    agregarError(errores, { seccion: sec5, etiqueta: 'Habilidades, destrezas o conocimientos adquiridos', celda: 'A58', mensaje: 'Campo obligatorio incompleto' });
  }
  if (esVacioOPlaceholder(ci.observacionesTemas)) {
    agregarError(errores, { seccion: sec5, etiqueta: 'Observaciones', celda: 'A62', mensaje: 'Campo obligatorio incompleto' });
  }

  const camposEval = [
    ['asistenciaPuntualidad', 'Asistencia y Puntualidad', 'G66'],
    ['desempeno', 'Desempeño', 'G67'],
    ['motivacion', 'Motivación', 'G68'],
    ['conocimientosDestrezas', 'Conocimientos, Destrezas y Valores', 'G69']
  ];
  for (const [key, etiqueta, celda] of camposEval) {
    const val = ec[key];
    if (esVacioOPlaceholder(val)) {
      agregarError(errores, { seccion: sec5, etiqueta: `Evaluación Cualitativa - ${etiqueta}`, celda, mensaje: 'Campo obligatorio incompleto' });
    } else if (!NIVELES_EVALUACION_VALIDOS.includes(String(val).trim())) {
      agregarError(errores, {
        seccion: sec5,
        etiqueta: `Evaluación Cualitativa - ${etiqueta}`,
        celda,
        mensaje: `Valor inválido ("${val}"). Use: ${NIVELES_EVALUACION_VALIDOS.join(', ')}`
      });
    }
  }

  // Seccion 8 (Entidad receptora - campos amarillos G103 y G104)
  const sec8 = 'Sección 8 - FIRMAS DE RESPONSABILIDAD (ENTIDAD RECEPTORA)';
  if (esVacioOPlaceholder(er.cedulaResponsable)) {
    agregarError(errores, {
      seccion: sec8,
      etiqueta: 'C.I. Responsable de la Entidad Receptora',
      celda: 'G104',
      mensaje: 'Campo obligatorio incompleto'
    });
  } else {
    const cedRespNorm = normalizarCedula(er.cedulaResponsable);
    if (!validarCedula(cedRespNorm)) {
      agregarError(errores, {
        seccion: sec8,
        etiqueta: 'C.I. Responsable de la Entidad Receptora',
        celda: 'G104',
        mensaje: 'Número de cédula ecuatoriana inválido'
      });
    }
  }

  // Validaciones cruzadas con los PDFs (Carta de Aceptacion y Solicitud de Practicas)
  if (evaluacionDocumentos) {
    const secDocs = 'DOCUMENTOS ADJUNTOS (CARTA DE ACEPTACIÓN Y SOLICITUD)';
    for (const aviso of evaluacionDocumentos.avisosLectura || []) {
      advertencias.push({
        seccion: secDocs,
        celda: 'PDF',
        mensaje: aviso
      });
    }
    for (const errDoc of evaluacionDocumentos.erroresDocumentos || []) {
      agregarError(errores, {
        seccion: secDocs,
        etiqueta: errDoc.etiqueta,
        celda: errDoc.celda || 'PDF',
        mensaje: errDoc.mensaje
      });
    }

    const { carta, solicitud } = evaluacionDocumentos;
    const empresaDoc = carta?.razonSocial || solicitud?.razonSocial || '';
    if (empresaDoc && !esVacioOPlaceholder(er.razonSocial)) {
      const empForm = normalizarEmpresaTexto(er.razonSocial);
      const empRef = normalizarEmpresaTexto(empresaDoc);
      const coincideEmp =
        empForm === empRef ||
        (empForm.length >= 4 && empRef.includes(empForm)) ||
        (empRef.length >= 4 && empForm.includes(empRef));
      if (!coincideEmp) {
        agregarError(errores, {
          seccion: sec1,
          etiqueta: 'Razón Social',
          celda: 'C10',
          mensaje: `La Razón Social ("${er.razonSocial}") no coincide con la empresa indicada en los PDFs ("${empresaDoc}")`
        });
      }
    }

    const iniDoc = carta?.fechaInicio || solicitud?.fechaInicio;
    const finDoc = carta?.fechaFin || solicitud?.fechaFin;
    if (iniDoc && resFIni?.ok) {
      const iniDocTxt = formatearFechaDDMMAAAA(iniDoc);
      if (iniDocTxt && iniDocTxt !== resFIni.texto) {
        advertencias.push({
          seccion: sec5,
          celda: 'D49',
          mensaje: `La fecha de inicio del formulario (${resFIni.texto}) difiere de la fecha en los PDFs (${iniDocTxt})`
        });
      }
    }
    if (finDoc && resFFin?.ok) {
      const finDocTxt = formatearFechaDDMMAAAA(finDoc);
      if (finDocTxt && finDocTxt !== resFFin.texto) {
        advertencias.push({
          seccion: sec5,
          celda: 'G49',
          mensaje: `La fecha de terminación del formulario (${resFFin.texto}) difiere de la fecha en los PDFs (${finDocTxt})`
        });
      }
    }
  }

  return {
    valido: errores.length === 0,
    totalErrores: errores.length,
    totalAdvertencias: advertencias.length,
    erroresPorSeccion: agruparPorSeccion(errores),
    advertencias
  };
}
