import { AulaVirtual } from '../../infrastructure/database/models/AulaVirtual.js';
import { AulaConvalidacion } from '../../infrastructure/database/models/AulaConvalidacion.js';
import { FormularioPendiente } from '../../infrastructure/database/models/FormularioPendiente.js';
import { FormularioAprobacion } from '../../infrastructure/database/models/FormularioAprobacion.js';
import { ActividadLaboral } from '../../infrastructure/database/models/ActividadLaboral.js';
import { Usuario } from '../../infrastructure/database/models/Usuario.js';
import {
  ESTADOS_AULA,
  HORAS_REGLAMENTARIAS,
  MODALIDADES,
  ROLES
} from '../../domain/constants/practicasConstants.js';
import { actividadService } from './actividadService.js';
import { excelService } from './excelService.js';
import { construirNombrePdfAprobado, pdfConverterService } from './pdfConverterService.js';
import { documentParserService } from './documentParserService.js';
import { emailAdapter } from '../../infrastructure/adapters/emailAdapter.js';
import { errorHttp } from '../../domain/utils/errorHttp.js';
import { validarYCalcularHorarioSemanal } from '../../domain/utils/validarHorario.js';
import {
  obtenerFechaCalendarioHoyEcuador,
  obtenerFechaISO
} from '../../domain/utils/fechaEcuador.js';
import { esObjectIdValido } from '../../domain/utils/validadoresEntrada.js';
import { formatearFormularioDto } from '../dtos/index.js';
import {
  construirObservacionComisionEstandar,
  construirTextoSeccion4Estandar,
  construirTextoSeccion7HorasEstandar,
  extraerEmpresaYArea,
  extraerNumeroHorasTexto,
  formatearFechaDDMMAAAA,
  parsearFechaDDMMAAAA,
  validarFormularioConvalidacionCompleto
} from '../../domain/utils/validarConvalidacionFcp001a.js';
import { validarFormularioLaboralCompleto } from '../../domain/utils/validarLaboralFaa119.js';
import {
  validarLongitudTexto,
  validarNumeroEnRango
} from '../../domain/utils/validadoresEntrada.js';

const CAMPOS_ENTIDAD_LABORAL = [
  'razonSocial',
  'ruc',
  'direccion',
  'correo',
  'ciudad',
  'telefono',
  'celular',
  'tipoEntidad',
  'responsable',
  'areaAsignada',
  'cedulaResponsable',
  'campoAmplio',
  'campoEspecifico'
];

const CAMPOS_ENTIDAD_CONVALIDACION = [
  'razonSocial',
  'ruc',
  'direccion',
  'correo',
  'ciudad',
  'telefono',
  'celular',
  'tipoEntidad',
  'responsable',
  'areaAsignada',
  'campoAmplio',
  'campoEspecifico',
  'codigoProyecto',
  'nombreProyecto'
];

const CAMPOS_IA_LABORAL = [
  'asignaturasUtilidad',
  'principalesActividades',
  'habilidadesAdquiridas',
  'observacionesTemas'
];

const CAMPOS_IA_CONVALIDACION = [
  'resumenActividades',
  'contribucionConocimientos',
  'resultadosAprendizaje',
  'asignaturasMalla'
];

function parsearFechaFlexibleEstricto(raw, campo = 'fecha') {
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return { date: raw, texto: formatearFechaDDMMAAAA(raw) };
  }
  const str = String(raw || '').trim();
  const matchIso = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  if (matchIso) {
    const [, y, m, d] = matchIso;
    return parsearFechaDDMMAAAA(`${d}/${m}/${y}`, campo);
  }
  return parsearFechaDDMMAAAA(str, campo);
}

function aplicarCamposPorTipoAula(formulario, esConvalidacion, datos, aula = null) {
  if (esConvalidacion) {
    if (datos.carrera !== undefined) {
      formulario.carrera = String(datos.carrera).trim();
      if (aula) aula.carrera = formulario.carrera;
    }

    if (Array.isArray(datos.seccion1y2Marcas)) {
      formulario.seccion1y2Marcas = datos.seccion1y2Marcas.map((m) => String(m).trim()).filter(Boolean);
      if (aula) aula.seccion1y2Marcas = formulario.seccion1y2Marcas;
    }

    if (datos.documentacionSoporte !== undefined) {
      formulario.documentacionSoporte = String(datos.documentacionSoporte).trim();
    }

    if (datos.tituloCertificado !== undefined) {
      formulario.tituloCertificado = String(datos.tituloCertificado).trim();
    }

    if (datos.datosEstudiante || datos.datosPracticante) {
      const srcEst = { ...(datos.datosPracticante || {}), ...(datos.datosEstudiante || {}) };
      const actualEst = typeof formulario.datosEstudiante?.toObject === 'function'
        ? formulario.datosEstudiante.toObject()
        : (formulario.datosEstudiante || {});
      formulario.datosEstudiante = {
        ...actualEst,
        ...(srcEst.nombresApellidos !== undefined && { nombresApellidos: String(srcEst.nombresApellidos).trim() }),
        ...(srcEst.cedula !== undefined && { cedula: String(srcEst.cedula).trim() }),
        ...(srcEst.correo !== undefined && { correo: String(srcEst.correo).trim() }),
        ...(srcEst.telefono !== undefined && { telefono: String(srcEst.telefono).trim() }),
        ...(srcEst.celular !== undefined && { celular: String(srcEst.celular).trim() })
      };
    }

    if (datos.entidadReceptora) {
      const actual = typeof formulario.entidadReceptora?.toObject === 'function'
        ? formulario.entidadReceptora.toObject()
        : (formulario.entidadReceptora || {});
      const filtrado = {};
      for (const campo of CAMPOS_ENTIDAD_CONVALIDACION) {
        if (datos.entidadReceptora[campo] !== undefined) {
          filtrado[campo] = String(datos.entidadReceptora[campo]).trim();
        }
      }
      const combinado = { ...actual, ...filtrado };
      const infoEmpArea = extraerEmpresaYArea(combinado.razonSocial || '', combinado.areaAsignada || '');
      if (infoEmpArea.completo) {
        combinado.razonSocial = infoEmpArea.textoCombinado;
        combinado.areaAsignada = infoEmpArea.area;
      } else if (filtrado.razonSocial !== undefined && filtrado.areaAsignada === undefined) {
        combinado.areaAsignada = infoEmpArea.area || '';
      }
      formulario.entidadReceptora = combinado;

      if (
        datos.documentacionSoporte === undefined &&
        (filtrado.razonSocial !== undefined || filtrado.areaAsignada !== undefined) &&
        /^certificado\s+de\s+/i.test(String(formulario.documentacionSoporte || '').trim())
      ) {
        const horasCert =
          formulario.horasCertificado ||
          aula?.certificadoPdf?.horasDetectadas ||
          formulario.totalHoras ||
          aula?.horasRequeridas;
        formulario.documentacionSoporte = construirTextoSeccion4Estandar({
          modalidad: aula?.modalidad || formulario.modalidad,
          empresa: combinado.razonSocial,
          area: combinado.areaAsignada,
          tituloCertificado: formulario.tituloCertificado,
          horasCertificado: horasCert
        });
      }
    }

    const totalH = datos.totalHoras ?? datos.horasSolicitadas ?? datos.fechasConvalidacion?.horasSolicitadas;
    if (totalH !== undefined) {
      const numHoras = extraerNumeroHorasTexto(totalH);
      formulario.totalHoras = Number.isFinite(numHoras) && numHoras >= 0 ? numHoras : 0;
      const actualFechas = typeof formulario.fechasConvalidacion?.toObject === 'function'
        ? formulario.fechasConvalidacion.toObject()
        : (formulario.fechasConvalidacion || {});
      formulario.fechasConvalidacion = {
        ...actualFechas,
        horasSolicitadasRaw: String(totalH).trim()
      };
    }

    const fechaDeclRaw = datos.declaracionResponsabilidad?.fecha ?? datos.fechaDeclaracion;
    if (fechaDeclRaw !== undefined || datos.declaracionResponsabilidad) {
      const actualDecl = typeof formulario.declaracionResponsabilidad?.toObject === 'function'
        ? formulario.declaracionResponsabilidad.toObject()
        : (formulario.declaracionResponsabilidad || {});
      const nuevaDecl = { ...actualDecl };
      if (datos.declaracionResponsabilidad?.nombresApellidos !== undefined) {
        nuevaDecl.nombresApellidos = String(datos.declaracionResponsabilidad.nombresApellidos).trim();
      }
      if (datos.declaracionResponsabilidad?.cedula !== undefined) {
        nuevaDecl.cedula = String(datos.declaracionResponsabilidad.cedula).trim();
      }
      if (fechaDeclRaw !== undefined) {
        const parsed = parsearFechaDDMMAAAA(fechaDeclRaw, 'fechaDeclaracion');
        nuevaDecl.fecha = parsed.texto;
        formulario.fechaDeclaracion = parsed.date;
      }
      formulario.declaracionResponsabilidad = nuevaDecl;
    }

    if (datos.seguimientoTutor) {
      const actualSeg = typeof formulario.seguimientoTutor?.toObject === 'function'
        ? formulario.seguimientoTutor.toObject()
        : (formulario.seguimientoTutor || {});
      const nuevoSeg = { ...actualSeg };
      if (datos.seguimientoTutor.nombreTutor !== undefined) {
        nuevoSeg.nombreTutor = String(datos.seguimientoTutor.nombreTutor).trim();
      }
      if (datos.seguimientoTutor.unidadAcademica !== undefined) {
        nuevoSeg.unidadAcademica = String(datos.seguimientoTutor.unidadAcademica).trim();
      }
      if (datos.seguimientoTutor.fechaRecepcionTutor !== undefined) {
        nuevoSeg.fechaRecepcionTutor = parsearFechaDDMMAAAA(
          datos.seguimientoTutor.fechaRecepcionTutor,
          'fechaRecepcionTutor'
        ).date;
      }
      if (datos.seguimientoTutor.fechaRevisionTutor !== undefined) {
        nuevoSeg.fechaRevisionTutor = parsearFechaDDMMAAAA(
          datos.seguimientoTutor.fechaRevisionTutor,
          'fechaRevisionTutor'
        ).date;
      }
      formulario.seguimientoTutor = nuevoSeg;
    }

    if (datos.contenidoIa) {
      const actualIa = typeof formulario.contenidoIa?.toObject === 'function'
        ? formulario.contenidoIa.toObject()
        : (formulario.contenidoIa || {});
      const iaFiltrado = {};
      for (const campo of CAMPOS_IA_CONVALIDACION) {
        if (datos.contenidoIa[campo] !== undefined) {
          iaFiltrado[campo] = String(datos.contenidoIa[campo]).trim();
        }
      }
      formulario.contenidoIa = { ...actualIa, ...iaFiltrado };
    }

    return;
  }

  if (datos.carrera !== undefined) {
    formulario.carrera = String(datos.carrera).trim();
    if (aula) aula.carrera = formulario.carrera;
  }

  if (datos.modalidadEstudio !== undefined) {
    formulario.modalidadEstudio = String(datos.modalidadEstudio).trim();
  }

  if (datos.datosPracticante || datos.datosEstudiante) {
    const srcEst = { ...(datos.datosEstudiante || {}), ...(datos.datosPracticante || {}) };
    const actualEst = typeof formulario.datosEstudiante?.toObject === 'function'
      ? formulario.datosEstudiante.toObject()
      : (formulario.datosEstudiante || {});
    formulario.datosEstudiante = {
      ...actualEst,
      ...(srcEst.nombresApellidos !== undefined && { nombresApellidos: String(srcEst.nombresApellidos).trim() }),
      ...(srcEst.cedula !== undefined && { cedula: String(srcEst.cedula).trim() })
    };
  }

  if (datos.declaracionResponsabilidad) {
    const actualDecl = typeof formulario.declaracionResponsabilidad?.toObject === 'function'
      ? formulario.declaracionResponsabilidad.toObject()
      : (formulario.declaracionResponsabilidad || {});
    const nuevaDecl = { ...actualDecl };
    if (datos.declaracionResponsabilidad.nombresApellidos !== undefined) {
      nuevaDecl.nombresApellidos = String(datos.declaracionResponsabilidad.nombresApellidos).trim();
    }
    if (datos.declaracionResponsabilidad.cedula !== undefined) {
      nuevaDecl.cedula = String(datos.declaracionResponsabilidad.cedula).trim();
    }
    formulario.declaracionResponsabilidad = nuevaDecl;
  }

  if (datos.entidadReceptora) {
    const actual = typeof formulario.entidadReceptora?.toObject === 'function'
      ? formulario.entidadReceptora.toObject()
      : (formulario.entidadReceptora || {});
    const filtrado = {};
    for (const campo of CAMPOS_ENTIDAD_LABORAL) {
      if (datos.entidadReceptora[campo] !== undefined) {
        filtrado[campo] = String(datos.entidadReceptora[campo]).trim();
      }
    }
    formulario.entidadReceptora = { ...actual, ...filtrado };
  }

  if (datos.relacionPractica) {
    const actualRel = typeof formulario.relacionPractica?.toObject === 'function'
      ? formulario.relacionPractica.toObject()
      : (formulario.relacionPractica || {});
    const nuevaRel = { ...actualRel };
    for (const key of ['convenio', 'proyectoInvestigacion', 'proyectoVinculacion']) {
      if (datos.relacionPractica[key]) {
        const prev = actualRel[key] || {};
        const src = datos.relacionPractica[key];
        nuevaRel[key] = {
          aplica: src.aplica !== undefined ? Boolean(src.aplica) : Boolean(prev.aplica),
          codigo: src.codigo !== undefined ? String(src.codigo).trim() : (prev.codigo || ''),
          titulo: src.titulo !== undefined ? String(src.titulo).trim() : (prev.titulo || '')
        };
      }
    }
    formulario.relacionPractica = nuevaRel;
  }

  const creditos = datos.creditosAprobados ?? datos.datosPracticante?.creditosAprobados;
  if (creditos !== undefined) {
    const numCred = Number(creditos);
    formulario.creditosAprobados = Number.isFinite(numCred) ? numCred : 0;
  }

  const totalH = datos.totalHoras ?? datos.horarioSemanal?.totalHoras;
  if (totalH !== undefined) {
    const numHoras = extraerNumeroHorasTexto(totalH);
    formulario.totalHoras = Number.isFinite(numHoras) && numHoras >= 0 ? numHoras : 0;
  }

  if (datos.horarioSemanal?.observacionesFechas !== undefined) {
    const actualHorario = typeof formulario.horarioSemanal?.toObject === 'function'
      ? formulario.horarioSemanal.toObject()
      : (formulario.horarioSemanal || {});
    formulario.horarioSemanal = {
      ...actualHorario,
      observacionesFechas: String(datos.horarioSemanal.observacionesFechas).trim()
    };
  }

  if (datos.tutorRealizoSeguimiento !== undefined) {
    formulario.tutorRealizoSeguimiento = Boolean(datos.tutorRealizoSeguimiento);
  }

  if (datos.evaluacionCualitativa) {
    const actualEval = typeof formulario.evaluacionCualitativa?.toObject === 'function'
      ? formulario.evaluacionCualitativa.toObject()
      : (formulario.evaluacionCualitativa || {});
    const nuevoEval = { ...actualEval };
    for (const k of ['asistenciaPuntualidad', 'desempeno', 'motivacion', 'conocimientosDestrezas']) {
      if (datos.evaluacionCualitativa[k] !== undefined) {
        nuevoEval[k] = String(datos.evaluacionCualitativa[k]).trim();
      }
    }
    formulario.evaluacionCualitativa = nuevoEval;
  }

  if (datos.contenidoIa) {
    const actualIa = typeof formulario.contenidoIa?.toObject === 'function'
      ? formulario.contenidoIa.toObject()
      : (formulario.contenidoIa || {});
    const iaFiltrado = {};
    for (const campo of CAMPOS_IA_LABORAL) {
      if (datos.contenidoIa[campo] !== undefined) {
        iaFiltrado[campo] = String(datos.contenidoIa[campo]).trim();
      }
    }
    formulario.contenidoIa = { ...actualIa, ...iaFiltrado };
  }

  const segInput = datos.seguimientoTutor || {};
  const tieneCambioSeg =
    Boolean(datos.seguimientoTutor) ||
    datos.observacionesPlan !== undefined ||
    datos.observacionesMejora !== undefined ||
    datos.novedades !== undefined ||
    datos.conformidadPlan !== undefined;

  if (tieneCambioSeg) {
    const actualSeg = typeof formulario.seguimientoTutor?.toObject === 'function'
      ? formulario.seguimientoTutor.toObject()
      : (formulario.seguimientoTutor || {});
    const nuevoSeg = { ...actualSeg };
    if (segInput.nombreTutor !== undefined) {
      nuevoSeg.nombreTutor = String(segInput.nombreTutor).trim();
    }
    if (segInput.cedulaTutor !== undefined) {
      nuevoSeg.cedulaTutor = String(segInput.cedulaTutor).trim();
    }
    if (segInput.unidadAcademica !== undefined) {
      nuevoSeg.unidadAcademica = String(segInput.unidadAcademica).trim();
    }
    const confPlan = segInput.conformidadPlan ?? datos.conformidadPlan;
    if (confPlan !== undefined) {
      nuevoSeg.conformidadPlan = Boolean(confPlan);
    }
    const obsPlan = segInput.observacionesPlan ?? datos.observacionesPlan;
    if (obsPlan !== undefined) {
      nuevoSeg.observacionesPlan = String(obsPlan).trim();
    }
    const nov = segInput.novedades ?? datos.novedades;
    if (nov !== undefined) {
      nuevoSeg.novedades = String(nov).trim();
    }
    const obsMejora = segInput.observacionesMejora ?? datos.observacionesMejora;
    if (obsMejora !== undefined) {
      nuevoSeg.observacionesMejora = String(obsMejora).trim();
    }
    if (Array.isArray(segInput.actividadesSeguimiento)) {
      nuevoSeg.actividadesSeguimiento = segInput.actividadesSeguimiento.map((item, idx) => ({
        actividad: String(item.actividad || '').trim(),
        fecha: item.fecha
          ? parsearFechaFlexibleEstricto(item.fecha, `actividadesSeguimiento[${idx}].fecha`).date
          : obtenerFechaCalendarioHoyEcuador(),
        resultados: String(item.resultados || '').trim()
      }));
    }
    if (segInput.evaluacionCualitativaTutor) {
      const actualEvalT =
        typeof actualSeg.evaluacionCualitativaTutor?.toObject === 'function'
          ? actualSeg.evaluacionCualitativaTutor.toObject()
          : (actualSeg.evaluacionCualitativaTutor || {});
      nuevoSeg.evaluacionCualitativaTutor = {
        ...actualEvalT,
        ...(segInput.evaluacionCualitativaTutor.recomiendaEntidad !== undefined && {
          recomiendaEntidad: Boolean(segInput.evaluacionCualitativaTutor.recomiendaEntidad)
        }),
        ...(segInput.evaluacionCualitativaTutor.aportaPerfilEgreso !== undefined && {
          aportaPerfilEgreso: Boolean(segInput.evaluacionCualitativaTutor.aportaPerfilEgreso)
        }),
        ...(segInput.evaluacionCualitativaTutor.recomiendaAprobacion !== undefined && {
          recomiendaAprobacion: Boolean(segInput.evaluacionCualitativaTutor.recomiendaAprobacion)
        })
      };
    }
    if (segInput.observacionesEvaluacionTutor) {
      const actualObsEval =
        typeof actualSeg.observacionesEvaluacionTutor?.toObject === 'function'
          ? actualSeg.observacionesEvaluacionTutor.toObject()
          : (actualSeg.observacionesEvaluacionTutor || {});
      nuevoSeg.observacionesEvaluacionTutor = {
        ...actualObsEval,
        ...(segInput.observacionesEvaluacionTutor.recomiendaEntidad !== undefined && {
          recomiendaEntidad: String(segInput.observacionesEvaluacionTutor.recomiendaEntidad).trim()
        }),
        ...(segInput.observacionesEvaluacionTutor.aportaPerfilEgreso !== undefined && {
          aportaPerfilEgreso: String(segInput.observacionesEvaluacionTutor.aportaPerfilEgreso).trim()
        }),
        ...(segInput.observacionesEvaluacionTutor.recomiendaAprobacion !== undefined && {
          recomiendaAprobacion: String(segInput.observacionesEvaluacionTutor.recomiendaAprobacion).trim()
        })
      };
    }
    if (segInput.fechaRevisionTutor !== undefined) {
      nuevoSeg.fechaRevisionTutor = parsearFechaFlexibleEstricto(
        segInput.fechaRevisionTutor,
        'fechaRevisionTutor'
      ).date;
    }
    formulario.seguimientoTutor = nuevoSeg;
  }
}

