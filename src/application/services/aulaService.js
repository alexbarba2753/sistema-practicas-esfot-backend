import { AulaVirtual } from '../../infrastructure/database/models/AulaVirtual.js';
import { AulaConvalidacion } from '../../infrastructure/database/models/AulaConvalidacion.js';
import { Usuario } from '../../infrastructure/database/models/Usuario.js';
import { FormularioPendiente } from '../../infrastructure/database/models/FormularioPendiente.js';
import { documentParserService } from './documentParserService.js';
import { emailAdapter } from '../../infrastructure/adapters/emailAdapter.js';
import {
  MODALIDADES,
  ROLES,
  ESTADOS_AULA,
  HORAS_REGLAMENTARIAS,
  NOMBRE_AULA_CONVALIDACION,
  NOMBRE_AULA_LABORAL,
  CARRERA_DEFECTO
} from '../../domain/constants/practicasConstants.js';
import { formatearFechaDDMMAAAA } from '../../domain/utils/validarConvalidacionFcp001a.js';
import { obtenerFechaCalendarioHoyEcuador } from '../../domain/utils/fechaEcuador.js';
import { errorHttp } from '../../domain/utils/errorHttp.js';
import {
  escaparRegex,
  validarLongitudTexto,
  validarNumeroEnRango
} from '../../domain/utils/validadoresEntrada.js';

function validarNombreAulaConvalidacion(nombre) {
  const limpio = String(nombre || '').trim();
  const normalizado = limpio
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
  if (normalizado !== 'convalidacion esfot') {
    throw errorHttp(
      `El nombre del aula de convalidacion debe tener exactamente el formato '${NOMBRE_AULA_CONVALIDACION}'`,
      400
    );
  }
  return NOMBRE_AULA_CONVALIDACION;
}

function validarNombreAulaLaboral(nombre) {
  const limpio = String(nombre || '').trim();
  const normalizado = limpio
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
  if (normalizado !== 'practicas pre-profesionales esfot' && normalizado !== 'practicas preprofesionales esfot') {
    throw errorHttp(
      `El nombre del aula de practicas laborales debe tener exactamente el formato '${NOMBRE_AULA_LABORAL}'`,
      400
    );
  }
  return NOMBRE_AULA_LABORAL;
}

async function notificarCreacionAula({ aula, alumno, tutor, esConvalidacion, camposPendientes = [] }) {
  const tipoFormulario = esConvalidacion
    ? 'Convalidación (FCP-001A)'
    : aula.modalidad === MODALIDADES.COMUNITARIO
      ? 'Servicio Comunitario (FCP-001A)'
      : 'Prácticas Preprofesionales Laborales (F-AA-119)';

  const nombreEstudiante =
    [alumno?.nombres, alumno?.apellidos].filter(Boolean).join(' ') || 'Estudiante';
  const nombreDocente =
    [tutor?.nombres, tutor?.apellidos].filter(Boolean).join(' ') || 'Docente Tutor';

  const destinatarios = [];
  if (alumno?.correo) {
    destinatarios.push({ correo: alumno.correo.trim(), nombre: nombreEstudiante });
  }
  if (
    tutor?.correo &&
    tutor.correo.trim().toLowerCase() !== alumno?.correo?.trim().toLowerCase()
  ) {
    destinatarios.push({ correo: tutor.correo.trim(), nombre: nombreDocente });
  }

  for (const dest of destinatarios) {
    await emailAdapter.enviarCorreoCreacionAula({
      destinatario: dest.correo,
      nombreDestinatario: dest.nombre,
      nombreEstudiante,
      nombreDocente,
      tipoFormulario,
      modalidad: aula.modalidad,
      carrera: aula.carrera,
      nombreAula: aula.nombre,
      periodo: aula.periodo,
      camposPendientes
    });
  }
}

export async function buscarAulaPorIdCualquierTipo(aulaId, { populate = false } = {}) {
  let queryLab = AulaVirtual.findById(aulaId);
  if (populate && typeof queryLab?.populate === 'function') {
    queryLab = queryLab
      .populate('docenteTutor', 'nombres apellidos cedula correo telefono')
      .populate('estudiante', 'nombres apellidos cedula correo telefono estado');
  }
  const aulaLab = await queryLab;
  if (aulaLab) return { aula: aulaLab, esConvalidacion: false };

  let queryConv = AulaConvalidacion.findById(aulaId);
  if (populate && typeof queryConv?.populate === 'function') {
    queryConv = queryConv
      .populate('docenteTutor', 'nombres apellidos cedula correo telefono')
      .populate('estudiante', 'nombres apellidos cedula correo telefono estado');
  }
  const aulaConv = await queryConv;
  if (aulaConv) return { aula: aulaConv, esConvalidacion: true };

  return { aula: null, esConvalidacion: false };
}

