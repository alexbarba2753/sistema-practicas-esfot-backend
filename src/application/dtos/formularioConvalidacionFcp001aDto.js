import { CARRERA_DEFECTO, MODALIDADES } from '../../domain/constants/practicasConstants.js';
import {
  construirTextoSeccion7HorasEstandar,
  extraerEmpresaYArea,
  formatearFechaDDMMAAAA
} from '../../domain/utils/validarConvalidacionFcp001a.js';
import {
  construirBaseFormularioDto,
  extraerObjetoPlano,
  resolverEstudianteObjeto
} from './formularioBaseDto.js';

export function formatearFormularioConvalidacionFcp001aDto(formulario, aula = null) {
  const er = extraerObjetoPlano(formulario.entidadReceptora);
  const ci = extraerObjetoPlano(formulario.contenidoIa);
  const de = extraerObjetoPlano(formulario.datosEstudiante);
  const fc = extraerObjetoPlano(formulario.fechasConvalidacion);
  const dr = extraerObjetoPlano(formulario.declaracionResponsabilidad);
  const seg = extraerObjetoPlano(formulario.seguimientoTutor);
  const res = extraerObjetoPlano(formulario.resolucionComision);
  const est = resolverEstudianteObjeto(formulario, aula);
  const inst = aula?.datosInstitucion || {};
  const nombreCompletoEst = `${est.nombres || ''} ${est.apellidos || ''}`.trim();

  const modalidad = formulario.modalidad || aula?.modalidad || MODALIDADES.LABORAL;
  const esLaboral = modalidad === MODALIDADES.LABORAL;

  const datosEstudiante = {
    nombresApellidos: de.nombresApellidos || nombreCompletoEst,
    cedula: de.cedula || est.cedula || '',
    correo: de.correo || est.correo || '',
    telefono: de.telefono || '',
    celular: de.celular || est.telefono || ''
  };

  const razonSocialBase = er.razonSocial || inst.razonSocial || '';
  const areaBase = er.areaAsignada || inst.areaAsignada || '';
  const infoEmpresaArea = extraerEmpresaYArea(razonSocialBase, areaBase);

  return {
    ...construirBaseFormularioDto(formulario, 'convalidacion'),
    carrera: formulario.carrera || aula?.carrera || CARRERA_DEFECTO,
    seccion1y2Marcas: formulario.seccion1y2Marcas || aula?.seccion1y2Marcas || [],
    datosEstudiante,
    documentacionSoporte: formulario.documentacionSoporte || '',
    tituloCertificado: formulario.tituloCertificado || '',
    horasCertificado: formulario.horasCertificado || aula?.certificadoPdf?.horasDetectadas || null,
    entidadReceptora: {
      razonSocial: infoEmpresaArea.completo ? infoEmpresaArea.textoCombinado : razonSocialBase,
      areaAsignada: infoEmpresaArea.area || areaBase,
      ruc: er.ruc || inst.ruc || '',
      direccion: er.direccion || inst.direccion || '',
      ciudad: er.ciudad || inst.ciudad || '',
      telefono: er.telefono || inst.telefono || '',
      celular: er.celular || inst.celular || '',
      correo: er.correo || inst.correo || '',
      tipoEntidad: er.tipoEntidad || inst.tipoInstitucion || '',
      campoAmplio: er.campoAmplio || inst.campoAmplio || '',
      campoEspecifico: er.campoEspecifico || inst.campoEspecifico || '',
      codigoProyecto: er.codigoProyecto || inst.codigoProyecto || '',
      nombreProyecto: er.nombreProyecto || inst.nombreProyecto || ''
    },
    contenidoIa: {
      resumenActividades: ci.resumenActividades || '',
      contribucionConocimientos: ci.contribucionConocimientos || '',
      resultadosAprendizaje: ci.resultadosAprendizaje || '',
      asignaturasMalla: ci.asignaturasMalla || ''
    },
    fechasConvalidacion: {
      fechaInicio: fc.fechaInicio || formatearFechaDDMMAAAA(aula?.fechaInicio),
      fechaFin: fc.fechaFin || formatearFechaDDMMAAAA(aula?.fechaFin)
    },
    declaracionResponsabilidad: {
      nombresApellidos: dr.nombresApellidos || datosEstudiante.nombresApellidos,
      cedula: dr.cedula || datosEstudiante.cedula,
      fecha: dr.fecha || formatearFechaDDMMAAAA(formulario.fechaDeclaracion)
    },
    validadoPorEstudiante: Boolean(formulario.validadoPorEstudiante),
    validadoPorDocente: Boolean(formulario.validadoPorDocente),
    seccionesObservadas: formulario.seccionesObservadas || [],
    seguimientoTutor: {
      nombreTutor: seg.nombreTutor || '',
      unidadAcademica: seg.unidadAcademica || '',
      evaluacionCualitativaTutor: extraerObjetoPlano(seg.evaluacionCualitativaTutor),
      observacionesPlan: seg.observacionesPlan || seg.observacionesMejora || '',
      horasValidadasSugeridas:
        seg.horasValidadasSugeridasTexto ||
        (seg.horasValidadasSugeridas > 0
          ? construirTextoSeccion7HorasEstandar(seg.horasValidadasSugeridas, modalidad)
          : ''),
      completadoPorTutor: Boolean(seg.completadoPorTutor),
      fechaRecepcionTutor: formatearFechaDDMMAAAA(seg.fechaRecepcionTutor),
      fechaRevisionTutor: formatearFechaDDMMAAAA(seg.fechaRevisionTutor)
    },
    resolucionComision: {
      avalaAprobacion: res.avalaAprobacion ?? null,
      completadoPorAdmin: Boolean(res.completadoPorAdmin),
      ...(esLaboral
        ? { horasAprobadasLaborales: res.horasAprobadasLaborales ?? null }
        : { horasAprobadasComunitarias: res.horasAprobadasComunitarias ?? null }),
      observacionesComision: res.observacionesComision || '',
      fechaRecepcionComision: formatearFechaDDMMAAAA(res.fechaRecepcionComision),
      fechaResolucion: formatearFechaDDMMAAAA(res.fechaResolucion),
      nombrePresidenteComision: res.nombrePresidenteComision || '',
      fechaRecepcionDecano: formatearFechaDDMMAAAA(res.fechaRecepcionDecano),
      fechaAutorizacionDecano: formatearFechaDDMMAAAA(res.fechaAutorizacionDecano),
      nombreDecano: res.nombreDecano || ''
    }
  };
}