async function obtenerContextoValidacionExcel(aula, esConvalidacion) {
  const estudianteDb = aula?.estudiante && typeof aula.estudiante === 'object' ? aula.estudiante : null;

  if (esConvalidacion) {
    const textoCertificado = aula?.certificadoPdf?.textoExtraido || '';
    const certificadoAnalisis = textoCertificado
      ? documentParserService.analizarCertificadoConvalidacion(textoCertificado)
      : null;
    return { certificadoAnalisis, textoCertificado };
  }

  let resumenHoras = null;
  try {
    if (aula?._id) {
      resumenHoras = await actividadService.calcularHorasAula(aula._id);
    }
  } catch {
    resumenHoras = null;
  }

  let textoCarta = aula?.documentosIniciales?.cartaAceptacion?.textoExtraido || '';
  let textoSolicitud = aula?.documentosIniciales?.solicitudPracticas?.textoExtraido || '';
  if (!textoCarta && !textoSolicitud && aula?.documentoInicial?.textoExtraido) {
    const partes = aula.documentoInicial.textoExtraido.split(/\n*---\s*SOLICITUD\s*---\n*/i);
    textoCarta = partes[0] || '';
    textoSolicitud = partes[1] || '';
  }

  const evaluacionDocumentos =
    textoCarta || textoSolicitud
      ? documentParserService.evaluarDocumentosLaborales(textoCarta, textoSolicitud, estudianteDb)
      : null;

  return { resumenHoras, evaluacionDocumentos };
}

async function obtenerErroresValidacionActuales(formulario, aula, esConvalidacion) {
  try {
    const estudianteDb = aula?.estudiante && typeof aula.estudiante === 'object' ? aula.estudiante : null;
    if (esConvalidacion) {
      const textoCertificado = aula?.certificadoPdf?.textoExtraido || '';
      const certificadoAnalisis = textoCertificado
        ? documentParserService.analizarCertificadoConvalidacion(textoCertificado)
        : null;
      const res = validarFormularioConvalidacionCompleto({
        formulario,
        aula,
        estudianteDb,
        certificadoAnalisis,
        textoCertificado
      });
      return res.erroresPorSeccion || [];
    }

    let resumenHoras = null;
    try {
      resumenHoras = await actividadService.calcularHorasAula(aula._id);
    } catch {
      resumenHoras = null;
    }
    let textoCarta = aula?.documentosIniciales?.cartaAceptacion?.textoExtraido || '';
    let textoSolicitud = aula?.documentosIniciales?.solicitudPracticas?.textoExtraido || '';
    if (!textoCarta && !textoSolicitud && aula?.documentoInicial?.textoExtraido) {
      const partes = aula.documentoInicial.textoExtraido.split(/\n*---\s*SOLICITUD\s*---\n*/i);
      textoCarta = partes[0] || '';
      textoSolicitud = partes[1] || '';
    }
    const evaluacionDocumentos =
      textoCarta || textoSolicitud
        ? documentParserService.evaluarDocumentosLaborales(textoCarta, textoSolicitud, estudianteDb)
        : null;
    const res = validarFormularioLaboralCompleto({
      formulario,
      aula,
      estudianteDb,
      resumenHoras,
      evaluacionDocumentos
    });
    return res.erroresPorSeccion || [];
  } catch {
    return [];
  }
}