export const aulaService = {
  // Crea y parametriza un aula virtual garantizando la relacion 1 a 1 entre docente y estudiante
  // Para practicas laborales exige obligatoriamente los PDFs de cartaAceptacion y SolicitudPracticas
  async crearAula(datos, archivos = null) {
    const {
      nombre,
      periodo,
      modalidad = MODALIDADES.LABORAL,
      carrera,
      docenteTutor,
      estudiante,
      fechaInicio,
      fechaFin
    } = datos;

    if (!nombre || !periodo || !docenteTutor || !estudiante) {
      throw errorHttp('Nombre, periodo, docente tutor y estudiante son obligatorios', 400);
    }

    const nombreEstandar = validarNombreAulaLaboral(nombre);
    validarLongitudTexto(periodo, { campo: 'periodo', min: 4, max: 30 });
    if (carrera !== undefined) {
      validarLongitudTexto(carrera, { campo: 'carrera', min: 3, max: 120, permitirVacio: true });
    }

    if (!Object.values(MODALIDADES).includes(modalidad)) {
      throw errorHttp(`Modalidad no valida. Permitidas: ${Object.values(MODALIDADES).join(', ')}`, 400);
    }

    // Verificar docente tutor
    const tutor = await Usuario.findById(docenteTutor);
    if (!tutor || tutor.rol !== ROLES.DOCENTE) {
      throw errorHttp('El docente tutor asignado no existe o no tiene el rol de docente', 400);
    }

    // Verificar estudiante
    const alumno = await Usuario.findById(estudiante);
    if (!alumno || alumno.rol !== ROLES.ESTUDIANTE) {
      throw errorHttp('El estudiante asignado no existe o no tiene el rol de estudiante', 400);
    }

    // Regla de negocio: El estudiante no puede tener otra aula activa en la misma modalidad
    const aulaActiva = await AulaVirtual.findOne({
      estudiante: alumno._id,
      modalidad,
      estado: ESTADOS_AULA.ABIERTA
    });
    if (aulaActiva) {
      throw errorHttp(`El estudiante ya cuenta con un aula virtual activa para la modalidad '${modalidad}'`, 409);
    }

    let fInicio = fechaInicio ? new Date(fechaInicio) : null;
    let fFin = fechaFin ? new Date(fechaFin) : null;
    if (fInicio && isNaN(fInicio.getTime())) {
      throw errorHttp('La fecha de inicio proporcionada no es valida', 400);
    }
    if (fFin && isNaN(fFin.getTime())) {
      throw errorHttp('La fecha de fin proporcionada no es valida', 400);
    }
    if (fInicio && fFin && fFin <= fInicio) {
      throw errorHttp('La fecha de fin debe ser posterior a la fecha de inicio', 400);
    }

    let horasRequeridas = datos.horasRequeridas !== undefined && datos.horasRequeridas !== ''
      ? validarNumeroEnRango(datos.horasRequeridas, { campo: 'horasRequeridas', min: 1, max: 500, entero: true })
      : modalidad === MODALIDADES.LABORAL
      ? HORAS_REGLAMENTARIAS.LABORAL
      : HORAS_REGLAMENTARIAS.COMUNITARIO;

    let docInicial = {
      tipo: 'manual',
      nombreArchivo: '',
      textoExtraido: '',
      horasExtraidas: null
    };

    const horasDiariasValidadas =
      datos.horasDiarias !== undefined && datos.horasDiarias !== ''
        ? validarNumeroEnRango(datos.horasDiarias, { campo: 'horasDiarias', min: 1, max: 12 })
        : 8;

    let datosEmpresa = {
      razonSocial: datos.razonSocial || '',
      responsable: datos.responsable || '',
      cargo: datos.cargo || '',
      cargoEstudiante: datos.cargoEstudiante || '',
      horasDiarias: horasDiariasValidadas,
      totalHorasPactadas: null,
      areaAsignada: datos.areaAsignada || ''
    };

    const cartaFile = archivos?.cartaAceptacion?.[0] || null;
    const solicitudFile = archivos?.SolicitudPracticas?.[0] || null;
    let documentosIniciales = {
      cartaAceptacion: { nombreArchivo: '', textoExtraido: '' },
      solicitudPracticas: { nombreArchivo: '', textoExtraido: '' }
    };
    let avisosLecturaDocumentos = [];

    if (modalidad === MODALIDADES.LABORAL) {
      const procesado = await documentParserService.procesarDocumentosCreacionAulaLaboral(
        cartaFile,
        solicitudFile
      );

      const { carta, solicitud, textoCarta, textoSolicitud, avisosLectura } = procesado;
      if (carta.totalHoras && carta.totalHoras > 0) {
        horasRequeridas = carta.totalHoras;
      }
      if (carta.fechaInicio || solicitud.fechaInicio) {
        fInicio = carta.fechaInicio || solicitud.fechaInicio;
      }
      if (carta.fechaFin || solicitud.fechaFin) {
        fFin = carta.fechaFin || solicitud.fechaFin;
      }

      docInicial = {
        tipo: 'carta_aceptacion',
        nombreArchivo: `${cartaFile.originalname} | ${solicitudFile.originalname}`,
        textoExtraido: `${textoCarta}\n\n--- SOLICITUD ---\n${textoSolicitud}`.slice(0, 6000),
        horasExtraidas: carta.totalHoras || null
      };
      documentosIniciales = {
        cartaAceptacion: {
          nombreArchivo: cartaFile.originalname || 'cartaAceptacion.pdf',
          textoExtraido: String(textoCarta || '').slice(0, 8000)
        },
        solicitudPracticas: {
          nombreArchivo: solicitudFile.originalname || 'SolicitudPracticas.pdf',
          textoExtraido: String(textoSolicitud || '').slice(0, 8000)
        }
      };
      avisosLecturaDocumentos = avisosLectura || [];

      datosEmpresa = {
        razonSocial: carta.razonSocial || solicitud.razonSocial || datos.razonSocial || '',
        responsable: carta.responsable || datos.responsable || '',
        cargo: carta.cargoResponsable || datos.cargo || '',
        cargoEstudiante: carta.cargoEstudiante || datos.cargoEstudiante || '',
        cedulaResponsable: carta.cedulaResponsable || datos.cedulaResponsable || '',
        horasDiarias: carta.horasDiarias || 8,
        totalHorasPactadas: carta.totalHoras || null,
        areaAsignada: carta.areaAsignada || datos.areaAsignada || ''
      };
    }

    if (!fInicio || isNaN(fInicio.getTime())) fInicio = obtenerFechaCalendarioHoyEcuador();
    if (!fFin || isNaN(fFin.getTime()) || fFin <= fInicio) {
      fFin = new Date(fInicio.getTime() + 60 * 24 * 60 * 60 * 1000);
    }

    const carreraFinal = carrera && String(carrera).trim() ? String(carrera).trim() : CARRERA_DEFECTO;
    const nombreCompletoEst = [alumno.nombres, alumno.apellidos].filter(Boolean).join(' ').trim();

    const nuevaAula = new AulaVirtual({
      nombre: nombreEstandar,
      periodo: periodo.trim(),
      modalidad,
      carrera: carreraFinal,
      docenteTutor: tutor._id,
      estudiante: alumno._id,
      horasRequeridas,
      fechaInicio: fInicio,
      fechaFin: fFin,
      estado: ESTADOS_AULA.ABIERTA,
      documentoInicial: docInicial,
      documentosIniciales,
      avisosLecturaDocumentos,
      datosEmpresa
    });

    await nuevaAula.save();

    await FormularioPendiente.findOneAndUpdate(
      { aulaVirtual: nuevaAula._id },
      {
        $setOnInsert: {
          aulaVirtual: nuevaAula._id,
          estudiante: alumno._id,
          modalidad,
          tipoAula: 'laboral',
          carrera: carreraFinal,
          modalidadEstudio: 'PRESENCIAL',
          totalHoras: 0,
          creditosAprobados: 0,
          datosEstudiante: {
            nombresApellidos: nombreCompletoEst,
            cedula: alumno.cedula || ''
          },
          declaracionResponsabilidad: {
            nombresApellidos: nombreCompletoEst,
            cedula: alumno.cedula || ''
          },
          fechasPractica: {
            fechaInicio: formatearFechaDDMMAAAA(fInicio),
            fechaFin: formatearFechaDDMMAAAA(fFin)
          },
          relacionPractica: {
            convenio: { aplica: false, codigo: '', titulo: '' },
            proyectoInvestigacion: { aplica: false, codigo: '', titulo: '' },
            proyectoVinculacion: { aplica: false, codigo: '', titulo: '' }
          },
          tutorRealizoSeguimiento: true,
          entidadReceptora: {
            razonSocial: datosEmpresa.razonSocial || '',
            areaAsignada: datosEmpresa.areaAsignada || '',
            responsable: datosEmpresa.responsable || '',
            cedulaResponsable: datosEmpresa.cedulaResponsable || '',
            tipoEntidad: '',
            ciudad: '',
            campoAmplio: 'TECNOLOGIAS DE LA INFORMACION Y LA COMUNICACION (TIC)',
            campoEspecifico: 'Tecnologías de la información y la comunicación (TIC)'
          },
          contenidoIa: {
            asignaturasUtilidad: '',
            principalesActividades: '',
            habilidadesAdquiridas: '',
            observacionesTemas: ''
          }
        }
      },
      { upsert: true, new: true }
    );

    await notificarCreacionAula({ aula: nuevaAula, alumno, tutor, esConvalidacion: false });

    return await this.obtenerAulaPorId(nuevaAula._id);
  },

  // Crea un aula temporal de convalidacion verificando unicamente los campos amarillos del FCP-001A + PDF
  async crearAulaConvalidacion(datos, archivos = null) {
    const {
      nombre,
      periodo,
      modalidad,
      carrera,
      docenteTutor,
      estudiante
    } = datos;

    if (!nombre || !periodo || !modalidad || !docenteTutor || !estudiante) {
      throw errorHttp('Nombre, periodo, modalidad, docente tutor y estudiante son obligatorios', 400);
    }

    const nombreEstandar = validarNombreAulaConvalidacion(nombre);
    validarLongitudTexto(periodo, { campo: 'periodo', min: 4, max: 30 });

    if (!Object.values(MODALIDADES).includes(modalidad)) {
      throw errorHttp(`Modalidad no valida. Permitidas: ${Object.values(MODALIDADES).join(', ')}`, 400);
    }

    const tutor = await Usuario.findById(docenteTutor);
    if (!tutor || tutor.rol !== ROLES.DOCENTE) {
      throw errorHttp('El docente tutor asignado no existe o no tiene el rol de docente', 400);
    }

    const alumno = await Usuario.findById(estudiante);
    if (!alumno || alumno.rol !== ROLES.ESTUDIANTE) {
      throw errorHttp('El estudiante asignado no existe o no tiene el rol de estudiante', 400);
    }

    if (Array.isArray(archivos?.formularioFcp001a) && archivos.formularioFcp001a.length > 1) {
      throw errorHttp("Solo se permite subir un archivo en el campo 'formularioFcp001a'", 400);
    }
    if (Array.isArray(archivos?.certificado) && archivos.certificado.length > 1) {
      throw errorHttp("Solo se permite subir un archivo en el campo 'certificado'", 400);
    }

    const excelFile = archivos?.formularioFcp001a?.[0] || null;
    const certificadoFile = archivos?.certificado?.[0] || null;

    const { datosExcel, textoCertificado, certificadoAnalisis } =
      await documentParserService.validarDocumentosConvalidacion(excelFile, certificadoFile, modalidad, alumno);

    const resumenExtraidoExcel = [
      `Estudiante: ${datosExcel.estudianteNombre} (${datosExcel.cedula})`,
      `Institucion: ${datosExcel.razonSocial}`,
      `Horas solicitadas: ${datosExcel.horasSolicitadasRaw || datosExcel.horasSolicitadas}`,
      `Resumen: ${datosExcel.resumenActividades}`
    ].join('\n');

    const carreraFinal =
      datosExcel.carrera ||
      (carrera && String(carrera).trim() ? String(carrera).trim() : CARRERA_DEFECTO);
    const horasBase =
      datosExcel.horasSolicitadas > 0
        ? datosExcel.horasSolicitadas
        : modalidad === MODALIDADES.LABORAL
          ? HORAS_REGLAMENTARIAS.LABORAL
          : HORAS_REGLAMENTARIAS.COMUNITARIO;

    const nuevaAula = new AulaConvalidacion({
      nombre: nombreEstandar,
      periodo: periodo.trim(),
      modalidad,
      carrera: carreraFinal,
      docenteTutor: tutor._id,
      estudiante: alumno._id,
      horasRequeridas: horasBase,
      fechaInicio: datosExcel.fechaInicio || null,
      fechaFin: datosExcel.fechaFin || null,
      estado: ESTADOS_AULA.ABIERTA,
      documentoInicial: {
        tipo: 'formulario_fcp_001a',
        nombreArchivo: excelFile.originalname || 'fcp_001a.xlsx',
        textoExtraido: resumenExtraidoExcel.slice(0, 4000),
        horasExtraidas: datosExcel.horasSolicitadas || null
      },
      certificadoPdf: {
        nombreArchivo: certificadoFile.originalname || 'certificado.pdf',
        textoExtraido: textoCertificado.slice(0, 8000),
        horasDetectadas: certificadoAnalisis.horasMaximas
      },
      datosInstitucion: {
        razonSocial: datosExcel.razonSocial,
        ruc: datosExcel.ruc,
        direccion: datosExcel.direccion,
        ciudad: datosExcel.ciudad,
        telefono: datosExcel.telefonoInst,
        celular: datosExcel.celularInst,
        correo: datosExcel.correoInst,
        tipoInstitucion: datosExcel.tipoInstitucion,
        campoAmplio: datosExcel.campoAmplio,
        campoEspecifico: datosExcel.campoEspecifico,
        codigoProyecto: datosExcel.codigoProyecto,
        nombreProyecto: datosExcel.nombreProyecto
      },
      seccion1y2Marcas: datosExcel.seccion1y2Marcas
    });

    await nuevaAula.save();

    await FormularioPendiente.findOneAndUpdate(
      { aulaVirtual: nuevaAula._id },
      {
        $setOnInsert: {
          aulaVirtual: nuevaAula._id,
          estudiante: alumno._id,
          modalidad,
          tipoAula: 'convalidacion',
          carrera: carreraFinal,
          totalHoras: datosExcel.horasSolicitadas > 0 ? datosExcel.horasSolicitadas : 0,
          horasCertificado: certificadoAnalisis.horasMaximas || undefined,
          documentacionSoporte: datosExcel.documentacionSoporte,
          seccion1y2Marcas: datosExcel.seccion1y2Marcas,
          fechaDeclaracion: datosExcel.fechaDeclaracion || undefined,
          validadoPorEstudiante: false,
          validadoPorDocente: false,
          datosEstudiante: {
            nombresApellidos: datosExcel.estudianteNombre,
            cedula: datosExcel.cedulaRaw || datosExcel.cedula,
            correo: datosExcel.correo,
            telefono: datosExcel.telefonoEstudiante,
            celular: datosExcel.celularEstudiante
          },
          fechasConvalidacion: {
            fechaInicio: datosExcel.fechaInicioTexto,
            fechaFin: datosExcel.fechaFinTexto,
            horasSolicitadasRaw: datosExcel.horasSolicitadasRaw
          },
          declaracionResponsabilidad: {
            nombresApellidos: datosExcel.nombreResponsabilidad,
            cedula: datosExcel.cedulaResponsabilidadRaw || datosExcel.cedulaResponsabilidad,
            fecha: datosExcel.fechaDeclaracionTexto
          },
          entidadReceptora: {
            razonSocial: datosExcel.razonSocial,
            areaAsignada: datosExcel.areaAsignada || '',
            ruc: datosExcel.ruc,
            direccion: datosExcel.direccion,
            ciudad: datosExcel.ciudad,
            telefono: datosExcel.telefonoInst,
            celular: datosExcel.celularInst,
            correo: datosExcel.correoInst,
            tipoEntidad: datosExcel.tipoInstitucion,
            campoAmplio: datosExcel.campoAmplio,
            campoEspecifico: datosExcel.campoEspecifico,
            codigoProyecto: datosExcel.codigoProyecto,
            nombreProyecto: datosExcel.nombreProyecto
          },
          contenidoIa: {
            resumenActividades: datosExcel.resumenActividades,
            contribucionConocimientos: datosExcel.contribucionConocimientos,
            resultadosAprendizaje: datosExcel.resultadosAprendizaje,
            asignaturasMalla: datosExcel.asignaturasMalla
          }
        }
      },
      { upsert: true, new: true }
    );

    await notificarCreacionAula({
      aula: nuevaAula,
      alumno,
      tutor,
      esConvalidacion: true,
      camposPendientes: datosExcel.camposPendientes || []
    });

    return await this.obtenerAulaPorId(nuevaAula._id);
  },

  async listarAulas(filtros = {}) {
    const query = {};

    if (filtros.periodo) query.periodo = new RegExp(escaparRegex(filtros.periodo.trim()), 'i');
    if (filtros.modalidad && Object.values(MODALIDADES).includes(filtros.modalidad)) query.modalidad = filtros.modalidad;
    if (filtros.estado && Object.values(ESTADOS_AULA).includes(filtros.estado)) query.estado = filtros.estado;
    if (filtros.docenteTutor) query.docenteTutor = filtros.docenteTutor;
    if (filtros.estudiante) query.estudiante = filtros.estudiante;

    if (filtros.tipo === 'convalidacion') {
      return await AulaConvalidacion.find(query)
        .populate('docenteTutor', 'nombres apellidos correo telefono')
        .populate('estudiante', 'nombres apellidos correo cedula telefono estado')
        .select('-__v')
        .sort({ createdAt: -1 });
    }

    const aulasLab = await AulaVirtual.find(query)
      .populate('docenteTutor', 'nombres apellidos correo telefono')
      .populate('estudiante', 'nombres apellidos correo cedula telefono estado')
      .select('-__v')
      .sort({ createdAt: -1 });

    if (filtros.tipo === 'laboral') {
      return aulasLab;
    }

    const aulasConv = await AulaConvalidacion.find(query)
      .populate('docenteTutor', 'nombres apellidos correo telefono')
      .populate('estudiante', 'nombres apellidos correo cedula telefono estado')
      .select('-__v')
      .sort({ createdAt: -1 });

    return [...aulasLab, ...aulasConv].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  },

  async obtenerAulaPorId(id) {
    let aula = await AulaVirtual.findById(id)
      .populate('docenteTutor', 'nombres apellidos correo telefono')
      .populate('estudiante', 'nombres apellidos correo cedula telefono estado')
      .select('-__v');

    if (!aula) {
      aula = await AulaConvalidacion.findById(id)
        .populate('docenteTutor', 'nombres apellidos correo telefono')
        .populate('estudiante', 'nombres apellidos correo cedula telefono estado')
        .select('-__v');
    }

    if (!aula) {
      throw errorHttp('Aula virtual no encontrada', 404);
    }
    return aula;
  },

  async actualizarAula(id, datos) {
    const { aula, esConvalidacion } = await buscarAulaPorIdCualquierTipo(id);
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    if (datos.nombre !== undefined) {
      aula.nombre = esConvalidacion
        ? validarNombreAulaConvalidacion(datos.nombre)
        : validarLongitudTexto(datos.nombre, { campo: 'nombre', min: 3, max: 120 });
    }
    if (datos.periodo !== undefined) {
      aula.periodo = validarLongitudTexto(datos.periodo, { campo: 'periodo', min: 4, max: 30 });
    }
    if (datos.fechaFin) {
      const fFin = new Date(datos.fechaFin);
      if (isNaN(fFin.getTime()) || fFin < aula.fechaInicio) {
        throw errorHttp('La fecha limite debe ser valida y no anterior al inicio', 400);
      }
      aula.fechaFin = fFin;
    }

    if (datos.docenteTutor) {
      const tutor = await Usuario.findById(datos.docenteTutor);
      if (!tutor || tutor.rol !== ROLES.DOCENTE) {
        throw errorHttp('El nuevo docente tutor asignado no es valido', 400);
      }
      aula.docenteTutor = tutor._id;
    }

    await aula.save();
    return await this.obtenerAulaPorId(id);
  },

  async cambiarEstadoAula(id, nuevoEstado) {
    if (!Object.values(ESTADOS_AULA).includes(nuevoEstado)) {
      throw errorHttp(`Estado no valido. Permitidos: ${Object.values(ESTADOS_AULA).join(', ')}`, 400);
    }

    const { aula } = await buscarAulaPorIdCualquierTipo(id);
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    aula.estado = nuevoEstado;
    await aula.save();
    return await this.obtenerAulaPorId(id);
  }
};
