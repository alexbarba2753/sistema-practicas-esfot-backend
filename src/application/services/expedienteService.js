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
import { documentParserService } from './documentParserService.js';
import { emailAdapter } from '../../infrastructure/adapters/emailAdapter.js';
import { errorHttp } from '../../domain/utils/errorHttp.js';
import { validarYCalcularHorarioSemanal } from '../../domain/utils/validarHorario.js';
import { esObjectIdValido } from '../../domain/utils/validadoresEntrada.js';
import {
  construirTextoSeccion7HorasEstandar,
  extraerNumeroHorasTexto,
  formatearFechaDDMMAAAA,
  parsearFechaDDMMAAAA,
  validarFormularioConvalidacionCompleto
} from '../../domain/utils/validarConvalidacionFcp001a.js';
import {
  validarCedulaOpcional,
  validarCelular,
  validarCorreo,
  validarLongitudTexto,
  validarNumeroEnRango,
  validarRuc,
  validarSoloLetras,
  validarTelefono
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
  'cedulaResponsable'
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

function validarEntidadReceptora(entidad, esConvalidacion) {
  const permitidos = esConvalidacion ? CAMPOS_ENTIDAD_CONVALIDACION : CAMPOS_ENTIDAD_LABORAL;
  const filtrado = {};

  for (const campo of permitidos) {
    if (entidad[campo] === undefined) continue;
    const val = entidad[campo];

    switch (campo) {
      case 'razonSocial':
        filtrado[campo] = validarLongitudTexto(val, { campo: 'entidadReceptora.razonSocial', min: 2, max: 150, permitirVacio: true });
        break;
      case 'ruc':
        filtrado[campo] = validarRuc(val, { campo: 'entidadReceptora.ruc', permitirVacio: true, permitirNA: esConvalidacion });
        break;
      case 'direccion':
        filtrado[campo] = validarLongitudTexto(val, { campo: 'entidadReceptora.direccion', min: 5, max: 200, permitirVacio: true });
        break;
      case 'correo':
        filtrado[campo] = validarCorreo(val, { campo: 'entidadReceptora.correo', max: 120, permitirVacio: true, permitirNA: esConvalidacion });
        break;
      case 'ciudad':
        filtrado[campo] = validarSoloLetras(val, { campo: 'entidadReceptora.ciudad', min: 2, max: 60, permitirCiudad: true, permitirVacio: true });
        break;
      case 'telefono':
        filtrado[campo] = validarTelefono(val, { campo: 'entidadReceptora.telefono', permitirVacio: true, permitirNA: esConvalidacion });
        break;
      case 'celular':
        filtrado[campo] = validarCelular(val, { campo: 'entidadReceptora.celular', permitirVacio: true, permitirNA: esConvalidacion });
        break;
      case 'tipoEntidad':
        filtrado[campo] = validarLongitudTexto(val, { campo: 'entidadReceptora.tipoEntidad', min: 2, max: 60, permitirVacio: true });
        break;
      case 'responsable':
        filtrado[campo] = validarSoloLetras(val, { campo: 'entidadReceptora.responsable', min: 3, max: 80, permitirPuntos: true, permitirVacio: true });
        break;
      case 'areaAsignada':
        filtrado[campo] = validarLongitudTexto(val, { campo: 'entidadReceptora.areaAsignada', min: 2, max: 100, permitirVacio: true });
        break;
      case 'cedulaResponsable':
        filtrado[campo] = validarCedulaOpcional(val, { campo: 'entidadReceptora.cedulaResponsable', permitirVacio: true });
        break;
      default:
        filtrado[campo] = validarLongitudTexto(val, { campo: `entidadReceptora.${campo}`, min: 1, max: 150, permitirVacio: true });
        break;
    }
  }

  return filtrado;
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
      formulario.entidadReceptora = { ...actual, ...filtrado };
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

  if (datos.entidadReceptora) {
    const actual = typeof formulario.entidadReceptora?.toObject === 'function'
      ? formulario.entidadReceptora.toObject()
      : (formulario.entidadReceptora || {});
    const filtrado = validarEntidadReceptora(datos.entidadReceptora, false);
    formulario.entidadReceptora = { ...actual, ...filtrado };
  }

  const creditos = datos.creditosAprobados ?? datos.datosPracticante?.creditosAprobados;
  if (creditos !== undefined) {
    formulario.creditosAprobados = validarNumeroEnRango(creditos, {
      campo: 'creditosAprobados',
      min: 0,
      max: 300,
      entero: true
    });
  }

  const totalH = datos.totalHoras ?? datos.horarioSemanal?.totalHoras;
  if (totalH !== undefined) {
    formulario.totalHoras = validarNumeroEnRango(totalH, {
      campo: 'totalHoras',
      min: 1,
      max: 1000
    });
  }

  if (datos.horarioSemanal?.observacionesFechas !== undefined) {
    const actualHorario = typeof formulario.horarioSemanal?.toObject === 'function'
      ? formulario.horarioSemanal.toObject()
      : (formulario.horarioSemanal || {});
    formulario.horarioSemanal = {
      ...actualHorario,
      observacionesFechas: validarLongitudTexto(datos.horarioSemanal.observacionesFechas, {
        campo: 'observacionesFechas',
        min: 1,
        max: 500,
        permitirVacio: true
      })
    };
  }

  if (datos.evaluacionCualitativa) {
    const permitidosEval = ['Excelente', 'Muy Buena', 'Satisfactoria', 'Deficiente'];
    const actualEval = typeof formulario.evaluacionCualitativa?.toObject === 'function'
      ? formulario.evaluacionCualitativa.toObject()
      : (formulario.evaluacionCualitativa || {});
    const nuevoEval = { ...actualEval };
    for (const k of ['asistenciaPuntualidad', 'desempeno', 'motivacion', 'conocimientosDestrezas']) {
      if (datos.evaluacionCualitativa[k] !== undefined) {
        if (!permitidosEval.includes(datos.evaluacionCualitativa[k])) {
          throw errorHttp(`Valor invalido para evaluacionCualitativa.${k}. Use: ${permitidosEval.join(', ')}`, 400);
        }
        nuevoEval[k] = datos.evaluacionCualitativa[k];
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
        iaFiltrado[campo] = validarLongitudTexto(datos.contenidoIa[campo], {
          campo: `contenidoIa.${campo}`,
          min: 1,
          max: 4000,
          permitirVacio: true
        });
      }
    }
    formulario.contenidoIa = { ...actualIa, ...iaFiltrado };
  }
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
  const er = typeof formulario.entidadReceptora?.toObject === 'function'
    ? formulario.entidadReceptora.toObject()
    : (formulario.entidadReceptora || {});
  const hs = typeof formulario.horarioSemanal?.toObject === 'function'
    ? formulario.horarioSemanal.toObject()
    : (formulario.horarioSemanal || {});
  const ci = typeof formulario.contenidoIa?.toObject === 'function'
    ? formulario.contenidoIa.toObject()
    : (formulario.contenidoIa || {});
  const est =
    formulario.estudiante && typeof formulario.estudiante === 'object' && formulario.estudiante.nombres
      ? formulario.estudiante
      : aula?.estudiante && typeof aula.estudiante === 'object'
      ? aula.estudiante
      : {};
  const emp = aula?.datosEmpresa || aula?.datosInstitucion || {};
  const esConvalidacion = esConvalidacionOpcional !== null
    ? esConvalidacionOpcional
    : formulario.tipoAula === 'convalidacion';

  const base = {
    _id: formulario._id,
    aulaVirtual: formulario.aulaVirtual?._id || formulario.aulaVirtual,
    modalidad: formulario.modalidad,
    tipoAula: esConvalidacion ? 'convalidacion' : 'laboral',
    estado: formulario.estado,
    entidadReceptora: {
      razonSocial: er.razonSocial || emp.razonSocial || '',
      ruc: er.ruc || emp.ruc || '',
      direccion: er.direccion || emp.direccion || '',
      correo: er.correo || emp.correo || '',
      ciudad: er.ciudad || emp.ciudad || 'Quito',
      telefono: er.telefono || emp.telefono || '',
      celular: er.celular || emp.celular || '',
      tipoEntidad: er.tipoEntidad || emp.tipoInstitucion || 'Privada',
      responsable: er.responsable || emp.responsable || '',
      areaAsignada: er.areaAsignada || emp.areaAsignada || '',
      cedulaResponsable: er.cedulaResponsable || emp.cedulaResponsable || '',
      ...(esConvalidacion
        ? {
            campoAmplio: er.campoAmplio || emp.campoAmplio || '',
            campoEspecifico: er.campoEspecifico || emp.campoEspecifico || '',
            codigoProyecto: er.codigoProyecto || emp.codigoProyecto || '',
            nombreProyecto: er.nombreProyecto || emp.nombreProyecto || ''
          }
        : {})
    },
    datosPracticante: {
      nombres: est.nombres || '',
      apellidos: est.apellidos || '',
      nombreCompleto: `${est.nombres || ''} ${est.apellidos || ''}`.trim(),
      cedula: est.cedula || '',
      creditosAprobados: formulario.creditosAprobados || 0
    },
    horarioSemanal: {
      fechaInicio: aula?.fechaInicio || null,
      fechaFin: aula?.fechaFin || null,
      configurado: Boolean(hs && Number(hs.horasSemanales) > 0),
      lunes: hs.lunes || [],
      martes: hs.martes || [],
      miercoles: hs.miercoles || [],
      jueves: hs.jueves || [],
      viernes: hs.viernes || [],
      sabado: hs.sabado || [],
      domingo: hs.domingo || [],
      horasSemanales: hs.horasSemanales || 0,
      horasProyectadas: hs.horasProyectadas || 0,
      observacionesFechas: hs.observacionesFechas || '',
      totalHoras: formulario.totalHoras || hs.horasProyectadas || 0
    },
    contenidoIa: esConvalidacion
      ? {
          resumenActividades: ci.resumenActividades || '',
          contribucionConocimientos: ci.contribucionConocimientos || '',
          resultadosAprendizaje: ci.resultadosAprendizaje || '',
          asignaturasMalla: ci.asignaturasMalla || ''
        }
      : {
          asignaturasUtilidad: ci.asignaturasUtilidad || '',
          principalesActividades: ci.principalesActividades || '',
          habilidadesAdquiridas: ci.habilidadesAdquiridas || '',
          observacionesTemas: ci.observacionesTemas || ''
        },
    ultimaEdicionEstudiante: formulario.ultimaEdicionEstudiante || null
  };

  if (!esConvalidacion) {
    const ec = formulario.evaluacionCualitativa || {};
    base.evaluacionCualitativa = {
      asistenciaPuntualidad: ec.asistenciaPuntualidad || '',
      desempeno: ec.desempeno || '',
      motivacion: ec.motivacion || '',
      conocimientosDestrezas: ec.conocimientosDestrezas || ''
    };
  }

  if (esConvalidacion) {
    const de = formulario.datosEstudiante || {};
    const fc = formulario.fechasConvalidacion || {};
    const dr = formulario.declaracionResponsabilidad || {};

    base.carrera = formulario.carrera || aula?.carrera || 'Desarrollo de Software';
    base.documentacionSoporte = formulario.documentacionSoporte || '';
    base.tituloCertificado = formulario.tituloCertificado || '';
    base.horasCertificado = formulario.horasCertificado || aula?.certificadoPdf?.horasDetectadas || null;
    base.seccion1y2Marcas = formulario.seccion1y2Marcas || aula?.seccion1y2Marcas || [];
    base.datosEstudiante = {
      nombresApellidos: de.nombresApellidos || base.datosPracticante.nombreCompleto,
      cedula: de.cedula || base.datosPracticante.cedula,
      correo: de.correo || est.correo || '',
      telefono: de.telefono || '',
      celular: de.celular || est.telefono || ''
    };
    base.fechasConvalidacion = {
      fechaInicio: fc.fechaInicio || formatearFechaDDMMAAAA(aula?.fechaInicio),
      fechaFin: fc.fechaFin || formatearFechaDDMMAAAA(aula?.fechaFin),
      horasSolicitadasRaw: fc.horasSolicitadasRaw || (formulario.totalHoras ? String(formulario.totalHoras) : '')
    };
    base.declaracionResponsabilidad = {
      nombresApellidos: dr.nombresApellidos || base.datosEstudiante.nombresApellidos,
      cedula: dr.cedula || base.datosEstudiante.cedula,
      fecha: dr.fecha || formatearFechaDDMMAAAA(formulario.fechaDeclaracion)
    };
    base.validadoPorEstudiante = Boolean(formulario.validadoPorEstudiante);
    base.validadoPorDocente = Boolean(formulario.validadoPorDocente);
    base.seccionesObservadas = formulario.seccionesObservadas || [];
    base.seguimientoTutor = formulario.seguimientoTutor || null;
    base.resolucionComision = formulario.resolucionComision || null;
  }

  return base;
}

async function actualizarFechasAulaSiCorresponde(aula, aulaId, esConvalidacion, datos, formulario = null) {
  const nuevaFechaInicioRaw =
    datos.fechasConvalidacion?.fechaInicio ?? datos.horarioSemanal?.fechaInicio ?? datos.fechaInicio;
  const nuevaFechaFinRaw =
    datos.fechasConvalidacion?.fechaFin ?? datos.horarioSemanal?.fechaFin ?? datos.fechaFin;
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

  const fInicio = nuevaFechaInicioRaw !== undefined ? new Date(nuevaFechaInicioRaw) : new Date(aula.fechaInicio);
  const fFin = nuevaFechaFinRaw !== undefined ? new Date(nuevaFechaFinRaw) : new Date(aula.fechaFin);

  if (isNaN(fInicio.getTime()) || isNaN(fFin.getTime())) {
    throw errorHttp('Las fechas de inicio y fin del aula deben tener un formato valido (YYYY-MM-DD)', 400);
  }

  if (fFin <= fInicio) {
    throw errorHttp('La fecha de fin del aula debe ser posterior a la fecha de inicio', 400);
  }

  const regLab = await ActividadLaboral.findOne({ aulaVirtual: aulaId });
  const acts = regLab?.actividades || [];
  if (acts.length > 0) {
    const fechasIso = acts.map((a) => new Date(a.fecha).toISOString().split('T')[0]).sort();
    const minFecha = fechasIso[0];
    const maxFecha = fechasIso[fechasIso.length - 1];
    const nuevoInicioStr = fInicio.toISOString().split('T')[0];
    const nuevoFinStr = fFin.toISOString().split('T')[0];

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
      datosInstitucion: aula.datosInstitucion || {},
      resumenHoras: {
        horasAprobadas: aula.horasRequeridas,
        horasPendientes: 0,
        horasRequeridas: aula.horasRequeridas,
        porcentajeCompletado: 100,
        cumplioRequisito: true
      }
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
    if (aula.expedienteEntregado && formulario?.estado !== 'observado') {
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

    if (aula.expedienteEntregado && formulario.estado !== 'observado') {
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

  // Valida todas las secciones del FCP-001A (obligatorios, formatos, BD, fechas, horas y PDF)
  async validarFormularioConvalidacion(aulaId, usuarioId, rol) {
    const { aula, esConvalidacion } = await buscarAulaPorId(aulaId, {
      populateEstudiante: true,
      populateDocente: true
    });
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);
    if (!esConvalidacion) {
      throw errorHttp('Este endpoint aplica unicamente para aulas de convalidacion (FCP-001A)', 400);
    }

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
      throw errorHttp('No se encontro el formulario FCP-001A para esta aula', 404);
    }

    const textoCertificado = aula.certificadoPdf?.textoExtraido || '';
    const certificadoAnalisis = textoCertificado
      ? documentParserService.analizarCertificadoConvalidacion(textoCertificado)
      : null;

    const resultado = validarFormularioConvalidacionCompleto({
      formulario,
      aula,
      estudianteDb: aula.estudiante && typeof aula.estudiante === 'object' ? aula.estudiante : null,
      certificadoAnalisis,
      textoCertificado
    });

    if (formularioPendiente) {
      if (rol === ROLES.ESTUDIANTE) {
        formularioPendiente.validadoPorEstudiante = true;
      } else if (rol === ROLES.DOCENTE) {
        formularioPendiente.validadoPorDocente = true;
      }
      await formularioPendiente.save();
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
    const { aula, esConvalidacion } = await buscarAulaPorId(aulaId);
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    const estIdAula = aula.estudiante?._id ? aula.estudiante._id.toString() : aula.estudiante?.toString();
    if (estIdAula !== estudianteId.toString()) {
      throw errorHttp('No tienes permiso para entregar este expediente', 403);
    }

    if (aula.expedienteEntregado) {
      throw errorHttp('El expediente ya fue entregado previamente para revision', 400);
    }

    if (esConvalidacion) {
      const formPendiente = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
      if (!formPendiente) {
        throw errorHttp('No se encontro el formulario FCP-001A pendiente para esta convalidacion', 400);
      }
      if (!formPendiente.validadoPorEstudiante) {
        throw errorHttp(
          'Debe ejecutar al menos una vez la validacion del formulario (validar-formulario) antes de entregar el expediente al docente',
          400
        );
      }
    } else {
      const resumen = await actividadService.calcularHorasAula(aulaId);
      if (!resumen.cumplioRequisito) {
        throw errorHttp(
          `No se puede entregar el expediente: Se requieren ${aula.horasRequeridas}h y actualmente tienes ${resumen.horasAprobadas}h aprobadas`,
          400
        );
      }
    }

    aula.expedienteEntregado = true;
    aula.fechaEntregaExpediente = new Date();
    await aula.save();

    let formulario = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
    if (formulario) {
      formulario.estado = 'en_revision';
      if (!formulario.seguimientoTutor) {
        formulario.seguimientoTutor = {};
      }
      if (!formulario.seguimientoTutor.fechaRecepcionTutor) {
        formulario.seguimientoTutor.fechaRecepcionTutor = aula.fechaEntregaExpediente;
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
      datosInstitucion: aula.datosInstitucion || {},
      resumenHoras: {
        horasAprobadas: aula.horasRequeridas,
        horasPendientes: 0,
        horasRequeridas: aula.horasRequeridas,
        porcentajeCompletado: 100,
        cumplioRequisito: true
      }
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

    let resumen;
    let horasConvalidadas = 0;
    if (esConvalidacion) {
      resumen = {
        horasAprobadas: aula.horasRequeridas,
        horasPendientes: 0,
        horasRequeridas: aula.horasRequeridas,
        porcentajeCompletado: 100,
        cumplioRequisito: true
      };
      horasConvalidadas = aula.horasRequeridas;
    } else {
      resumen = await actividadService.calcularHorasAula(aulaId);
    }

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
        horasConvalidadas,
        formularioPendiente: formulario,
        actaAprobacion
      }
    };
  },

  // Dictamen del docente tutor: aprobar (pasa a revision final del admin) o devolver con observaciones al estudiante
  async cerrarProcesoDocente(aulaId, docenteId, datos = {}) {
    const { aula, esConvalidacion } = await buscarAulaDocente(aulaId, docenteId);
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

      return {
        success: true,
        message: 'Expediente devuelto al estudiante con observaciones del docente tutor.',
        dictamen,
        observaciones,
        seccionesObservadas: formulario.seccionesObservadas || [],
        formularioEstado: formulario.estado,
        aulaEstado: aula.estado
      };
    }

    if (!formulario.seguimientoTutor?.completadoPorTutor) {
      const seccionMsg = esConvalidacion ? 'la Seccion 9' : 'la Seccion 6';
      throw errorHttp(
        `Debe completar primero ${seccionMsg} (evaluar-formulario) antes de aprobar el expediente`,
        400
      );
    }

    if (esConvalidacion && !formulario.validadoPorDocente) {
      throw errorHttp(
        'Debe ejecutar al menos una vez la validacion del formulario (validar-formulario) antes de enviar el expediente al administrador',
        400
      );
    }

    // Aprobado por el docente: permanece en formularios_pendientes hasta el veredicto final del administrador
    formulario.estado = 'aprobado_docente';
    formulario.seguimientoTutor.fechaRevisionTutor =
      formulario.seguimientoTutor.fechaRevisionTutor || new Date();
    if (!formulario.seguimientoTutor.fechaRecepcionTutor && aula.fechaEntregaExpediente) {
      formulario.seguimientoTutor.fechaRecepcionTutor = aula.fechaEntregaExpediente;
    }
    if (!formulario.resolucionComision) {
      formulario.resolucionComision = {};
    }
    if (!formulario.resolucionComision.fechaRecepcionComision) {
      formulario.resolucionComision.fechaRecepcionComision = new Date();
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

      return {
        success: true,
        message: 'Expediente devuelto al estudiante para correcciones con observaciones del tutor',
        seccionesObservadas: formulario.seccionesObservadas || [],
        formulario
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
        : (formulario.seguimientoTutor?.fechaRecepcionTutor || aula.fechaEntregaExpediente || new Date());

      const fechaRevisionTutor = datos.fechaRevisionTutor
        ? parsearFechaDDMMAAAA(datos.fechaRevisionTutor, 'fechaRevisionTutor').date
        : new Date();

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
        horasValidadasSugeridas: horasValidadas,
        horasValidadasSugeridasTexto,
        formulario
      };
    }

    // Tutor completa y valida el punto 6 del F_AA_119 con los seguimientos
    const actividadesSeguimiento = Array.isArray(datos.actividadesSeguimiento) && datos.actividadesSeguimiento.length > 0
      ? datos.actividadesSeguimiento
      : [
          {
            actividad: 'Contacto inicial con el estudiante para obtener información de las prácticas',
            fecha: aula.fechaInicio || new Date(),
            resultados: 'El estudiante proporciona detalles sobre las actividades que está llevando a cabo en la empresa mediante reunión virtual'
          },
          {
            actividad: 'Llamada telefónica al tutor de prácticas, Supervisor de las Prácticas',
            fecha: new Date(),
            resultados: 'Se conoce el desempeño del estudiante en sus responsabilidades asignadas'
          },
          {
            actividad: 'Revisión de la Documentación',
            fecha: new Date(),
            resultados: 'Se revisa el formulario F_AA_119'
          }
        ];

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
      fechaRevisionTutor: new Date()
    };

    formulario.estado = 'pendiente_comision';
    await formulario.save();

    return {
      success: true,
      message: 'Seguimiento y evaluacion docente registrados. Formulario remitido a la Comision de Practicas (CPP).',
      formulario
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

    if (datos.observacionesComision !== undefined || datos.observaciones !== undefined) {
      nuevaRes.observacionesComision = String(datos.observacionesComision ?? datos.observaciones ?? '').trim();
    }

    if (datos.fechaRecepcionComision !== undefined) {
      nuevaRes.fechaRecepcionComision = parsearFechaDDMMAAAA(
        datos.fechaRecepcionComision,
        'fechaRecepcionComision'
      ).date;
    } else if (!esActualizacion && !nuevaRes.fechaRecepcionComision) {
      nuevaRes.fechaRecepcionComision = formulario.seguimientoTutor?.fechaRevisionTutor || new Date();
    }

    const fechaAprobRaw = datos.fechaAprobacionComision ?? datos.fechaResolucion;
    if (fechaAprobRaw !== undefined) {
      nuevaRes.fechaResolucion = parsearFechaDDMMAAAA(fechaAprobRaw, 'fechaAprobacionComision').date;
    } else if (!esActualizacion && !nuevaRes.fechaResolucion) {
      nuevaRes.fechaResolucion = new Date();
    }

    if (datos.nombrePresidenteComision !== undefined) {
      nuevaRes.nombrePresidenteComision = String(datos.nombrePresidenteComision).trim();
    } else if (!esActualizacion && !nuevaRes.nombrePresidenteComision && adminId && esObjectIdValido(String(adminId))) {
      const adminUser = await Usuario.findById(adminId);
      if (adminUser) {
        nuevaRes.nombrePresidenteComision = [adminUser.nombres, adminUser.apellidos].filter(Boolean).join(' ');
      }
    }

    if (datos.fechaRecepcionDecano !== undefined) {
      nuevaRes.fechaRecepcionDecano = parsearFechaDDMMAAAA(
        datos.fechaRecepcionDecano,
        'fechaRecepcionDecano'
      ).date;
    }

    if (datos.fechaAutorizacionDecano !== undefined) {
      nuevaRes.fechaAutorizacionDecano = parsearFechaDDMMAAAA(
        datos.fechaAutorizacionDecano,
        'fechaAutorizacionDecano'
      ).date;
    }

    if (datos.nombreDecano !== undefined) {
      nuevaRes.nombreDecano = String(datos.nombreDecano).trim();
    }

    formulario.resolucionComision = nuevaRes;
    await formulario.save();

    return {
      success: true,
      message: esActualizacion
        ? 'Datos de la Comision y Decanato (Secciones 10 y 11) actualizados correctamente.'
        : 'Datos de la Comision y Decanato (Secciones 10 y 11) registrados correctamente.',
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

      formulario.estado = 'devuelto_a_tutor';
      const resPrev = typeof formulario.resolucionComision?.toObject === 'function'
        ? formulario.resolucionComision.toObject()
        : (formulario.resolucionComision || {});
      formulario.resolucionComision = {
        ...resPrev,
        avalaAprobacion: false,
        observacionesComision: observaciones,
        fechaResolucion: new Date(),
        revisadoPorAdmin: adminId
      };
      if (Array.isArray(datos.seccionesObservadas)) {
        formulario.seccionesObservadas = datos.seccionesObservadas.map((s) => String(s).trim()).filter(Boolean);
      }
      await formulario.save();

      return {
        success: true,
        message: 'Expediente devuelto al docente tutor con observaciones del administrador.',
        dictamen: 'No Aprobado',
        observaciones,
        seccionesObservadas: formulario.seccionesObservadas || [],
        formularioEstado: formulario.estado
      };
    }

    const resActual = typeof formulario.resolucionComision?.toObject === 'function'
      ? formulario.resolucionComision.toObject()
      : (formulario.resolucionComision || {});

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

    formulario.estado = 'aprobado';
    formulario.totalHoras = horasFinales;
    formulario.resolucionComision = {
      ...resActual,
      avalaAprobacion: true,
      completadoPorAdmin: true,
      horasAprobadasLaborales: aula.modalidad === MODALIDADES.LABORAL ? horasFinales : null,
      horasAprobadasComunitarias: aula.modalidad === MODALIDADES.COMUNITARIO ? horasFinales : null,
      observacionesComision:
        observaciones || resActual.observacionesComision || 'Aprobado formalmente por el administrador.',
      fechaRecepcionComision:
        resActual.fechaRecepcionComision || formulario.seguimientoTutor?.fechaRevisionTutor || new Date(),
      fechaResolucion: resActual.fechaResolucion || new Date(),
      nombrePresidenteComision: nombrePresidente,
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

    if (esConvalidacion || formPendiente.tipoAula === 'convalidacion') {
      return await excelService.generarExcelInformeConvalidacionFcp001a({
        aula,
        estudiante: aula.estudiante,
        docente: aula.docenteTutor,
        formularioPendiente: formPendiente
      });
    }

    return await excelService.generarExcelInformeLaboral({
      aula,
      estudiante: aula.estudiante,
      docente: aula.docenteTutor,
      formularioPendiente: formPendiente
    });
  }
};