async function notificarDevolucionExpediente({
  aula,
  formulario,
  esConvalidacion,
  rolRevisor,
  observaciones,
  seccionesObservadas = [],
  aDocenteConCopiaEstudiante = false
}) {
  const est = aula?.estudiante && typeof aula.estudiante === 'object' ? aula.estudiante : {};
  const doc = aula?.docenteTutor && typeof aula.docenteTutor === 'object' ? aula.docenteTutor : {};
  const nombreEstudiante = [est.nombres, est.apellidos].filter(Boolean).join(' ') || 'Estudiante';
  const nombreDocente = [doc.nombres, doc.apellidos].filter(Boolean).join(' ') || 'Docente Tutor';

  let destinatario = '';
  let cc = null;
  let nombreDestinatario = 'Estimado/a';

  if (aDocenteConCopiaEstudiante) {
    if (doc.correo) {
      destinatario = doc.correo.trim();
      nombreDestinatario = nombreDocente;
      if (est.correo && est.correo.trim().toLowerCase() !== destinatario.toLowerCase()) {
        cc = est.correo.trim();
      }
    } else if (est.correo) {
      destinatario = est.correo.trim();
      nombreDestinatario = nombreEstudiante;
    }
  } else if (est.correo) {
    destinatario = est.correo.trim();
    nombreDestinatario = nombreEstudiante;
  }

  if (!destinatario) {
    return { enviado: false, destinatario: null, cc: null, messageId: null };
  }

  const tipoFormulario = esConvalidacion
    ? 'FCP-001A (Convalidación)'
    : aula.modalidad === MODALIDADES.COMUNITARIO
      ? 'FCP-001A (Servicio Comunitario)'
      : 'F-AA-119 (Prácticas Laborales)';

  const erroresPorSeccion = await obtenerErroresValidacionActuales(formulario, aula, esConvalidacion);
  const envio = await emailAdapter.enviarCorreoDevolucion({
    destinatario,
    cc,
    nombreDestinatario,
    nombreEstudiante,
    nombreDocente,
    rolRevisor,
    tipoFormulario,
    modalidad: aula.modalidad,
    carrera: aula.carrera,
    periodo: aula.periodo,
    observaciones,
    seccionesObservadas,
    erroresPorSeccion
  });

  return {
    enviado: true,
    destinatario,
    cc,
    totalErroresReportados: erroresPorSeccion.reduce((acc, g) => acc + (g.campos?.length || 0), 0),
    messageId: envio?.messageId || null
  };
}

function validarDictamenEstricto(dictamenRaw) {
  if (typeof dictamenRaw !== 'string' || !dictamenRaw.trim()) {
    throw errorHttp(
      "El campo 'dictamen' es obligatorio y solo acepta los valores 'Aprobado' o 'No Aprobado'",
      400
    );
  }
  const limpio = dictamenRaw.trim().toLowerCase();
  if (limpio === 'aprobado') return 'Aprobado';
  if (limpio === 'no aprobado') return 'No Aprobado';
  throw errorHttp(
    `Valor invalido para 'dictamen' ('${dictamenRaw.trim()}'). Solo se permiten los valores 'Aprobado' o 'No Aprobado'`,
    400
  );
}

async function buscarAulaPorId(aulaId, { populateEstudiante = false, populateDocente = false } = {}) {
  const aplicarPopulate = (query) => {
    let q = query;
    if (populateEstudiante && typeof q?.populate === 'function') {
      q = q.populate('estudiante', 'nombres apellidos cedula correo telefono');
    }
    if (populateDocente && typeof q?.populate === 'function') {
      q = q.populate('docenteTutor', 'nombres apellidos cedula correo telefono');
    }
    return q;
  };

  const aulaLab = await aplicarPopulate(AulaVirtual.findById(aulaId));
  if (aulaLab) return { aula: aulaLab, esConvalidacion: false };

  const aulaConv = await aplicarPopulate(AulaConvalidacion.findById(aulaId));
  if (aulaConv) return { aula: aulaConv, esConvalidacion: true };

  return { aula: null, esConvalidacion: false };
}

async function buscarAulaDocente(aulaId, docenteId, { populate = false } = {}) {
  const aplicarPopulate = (query) => {
    if (populate && typeof query?.populate === 'function') {
      return query
        .populate('docenteTutor', 'nombres apellidos correo telefono')
        .populate('estudiante', 'nombres apellidos correo cedula telefono estado');
    }
    return query;
  };

  const aulaLab = await aplicarPopulate(AulaVirtual.findOne({ _id: aulaId, docenteTutor: docenteId }));
  if (aulaLab) return { aula: aulaLab, esConvalidacion: false };

  const aulaConv = await aplicarPopulate(AulaConvalidacion.findOne({ _id: aulaId, docenteTutor: docenteId }));
  if (aulaConv) return { aula: aulaConv, esConvalidacion: true };

  return { aula: null, esConvalidacion: false };
}

function formatearDatosGeneralesFormulario(formulario, aula, esConvalidacionOpcional = null) {
  return formatearFormularioDto(formulario, aula, esConvalidacionOpcional);
}

async function actualizarFechasAulaSiCorresponde(aula, aulaId, esConvalidacion, datos, formulario = null) {
  const nuevaFechaInicioRaw =
    datos.fechasConvalidacion?.fechaInicio ??
    datos.fechasPractica?.fechaInicio ??
    datos.horarioSemanal?.fechaInicio ??
    datos.fechaInicio;
  const nuevaFechaFinRaw =
    datos.fechasConvalidacion?.fechaFin ??
    datos.fechasPractica?.fechaFin ??
    datos.horarioSemanal?.fechaFin ??
    datos.fechaFin;
  if (nuevaFechaInicioRaw === undefined && nuevaFechaFinRaw === undefined) return;

  if (esConvalidacion) {
    let actualFc = formulario && typeof formulario.fechasConvalidacion?.toObject === 'function'
      ? formulario.fechasConvalidacion.toObject()
      : (formulario?.fechasConvalidacion || {});

    if (nuevaFechaInicioRaw !== undefined) {
      const parsedIni = parsearFechaDDMMAAAA(nuevaFechaInicioRaw, 'fechaInicio');
      aula.fechaInicio = parsedIni.date;
      actualFc = { ...actualFc, fechaInicio: parsedIni.texto };
    }
    if (nuevaFechaFinRaw !== undefined) {
      const parsedFin = parsearFechaDDMMAAAA(nuevaFechaFinRaw, 'fechaFin');
      aula.fechaFin = parsedFin.date;
      actualFc = { ...actualFc, fechaFin: parsedFin.texto };
    }
    if (formulario) {
      formulario.fechasConvalidacion = actualFc;
    }
    await aula.save();
    return;
  }

  const parsedIni =
    nuevaFechaInicioRaw !== undefined
      ? parsearFechaFlexibleEstricto(nuevaFechaInicioRaw, 'fechaInicio')
      : aula.fechaInicio
        ? parsearFechaFlexibleEstricto(new Date(aula.fechaInicio), 'fechaInicio')
        : null;
  const parsedFin =
    nuevaFechaFinRaw !== undefined
      ? parsearFechaFlexibleEstricto(nuevaFechaFinRaw, 'fechaFin')
      : aula.fechaFin
        ? parsearFechaFlexibleEstricto(new Date(aula.fechaFin), 'fechaFin')
        : null;

  const fInicio = parsedIni?.date;
  const fFin = parsedFin?.date;

  if (fInicio && fFin && fFin > fInicio) {
    const regLab = await ActividadLaboral.findOne({ aulaVirtual: aulaId });
    const acts = regLab?.actividades || [];
    if (acts.length > 0) {
      const fechasIso = acts.map((a) => obtenerFechaISO(a.fecha)).filter(Boolean).sort();
      const minFecha = fechasIso[0];
      const maxFecha = fechasIso[fechasIso.length - 1];
      const nuevoInicioStr = obtenerFechaISO(fInicio);
      const nuevoFinStr = obtenerFechaISO(fFin);

      if (nuevoInicioStr > minFecha) {
        throw errorHttp(
          `La fecha de inicio (${nuevoInicioStr}) no puede ser posterior a la actividad ya registrada el ${minFecha}`,
          400
        );
      }
      if (nuevoFinStr < maxFecha) {
        throw errorHttp(
          `La fecha de fin (${nuevoFinStr}) no puede ser anterior a la actividad ya registrada el ${maxFecha}`,
          400
        );
      }
    }
    aula.fechaInicio = fInicio;
    aula.fechaFin = fFin;
    await aula.save();
  }

  if (formulario) {
    const actualFp = typeof formulario.fechasPractica?.toObject === 'function'
      ? formulario.fechasPractica.toObject()
      : (formulario.fechasPractica || {});
    formulario.fechasPractica = {
      ...actualFp,
      ...(parsedIni ? { fechaInicio: parsedIni.texto } : {}),
      ...(parsedFin ? { fechaFin: parsedFin.texto } : {})
    };
  }
}

