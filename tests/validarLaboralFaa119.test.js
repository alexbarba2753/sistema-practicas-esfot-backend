import { describe, it, expect, jest, afterEach } from '@jest/globals';
import { validarFormularioLaboralCompleto } from '../src/domain/utils/validarLaboralFaa119.js';
import { documentParserService } from '../src/application/services/documentParserService.js';
import { expedienteService } from '../src/application/services/expedienteService.js';
import { actividadService } from '../src/application/services/actividadService.js';
import { AulaVirtual } from '../src/infrastructure/database/models/AulaVirtual.js';
import { FormularioPendiente } from '../src/infrastructure/database/models/FormularioPendiente.js';

describe('Validaciones especializadas F_AA_119 Practicas Laborales', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const baseFormulario = () => ({
    carrera: '(RRA20) Desarrollo de Software',
    modalidadEstudio: 'PRESENCIAL',
    creditosAprobados: 51,
    totalHoras: 240,
    datosEstudiante: {
      nombresApellidos: 'Juan Carlos Perez Lopez',
      cedula: '1723456784'
    },
    declaracionResponsabilidad: {
      nombresApellidos: 'Juan Carlos Perez Lopez',
      cedula: '1723456784'
    },
    entidadReceptora: {
      razonSocial: 'TECH SOLUTIONS S.A.',
      ruc: '1790011223001',
      direccion: 'Av. Amazonas N34-12',
      correo: 'contacto@techsolutions.ec',
      ciudad: 'Quito',
      telefono: '022345678',
      celular: '0998765432',
      tipoEntidad: 'PRIVADA',
      responsable: 'Ing. Carlos Mendoza',
      cedulaResponsable: '1710013937',
      areaAsignada: 'Sistemas e Innovacion',
      campoAmplio: 'TECNOLOGIAS DE LA INFORMACION Y LA COMUNICACION (TIC)',
      campoEspecifico: 'Tecnologías de la información y la comunicación (TIC)'
    },
    fechasPractica: {
      fechaInicio: '01/04/2026',
      fechaFin: '31/05/2026'
    },
    horarioSemanal: {
      horasSemanales: 30,
      horasProyectadas: 240
    },
    evaluacionCualitativa: {
      asistenciaPuntualidad: 'Excelente',
      desempeno: 'Excelente',
      motivacion: 'Muy Buena',
      conocimientosDestrezas: 'Excelente'
    },
    contenidoIa: {
      asignaturasUtilidad: '* Programación (TDSD214):\n - APIs REST.',
      principalesActividades: '* Desarrollo de endpoints.',
      habilidadesAdquiridas: '* Arquitectura modular.',
      observacionesTemas: '* Se investigó Jest y Swagger.'
    }
  });

  const estudianteDb = {
    nombres: 'Juan Carlos',
    apellidos: 'Perez Lopez',
    cedula: '1723456784'
  };

  const aulaBase = {
    modalidad: 'laboral',
    carrera: '(RRA20) Desarrollo de Software',
    horasRequeridas: 240
  };

  it('aprueba un formulario F_AA_119 completo y coherente sin redundancias en la respuesta', () => {
    const res = validarFormularioLaboralCompleto({
      formulario: baseFormulario(),
      aula: aulaBase,
      estudianteDb,
      resumenHoras: { horasAprobadas: 240, cumplioRequisito: true }
    });

    expect(res.valido).toBe(true);
    expect(res.totalErrores).toBe(0);
    expect(res).not.toHaveProperty('resumenTexto');
    expect(res).not.toHaveProperty('faltantesPorSeccion');
  });

  it('detecta errores de formato, fechas invertidas, bitacora incompleta y cruces entre PDFs', () => {
    const f = baseFormulario();
    f.entidadReceptora.ruc = '12345';
    f.entidadReceptora.correo = 'correo-malo';
    f.entidadReceptora.cedulaResponsable = '1723456780';
    f.fechasPractica = { fechaInicio: '31/05/2026', fechaFin: '01/04/2026' };
    f.evaluacionCualitativa.desempeno = 'Invalido';

    const evalDocs = documentParserService.evaluarDocumentosLaborales(
      'Yo, Carlos Mendoza, en mi calidad de Gerente de OTRA EMPRESA S.A., a petición del interesado: CERTIFICO: Que, el señor Juan Perez con cédula No. 1723456784 desde el 1 de abril hasta el 31 de mayo de 2026 con una dedicación de 6 horas diarias, completando un total de 240 horas.',
      'Por medio del presente, yo Juan Perez, con cédula Nº 1710013937, solicito autorizar: INSTITUCIÓN / EMPRESA RECEPTORA: TECH SOLUTIONS S.A.\nPERÍODO: 1 de abril hasta el 15 de junio de 2026.',
      estudianteDb
    );

    const res = validarFormularioLaboralCompleto({
      formulario: f,
      aula: aulaBase,
      estudianteDb,
      resumenHoras: { horasAprobadas: 120, cumplioRequisito: false },
      evaluacionDocumentos: evalDocs
    });

    expect(res.valido).toBe(false);
    const mensajes = res.erroresPorSeccion.flatMap((g) => g.campos.map((c) => c.mensaje));
    expect(res.erroresPorSeccion[0].campos[0]).not.toHaveProperty('texto');
    expect(res.erroresPorSeccion[0].campos[0]).not.toHaveProperty('seccion');
    expect(mensajes.some((m) => m.includes('RUC'))).toBe(true);
    expect(mensajes.some((m) => m.includes('debe ser posterior a la fecha de inicio'))).toBe(true);
    expect(mensajes.some((m) => m.includes('100% de las horas pactadas en bitácora'))).toBe(true);
    expect(mensajes.some((m) => m.includes('no coincide con la de Solicitud de Prácticas'))).toBe(true);
    expect(res.advertencias.length).toBeGreaterThan(0);
  });

  it('procesarDocumentosCreacionAulaLaboral no bloquea por inconsistencias y genera avisos de lectura para el estudiante', async () => {
    jest
      .spyOn(documentParserService, 'extraerTexto')
      .mockResolvedValueOnce('Texto escaneado incompleto sin fechas ni horas')
      .mockResolvedValueOnce('Solicitud incompleta');

    const res = await documentParserService.procesarDocumentosCreacionAulaLaboral(
      { originalname: 'carta.pdf', mimetype: 'application/pdf', buffer: Buffer.from('pdf1') },
      { originalname: 'solicitud.pdf', mimetype: 'application/pdf', buffer: Buffer.from('pdf2') }
    );

    expect(res.avisosLectura.length).toBeGreaterThan(0);
    expect(res.avisosLectura.some((a) => a.includes('Carta de Aceptación'))).toBe(true);
  });

  it('exige IA obligatoria, validar-formulario y maximo 1 error antes de entregar expediente laboral', async () => {
    const mockAula = {
      _id: 'aulaLab1',
      estudiante: { _id: 'est1', nombres: 'Juan Carlos', apellidos: 'Perez Lopez', cedula: '1723456784' },
      docenteTutor: 'doc1',
      modalidad: 'laboral',
      carrera: '(RRA20) Desarrollo de Software',
      horasRequeridas: 240,
      fechaInicio: new Date('2026-04-01T00:00:00Z'),
      fechaFin: new Date('2026-05-31T00:00:00Z'),
      expedienteEntregado: false,
      save: jest.fn().mockResolvedValue(true)
    };
    const mockForm = {
      _id: 'formLab1',
      aulaVirtual: 'aulaLab1',
      estado: 'borrador',
      carrera: '(RRA20) Desarrollo de Software',
      modalidadEstudio: 'PRESENCIAL',
      creditosAprobados: 90,
      totalHoras: 240,
      validadoPorEstudiante: false,
      datosEstudiante: { nombresApellidos: 'Juan Carlos Perez Lopez', cedula: '1723456784' },
      declaracionResponsabilidad: { nombresApellidos: 'Juan Carlos Perez Lopez', cedula: '1723456784' },
      entidadReceptora: {
        razonSocial: 'TECH SOLUTIONS S.A.',
        ruc: '1790011223001',
        direccion: 'Av. Amazonas N34-12',
        correo: 'info@techsolutions.ec',
        ciudad: 'Quito',
        telefono: '022345678',
        celular: '0998765432',
        tipoEntidad: 'PRIVADA',
        responsable: 'Carlos Mendoza',
        cedulaResponsable: '1710013937',
        areaAsignada: 'Sistemas',
        campoAmplio: 'TIC',
        campoEspecifico: 'TIC'
      },
      horarioSemanal: { horasSemanales: 40 },
      fechasPractica: { fechaInicio: '01/04/2026', fechaFin: '31/05/2026' },
      contenidoIa: {
        asignaturasUtilidad: '* Programación (TDSD214)\n - APIs',
        principalesActividades: '* Se desarrolló backend.',
        habilidadesAdquiridas: '* Se fortaleció arquitectura.',
        observacionesTemas: '* Se aplicó Jest.'
      },
      evaluacionCualitativa: {
        asistenciaPuntualidad: 'Excelente',
        desempeno: 'Excelente',
        motivacion: 'Excelente',
        conocimientosDestrezas: 'Excelente'
      },
      seguimientoTutor: {},
      resolucionComision: {},
      save: jest.fn().mockResolvedValue(true)
    };

    jest.spyOn(AulaVirtual, 'findById').mockImplementation(() => {
      const q = Promise.resolve(mockAula);
      q.populate = () => q;
      return q;
    });
    jest.spyOn(FormularioPendiente, 'findOne').mockResolvedValue(mockForm);
    jest.spyOn(actividadService, 'calcularHorasAula').mockResolvedValue({ horasAprobadas: 240, cumplioRequisito: true });

    await expect(expedienteService.entregarExpediente('aulaLab1', 'est1')).rejects.toThrow('borrador con IA');

    mockForm.fechaGeneracionIa = new Date('2026-06-01T00:00:00Z');
    await expect(expedienteService.entregarExpediente('aulaLab1', 'est1')).rejects.toThrow('validar-formulario');

    mockForm.validadoPorEstudiante = true;
    mockForm.entidadReceptora.telefono = 'N/A';
    mockForm.entidadReceptora.celular = 'N/A';
    await expect(expedienteService.entregarExpediente('aulaLab1', 'est1')).rejects.toThrow('máximo permitido: 1');

    mockForm.entidadReceptora.telefono = '022345678';
    const entrega = await expedienteService.entregarExpediente('aulaLab1', 'est1');
    expect(entrega.success).toBe(true);
    expect(mockForm.resolucionComision.fechaRevisionEntidad).toEqual(mockAula.fechaEntregaExpediente);
  });

  it('permite actualizar observacionesPlan (G74) y observacionesMejora (A88) en F_AA_119 por estudiante y docente', async () => {
    const mockAula = {
      _id: 'aulaLab2',
      estudiante: { _id: 'est1', nombres: 'Juan', apellidos: 'Perez', cedula: '1723456784' },
      docenteTutor: 'doc1',
      modalidad: 'laboral',
      estado: 'abierta',
      expedienteEntregado: false,
      save: jest.fn().mockResolvedValue(true)
    };
    const mockForm = {
      _id: 'formLab2',
      aulaVirtual: 'aulaLab2',
      tipoAula: 'laboral',
      modalidad: 'laboral',
      estado: 'borrador',
      seguimientoTutor: {},
      save: jest.fn().mockResolvedValue(true)
    };

    jest.spyOn(AulaVirtual, 'findById').mockImplementation(() => {
      const q = Promise.resolve(mockAula);
      q.populate = () => q;
      return q;
    });
    jest.spyOn(AulaVirtual, 'findOne').mockImplementation(() => {
      const q = Promise.resolve(mockAula);
      q.populate = () => q;
      return q;
    });
    jest.spyOn(FormularioPendiente, 'findOne').mockResolvedValue(mockForm);

    const resEst = await expedienteService.actualizarFormularioPendiente('aulaLab2', 'est1', {
      seguimientoTutor: {
        observacionesPlan: 'Observación G74 editada por estudiante',
        observacionesMejora: 'Acción de mejora A88 editada por estudiante'
      }
    });
    expect(resEst.seguimientoTutor.observacionesPlan).toBe('Observación G74 editada por estudiante');
    expect(resEst.seguimientoTutor.observacionesMejora).toBe('Acción de mejora A88 editada por estudiante');

    const resDoc = await expedienteService.actualizarFormularioPendienteDocente('aulaLab2', 'doc1', {
      seguimientoTutor: {
        observacionesPlan: 'Observación G74 actualizada por docente',
        observacionesMejora: 'Acción de mejora A88 actualizada por docente'
      }
    });
    expect(resDoc.seguimientoTutor.observacionesPlan).toBe('Observación G74 actualizada por docente');
    expect(resDoc.seguimientoTutor.observacionesMejora).toBe('Acción de mejora A88 actualizada por docente');
  });
});
