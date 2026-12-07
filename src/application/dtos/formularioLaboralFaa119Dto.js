import { CARRERA_DEFECTO } from '../../domain/constants/practicasConstants.js';
import { formatearFechaDDMMAAAA } from '../../domain/utils/validarConvalidacionFcp001a.js';
import {
  construirBaseFormularioDto,
  extraerObjetoPlano,
  resolverEstudianteObjeto
} from './formularioBaseDto.js';

function formatearRelacionItem(item) {
  const plano = extraerObjetoPlano(item);
  return {
    aplica: Boolean(plano.aplica),
    codigo: plano.codigo || '',
    titulo: plano.titulo || ''
  };
}

export function formatearFormularioLaboralFaa119Dto(formulario, aula = null) {
  const er = extraerObjetoPlano(formulario.entidadReceptora);
  const de = extraerObjetoPlano(formulario.datosEstudiante);
  const dr = extraerObjetoPlano(formulario.declaracionResponsabilidad);
  const fp = extraerObjetoPlano(formulario.fechasPractica);
  const rel = extraerObjetoPlano(formulario.relacionPractica);
  const hs = extraerObjetoPlano(formulario.horarioSemanal);
  const ci = extraerObjetoPlano(formulario.contenidoIa);
  const ec = extraerObjetoPlano(formulario.evaluacionCualitativa);
  const seg = extraerObjetoPlano(formulario.seguimientoTutor);
  const obsEvalTutor = extraerObjetoPlano(seg.observacionesEvaluacionTutor);
  const res = extraerObjetoPlano(formulario.resolucionComision);
  const est = resolverEstudianteObjeto(formulario, aula);
  const emp = aula?.datosEmpresa || {};

  const nombreCompletoEst = `${est.nombres || ''} ${est.apellidos || ''}`.trim();
  const nombresApellidos = de.nombresApellidos !== undefined ? de.nombresApellidos : nombreCompletoEst;
  const cedula = de.cedula !== undefined ? de.cedula : (est.cedula || '');
  const avisosLectura = Array.isArray(aula?.avisosLecturaDocumentos)
    ? aula.avisosLecturaDocumentos.filter(Boolean)
    : [];

  const actividadesSeg = Array.isArray(seg.actividadesSeguimiento)
    ? seg.actividadesSeguimiento.map((a) => ({
        actividad: a.actividad || '',
        fecha: formatearFechaDDMMAAAA(a.fecha),
        resultados: a.resultados || ''
      }))
    : [];

  return {
    ...construirBaseFormularioDto(formulario, 'laboral'),
    carrera: formulario.carrera || aula?.carrera || CARRERA_DEFECTO,
    modalidadEstudio: formulario.modalidadEstudio || 'PRESENCIAL',
    ...(avisosLectura.length > 0 ? { avisosLecturaDocumentos: avisosLectura } : {}),
    datosPracticante: {
      nombresApellidos,
      cedula,
      creditosAprobados: formulario.creditosAprobados ?? 0
    },
    declaracionResponsabilidad: {
      nombresApellidos: dr.nombresApellidos !== undefined ? dr.nombresApellidos : nombresApellidos,
      cedula: dr.cedula !== undefined ? dr.cedula : cedula
    },
    entidadReceptora: {
      razonSocial: er.razonSocial !== undefined ? er.razonSocial : (emp.razonSocial || ''),
      ruc: er.ruc || '',
      direccion: er.direccion || '',
      correo: er.correo || '',
      ciudad: er.ciudad || '',
      telefono: er.telefono || '',
      celular: er.celular || '',
      tipoEntidad: er.tipoEntidad || '',
      responsable: er.responsable !== undefined ? er.responsable : (emp.responsable || ''),
      cedulaResponsable: er.cedulaResponsable !== undefined ? er.cedulaResponsable : (emp.cedulaResponsable || ''),
      areaAsignada: er.areaAsignada !== undefined ? er.areaAsignada : (emp.areaAsignada || ''),
      campoAmplio: er.campoAmplio || 'TECNOLOGIAS DE LA INFORMACION Y LA COMUNICACION (TIC)',
      campoEspecifico: er.campoEspecifico || 'Tecnologías de la información y la comunicación (TIC)'
    },
    relacionPractica: {
      convenio: formatearRelacionItem(rel.convenio),
      proyectoInvestigacion: formatearRelacionItem(rel.proyectoInvestigacion),
      proyectoVinculacion: formatearRelacionItem(rel.proyectoVinculacion)
    },
    fechasPractica: {
      fechaInicio: fp.fechaInicio || formatearFechaDDMMAAAA(aula?.fechaInicio),
      fechaFin: fp.fechaFin || formatearFechaDDMMAAAA(aula?.fechaFin)
    },
    horarioSemanal: {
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
      observacionesFechas: hs.observacionesFechas || ''
    },
    tutorRealizoSeguimiento: formulario.tutorRealizoSeguimiento !== false,
    evaluacionCualitativa: {
      asistenciaPuntualidad: ec.asistenciaPuntualidad || '',
      desempeno: ec.desempeno || '',
      motivacion: ec.motivacion || '',
      conocimientosDestrezas: ec.conocimientosDestrezas || ''
    },
    contenidoIa: {
      asignaturasUtilidad: ci.asignaturasUtilidad || '',
      principalesActividades: ci.principalesActividades || '',
      habilidadesAdquiridas: ci.habilidadesAdquiridas || '',
      observacionesTemas: ci.observacionesTemas || ''
    },
    validadoPorEstudiante: Boolean(formulario.validadoPorEstudiante),
    validadoPorDocente: Boolean(formulario.validadoPorDocente),
    seccionesObservadas: formulario.seccionesObservadas || [],
    seguimientoTutor: {
      nombreTutor: seg.nombreTutor || '',
      cedulaTutor: seg.cedulaTutor || '',
      conformidadPlan: seg.conformidadPlan ?? true,
      observacionesPlan: seg.observacionesPlan || '',
      novedades: seg.novedades || '',
      actividadesSeguimiento: actividadesSeg,
      evaluacionCualitativaTutor: extraerObjetoPlano(seg.evaluacionCualitativaTutor),
      observacionesEvaluacionTutor: {
        recomiendaEntidad: obsEvalTutor.recomiendaEntidad || '',
        aportaPerfilEgreso: obsEvalTutor.aportaPerfilEgreso || '',
        recomiendaAprobacion: obsEvalTutor.recomiendaAprobacion || ''
      },
      observacionesMejora: seg.observacionesMejora || '',
      completadoPorTutor: Boolean(seg.completadoPorTutor),
      fechaRevisionTutor: formatearFechaDDMMAAAA(seg.fechaRevisionTutor)
    },
    resolucionComision: {
      avalaAprobacion: res.avalaAprobacion ?? null,
      completadoPorAdmin: Boolean(res.completadoPorAdmin),
      horasAprobadasLaborales: res.horasAprobadasLaborales ?? null,
      observacionesComision: res.observacionesComision || '',
      fechaRevisionEntidad: formatearFechaDDMMAAAA(res.fechaRevisionEntidad),
      fechaRevisionComision: formatearFechaDDMMAAAA(res.fechaRecepcionComision),
      nombrePresidenteComision: res.nombrePresidenteComision || '',
      cedulaPresidenteComision: res.cedulaPresidenteComision || '',
      fechaEntregaDecano: formatearFechaDDMMAAAA(res.fechaRecepcionDecano),
      fechaAprobacionDecano: formatearFechaDDMMAAAA(res.fechaAutorizacionDecano),
      fechaRegistroSaew: formatearFechaDDMMAAAA(res.fechaRegistroSaew),
      nombreDecano: res.nombreDecano || ''
    }
  };
}