export const expedienteService = {
  // Consulta las aulas virtuales en las que participa el estudiante con resumen de progreso
  async obtenerAulasEstudiante(estudianteId) {
    const aulas = await AulaVirtual.find({ estudiante: estudianteId })
      .populate('docenteTutor', 'nombres apellidos correo telefono')
      .populate('estudiante', 'nombres apellidos correo cedula telefono estado')
      .sort({ createdAt: -1 });

    const aulasConProgreso = await Promise.all(
      aulas.map(async (aula) => {
        const resumen = await actividadService.calcularHorasAula(aula._id);
        return {
          _id: aula._id,
          nombre: aula.nombre,
          periodo: aula.periodo,
          modalidad: aula.modalidad,
          tipoAula: 'laboral',
          horasRequeridas: aula.horasRequeridas,
          fechaInicio: aula.fechaInicio,
          fechaFin: aula.fechaFin,
          estado: aula.estado,
          expedienteEntregado: aula.expedienteEntregado,
          docenteTutor: aula.docenteTutor,
          resumenHoras: resumen
        };
      })
    );

    const aulasConv = await AulaConvalidacion.find({ estudiante: estudianteId })
      .populate('docenteTutor', 'nombres apellidos correo telefono')
      .populate('estudiante', 'nombres apellidos correo cedula telefono estado')
      .sort({ createdAt: -1 });

    const aulasConvFormateadas = aulasConv.map((aula) => ({
      _id: aula._id,
      nombre: aula.nombre,
      periodo: aula.periodo,
      modalidad: aula.modalidad,
      tipoAula: 'convalidacion',
      carrera: aula.carrera,
      horasRequeridas: aula.horasRequeridas,
      fechaInicio: aula.fechaInicio,
      fechaFin: aula.fechaFin,
      estado: aula.estado,
      expedienteEntregado: aula.expedienteEntregado,
      docenteTutor: aula.docenteTutor,
      certificadoPdf: aula.certificadoPdf?.nombreArchivo || '',
      datosInstitucion: aula.datosInstitucion || {}
    }));

    const todas = [...aulasConProgreso, ...aulasConvFormateadas];

    return {
      success: true,
      total: todas.length,
      aulas: todas
    };
  },

  async obtenerFormularioPendiente(aulaId) {
    const { aula, esConvalidacion } = await buscarAulaPorId(aulaId, { populateEstudiante: true });
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    let formulario = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
    if (!formulario) {
      formulario = await FormularioAprobacion.findOne({ aulaVirtual: aulaId });
    }
    if (!formulario) {
      const emp = aula.datosEmpresa || {};
      formulario = new FormularioPendiente({
        aulaVirtual: aulaId,
        estudiante: aula.estudiante?._id || aula.estudiante,
        modalidad: aula.modalidad,
        tipoAula: esConvalidacion ? 'convalidacion' : 'laboral',
        totalHoras: esConvalidacion ? aula.horasRequeridas : 0,
        entidadReceptora: {
          razonSocial: emp.razonSocial || '',
          areaAsignada: emp.areaAsignada || '',
          responsable: emp.responsable || ''
        },
        horarioSemanal: {
          horaInicio: '08:00',
          horaFin: '16:30',
          horasSemanales: emp.horasDiarias ? emp.horasDiarias * 5 : 40
        }
      });
      await formulario.save();
    }
    return formatearDatosGeneralesFormulario(formulario, aula, esConvalidacion);
  },

  async configurarHorarioLaboral(aulaId, estudianteId, datos) {
    const queryAula = AulaVirtual.findById(aulaId);
    const aula = typeof queryAula?.populate === 'function'
      ? await queryAula.populate('estudiante', 'nombres apellidos cedula correo')
      : await queryAula;
    if (!aula) throw errorHttp('Aula virtual laboral no encontrada', 404);

    const aulaEstudianteId = aula.estudiante?._id ? aula.estudiante._id.toString() : aula.estudiante?.toString();
    if (aulaEstudianteId !== estudianteId.toString()) {
      throw errorHttp('No tienes permiso para configurar el horario de esta aula', 403);
    }

    if (aula.estado !== ESTADOS_AULA.ABIERTA) {
      throw errorHttp('El aula virtual se encuentra cerrada; no se puede modificar el horario', 400);
    }

    let formulario = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
    if (aula.expedienteEntregado && formulario?.estado !== 'observado' && formulario?.estado !== 'devuelto_a_tutor') {
      throw errorHttp('El expediente ya fue entregado a revision; no se puede modificar el horario', 403);
    }

    const { horarioNormalizado, horasSemanales, horasProyectadas } = validarYCalcularHorarioSemanal(datos, aula);

    if (!formulario) {
      const emp = aula.datosEmpresa || {};
      formulario = new FormularioPendiente({
        aulaVirtual: aulaId,
        estudiante: estudianteId,
        modalidad: aula.modalidad,
        tipoAula: 'laboral',
        entidadReceptora: {
          razonSocial: emp.razonSocial || '',
          areaAsignada: emp.areaAsignada || '',
          responsable: emp.responsable || '',
          cedulaResponsable: emp.cedulaResponsable || ''
        }
      });
    }

    const obsPrevias = formulario.horarioSemanal?.observacionesFechas || '';
    formulario.horarioSemanal = {
      ...horarioNormalizado,
      horasSemanales,
      horasProyectadas,
      observacionesFechas: datos.observacionesFechas !== undefined
        ? String(datos.observacionesFechas).trim()
        : obsPrevias
    };
    formulario.totalHoras = datos.totalHoras !== undefined ? Number(datos.totalHoras) : horasProyectadas;
    formulario.ultimaEdicionEstudiante = new Date();

    await formulario.save();
    return formatearDatosGeneralesFormulario(formulario, aula, false);
  },

  async actualizarFormularioPendiente(aulaId, estudianteId, datos) {
    const { aula, esConvalidacion } = await buscarAulaPorId(aulaId, { populateEstudiante: true });
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    const aulaEstudianteId = aula.estudiante?._id ? aula.estudiante._id.toString() : aula.estudiante?.toString();
    if (aulaEstudianteId !== estudianteId.toString()) {
      throw errorHttp('No tienes permiso para modificar este formulario', 403);
    }

    let formulario = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
    if (!formulario) {
      formulario = new FormularioPendiente({
        aulaVirtual: aulaId,
        estudiante: estudianteId,
        modalidad: aula.modalidad,
        tipoAula: esConvalidacion ? 'convalidacion' : 'laboral'
      });
    }

    if (aula.expedienteEntregado && formulario.estado !== 'observado' && formulario.estado !== 'devuelto_a_tutor') {
      throw errorHttp('El expediente ya fue entregado a revision; no se puede modificar el formulario', 403);
    }

    await actualizarFechasAulaSiCorresponde(aula, aulaId, esConvalidacion, datos, formulario);
    aplicarCamposPorTipoAula(formulario, esConvalidacion, datos, aula);

    formulario.ultimaEdicionEstudiante = new Date();
    await formulario.save();

    return formatearDatosGeneralesFormulario(formulario, aula, esConvalidacion);
  },

  async actualizarFormularioPendienteDocente(aulaId, docenteId, datos) {
    const { aula, esConvalidacion } = await buscarAulaDocente(aulaId, docenteId, { populate: true });
    if (!aula) throw errorHttp('Aula virtual no encontrada o no asignada a este docente tutor', 404);

    if (aula.estado === ESTADOS_AULA.CERRADA) {
      throw errorHttp('El aula virtual ya se encuentra cerrada; no se puede modificar el formulario', 403);
    }

    let formulario = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
    if (!formulario) {
      throw errorHttp('No se encontro el formulario pendiente del aula', 404);
    }

    if (formulario.estado === 'aprobado_docente' || formulario.estado === 'aprobado') {
      throw errorHttp(
        'Este expediente ya fue aprobado por el docente tutor y está bloqueado hasta el veredicto final del administrador.',
        400
      );
    }

    await actualizarFechasAulaSiCorresponde(aula, aulaId, esConvalidacion, datos, formulario);
    aplicarCamposPorTipoAula(formulario, esConvalidacion, datos, aula);

    await formulario.save();
    return formatearDatosGeneralesFormulario(formulario, aula, esConvalidacion);
  },

  // Valida todas las secciones del formulario (FCP-001A o F_AA_119) para estudiante, docente o administrador
  async validarFormularioConvalidacion(aulaId, usuarioId, rol) {
    const { aula, esConvalidacion } = await buscarAulaPorId(aulaId, {
      populateEstudiante: true,
      populateDocente: true
    });
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    const estId = aula.estudiante?._id ? aula.estudiante._id.toString() : aula.estudiante?.toString();
    const docId = aula.docenteTutor?._id ? aula.docenteTutor._id.toString() : aula.docenteTutor?.toString();

    if (rol === ROLES.ESTUDIANTE && estId !== usuarioId.toString()) {
      throw errorHttp('No tienes permiso para validar este formulario', 403);
    }
    if (rol === ROLES.DOCENTE && docId !== usuarioId.toString()) {
      throw errorHttp('No tienes permiso para validar este formulario', 403);
    }

    const formularioPendiente = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
    const formulario = formularioPendiente || (await FormularioAprobacion.findOne({ aulaVirtual: aulaId }));
    if (!formulario) {
      throw errorHttp('No se encontro el formulario para esta aula', 404);
    }

    const estudianteDb = aula.estudiante && typeof aula.estudiante === 'object' ? aula.estudiante : null;
    let resultado;

    if (esConvalidacion) {
      const textoCertificado = aula.certificadoPdf?.textoExtraido || '';
      const certificadoAnalisis = textoCertificado
        ? documentParserService.analizarCertificadoConvalidacion(textoCertificado)
        : null;

      resultado = validarFormularioConvalidacionCompleto({
        formulario,
        aula,
        estudianteDb,
        certificadoAnalisis,
        textoCertificado
      });
    } else {
      const resumenHoras = await actividadService.calcularHorasAula(aulaId);
      let textoCarta = aula.documentosIniciales?.cartaAceptacion?.textoExtraido || '';
      let textoSolicitud = aula.documentosIniciales?.solicitudPracticas?.textoExtraido || '';
      if (!textoCarta && !textoSolicitud && aula.documentoInicial?.textoExtraido) {
        const partes = aula.documentoInicial.textoExtraido.split(/\n*---\s*SOLICITUD\s*---\n*/i);
        textoCarta = partes[0] || '';
        textoSolicitud = partes[1] || '';
      }
      const evaluacionDocumentos =
        textoCarta || textoSolicitud
          ? documentParserService.evaluarDocumentosLaborales(textoCarta, textoSolicitud, estudianteDb)
          : null;

      resultado = validarFormularioLaboralCompleto({
        formulario,
        aula,
        estudianteDb,
        resumenHoras,
        evaluacionDocumentos
      });
    }

    if (formularioPendiente) {
      let huboCambioForm = false;
      if (rol === ROLES.ESTUDIANTE) {
        formularioPendiente.validadoPorEstudiante = true;
        huboCambioForm = true;
      } else if (rol === ROLES.DOCENTE) {
        formularioPendiente.validadoPorDocente = true;
        huboCambioForm = true;
      } else if (
        rol === ROLES.ADMINISTRADOR &&
        formularioPendiente.resolucionComision?.avalaAprobacion === false &&
        formularioPendiente.estado !== 'devuelto_a_tutor'
      ) {
        const resPrev =
          typeof formularioPendiente.resolucionComision?.toObject === 'function'
            ? formularioPendiente.resolucionComision.toObject()
            : { ...(formularioPendiente.resolucionComision || {}) };
        formularioPendiente.resolucionComision = {
          ...resPrev,
          avalaAprobacion: true,
          observacionesComision: /^se\s+aprueban\b/i.test(String(resPrev.observacionesComision || '').trim())
            ? resPrev.observacionesComision
            : ''
        };
        huboCambioForm = true;
      }
      if (huboCambioForm) {
        await formularioPendiente.save();
      }
    }

    return {
      success: true,
      ...resultado,
      validadoPorEstudiante: Boolean(formulario.validadoPorEstudiante),
      validadoPorDocente: Boolean(formulario.validadoPorDocente)
    };
  },

  // Entrega formal del expediente completo de practicas o convalidacion al docente tutor
  async entregarExpediente(aulaId, estudianteId) {
    const { aula, esConvalidacion } = await buscarAulaPorId(aulaId, {
      populateEstudiante: true,
      populateDocente: true
    });
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    const estIdAula = aula.estudiante?._id ? aula.estudiante._id.toString() : aula.estudiante?.toString();
    if (estIdAula !== estudianteId.toString()) {
      throw errorHttp('No tienes permiso para entregar este expediente', 403);
    }

    if (aula.expedienteEntregado) {
      throw errorHttp('El expediente ya fue entregado previamente para revision', 400);
    }

    const formPendiente = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
    const estudianteDb = aula.estudiante && typeof aula.estudiante === 'object' ? aula.estudiante : null;

    if (esConvalidacion) {
      if (!formPendiente) {
        throw errorHttp('No se encontro el formulario FCP-001A pendiente para esta convalidacion', 400);
      }
      if (!formPendiente.fechaGeneracionIa) {
        throw errorHttp(
          'Debe ejecutar obligatoriamente la mejora con IA del formulario antes de entregar el expediente al docente',
          400
        );
      }
      if (!formPendiente.validadoPorEstudiante) {
        throw errorHttp(
          'Debe ejecutar al menos una vez la validacion del formulario (validar-formulario) antes de entregar el expediente al docente',
          400
        );
      }

      const textoCertificado = aula.certificadoPdf?.textoExtraido || '';
      const certificadoAnalisis = textoCertificado
        ? documentParserService.analizarCertificadoConvalidacion(textoCertificado)
        : null;
      const validacionActual = validarFormularioConvalidacionCompleto({
        formulario: formPendiente,
        aula,
        estudianteDb,
        certificadoAnalisis,
        textoCertificado
      });

      if (validacionActual.totalErrores > 1) {
        const err = errorHttp(
          `No se puede entregar el expediente: existen ${validacionActual.totalErrores} errores en el formulario (máximo permitido: 1). Corrija los errores y vuelva a validar.`,
          400
        );
        err.detalles = {
          totalErrores: validacionActual.totalErrores,
          erroresPorSeccion: validacionActual.erroresPorSeccion,
          advertencias: validacionActual.advertencias
        };
        throw err;
      }
    } else {
      const resumen = await actividadService.calcularHorasAula(aulaId);
      if (!resumen.cumplioRequisito) {
        throw errorHttp(
          `No se puede entregar el expediente: Se requieren ${aula.horasRequeridas}h y actualmente tienes ${resumen.horasAprobadas}h aprobadas`,
          400
        );
      }
      if (formPendiente) {
        if (!formPendiente.fechaGeneracionIa) {
          throw errorHttp(
            'Debe ejecutar obligatoriamente la generacion del borrador con IA antes de entregar el expediente al docente',
            400
          );
        }
        if (!formPendiente.validadoPorEstudiante) {
          throw errorHttp(
            'Debe ejecutar al menos una vez la validacion del formulario (validar-formulario) antes de entregar el expediente al docente',
            400
          );
        }

        let textoCarta = aula.documentosIniciales?.cartaAceptacion?.textoExtraido || '';
        let textoSolicitud = aula.documentosIniciales?.solicitudPracticas?.textoExtraido || '';
        if (!textoCarta && !textoSolicitud && aula.documentoInicial?.textoExtraido) {
          const partes = aula.documentoInicial.textoExtraido.split(/\n*---\s*SOLICITUD\s*---\n*/i);
          textoCarta = partes[0] || '';
          textoSolicitud = partes[1] || '';
        }
        const evaluacionDocumentos =
          textoCarta || textoSolicitud
            ? documentParserService.evaluarDocumentosLaborales(textoCarta, textoSolicitud, estudianteDb)
            : null;
        const validacionActual = validarFormularioLaboralCompleto({
          formulario: formPendiente,
          aula,
          estudianteDb,
          resumenHoras: resumen,
          evaluacionDocumentos
        });

        if (validacionActual.totalErrores > 1) {
          const err = errorHttp(
            `No se puede entregar el expediente: existen ${validacionActual.totalErrores} errores en el formulario (máximo permitido: 1). Corrija los errores y vuelva a validar.`,
            400
          );
          err.detalles = {
            totalErrores: validacionActual.totalErrores,
            erroresPorSeccion: validacionActual.erroresPorSeccion,
            advertencias: validacionActual.advertencias
          };
          throw err;
        }
      }
    }

    aula.expedienteEntregado = true;
    aula.fechaEntregaExpediente = obtenerFechaCalendarioHoyEcuador();
    await aula.save();

    const formulario = formPendiente || (await FormularioPendiente.findOne({ aulaVirtual: aulaId }));
    if (formulario) {
      formulario.estado = 'en_revision';
      if (!formulario.seguimientoTutor) {
        formulario.seguimientoTutor = {};
      }
      if (!formulario.seguimientoTutor.fechaRecepcionTutor) {
        formulario.seguimientoTutor.fechaRecepcionTutor = aula.fechaEntregaExpediente;
      }
      if (!esConvalidacion) {
        if (!formulario.resolucionComision) {
          formulario.resolucionComision = {};
        }
        formulario.resolucionComision.fechaRevisionEntidad = aula.fechaEntregaExpediente;
      }
      await formulario.save();
    }

    return {
      success: true,
      message: 'Expediente entregado formalmente al docente tutor para su aprobacion',
      fechaEntrega: aula.fechaEntregaExpediente
    };
  },

  // Consulta las aulas virtuales asignadas al docente tutor con progreso de horas de cada estudiante
  async obtenerAulasDocente(docenteId) {
    const aulas = await AulaVirtual.find({ docenteTutor: docenteId })
      .populate('docenteTutor', 'nombres apellidos correo telefono')
      .populate('estudiante', 'nombres apellidos correo cedula telefono estado')
      .sort({ createdAt: -1 });

    const aulasConProgreso = await Promise.all(
      aulas.map(async (aula) => {
        const resumen = await actividadService.calcularHorasAula(aula._id);
        return {
          _id: aula._id,
          nombre: aula.nombre,
          periodo: aula.periodo,
          modalidad: aula.modalidad,
          tipoAula: 'laboral',
          horasRequeridas: aula.horasRequeridas,
          fechaInicio: aula.fechaInicio,
          fechaFin: aula.fechaFin,
          estado: aula.estado,
          expedienteEntregado: aula.expedienteEntregado,
          estudiante: aula.estudiante,
          resumenHoras: resumen
        };
      })
    );

    const aulasConv = await AulaConvalidacion.find({ docenteTutor: docenteId })
      .populate('docenteTutor', 'nombres apellidos correo telefono')
      .populate('estudiante', 'nombres apellidos correo cedula telefono estado')
      .sort({ createdAt: -1 });

    const aulasConvFormateadas = aulasConv.map((aula) => ({
      _id: aula._id,
      nombre: aula.nombre,
      periodo: aula.periodo,
      modalidad: aula.modalidad,
      tipoAula: 'convalidacion',
      carrera: aula.carrera,
      horasRequeridas: aula.horasRequeridas,
      fechaInicio: aula.fechaInicio,
      fechaFin: aula.fechaFin,
      estado: aula.estado,
      expedienteEntregado: aula.expedienteEntregado,
      estudiante: aula.estudiante,
      certificadoPdf: aula.certificadoPdf?.nombreArchivo || '',
      datosInstitucion: aula.datosInstitucion || {}
    }));

    const todas = [...aulasConProgreso, ...aulasConvFormateadas];

    return {
      success: true,
      total: todas.length,
      aulas: todas
    };
  },

  async obtenerDetalleAulaDocente(aulaId, docenteId) {
    const { aula, esConvalidacion } = await buscarAulaDocente(aulaId, docenteId, { populate: true });
    if (!aula) throw errorHttp('Aula virtual no encontrada o no asignada a este docente tutor', 404);

    const formulario = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
    const actaAprobacion = await FormularioAprobacion.findOne({ aulaVirtual: aulaId });
    const resumen = esConvalidacion ? undefined : await actividadService.calcularHorasAula(aulaId);

    return {
      success: true,
      aula: {
        _id: aula._id,
        nombre: aula.nombre,
        periodo: aula.periodo,
        modalidad: aula.modalidad,
        tipoAula: esConvalidacion ? 'convalidacion' : 'laboral',
        carrera: aula.carrera,
        horasRequeridas: aula.horasRequeridas,
        fechaInicio: aula.fechaInicio,
        fechaFin: aula.fechaFin,
        estado: aula.estado,
        expedienteEntregado: aula.expedienteEntregado,
        fechaEntregaExpediente: aula.fechaEntregaExpediente,
        estudiante: aula.estudiante,
        docenteTutor: aula.docenteTutor,
        certificadoPdf: esConvalidacion ? aula.certificadoPdf : undefined,
        datosInstitucion: esConvalidacion ? aula.datosInstitucion : undefined,
        resumenHoras: resumen,
        formularioPendiente: formulario ? formatearFormularioDto(formulario, aula, esConvalidacion) : null,
        actaAprobacion
      }
    };
  },

  // Dictamen del docente tutor: aprobar (pasa a revision final del admin) o devolver con observaciones al estudiante
  async cerrarProcesoDocente(aulaId, docenteId, datos = {}) {
    const { aula, esConvalidacion } = await buscarAulaDocente(aulaId, docenteId, { populate: true });
    if (!aula) throw errorHttp('Aula virtual no encontrada o no asignada a este docente tutor', 404);

    if (aula.estado === ESTADOS_AULA.CERRADA) {
      throw errorHttp('Esta aula virtual ya fue cerrada formalmente con anterioridad', 400);
    }

    if (!aula.expedienteEntregado) {
      throw errorHttp('El estudiante aun no ha entregado formalmente el expediente para revision', 400);
    }

    if (!esConvalidacion) {
      const resumen = await actividadService.calcularHorasAula(aulaId);
      if (resumen.horasAprobadas < aula.horasRequeridas) {
        throw errorHttp(
          `El estudiante aun no cumple con las horas reglamentarias (${resumen.horasAprobadas}/${aula.horasRequeridas} horas aprobadas)`,
          400
        );
      }
    }

    const dictamen = validarDictamenEstricto(datos.dictamen);
    const observaciones = validarLongitudTexto(datos.observaciones ?? datos.observacionesFinales ?? '', {
      campo: 'observaciones',
      min: 1,
      max: 1000,
      permitirVacio: true
    });

    let formulario = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
    if (!formulario) {
      throw errorHttp('No se encontro el formulario pendiente del aula', 404);
    }

    if (formulario.estado === 'aprobado_docente' || formulario.estado === 'aprobado') {
      throw errorHttp(
        'Este expediente ya fue aprobado por el docente tutor y está bloqueado en espera del veredicto final del administrador.',
        400
      );
    }

    if (dictamen === 'No Aprobado') {
      if (!observaciones) {
        throw errorHttp('Debe ingresar las observaciones al devolver o rechazar la practica', 400);
      }

      aula.expedienteEntregado = false;
      await aula.save();

      formulario.estado = 'observado';
      if (!formulario.seguimientoTutor) {
        formulario.seguimientoTutor = {};
      }
      formulario.seguimientoTutor.observacionesMejora = observaciones;
      if (Array.isArray(datos.seccionesObservadas)) {
        formulario.seccionesObservadas = datos.seccionesObservadas.map((s) => String(s).trim()).filter(Boolean);
      }
      await formulario.save();

      const notificacionEnviada = await notificarDevolucionExpediente({
        aula,
        formulario,
        esConvalidacion,
        rolRevisor: 'Docente Tutor',
        observaciones,
        seccionesObservadas: formulario.seccionesObservadas || [],
        aDocenteConCopiaEstudiante: false
      });

      return {
        success: true,
        message: 'Expediente devuelto al estudiante con observaciones del docente tutor.',
        dictamen,
        observaciones,
        seccionesObservadas: formulario.seccionesObservadas || [],
        formularioEstado: formulario.estado,
        aulaEstado: aula.estado,
        notificacionEnviada
      };
    }

    if (!formulario.seguimientoTutor?.completadoPorTutor) {
      const seccionMsg = esConvalidacion ? 'la Seccion 9' : 'la Seccion 6';
      throw errorHttp(
        `Debe completar primero ${seccionMsg} (evaluar-formulario) antes de aprobar el expediente`,
        400
      );
    }

    if (!formulario.validadoPorDocente) {
      throw errorHttp(
        'Debe ejecutar al menos una vez la validacion del formulario (validar-formulario) antes de enviar el expediente al administrador',
        400
      );
    }

    // Aprobado por el docente: permanece en formularios_pendientes hasta el veredicto final del administrador
    const fechaEmisionTutor = formulario.seguimientoTutor.fechaRevisionTutor || obtenerFechaCalendarioHoyEcuador();
    formulario.estado = 'aprobado_docente';
    formulario.seguimientoTutor.fechaRevisionTutor = fechaEmisionTutor;
    if (!formulario.seguimientoTutor.fechaRecepcionTutor && aula.fechaEntregaExpediente) {
      formulario.seguimientoTutor.fechaRecepcionTutor = aula.fechaEntregaExpediente;
    }
    if (!formulario.resolucionComision) {
      formulario.resolucionComision = {};
    }
    if (formulario.resolucionComision.avalaAprobacion === false) {
      formulario.resolucionComision.avalaAprobacion = true;
      if (!/^se\s+aprueban\b/i.test(String(formulario.resolucionComision.observacionesComision || '').trim())) {
        formulario.resolucionComision.observacionesComision = '';
      }
    }
    if (!formulario.resolucionComision.fechaRecepcionComision) {
      formulario.resolucionComision.fechaRecepcionComision = fechaEmisionTutor;
    }
    if (!esConvalidacion) {
      if (!formulario.resolucionComision.fechaRecepcionDecano) {
        formulario.resolucionComision.fechaRecepcionDecano = fechaEmisionTutor;
      }
      if (!formulario.resolucionComision.fechaRevisionEntidad && aula.fechaEntregaExpediente) {
        formulario.resolucionComision.fechaRevisionEntidad = aula.fechaEntregaExpediente;
      }
    }
    if (observaciones) {
      formulario.seguimientoTutor.observacionesMejora = observaciones;
    }
    await formulario.save();

    return {
      success: true,
      message: 'Formulario aprobado por el docente tutor y remitido para aprobación final del administrador.',
      dictamen: 'Aprobado',
      observaciones: observaciones || formulario.seguimientoTutor?.observacionesMejora || '',
      formularioEstado: formulario.estado,
      aulaEstado: aula.estado
    };
  },

  // Evaluacion de seguimiento del tutor academico (Punto 6 del F_AA_119 / Punto 9 del FCP_001A)
  async evaluarSeguimientoDocente(aulaId, docenteId, datos = {}) {
    const { aula, esConvalidacion } = await buscarAulaDocente(aulaId, docenteId, { populate: true });
    if (!aula) throw errorHttp('Aula virtual no encontrada o no asignada a este docente tutor', 404);

    let formulario = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
    if (!formulario) throw errorHttp('No se encontro el formulario pendiente del aula', 404);

    if (aula.estado === ESTADOS_AULA.CERRADA || formulario.estado === 'aprobado_docente' || formulario.estado === 'aprobado') {
      throw errorHttp(
        'Este expediente ya fue aprobado por el docente tutor y está bloqueado hasta el veredicto final del administrador.',
        400
      );
    }

    // Si el tutor encuentra errores y devuelve al estudiante
    if (datos.estado === 'observado' || datos.devolverAEstudiante === true) {
      const obsDev = validarLongitudTexto(datos.observaciones || '', {
        campo: 'observaciones',
        min: 1,
        max: 1000,
        permitirVacio: true
      });
      formulario.estado = 'observado';
      formulario.seguimientoTutor.observacionesMejora = obsDev || 'Se requieren correcciones en el informe';
      if (Array.isArray(datos.seccionesObservadas)) {
        formulario.seccionesObservadas = datos.seccionesObservadas.map((s) => String(s).trim()).filter(Boolean);
      }
      aula.expedienteEntregado = false;
      await aula.save();
      await formulario.save();

      const notificacionEnviada = await notificarDevolucionExpediente({
        aula,
        formulario,
        esConvalidacion,
        rolRevisor: 'Docente Tutor',
        observaciones: formulario.seguimientoTutor.observacionesMejora,
        seccionesObservadas: formulario.seccionesObservadas || [],
        aDocenteConCopiaEstudiante: false
      });

      return {
        success: true,
        message: 'Expediente devuelto al estudiante para correcciones con observaciones del tutor',
        formulario: formatearFormularioDto(formulario, aula, esConvalidacion),
        notificacionEnviada
      };
    }

    if (esConvalidacion || formulario.tipoAula === 'convalidacion') {
      const q1 = datos.contribuyoConocimientos !== undefined
        ? Boolean(datos.contribuyoConocimientos)
        : (datos.recomiendaEntidad !== undefined ? Boolean(datos.recomiendaEntidad) : true);
      const q2 = datos.contribuyoResultadosAprendizaje !== undefined
        ? Boolean(datos.contribuyoResultadosAprendizaje)
        : (datos.aportaPerfilEgreso !== undefined ? Boolean(datos.aportaPerfilEgreso) : true);
      const q3 = datos.validoActividades !== undefined
        ? Boolean(datos.validoActividades)
        : (datos.recomiendaAprobacion !== undefined ? Boolean(datos.recomiendaAprobacion) : true);

      const analisis = validarLongitudTexto(
        datos.analisisRecomendaciones ||
          datos.observacionesPlan ||
          datos.observacionesMejora ||
          'Las actividades y el certificado adjunto cumplen con los requisitos academicos de convalidacion.',
        { campo: 'analisisRecomendaciones', min: 5, max: 1000 }
      );

      const unidadAcademica = validarLongitudTexto(datos.unidadAcademica || 'ESFOT', {
        campo: 'unidadAcademica',
        min: 2,
        max: 80
      });

      const topeModalidad =
        aula.modalidad === MODALIDADES.LABORAL
          ? HORAS_REGLAMENTARIAS.LABORAL
          : HORAS_REGLAMENTARIAS.COMUNITARIO;
      const horasSolicitadas = Number(formulario.totalHoras || aula.horasRequeridas || 0);
      const horasCertificado = Number(
        formulario.horasCertificado || aula.certificadoPdf?.horasDetectadas || 0
      );
      const limitesCandidatos = [topeModalidad];
      if (horasSolicitadas > 0) limitesCandidatos.push(horasSolicitadas);
      if (horasCertificado > 0) limitesCandidatos.push(horasCertificado);
      const horasPorDefecto = Math.min(...limitesCandidatos);

      const horasValidadas = datos.horasValidadasSugeridas !== undefined
        ? extraerNumeroHorasTexto(datos.horasValidadasSugeridas)
        : horasPorDefecto;

      if (!Number.isFinite(horasValidadas) || horasValidadas <= 0) {
        throw errorHttp('Las horas validadas sugeridas deben ser mayores a 0', 400);
      }

      if (horasValidadas > topeModalidad) {
        throw errorHttp(
          `Las horas validadas sugeridas (${horasValidadas}h) no pueden superar el maximo reglamentario de ${topeModalidad} horas para modalidad ${aula.modalidad}`,
          400
        );
      }

      if (horasSolicitadas > 0 && horasValidadas > horasSolicitadas) {
        throw errorHttp(
          `Las horas validadas sugeridas (${horasValidadas}h) no pueden superar las ${horasSolicitadas} horas solicitadas en el formulario`,
          400
        );
      }

      if (horasCertificado > 0 && horasValidadas > horasCertificado) {
        throw errorHttp(
          `Las horas validadas sugeridas (${horasValidadas}h) no pueden superar las ${horasCertificado} horas del certificado adjunto`,
          400
        );
      }

      const horasValidadasSugeridasTexto = construirTextoSeccion7HorasEstandar(
        horasValidadas,
        aula.modalidad
      );

      const fechaRecepcionTutor = datos.fechaRecepcionTutor
        ? parsearFechaDDMMAAAA(datos.fechaRecepcionTutor, 'fechaRecepcionTutor').date
        : (formulario.seguimientoTutor?.fechaRecepcionTutor || aula.fechaEntregaExpediente || obtenerFechaCalendarioHoyEcuador());

      const fechaRevisionTutor = datos.fechaRevisionTutor
        ? parsearFechaDDMMAAAA(datos.fechaRevisionTutor, 'fechaRevisionTutor').date
        : obtenerFechaCalendarioHoyEcuador();

      const nombreTutorDoc =
        aula.docenteTutor && typeof aula.docenteTutor === 'object'
          ? [aula.docenteTutor.nombres, aula.docenteTutor.apellidos].filter(Boolean).join(' ')
          : '';
      const nombreTutor = datos.nombreTutor
        ? String(datos.nombreTutor).trim()
        : (formulario.seguimientoTutor?.nombreTutor || nombreTutorDoc || undefined);

      formulario.seguimientoTutor = {
        conformidadPlan: true,
        observacionesPlan: analisis,
        novedades: 'Evaluacion de convalidacion FCP-001A (Seccion 9) completada por el docente tutor.',
        actividadesSeguimiento: [],
        evaluacionCualitativaTutor: {
          recomiendaEntidad: q1,
          aportaPerfilEgreso: q2,
          recomiendaAprobacion: q3
        },
        nombreTutor,
        unidadAcademica,
        observacionesMejora: datos.observacionesMejora
          ? validarLongitudTexto(datos.observacionesMejora, { campo: 'observacionesMejora', min: 1, max: 1000 })
          : analisis,
        horasValidadasSugeridas: horasValidadas,
        horasValidadasSugeridasTexto,
        completadoPorTutor: true,
        fechaRecepcionTutor,
        fechaRevisionTutor
      };

      formulario.estado = 'pendiente_comision';
      await formulario.save();

      return {
        success: true,
        message: 'Seccion 9 y 11 del FCP-001A completadas por el docente tutor.',
        formulario: formatearFormularioDto(formulario, aula, true)
      };
    }

    const hoyEcuador = obtenerFechaCalendarioHoyEcuador();
    const actividadesRaw = Array.isArray(datos.actividadesSeguimiento) && datos.actividadesSeguimiento.length > 0
      ? datos.actividadesSeguimiento
      : [
          {
            actividad: 'Contacto inicial con el estudiante para obtener información de las prácticas',
            fecha: aula.fechaInicio || hoyEcuador,
            resultados: 'El estudiante proporciona detalles sobre las actividades que está llevando a cabo en la empresa mediante reunión virtual'
          },
          {
            actividad: 'Llamada telefónica al tutor de prácticas, Supervisor de las Prácticas',
            fecha: hoyEcuador,
            resultados: 'Se conoce el desempeño del estudiante en sus responsabilidades asignadas'
          },
          {
            actividad: 'Revisión de la Documentación',
            fecha: hoyEcuador,
            resultados: 'Se revisa el formulario F_AA_119'
          }
        ];

    const actividadesSeguimiento = actividadesRaw.map((item, idx) => ({
      actividad: String(item.actividad || '').trim(),
      fecha: item.fecha
        ? parsearFechaFlexibleEstricto(item.fecha, `actividadesSeguimiento[${idx}].fecha`).date
        : hoyEcuador,
      resultados: String(item.resultados || '').trim()
    }));

    const fechaRevisionTutor = datos.fechaRevisionTutor
      ? parsearFechaFlexibleEstricto(datos.fechaRevisionTutor, 'fechaRevisionTutor').date
      : (formulario.seguimientoTutor?.fechaRevisionTutor || hoyEcuador);

    const tutorObj = aula.docenteTutor && typeof aula.docenteTutor === 'object' ? aula.docenteTutor : {};
    const nombreTutorDoc = [tutorObj.nombres, tutorObj.apellidos].filter(Boolean).join(' ').trim();
    const obsEvalSrc = datos.observacionesEvaluacionTutor || {};

    formulario.seguimientoTutor = {
      conformidadPlan: datos.conformidadPlan !== undefined ? Boolean(datos.conformidadPlan) : true,
      observacionesPlan: validarLongitudTexto(
        datos.observacionesPlan || 'Las actividades realizadas se cumplen segun lo planificado.',
        { campo: 'observacionesPlan', min: 1, max: 1000 }
      ),
      novedades: validarLongitudTexto(
        datos.novedades || 'Las practicas preprofesionales se llevaron a cabo con normalidad.',
        { campo: 'novedades', min: 1, max: 1000 }
      ),
      actividadesSeguimiento,
      evaluacionCualitativaTutor: {
        recomiendaEntidad: datos.recomiendaEntidad !== undefined ? Boolean(datos.recomiendaEntidad) : true,
        aportaPerfilEgreso: datos.aportaPerfilEgreso !== undefined ? Boolean(datos.aportaPerfilEgreso) : true,
        recomiendaAprobacion: datos.recomiendaAprobacion !== undefined ? Boolean(datos.recomiendaAprobacion) : true
      },
      observacionesEvaluacionTutor: {
        recomiendaEntidad: String(obsEvalSrc.recomiendaEntidad || '').trim(),
        aportaPerfilEgreso: String(obsEvalSrc.aportaPerfilEgreso || '').trim(),
        recomiendaAprobacion: String(obsEvalSrc.recomiendaAprobacion || '').trim()
      },
      nombreTutor: datos.nombreTutor ? String(datos.nombreTutor).trim() : (formulario.seguimientoTutor?.nombreTutor || nombreTutorDoc),
      cedulaTutor: datos.cedulaTutor ? String(datos.cedulaTutor).trim() : (formulario.seguimientoTutor?.cedulaTutor || tutorObj.cedula || ''),
      unidadAcademica: validarLongitudTexto(datos.unidadAcademica || 'ESFOT', {
        campo: 'unidadAcademica',
        min: 2,
        max: 80
      }),
      observacionesMejora: validarLongitudTexto(
        datos.observacionesMejora || 'Desempeño y aplicación de conocimientos satisfactorios.',
        { campo: 'observacionesMejora', min: 1, max: 1000 }
      ),
      horasValidadasSugeridas: formulario.totalHoras || aula.horasRequeridas,
      completadoPorTutor: true,
      fechaRevisionTutor
    };

    formulario.estado = 'pendiente_comision';
    await formulario.save();

    return {
      success: true,
      message: 'Seguimiento y evaluacion docente registrados. Formulario remitido a la Comision de Practicas (CPP).',
      formulario: formatearFormularioDto(formulario, aula, false)
    };
  },

  // Consulta los expedientes remitidos para dictamen del Administrador
  async listarExpedientesPendientesComision() {
    const formularios = await FormularioPendiente.find({
      estado: { $in: ['aprobado_docente', 'pendiente_comision'] }
    })
      .populate('estudiante', 'nombres apellidos cedula correo')
      .sort({ updatedAt: -1 });

    const aulaIds = formularios.map((f) => f.aulaVirtual).filter(Boolean);
    const [aulasLab, aulasConv] = await Promise.all([
      AulaVirtual.find({ _id: { $in: aulaIds } }),
      AulaConvalidacion.find({ _id: { $in: aulaIds } })
    ]);

    const mapaAulas = new Map();
    for (const a of aulasLab) mapaAulas.set(a._id.toString(), { aula: a, esConv: false });
    for (const a of aulasConv) mapaAulas.set(a._id.toString(), { aula: a, esConv: true });

    return {
      success: true,
      total: formularios.length,
      expedientes: formularios.map((f) => {
        const info = f.aulaVirtual ? mapaAulas.get(f.aulaVirtual.toString()) : null;
        return formatearDatosGeneralesFormulario(f, info?.aula || null, info?.esConv ?? (f.tipoAula === 'convalidacion'));
      })
    };
  },

  // Permite al administrador editar libremente cualquier campo del formulario (incluso con aula cerrada)
  async actualizarFormularioAdmin(aulaId, datos = {}) {
    const { aula, esConvalidacion } = await buscarAulaPorId(aulaId, {
      populateEstudiante: true,
      populateDocente: true
    });
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    let formulario =
      (await FormularioPendiente.findOne({ aulaVirtual: aulaId })) ||
      (await FormularioAprobacion.findOne({ aulaVirtual: aulaId }));
    if (!formulario) {
      throw errorHttp('No se encontro formulario asociado a esta aula', 404);
    }

    await actualizarFechasAulaSiCorresponde(aula, aulaId, esConvalidacion, datos, formulario);
    aplicarCamposPorTipoAula(formulario, esConvalidacion, datos, aula);
    await formulario.save();

    return formatearDatosGeneralesFormulario(formulario, aula, esConvalidacion);
  },

  // Llena o actualiza los campos verdes (Seccion 10 y 11) del formulario por parte del administrador (sin bloqueo)
  async guardarComisionFormularioAdmin(aulaId, adminId, datos = {}, esActualizacion = false) {
    const { aula, esConvalidacion } = await buscarAulaPorId(aulaId, {
      populateEstudiante: true,
      populateDocente: true
    });
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    let formulario =
      (await FormularioPendiente.findOne({ aulaVirtual: aulaId })) ||
      (await FormularioAprobacion.findOne({ aulaVirtual: aulaId }));
    if (!formulario) {
      throw errorHttp('No se encontro formulario asociado a esta aula', 404);
    }

    const resActual = typeof formulario.resolucionComision?.toObject === 'function'
      ? formulario.resolucionComision.toObject()
      : (formulario.resolucionComision || {});

    const nuevaRes = { ...resActual, completadoPorAdmin: true, revisadoPorAdmin: adminId };
    if (datos.avalaAprobacion !== undefined) {
      nuevaRes.avalaAprobacion = Boolean(datos.avalaAprobacion);
    } else if (!esActualizacion && !nuevaRes.avalaAprobacion) {
      nuevaRes.avalaAprobacion = true;
    }

    if (datos.horasAprobadas !== undefined) {
      const numHoras = extraerNumeroHorasTexto(datos.horasAprobadas);
      if (!Number.isFinite(numHoras) || numHoras <= 0) {
        throw errorHttp('Las horas aprobadas deben ser un valor numerico mayor a cero', 400);
      }
      if (aula.modalidad === MODALIDADES.LABORAL) {
        nuevaRes.horasAprobadasLaborales = numHoras;
      } else {
        nuevaRes.horasAprobadasComunitarias = numHoras;
      }
      formulario.totalHoras = numHoras;
    } else if (!esActualizacion) {
      const horasBase =
        formulario.seguimientoTutor?.horasValidadasSugeridas ||
        formulario.totalHoras ||
        aula.horasRequeridas ||
        0;
      if (aula.modalidad === MODALIDADES.LABORAL && !nuevaRes.horasAprobadasLaborales) {
        nuevaRes.horasAprobadasLaborales = horasBase;
      } else if (aula.modalidad === MODALIDADES.COMUNITARIO && !nuevaRes.horasAprobadasComunitarias) {
        nuevaRes.horasAprobadasComunitarias = horasBase;
      }
    }

    const horasComisionActual =
      aula.modalidad === MODALIDADES.LABORAL
        ? nuevaRes.horasAprobadasLaborales
        : nuevaRes.horasAprobadasComunitarias;
    const horasParaObs =
      horasComisionActual ||
      formulario.seguimientoTutor?.horasValidadasSugeridas ||
      formulario.totalHoras ||
      aula.horasRequeridas;

    if (datos.observacionesComision !== undefined || datos.observaciones !== undefined) {
      const obsRaw = String(datos.observacionesComision ?? datos.observaciones ?? '').trim();
      nuevaRes.observacionesComision = construirObservacionComisionEstandar(
        horasParaObs,
        aula.modalidad,
        obsRaw,
        { esPracticaLaboralFaa119: !esConvalidacion }
      );
    } else if (!nuevaRes.observacionesComision) {
      nuevaRes.observacionesComision = construirObservacionComisionEstandar(
        horasParaObs,
        aula.modalidad,
        '',
        { esPracticaLaboralFaa119: !esConvalidacion }
      );
    }

    if (datos.fechaRevisionEntidad !== undefined) {
      nuevaRes.fechaRevisionEntidad = parsearFechaDDMMAAAA(
        datos.fechaRevisionEntidad,
        'fechaRevisionEntidad'
      ).date;
    } else if (!esConvalidacion && !nuevaRes.fechaRevisionEntidad && aula.fechaEntregaExpediente) {
      nuevaRes.fechaRevisionEntidad = aula.fechaEntregaExpediente;
    }

    const hoyEcuadorCom = obtenerFechaCalendarioHoyEcuador();
    const fechaRevComRaw = datos.fechaRevisionComision ?? datos.fechaRecepcionComision;
    if (fechaRevComRaw !== undefined) {
      nuevaRes.fechaRecepcionComision = parsearFechaDDMMAAAA(
        fechaRevComRaw,
        'fechaRevisionComision'
      ).date;
    } else if (!esActualizacion && !nuevaRes.fechaRecepcionComision) {
      nuevaRes.fechaRecepcionComision = formulario.seguimientoTutor?.fechaRevisionTutor || hoyEcuadorCom;
    }

    const fechaAprobRaw = datos.fechaAprobacionComision ?? datos.fechaResolucion;
    if (fechaAprobRaw !== undefined) {
      nuevaRes.fechaResolucion = parsearFechaDDMMAAAA(fechaAprobRaw, 'fechaAprobacionComision').date;
    } else if (!esActualizacion && !nuevaRes.fechaResolucion) {
      nuevaRes.fechaResolucion = hoyEcuadorCom;
    }

    if (datos.nombrePresidenteComision !== undefined) {
      nuevaRes.nombrePresidenteComision = String(datos.nombrePresidenteComision).trim();
    } else if (!esActualizacion && !nuevaRes.nombrePresidenteComision && adminId && esObjectIdValido(String(adminId))) {
      const adminUser = await Usuario.findById(adminId);
      if (adminUser) {
        nuevaRes.nombrePresidenteComision = [adminUser.nombres, adminUser.apellidos].filter(Boolean).join(' ');
      }
    }

    if (datos.cedulaPresidenteComision !== undefined) {
      nuevaRes.cedulaPresidenteComision = String(datos.cedulaPresidenteComision).trim();
    }

    const fechaEntDecRaw = datos.fechaEntregaDecano ?? datos.fechaRecepcionDecano;
    if (fechaEntDecRaw !== undefined) {
      nuevaRes.fechaRecepcionDecano = parsearFechaDDMMAAAA(
        fechaEntDecRaw,
        'fechaEntregaDecano'
      ).date;
    } else if (!esActualizacion && !nuevaRes.fechaRecepcionDecano) {
      nuevaRes.fechaRecepcionDecano = formulario.seguimientoTutor?.fechaRevisionTutor || nuevaRes.fechaRecepcionComision || hoyEcuadorCom;
    }

    const fechaAprobDecRaw = datos.fechaAprobacionDecano ?? datos.fechaAutorizacionDecano;
    if (fechaAprobDecRaw !== undefined) {
      nuevaRes.fechaAutorizacionDecano = parsearFechaDDMMAAAA(
        fechaAprobDecRaw,
        'fechaAprobacionDecano'
      ).date;
    } else if (!esActualizacion && !nuevaRes.fechaAutorizacionDecano) {
      nuevaRes.fechaAutorizacionDecano = hoyEcuadorCom;
    }

    if (datos.fechaRegistroSaew !== undefined) {
      const saewRaw = String(datos.fechaRegistroSaew || '').trim();
      nuevaRes.fechaRegistroSaew = saewRaw
        ? parsearFechaDDMMAAAA(saewRaw, 'fechaRegistroSaew').date
        : null;
    }

    if (datos.nombreDecano !== undefined) {
      nuevaRes.nombreDecano = String(datos.nombreDecano).trim();
    }

    formulario.resolucionComision = nuevaRes;
    await formulario.save();

    const seccionesEtiqueta = esConvalidacion ? 'Secciones 10 y 11' : 'Secciones 7 y 8';
    return {
      success: true,
      message: esActualizacion
        ? `Datos de la Comision y Decanato (${seccionesEtiqueta}) actualizados correctamente.`
        : `Datos de la Comision y Decanato (${seccionesEtiqueta}) registrados correctamente.`,
      formulario: formatearDatosGeneralesFormulario(formulario, aula, esConvalidacion)
    };
  },

  // Veredicto final del Administrador: aprobar (mueve a formularios_aprobados y cierra aula) o rechazar (devuelve al docente)
  async dictamenFinalComision(aulaId, adminId, datos = {}) {
    const { aula, esConvalidacion } = await buscarAulaPorId(aulaId, {
      populateEstudiante: true,
      populateDocente: true
    });
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    if (aula.estado === ESTADOS_AULA.CERRADA) {
      throw errorHttp('Esta aula virtual ya fue cerrada formalmente con anterioridad', 400);
    }

    let formulario = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
    if (!formulario) throw errorHttp('No se encontro el formulario pendiente del aula', 404);

    const dictamen = validarDictamenEstricto(datos.dictamen);
    const aprobado = dictamen === 'Aprobado';
    const observaciones = validarLongitudTexto(datos.observaciones ?? '', {
      campo: 'observaciones',
      min: 1,
      max: 1000,
      permitirVacio: true
    });

    if (!aprobado) {
      if (!observaciones) {
        throw errorHttp('Debe ingresar las observaciones al devolver el expediente al docente tutor', 400);
      }

      aula.expedienteEntregado = false;
      await aula.save();

      formulario.estado = 'devuelto_a_tutor';
      const resPrev = typeof formulario.resolucionComision?.toObject === 'function'
        ? formulario.resolucionComision.toObject()
        : (formulario.resolucionComision || {});
      formulario.resolucionComision = {
        ...resPrev,
        avalaAprobacion: false,
        pdfEnviado: false,
        observacionesComision: observaciones,
        fechaResolucion: obtenerFechaCalendarioHoyEcuador(),
        revisadoPorAdmin: adminId
      };
      if (Array.isArray(datos.seccionesObservadas)) {
        formulario.seccionesObservadas = datos.seccionesObservadas.map((s) => String(s).trim()).filter(Boolean);
      }
      await formulario.save();

      const notificacionEnviada = await notificarDevolucionExpediente({
        aula,
        formulario,
        esConvalidacion,
        rolRevisor: 'Administrador / Comisión PPP',
        observaciones,
        seccionesObservadas: formulario.seccionesObservadas || [],
        aDocenteConCopiaEstudiante: true
      });

      return {
        success: true,
        message: 'Expediente devuelto al docente tutor y habilitado para correcciones del estudiante.',
        dictamen: 'No Aprobado',
        observaciones,
        seccionesObservadas: formulario.seccionesObservadas || [],
        formularioEstado: formulario.estado,
        notificacionEnviada
      };
    }

    const resActual = typeof formulario.resolucionComision?.toObject === 'function'
      ? formulario.resolucionComision.toObject()
      : (formulario.resolucionComision || {});

    if (!resActual.pdfEnviado) {
      throw errorHttp(
        'Debe enviar primero el formulario aprobado en PDF por correo (enviar-formulario-pdf) antes de emitir el veredicto final',
        400
      );
    }

    let horasFinales;
    if (esConvalidacion) {
      const horasPrevCom = aula.modalidad === MODALIDADES.LABORAL
        ? resActual.horasAprobadasLaborales
        : resActual.horasAprobadasComunitarias;
      horasFinales = datos.horasAprobadas !== undefined
        ? validarNumeroEnRango(datos.horasAprobadas, {
            campo: 'horasAprobadas',
            min: 1,
            max: Math.max(aula.horasRequeridas || 0, formulario.totalHoras || 0, aula.modalidad === MODALIDADES.LABORAL ? 240 : 96)
          })
        : (horasPrevCom || formulario.seguimientoTutor?.horasValidadasSugeridas || formulario.totalHoras || aula.horasRequeridas);
    } else {
      const resumen = await actividadService.calcularHorasAula(aulaId);
      horasFinales = resumen.horasAprobadas || formulario.totalHoras;
    }

    let nombrePresidente = resActual.nombrePresidenteComision || '';
    if (!nombrePresidente && adminId && esObjectIdValido(String(adminId))) {
      const adminUser = await Usuario.findById(adminId);
      if (adminUser) {
        nombrePresidente = [adminUser.nombres, adminUser.apellidos].filter(Boolean).join(' ');
      }
    }

    const ahora = obtenerFechaCalendarioHoyEcuador();
    const fechaEmisionTutor = formulario.seguimientoTutor?.fechaRevisionTutor || ahora;
    const fechaAprobacionFinal = resActual.fechaAutorizacionDecano || ahora;

    formulario.estado = 'aprobado';
    formulario.totalHoras = horasFinales;
    formulario.resolucionComision = {
      ...resActual,
      avalaAprobacion: true,
      completadoPorAdmin: true,
      horasAprobadasLaborales: aula.modalidad === MODALIDADES.LABORAL ? horasFinales : null,
      horasAprobadasComunitarias: aula.modalidad === MODALIDADES.COMUNITARIO ? horasFinales : null,
      observacionesComision: construirObservacionComisionEstandar(
        horasFinales,
        aula.modalidad,
        observaciones || resActual.observacionesComision || '',
        { esPracticaLaboralFaa119: !esConvalidacion }
      ),
      fechaRevisionEntidad: !esConvalidacion
        ? (resActual.fechaRevisionEntidad || aula.fechaEntregaExpediente || fechaEmisionTutor)
        : resActual.fechaRevisionEntidad,
      fechaRecepcionComision: resActual.fechaRecepcionComision || fechaEmisionTutor,
      fechaResolucion: resActual.fechaResolucion || fechaAprobacionFinal,
      fechaRecepcionDecano: resActual.fechaRecepcionDecano || fechaEmisionTutor,
      fechaAutorizacionDecano: fechaAprobacionFinal,
      fechaRegistroSaew: resActual.fechaRegistroSaew || null,
      nombrePresidenteComision:
        resActual.nombrePresidenteComision ||
        nombrePresidente ||
        'Ing. Eduardo Mauricio Vásquez Falcones, MSc.',
      cedulaPresidenteComision: resActual.cedulaPresidenteComision || '0603299058',
      nombreDecano: resActual.nombreDecano || 'Dra. Ing. Eliana Jiménez Álvaro',
      revisadoPorAdmin: adminId
    };

    const datosFormulario = typeof formulario.toObject === 'function' ? formulario.toObject() : { ...formulario };
    delete datosFormulario._id;
    delete datosFormulario.__v;

    const formularioAprobado = await FormularioAprobacion.findOneAndUpdate(
      { aulaVirtual: aulaId },
      { $set: datosFormulario },
      { upsert: true, new: true }
    );

    await FormularioPendiente.deleteOne({ _id: formulario._id });

    aula.estado = ESTADOS_AULA.CERRADA;
    await aula.save();

    const tipoFormulario = esConvalidacion
      ? 'FCP-001A (Convalidación)'
      : aula.modalidad === MODALIDADES.COMUNITARIO
        ? 'FCP-001A (Servicio Comunitario)'
        : 'F-AA-119 (Prácticas Laborales)';

    const nombreEstudiante =
      [aula.estudiante?.nombres, aula.estudiante?.apellidos].filter(Boolean).join(' ') || 'Estudiante';
    const nombreDocente =
      [aula.docenteTutor?.nombres, aula.docenteTutor?.apellidos].filter(Boolean).join(' ') || 'Docente Tutor';

    const destinatarios = [];
    if (aula.estudiante?.correo) {
      destinatarios.push({
        correo: aula.estudiante.correo.trim(),
        nombre: nombreEstudiante
      });
    }
    if (
      aula.docenteTutor?.correo &&
      aula.docenteTutor.correo.trim().toLowerCase() !== aula.estudiante?.correo?.trim().toLowerCase()
    ) {
      destinatarios.push({
        correo: aula.docenteTutor.correo.trim(),
        nombre: nombreDocente
      });
    }

    const notificacionesEnviadas = [];
    for (const dest of destinatarios) {
      const envio = await emailAdapter.enviarCorreoAprobacionFinal({
        destinatario: dest.correo,
        nombreDestinatario: dest.nombre,
        nombreEstudiante,
        nombreDocente,
        tipoFormulario,
        modalidad: aula.modalidad,
        periodo: aula.periodo,
        horasAprobadas: horasFinales,
        carrera: aula.carrera,
        nombreAula: aula.nombre,
        observaciones: formulario.resolucionComision.observacionesComision,
        fechaResolucion: formulario.resolucionComision.fechaResolucion
      });
      notificacionesEnviadas.push({ correo: dest.correo, messageId: envio?.messageId || null });
    }

    return {
      success: true,
      message: 'Practica aprobada definitivamente por el administrador y movida a formularios_aprobados.',
      formulario: formatearDatosGeneralesFormulario(formularioAprobado, aula, esConvalidacion),
      aulaEstado: aula.estado,
      notificacionesEnviadas
    };
  },

  // Convierte el formulario Excel relleno (F_AA_119 o FCP-001A) a PDF y lo envia por correo a estudiante (Para) y docente (CC)
  async enviarFormularioPdfAprobado(aulaId, adminId) {
    const { aula, esConvalidacion } = await buscarAulaPorId(aulaId, {
      populateEstudiante: true,
      populateDocente: true
    });
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    const formulario =
      (await FormularioPendiente.findOne({ aulaVirtual: aulaId })) ||
      (await FormularioAprobacion.findOne({ aulaVirtual: aulaId }));
    if (!formulario) {
      throw errorHttp('No se encontro formulario asociado a esta aula', 404);
    }

    const correoEstudiante = aula.estudiante?.correo ? String(aula.estudiante.correo).trim() : '';
    const correoDocente = aula.docenteTutor?.correo ? String(aula.docenteTutor.correo).trim() : '';
    const destinatario = correoEstudiante || correoDocente;
    const cc =
      correoEstudiante && correoDocente && correoDocente.toLowerCase() !== correoEstudiante.toLowerCase()
        ? correoDocente
        : null;

    if (!destinatario) {
      throw errorHttp('Ni el estudiante ni el docente tutor tienen un correo electrónico registrado', 400);
    }

    const esConvFinal = esConvalidacion || formulario.tipoAula === 'convalidacion';
    const resActual = typeof formulario.resolucionComision?.toObject === 'function'
      ? formulario.resolucionComision.toObject()
      : (formulario.resolucionComision || {});

    const hoyEcuadorPdf = obtenerFechaCalendarioHoyEcuador();
    const fechaEmisionTutorPdf = formulario.seguimientoTutor?.fechaRevisionTutor || hoyEcuadorPdf;
    const fechaAprobacionPdf = resActual.fechaAutorizacionDecano || hoyEcuadorPdf;
    const horasPdf =
      (aula.modalidad === MODALIDADES.LABORAL
        ? resActual.horasAprobadasLaborales
        : resActual.horasAprobadasComunitarias) ||
      formulario.seguimientoTutor?.horasValidadasSugeridas ||
      formulario.totalHoras ||
      aula.horasRequeridas ||
      0;
    const veniaRechazado = resActual.avalaAprobacion === false;
    const obsPreviaPdf = veniaRechazado ? '' : String(resActual.observacionesComision || '').trim();
    const obsComisionPdf =
      obsPreviaPdf || !horasPdf
        ? (obsPreviaPdf
            ? construirObservacionComisionEstandar(horasPdf, aula.modalidad, obsPreviaPdf, {
                esPracticaLaboralFaa119: !esConvFinal
              })
            : '')
        : construirObservacionComisionEstandar(horasPdf, aula.modalidad, '', {
            esPracticaLaboralFaa119: !esConvFinal
          });

    formulario.resolucionComision = {
      ...resActual,
      avalaAprobacion: true,
      completadoPorAdmin: true,
      horasAprobadasLaborales:
        aula.modalidad === MODALIDADES.LABORAL
          ? (resActual.horasAprobadasLaborales || horasPdf || null)
          : resActual.horasAprobadasLaborales,
      horasAprobadasComunitarias:
        aula.modalidad === MODALIDADES.COMUNITARIO
          ? (resActual.horasAprobadasComunitarias || horasPdf || null)
          : resActual.horasAprobadasComunitarias,
      observacionesComision: obsComisionPdf,
      fechaRevisionEntidad: !esConvFinal
        ? (resActual.fechaRevisionEntidad || aula.fechaEntregaExpediente || fechaEmisionTutorPdf)
        : resActual.fechaRevisionEntidad,
      fechaRecepcionComision: resActual.fechaRecepcionComision || fechaEmisionTutorPdf,
      fechaResolucion: resActual.fechaResolucion || fechaAprobacionPdf,
      fechaRecepcionDecano: resActual.fechaRecepcionDecano || fechaEmisionTutorPdf,
      fechaAutorizacionDecano: fechaAprobacionPdf,
      fechaRegistroSaew: resActual.fechaRegistroSaew || null,
      nombrePresidenteComision:
        resActual.nombrePresidenteComision || 'Ing. Eduardo Mauricio Vásquez Falcones, MSc.',
      cedulaPresidenteComision: resActual.cedulaPresidenteComision || '0603299058',
      nombreDecano: resActual.nombreDecano || 'Dra. Ing. Eliana Jiménez Álvaro',
      revisadoPorAdmin: resActual.revisadoPorAdmin || adminId
    };

    const contextoValidacion = await obtenerContextoValidacionExcel(aula, esConvFinal);
    const excelGenerado = esConvFinal
      ? await excelService.generarExcelInformeConvalidacionFcp001a({
          aula,
          estudiante: aula.estudiante,
          docente: aula.docenteTutor,
          formularioPendiente: formulario,
          ...contextoValidacion
        })
      : await excelService.generarExcelInformeLaboral({
          aula,
          estudiante: aula.estudiante,
          docente: aula.docenteTutor,
          formularioPendiente: formulario,
          ...contextoValidacion
        });

    const pdfFilename = construirNombrePdfAprobado({
      esConvalidacion: esConvFinal,
      estudiante: aula.estudiante,
      datosEstudiante: formulario.datosEstudiante
    });

    const { pdfBuffer } = await pdfConverterService.convertirExcelBufferAPdf(
      excelGenerado.buffer,
      pdfFilename
    );

    const envio = await emailAdapter.enviarCorreoFormularioPdfAprobado({
      destinatario,
      cc,
      esConvalidacion: esConvFinal,
      modalidad: aula.modalidad,
      pdfBuffer,
      pdfFilename
    });

    formulario.resolucionComision = {
      ...formulario.resolucionComision,
      pdfEnviado: true,
      fechaEnvioPdf: new Date()
    };
    await formulario.save();

    return {
      success: true,
      message: 'Formulario convertido a PDF y enviado por correo al estudiante y docente tutor.',
      archivoPdf: pdfFilename,
      destinatario,
      cc,
      messageId: envio?.messageId || null
    };
  },

  // Genera y transmite el informe tecnico en Excel oficial para estudiante, docente o administrador
  async descargarInformeExcel(aulaId, usuarioId, rol = null) {
    const { aula, esConvalidacion } = await buscarAulaPorId(aulaId, { populateEstudiante: true, populateDocente: true });

    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    const esAdmin = rol === ROLES.ADMINISTRADOR;
    const esEstudiante = aula.estudiante?._id?.toString() === usuarioId.toString();
    const esDocente = aula.docenteTutor?._id?.toString() === usuarioId.toString();

    if (!esAdmin && !esEstudiante && !esDocente) {
      throw errorHttp('No tienes permiso para descargar el formulario de esta aula', 403);
    }

    const formPendiente =
      (await FormularioPendiente.findOne({ aulaVirtual: aulaId })) ||
      (await FormularioAprobacion.findOne({ aulaVirtual: aulaId }));
    if (!formPendiente) {
      throw errorHttp(
        'Primero debe generar el borrador del informe antes de poder descargarlo en Excel',
        400
      );
    }

    const esConvDescarga = esConvalidacion || formPendiente.tipoAula === 'convalidacion';
    const contextoValidacion = await obtenerContextoValidacionExcel(aula, esConvDescarga);

    if (esConvDescarga) {
      return await excelService.generarExcelInformeConvalidacionFcp001a({
        aula,
        estudiante: aula.estudiante,
        docente: aula.docenteTutor,
        formularioPendiente: formPendiente,
        ...contextoValidacion
      });
    }

    return await excelService.generarExcelInformeLaboral({
      aula,
      estudiante: aula.estudiante,
      docente: aula.docenteTutor,
      formularioPendiente: formPendiente,
      ...contextoValidacion
    });
  }
};
