import {
  construirBaseFormularioDto,
  extraerObjetoPlano,
  resolverEstudianteObjeto
} from './formularioBaseDto.js';

export function formatearFormularioLaboralFaa119Dto(formulario, aula = null) {
  const er = extraerObjetoPlano(formulario.entidadReceptora);
  const hs = extraerObjetoPlano(formulario.horarioSemanal);
  const ci = extraerObjetoPlano(formulario.contenidoIa);
  const ec = extraerObjetoPlano(formulario.evaluacionCualitativa);
  const seg = extraerObjetoPlano(formulario.seguimientoTutor);
  const res = extraerObjetoPlano(formulario.resolucionComision);
  const est = resolverEstudianteObjeto(formulario, aula);
  const emp = aula?.datosEmpresa || {};

  return {
    ...construirBaseFormularioDto(formulario, 'laboral'),
    creditosAprobados: formulario.creditosAprobados || 0,
    datosPracticante: {
      nombres: est.nombres || '',
      apellidos: est.apellidos || '',
      nombreCompleto: `${est.nombres || ''} ${est.apellidos || ''}`.trim(),
      cedula: est.cedula || '',
      creditosAprobados: formulario.creditosAprobados || 0
    },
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
      cedulaResponsable: er.cedulaResponsable || emp.cedulaResponsable || ''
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
    seguimientoTutor: {
      conformidadPlan: seg.conformidadPlan ?? true,
      observacionesPlan: seg.observacionesPlan || '',
      novedades: seg.novedades || '',
      actividadesSeguimiento: seg.actividadesSeguimiento || [],
      evaluacionCualitativaTutor: extraerObjetoPlano(seg.evaluacionCualitativaTutor),
      unidadAcademica: seg.unidadAcademica || '',
      observacionesMejora: seg.observacionesMejora || '',
      completadoPorTutor: Boolean(seg.completadoPorTutor),
      fechaRevisionTutor: seg.fechaRevisionTutor || null
    },
    resolucionComision: {
      avalaAprobacion: res.avalaAprobacion ?? null,
      horasAprobadasLaborales: res.horasAprobadasLaborales ?? null,
      observacionesComision: res.observacionesComision || '',
      fechaResolucion: res.fechaResolucion || null
    }
  };
}
