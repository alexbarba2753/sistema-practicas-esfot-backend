import { jest, describe, it, expect, afterEach } from '@jest/globals';
import ExcelJS from 'exceljs';
import { adminOrchestrator } from '../src/application/orchestrators/adminOrchestrator.js';
import {
  formatearFormularioConvalidacionFcp001aDto,
  formatearFormularioLaboralFaa119Dto
} from '../src/application/dtos/index.js';
import { estudianteOrchestrator } from '../src/application/orchestrators/estudianteOrchestrator.js';
import { docenteOrchestrator } from '../src/application/orchestrators/docenteOrchestrator.js';
import { aulaService } from '../src/application/services/aulaService.js';
import { expedienteService } from '../src/application/services/expedienteService.js';
import { excelService } from '../src/application/services/excelService.js';
import { documentParserService } from '../src/application/services/documentParserService.js';
import { emailAdapter } from '../src/infrastructure/adapters/emailAdapter.js';
import { Usuario } from '../src/infrastructure/database/models/Usuario.js';
import { AulaVirtual } from '../src/infrastructure/database/models/AulaVirtual.js';
import { AulaConvalidacion } from '../src/infrastructure/database/models/AulaConvalidacion.js';
import { FormularioPendiente } from '../src/infrastructure/database/models/FormularioPendiente.js';
import { FormularioAprobacion } from '../src/infrastructure/database/models/FormularioAprobacion.js';
import { FuenteInstitucional } from '../src/infrastructure/database/models/FuenteInstitucional.js';

describe('Flujo completo de aulas temporales de Convalidacion (FCP_001A + Certificado PDF)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('debe permitir crear multiples aulas de convalidacion y enviar correo de notificacion', async () => {
    const tutor = { _id: 'doc1', rol: 'docente', nombres: 'Lorena', apellidos: 'Chulde', correo: 'lorena@epn.edu.ec' };
    const alumno = { _id: 'est1', rol: 'estudiante', nombres: 'Iván Andrés', apellidos: 'Panchi Chávez', cedula: '1754768990', correo: 'ivan@epn.edu.ec' };

    jest.spyOn(Usuario, 'findById').mockImplementation(async (id) => (id === 'doc1' ? tutor : alumno));
    jest.spyOn(emailAdapter, 'enviarCorreoCreacionAula').mockResolvedValue({ enviado: true, statusCode: 202 });
    jest.spyOn(documentParserService, 'validarDocumentosConvalidacion').mockResolvedValue({
      datosExcel: {
        seccion1y2Marcas: ['A14'],
        estudianteNombre: 'Iván Andrés Panchi Chávez',
        cedula: '1754768990',
        correo: 'ivan.panchi@epn.edu.ec',
        documentacionSoporte: 'Se adjunta certificado PDF.',
        razonSocial: 'Udemy',
        ruc: 'N/A',
        direccion: '600 Harrison St',
        ciudad: 'Estados Unidos',
        telefonoInst: 'N/A',
        celularInst: 'N/A',
        correoInst: 'N/A',
        tipoInstitucion: 'ORGANISMO INTERNACIONAL',
        campoAmplio: 'EDUCACION',
        campoEspecifico: 'Educación',
        codigoProyecto: 'N/A',
        nombreProyecto: 'N/A',
        resumenActividades: 'Curso HTML y CSS.',
        contribucionConocimientos: 'Aporta al desarrollo web.',
        resultadosAprendizaje: 'Interfaces web.',
        asignaturasMalla: 'Desarrollo de Aplicaciones Web (TDSD414).',
        fechaInicio: new Date('2025-10-15T00:00:00Z'),
        fechaFin: new Date('2025-10-15T00:00:00Z'),
        horasSolicitadas: 3.5,
        fechaDeclaracion: new Date('2026-01-19T00:00:00Z')
      },
      textoCertificado: 'CERTIFICADO ANDRES PANCHI 3.5 horas',
      certificadoAnalisis: { horasMaximas: 3.5 }
    });

    jest.spyOn(AulaConvalidacion.prototype, 'save').mockResolvedValue(true);
    jest.spyOn(FormularioPendiente, 'findOneAndUpdate').mockResolvedValue({ _id: 'formConv1' });
    jest.spyOn(aulaService, 'obtenerAulaPorId').mockResolvedValue({
      _id: 'convAula1',
      nombre: 'Convalidación ESFOT',
      modalidad: 'laboral',
      horasRequeridas: 3.5
    });

    const archivos = {
      formularioFcp001a: [{ originalname: 'fcp.xlsx', mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('x') }],
      certificado: [{ originalname: 'cert.pdf', mimetype: 'application/pdf', buffer: Buffer.from('y') }]
    };

    await expect(
      adminOrchestrator.crearAulaConvalidacion(
        { nombre: 'Convalidación Curso HTML 2026-B', periodo: '2026-B', modalidad: 'laboral', carrera: 'Desarrollo de Software', docenteTutor: 'doc1', estudiante: 'est1' },
        archivos
      )
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      adminOrchestrator.crearAulaConvalidacion(
        { nombre: 'Convalidación ESFOT', periodo: '2026-B', modalidad: 'comunitario', carrera: 'Desarrollo de Software', docenteTutor: 'doc1', estudiante: 'est1' },
        archivos
      )
    ).rejects.toMatchObject({ statusCode: 400 });

    const res1 = await adminOrchestrator.crearAulaConvalidacion(
      { nombre: 'Convalidación ESFOT', periodo: '2026-B', modalidad: 'laboral', carrera: 'Desarrollo de Software', docenteTutor: 'doc1', estudiante: 'est1' },
      archivos
    );
    const res2 = await adminOrchestrator.crearAulaConvalidacion(
      { nombre: 'Convalidación ESFOT', periodo: '2026-B', modalidad: 'servicioComunitario', carrera: 'Desarrollo de Software', docenteTutor: 'doc1', estudiante: 'est1' },
      archivos
    );

    expect(res1._id).toBe('convAula1');
    expect(res2.horasRequeridas).toBe(3.5);
    expect(emailAdapter.enviarCorreoCreacionAula).toHaveBeenCalledTimes(4);
  });

  it('debe mejorar la Seccion 6 con IA usando el borrador del estudiante y el certificado PDF', async () => {
    jest.spyOn(AulaConvalidacion, 'findById').mockResolvedValue({
      _id: 'convAula1',
      estudiante: 'est1',
      modalidad: 'laboral',
      carrera: 'Desarrollo de Software',
      horasRequeridas: 12,
      expedienteEntregado: false,
      datosInstitucion: { razonSocial: 'Platzi' },
      certificadoPdf: { textoExtraido: 'Platzi certifica a ANDRES PANCHI curso de WINDSURF 12 horas de teoria y practica' }
    });

    const mockFormulario = {
      _id: 'formConv1',
      aulaVirtual: 'convAula1',
      estado: 'borrador',
      entidadReceptora: { razonSocial: 'Platzi' },
      contenidoIa: {
        resumenActividades: 'Curso de Windsurf AI y uso de Cascade.',
        contribucionConocimientos: 'Fortalecio competencias digitales.',
        resultadosAprendizaje: 'Uso de IA en desarrollo de software.',
        asignaturasMalla: 'Programacion (TDSD214).'
      },
      save: jest.fn().mockResolvedValue(true)
    };
    jest.spyOn(FormularioPendiente, 'findOne').mockResolvedValue(mockFormulario);
    jest.spyOn(FuenteInstitucional, 'find').mockResolvedValue([]);

    const res = await estudianteOrchestrator.mejorarFormularioConvalidacionIA('convAula1', 'est1');

    expect(res.success).toBe(true);
    expect(mockFormulario.contenidoIa.resumenActividades.length).toBeGreaterThan(40);
    expect(mockFormulario.contenidoIa.contribucionConocimientos).toMatch(/desarrollo de software|perfil de egreso|formaci[oó]n/i);
    expect(mockFormulario.documentacionSoporte).toContain('Certificado de Prácticas Pre-Profesionales - Platzi -');
    expect(mockFormulario.save).toHaveBeenCalledTimes(1);
  }, 15000);

  it('debe validar por estudiante/docente, permitir edicion admin libre tras cierre y generar Excel completo', async () => {
    const aulaDoc = {
      _id: 'convAula1',
      nombre: 'Convalidación ESFOT',
      periodo: '2026-B',
      carrera: 'Desarrollo de Software',
      estudiante: { _id: 'est1', nombres: 'Byron', apellidos: 'Loarte', cedula: '1754768990', correo: 'byron@epn.edu.ec', telefono: '0985510920' },
      docenteTutor: { _id: 'doc1', nombres: 'Fernando', apellidos: 'Gomez', correo: 'fernando@epn.edu.ec' },
      modalidad: 'servicioComunitario',
      horasRequeridas: 96,
      fechaInicio: new Date('2025-07-10T00:00:00Z'),
      fechaFin: new Date('2026-01-06T00:00:00Z'),
      estado: 'abierta',
      expedienteEntregado: false,
      certificadoPdf: { textoExtraido: 'CERTIFICADO DE SERVICIO COMUNITARIO BYRON LOARTE 96 HORAS', horasDetectadas: 96 },
      save: jest.fn().mockResolvedValue(true)
    };
    const formDoc = {
      _id: 'formConv1',
      aulaVirtual: 'convAula1',
      estudiante: 'est1',
      modalidad: 'servicioComunitario',
      tipoAula: 'convalidacion',
      carrera: '(RRA20) Desarrollo de Software',
      documentacionSoporte: 'Certificado de Prácticas de Servicio Comunitario - EPN - Secretaría General (96 horas)',
      totalHoras: 96,
      estado: 'borrador',
      validadoPorEstudiante: false,
      validadoPorDocente: false,
      seccion1y2Marcas: ['F14'],
      datosEstudiante: { nombresApellidos: 'Byron Loarte', cedula: '1754768990', correo: 'byron@epn.edu.ec', telefono: 'N/A', celular: '0985510920' },
      fechasConvalidacion: { fechaInicio: '10/07/2025', fechaFin: '06/01/2026', horasSolicitadasRaw: '96' },
      declaracionResponsabilidad: { nombresApellidos: 'Byron Loarte', cedula: '1754768990', fecha: '06/01/2026' },
      entidadReceptora: { razonSocial: 'EPN - Secretaría General', areaAsignada: 'Secretaría General', ruc: '1760005620001', direccion: 'Ladron de Guevara', ciudad: 'Quito', telefono: '022976300', celular: '0990000000', correo: 'info@epn.edu.ec', tipoEntidad: 'PUBLICA', campoAmplio: 'TIC', campoEspecifico: 'TIC', codigoProyecto: 'N/A', nombreProyecto: 'N/A' },
      contenidoIa: { resumenActividades: 'Resumen', contribucionConocimientos: 'Contribucion', resultadosAprendizaje: 'Resultados', asignaturasMalla: 'Programacion (TDSD214).' },
      seguimientoTutor: {},
      resolucionComision: {},
      toObject: function () { return { ...this }; },
      save: jest.fn().mockResolvedValue(true)
    };

    jest.spyOn(AulaVirtual, 'findById').mockResolvedValue(null);
    jest.spyOn(AulaVirtual, 'findOne').mockResolvedValue(null);
    jest.spyOn(AulaConvalidacion, 'findById').mockImplementation(() => {
      const q = Promise.resolve(aulaDoc);
      q.populate = () => q;
      return q;
    });
    jest.spyOn(AulaConvalidacion, 'findOne').mockImplementation(() => {
      const q = Promise.resolve(aulaDoc);
      q.populate = () => q;
      return q;
    });
    jest.spyOn(FormularioPendiente, 'findOne').mockResolvedValue(formDoc);
    jest.spyOn(Usuario, 'findById').mockResolvedValue({ _id: 'admin1', nombres: 'Admin', apellidos: 'CPP' });

    // 1. Estudiante no puede entregar si no ejecuto la mejora con IA
    await expect(estudianteOrchestrator.entregarExpediente('convAula1', 'est1')).rejects.toThrow('mejora con IA');

    // 2. Con IA ejecutada pero sin validar-formulario tampoco puede entregar
    formDoc.fechaGeneracionIa = new Date('2026-01-07T00:00:00Z');
    await expect(estudianteOrchestrator.entregarExpediente('convAula1', 'est1')).rejects.toThrow('validar-formulario');

    // 3. Estudiante corre validar-formulario; si tiene mas de 1 error se bloquea entrega
    formDoc.entidadReceptora.telefono = 'N/A';
    formDoc.entidadReceptora.celular = 'N/A';
    const valConErrores = await estudianteOrchestrator.validarFormularioConvalidacion('convAula1', 'est1');
    expect(valConErrores.totalErrores).toBe(2);
    expect(formDoc.validadoPorEstudiante).toBe(true);
    await expect(estudianteOrchestrator.entregarExpediente('convAula1', 'est1')).rejects.toThrow('máximo permitido: 1');

    // 4. Al corregir y quedar con <= 1 error ya permite entregar
    formDoc.entidadReceptora.telefono = '022976300';
    const valUnError = await estudianteOrchestrator.validarFormularioConvalidacion('convAula1', 'est1');
    expect(valUnError.totalErrores).toBe(1);
    const entrega = await estudianteOrchestrator.entregarExpediente('convAula1', 'est1');
    expect(entrega.success).toBe(true);
    expect(aulaDoc.expedienteEntregado).toBe(true);
    expect(formDoc.estado).toBe('en_revision');

    // 3. Docente no puede aprobar antes de validar y completar Seccion 9
    await expect(
      docenteOrchestrator.cerrarPractica('convAula1', 'doc1', { dictamen: 'Aprobado' })
    ).rejects.toThrow('Seccion 9');

    // 4. Docente completa Seccion 9 y 11 azul (con fechaRecepcionTutor), valida y aprueba
    const evalSec9 = await docenteOrchestrator.evaluarSeguimientoDocente('convAula1', 'doc1', {
      unidadAcademica: 'ESFOT',
      contribuyoConocimientos: true,
      contribuyoResultadosAprendizaje: true,
      validoActividades: true,
      analisisRecomendaciones: 'Certificado verificado correctamente.',
      horasValidadasSugeridas: 96,
      fechaRecepcionTutor: '08/01/2026',
      fechaRevisionTutor: '09/01/2026'
    });
    expect(evalSec9.success).toBe(true);
    expect(formDoc.seguimientoTutor.completadoPorTutor).toBe(true);
    expect(formDoc.estado).toBe('pendiente_comision');

    await expect(
      docenteOrchestrator.cerrarPractica('convAula1', 'doc1', { dictamen: 'Aprobado' })
    ).rejects.toThrow('validar-formulario');

    const valDoc = await docenteOrchestrator.validarFormularioConvalidacion('convAula1', 'doc1');
    expect(valDoc.validadoPorDocente).toBe(true);

    const aprobDocente = await docenteOrchestrator.cerrarPractica('convAula1', 'doc1', { dictamen: 'Aprobado' });
    expect(aprobDocente.success).toBe(true);
    expect(formDoc.estado).toBe('aprobado_docente');

    // 5. Admin valida como ultima barrera, llena campos verdes (Seccion 10 y 11), da veredicto final y sigue pudiendo editar tras cierre
    const valAdmin = await adminOrchestrator.validarFormularioConvalidacion('convAula1', 'admin1');
    expect(valAdmin.success).toBe(true);
    expect(valAdmin.totalErrores).toBe(valDoc.totalErrores);
    expect(valAdmin.validadoPorDocente).toBe(true);

    const comLlena = await adminOrchestrator.llenarComisionFormulario('convAula1', 'admin1', {
      horasAprobadas: 96,
      observacionesComision: 'Aprobado en sesion ordinaria CPP.',
      fechaRecepcionComision: '10/01/2026',
      fechaAprobacionComision: '12/01/2026',
      nombrePresidenteComision: 'Ing. Presidente CPP',
      fechaRecepcionDecano: '13/01/2026',
      fechaAutorizacionDecano: '14/01/2026',
      nombreDecano: 'MSc. Director ESFOT'
    });
    expect(comLlena.success).toBe(true);
    expect(formDoc.resolucionComision.completadoPorAdmin).toBe(true);

    jest.spyOn(FormularioAprobacion, 'findOneAndUpdate').mockResolvedValue({ ...formDoc, estado: 'aprobado' });
    jest.spyOn(FormularioPendiente, 'deleteOne').mockResolvedValue({ deletedCount: 1 });
    jest.spyOn(emailAdapter, 'enviarCorreoAprobacionFinal').mockResolvedValue({ enviado: true, statusCode: 202 });

    // Si intenta aprobar sin enviar el PDF primero debe bloquear con 400
    await expect(
      adminOrchestrator.dictamenFinalComision('convAula1', 'admin1', {
        dictamen: 'Aprobado',
        observaciones: 'Convalidacion aprobada por la CPP.'
      })
    ).rejects.toThrow('enviar-formulario-pdf');

    // Al marcar pdfEnviado (tras enviar-formulario-pdf) ya permite el veredicto final
    formDoc.resolucionComision.pdfEnviado = true;

    const dictamenAdmin = await adminOrchestrator.dictamenFinalComision('convAula1', 'admin1', {
      dictamen: 'Aprobado',
      observaciones: 'Convalidacion aprobada por la CPP.'
    });
    expect(dictamenAdmin.success).toBe(true);
    expect(dictamenAdmin.aulaEstado).toBe('cerrada');

    // Admin puede actualizar libremente incluso con aula cerrada (sobre FormularioAprobacion)
    jest.spyOn(FormularioPendiente, 'findOne').mockResolvedValue(null);
    const formAprobadoDoc = { ...formDoc, estado: 'aprobado', save: jest.fn().mockResolvedValue(true) };
    jest.spyOn(FormularioAprobacion, 'findOne').mockResolvedValue(formAprobadoDoc);

    const actAdmin = await adminOrchestrator.actualizarComisionFormulario('convAula1', 'admin1', {
      nombreDecano: 'PhD. Director Actualizado',
      fechaAutorizacionDecano: '15/01/2026'
    });
    expect(actAdmin.success).toBe(true);
    expect(formAprobadoDoc.resolucionComision.nombreDecano).toBe('PhD. Director Actualizado');

    const descAdmin = await adminOrchestrator.descargarInforme('convAula1', 'admin1');
    expect(descAdmin.filename).toBe('FCP_001A_Convalidacion_Comunitario_1754768990.xlsx');
    expect(descAdmin.buffer.length).toBeGreaterThan(1000);
  });

  it('debe generar el Excel FCP_001A desde plantilla limpia copiando secciones 1-10', async () => {
    const { buffer, filename } = await excelService.generarExcelInformeConvalidacionFcp001a({
      aula: {
        carrera: '(RRA20) Desarrollo de Software',
        modalidad: 'laboral',
        fechaInicio: new Date('2025-12-26T00:00:00Z'),
        fechaFin: new Date('2025-12-26T00:00:00Z'),
        horasRequeridas: 12
      },
      estudiante: {
        nombres: 'Iván Andrés',
        apellidos: 'Panchi Chávez',
        cedula: '1754768990',
        correo: 'ivan.panchi@epn.edu.ec',
        telefono: '0985510920'
      },
      docente: {
        nombres: 'Lorena Elizabeth',
        apellidos: 'Chulde Obando'
      },
      formularioPendiente: {
        seccion1y2Marcas: ['A14'],
        documentacionSoporte: 'Se adjunta certificado Windsurf en PDF.',
        totalHoras: 12,
        fechaDeclaracion: new Date('2026-01-19T00:00:00Z'),
        datosEstudiante: {
          correo: 'ivan.panchi@epn.edu.ec / ivan.personal@gmail.com',
          telefono: '',
          celular: '0985510920'
        },
        entidadReceptora: {
          razonSocial: 'Platzi - Escuela de Software',
          areaAsignada: 'Escuela de Software',
          ruc: 'N/A',
          direccion: 'Carrera 7 #71-21',
          ciudad: 'Bogotá, Colombia',
          telefono: '022555123',
          celular: '0991112233',
          correo: 'info@platzi.com',
          tipoEntidad: 'ORGANISMO INTERNACIONAL',
          campoAmplio: 'EDUCACION',
          campoEspecifico: 'Educación',
          codigoProyecto: 'N/A',
          nombreProyecto: 'N/A'
        },
        contenidoIa: {
          resumenActividades: '• Resumen mejorado con IA.',
          contribucionConocimientos: '* Contribucion mejorada.',
          resultadosAprendizaje: '* Resultados mejorados.',
          asignaturasMalla: '* Programación (TDSD214)\n - Desarrollo y pruebas de software.'
        },
        seguimientoTutor: {
          completadoPorTutor: true,
          unidadAcademica: 'ESFOT',
          observacionesPlan: 'Validado por tutor EPN.',
          horasValidadasSugeridas: 12,
          fechaRecepcionTutor: new Date('2026-01-20T00:00:00Z'),
          fechaRevisionTutor: new Date('2026-01-21T00:00:00Z'),
          evaluacionCualitativaTutor: {
            recomiendaEntidad: true,
            aportaPerfilEgreso: true,
            recomiendaAprobacion: true
          }
        },
        resolucionComision: {
          avalaAprobacion: true,
          completadoPorAdmin: true,
          horasAprobadasLaborales: 12,
          observacionesComision: 'Aprobado en sesion CPP.',
          fechaRecepcionComision: new Date('2026-01-22T00:00:00Z'),
          fechaResolucion: new Date('2026-01-25T00:00:00Z'),
          nombrePresidenteComision: 'Ing. Eduardo Mauricio Vásquez Falcones, MSc.',
          fechaRecepcionDecano: new Date('2026-01-26T00:00:00Z'),
          fechaAutorizacionDecano: new Date('2026-01-27T00:00:00Z'),
          nombreDecano: 'Dra. Ing. Eliana Jiménez Álvaro'
        }
      }
    });

    expect(filename).toBe('FCP_001A_Convalidacion_Laboral_1754768990.xlsx');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const ws = wb.getWorksheet('FORMULARIO');
    expect(ws.getCell('C5').value).toBe('(RRA20) Desarrollo de Software');
    expect(ws.getCell('A14').value).toBe('X');
    expect(ws.getCell('C26').value).toBe('Iván Andrés Panchi Chávez');
    expect(ws.getCell('C28').value).toEqual({
      text: 'ivan.panchi@epn.edu.ec / ivan.personal@gmail.com',
      hyperlink: 'mailto:ivan.panchi@epn.edu.ec'
    });
    expect(ws.getCell('C28').font.underline).toBe(true);
    expect(ws.getCell('H28').value).toBe('N/A');
    expect(ws.getCell('H28').alignment.horizontal).toBe('center');
    expect(ws.getCell('J28').value).toBe('0985510920');
    expect(ws.getCell('J28').alignment.horizontal).toBe('center');
    expect(ws.getCell('C34').value).toBe('Platzi - Escuela de Software');
    expect(ws.getCell('D38').value).toEqual({
      text: 'info@platzi.com',
      hyperlink: 'mailto:info@platzi.com'
    });
    expect(ws.getCell('D38').alignment.horizontal).toBe('center');
    expect(ws.getCell('D39').font.bold).toBe(true);
    expect(ws.getCell('D39').alignment.horizontal).toBe('center');
    expect(Boolean(ws.getCell('D40').font.bold)).toBe(false);
    expect(ws.getCell('A48').value).toBe('* Resumen mejorado con IA.');
    expect(ws.getRow(48).height).toBeLessThan(40);
    expect(ws.getCell('A54').value).toEqual({
      richText: [
        { font: { name: 'Tahoma', size: 9, bold: true, color: { argb: 'FF000000' } }, text: '* Programación (TDSD214)\n' },
        { font: { name: 'Tahoma', size: 9, color: { argb: 'FF000000' } }, text: ' - Desarrollo y pruebas de software.' }
      ]
    });
    expect(ws.getCell('C58').value).toBe('26/12/2025');
    expect(ws.getCell('H58').value).toBe('26/12/2025');
    expect(ws.getCell('C59').value).toBe('12 horas de Prácticas Pre-Profesionales');
    expect(ws.getCell('B65').value).toBe('19/01/2026');
    expect(ws.getCell('B68').value).toBe('Lorena Elizabeth Chulde Obando');
    expect(ws.getCell('H69').value).toBe('X');
    expect(ws.getCell('A4').font.size).toBe(14);
    expect(ws.getCell('A4').font.bold).toBe(true);
    expect(ws.getCell('A4').alignment.horizontal).toBe('center');
    expect(ws.getCell('C5').font.size).toBe(12);
    expect(ws.getCell('C5').font.bold).toBe(true);
    expect(ws.getCell('A26').font).toMatchObject({ name: 'Tahoma', size: 9, bold: true });
    expect(ws.getCell('A34').font).toMatchObject({ name: 'Tahoma', size: 9, bold: true });
    expect(ws.getCell('A37').font).toMatchObject({ name: 'Tahoma', size: 9, bold: true });
    expect(ws.getCell('A42').font).toMatchObject({ name: 'Tahoma', size: 9, bold: true });
    expect(ws.getCell('C26').font).toMatchObject({ name: 'Tahoma', size: 9, bold: true });
    expect(ws.getCell('C94').alignment.horizontal).toBe('center');
    expect(ws.getCell('C95').alignment.horizontal).toBe('center');
    expect(ws.getCell('A73').value).toBe('Validado por tutor EPN.');
    expect(ws.getCell('E74').value).toBe('12 horas de Prácticas Pre-Profesionales');
    expect(ws.getCell('C78').value).toBe('X');
    expect(ws.getCell('H78').value).toBe('');
    expect(ws.getCell('C79').value).toBe('Se aprueban 12 horas de prácticas preprofesionales. Aprobado en sesion CPP.');
    expect(ws.getCell('C79').alignment.horizontal).toBe('center');
    expect(ws.getCell('C83').value).toBe('20/01/2026');
    expect(ws.getCell('C84').value).toBe('21/01/2026');
    expect(ws.getCell('B88').value).toBe('Lorena Elizabeth Chulde Obando');
    expect(ws.getCell('B88').alignment.horizontal).toBe('center');
    expect(ws.getCell('H83').value).toBe('22/01/2026');
    expect(ws.getCell('H84').value).toBe('25/01/2026');
    expect(ws.getCell('G88').value).toBe('Ing. Eduardo Mauricio Vásquez Falcones, MSc.');
    expect(ws.getCell('G88').alignment.horizontal).toBe('center');
    expect(ws.getCell('F91').value).toBe('26/01/2026');
    expect(ws.getCell('F92').value).toBe('27/01/2026');
    expect(ws.getCell('D96').value).toBe('Dra. Ing. Eliana Jiménez Álvaro');
    expect(ws.getCell('D96').alignment.horizontal).toBe('center');
  });

  it('debe rechazar valores invalidos de dictamen en docente y administrador', async () => {
    const mockAula = {
      _id: 'convAula2',
      docenteTutor: 'doc1',
      estudiante: 'est1',
      modalidad: 'servicioComunitario',
      estado: 'abierta',
      expedienteEntregado: true,
      save: jest.fn().mockResolvedValue(true)
    };
    const mockForm = {
      _id: 'formConv2',
      aulaVirtual: 'convAula2',
      estado: 'en_revision',
      validadoPorDocente: true,
      seguimientoTutor: { completadoPorTutor: true },
      save: jest.fn().mockResolvedValue(true)
    };

    jest.spyOn(AulaVirtual, 'findOne').mockResolvedValue(null);
    jest.spyOn(AulaConvalidacion, 'findOne').mockResolvedValue(mockAula);
    jest.spyOn(AulaVirtual, 'findById').mockResolvedValue(null);
    jest.spyOn(AulaConvalidacion, 'findById').mockResolvedValue(mockAula);
    jest.spyOn(FormularioPendiente, 'findOne').mockResolvedValue(mockForm);

    await expect(
      docenteOrchestrator.cerrarPractica('convAula2', 'doc1', {
        dictamen: 'Aprobadoss',
        observaciones: 'Intento con dictamen mal escrito'
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      adminOrchestrator.dictamenFinalComision('convAula2', 'admin1', {
        dictamen: 'Aprobadoss',
        observaciones: 'Intento con dictamen mal escrito'
      })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('debe validar tope de horasValidadasSugeridas y autorrellenar formato estandar en Seccion 9', async () => {
    const mockAula = {
      _id: 'convAula3',
      docenteTutor: { _id: 'doc1', nombres: 'Byron', apellidos: 'Loarte' },
      estudiante: 'est1',
      modalidad: 'servicioComunitario',
      horasRequeridas: 96,
      estado: 'abierta',
      expedienteEntregado: true,
      certificadoPdf: { horasDetectadas: 96 },
      save: jest.fn().mockResolvedValue(true)
    };
    const mockForm = {
      _id: 'formConv3',
      aulaVirtual: 'convAula3',
      tipoAula: 'convalidacion',
      estado: 'en_revision',
      totalHoras: 80,
      horasCertificado: 96,
      seguimientoTutor: {},
      save: jest.fn().mockResolvedValue(true)
    };

    jest.spyOn(AulaVirtual, 'findOne').mockReturnValue({ populate: jest.fn().mockReturnValue({ populate: jest.fn().mockResolvedValue(null) }) });
    jest.spyOn(AulaConvalidacion, 'findOne').mockReturnValue({
      populate: jest.fn().mockReturnValue({ populate: jest.fn().mockResolvedValue(mockAula) })
    });
    jest.spyOn(FormularioPendiente, 'findOne').mockResolvedValue(mockForm);

    await expect(
      docenteOrchestrator.evaluarSeguimientoDocente('convAula3', 'doc1', {
        horasValidadasSugeridas: 97,
        analisisRecomendaciones: 'Supera el maximo reglamentario de 96 horas.'
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      docenteOrchestrator.evaluarSeguimientoDocente('convAula3', 'doc1', {
        horasValidadasSugeridas: 85,
        analisisRecomendaciones: 'Supera las 80 horas solicitadas por el estudiante.'
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    const resOk = await docenteOrchestrator.evaluarSeguimientoDocente('convAula3', 'doc1', {
      horasValidadasSugeridas: 72,
      analisisRecomendaciones: 'Horas validadas correctamente dentro del limite.'
    });

    expect(resOk.success).toBe(true);
    expect(resOk).not.toHaveProperty('horasValidadasSugeridas');
    expect(resOk).not.toHaveProperty('horasValidadasSugeridasTexto');
    expect(resOk.formulario.seguimientoTutor.horasValidadasSugeridas).toBe(
      '72 horas de Prácticas de Servicio Comunitario'
    );
    expect(resOk.formulario.seguimientoTutor).not.toHaveProperty('horasValidadasSugeridasTexto');
    expect(resOk.formulario.seguimientoTutor).not.toHaveProperty('observacionesMejora');
    expect(mockForm.seguimientoTutor.horasValidadasSugeridasTexto).toBe('72 horas de Prácticas de Servicio Comunitario');
  });

  it('debe separar completamente los campos en DTO de FCP-001A vs F-AA-119', () => {
    const formConvDto = formatearFormularioConvalidacionFcp001aDto(
      {
        _id: 'f1',
        aulaVirtual: 'a1',
        modalidad: 'servicioComunitario',
        tipoAula: 'convalidacion',
        estado: 'borrador',
        totalHoras: 96,
        horarioSemanal: { lunes: [{ horaInicio: '08:00', horaFin: '12:00' }], horasSemanales: 4 },
        creditosAprobados: 90,
        evaluacionCualitativa: { desempeno: 'Excelente' },
        datosEstudiante: { nombresApellidos: 'Juan Perez', cedula: '1723456784' },
        fechasConvalidacion: { fechaInicio: '10/07/2025', fechaFin: '06/01/2026', horasSolicitadasRaw: '96' }
      },
      { modalidad: 'servicioComunitario', carrera: 'Desarrollo de Software' }
    );

    expect(formConvDto.horarioSemanal).toBeUndefined();
    expect(formConvDto.creditosAprobados).toBeUndefined();
    expect(formConvDto.evaluacionCualitativa).toBeUndefined();
    expect(formConvDto.datosPracticante).toBeUndefined();
    expect(formConvDto.fechasConvalidacion.fechaInicio).toBe('10/07/2025');
    expect(formConvDto.fechasConvalidacion).not.toHaveProperty('horasSolicitadasRaw');
    expect(formConvDto.resolucionComision).toHaveProperty('horasAprobadasComunitarias');
    expect(formConvDto.resolucionComision).not.toHaveProperty('horasAprobadasLaborales');

    const formLabDto = formatearFormularioLaboralFaa119Dto(
      {
        _id: 'f2',
        aulaVirtual: 'a2',
        modalidad: 'laboral',
        tipoAula: 'laboral',
        estado: 'borrador',
        totalHoras: 240,
        creditosAprobados: 90,
        horarioSemanal: { horasSemanales: 30, lunes: [{ horaInicio: '08:00', horaFin: '14:00' }] },
        evaluacionCualitativa: { desempeno: 'Excelente' },
        fechasConvalidacion: { fechaInicio: '10/07/2025' },
        seccion1y2Marcas: ['F14']
      },
      { modalidad: 'laboral', carrera: 'Desarrollo de Software' }
    );

    expect(formLabDto.horarioSemanal).toBeDefined();
    expect(formLabDto.horarioSemanal.horasSemanales).toBe(30);
    expect(formLabDto.horarioSemanal).not.toHaveProperty('totalHoras');
    expect(formLabDto).not.toHaveProperty('creditosAprobados');
    expect(formLabDto.datosPracticante.creditosAprobados).toBe(90);
    expect(formLabDto.datosPracticante).not.toHaveProperty('nombreCompleto');
    expect(formLabDto.evaluacionCualitativa.desempeno).toBe('Excelente');
    expect(formLabDto.fechasConvalidacion).toBeUndefined();
    expect(formLabDto.documentacionSoporte).toBeUndefined();
    expect(formLabDto.declaracionResponsabilidad).not.toHaveProperty('fecha');
    expect(formLabDto.seccion1y2Marcas).toBeUndefined();
    expect(formLabDto.datosEstudiante).toBeUndefined();
  });

  it('debe pintar en rojo los placeholders cuando el Excel FCP-001A tiene campos vacios, sin area o fechas no reconocidas', async () => {
    const { buffer } = await excelService.generarExcelInformeConvalidacionFcp001a({
      aula: { carrera: '(RRA20) Desarrollo de Software', modalidad: 'servicioComunitario', horasRequeridas: 0 },
      estudiante: { nombres: 'Juan', apellidos: 'Perez', cedula: '1723456784', correo: 'juan@epn.edu.ec' },
      docente: { nombres: 'Doc', apellidos: 'Tutor' },
      formularioPendiente: {
        totalHoras: 0,
        entidadReceptora: {
          razonSocial: 'EPN',
          ruc: 'INGRESAR RUC',
          telefono: 'N/A',
          celular: ''
        },
        fechasConvalidacion: {
          fechaInicio: 'mayo 2025',
          fechaFin: 'DD/MM/AAAA'
        },
        contenidoIa: {
          resumenActividades: 'INGRESAR RESUMEN DE ACTIVIDADES'
        }
      }
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const ws = wb.getWorksheet('FORMULARIO');
    expect(ws.getCell('C34').value).toBe('EPN - INGRESAR ÁREA');
    expect(ws.getCell('C34').fill.fgColor.argb).toBe('FFFFC7CE');
    expect(ws.getCell('C34').font.color.argb).toBe('FF9C0006');
    expect(ws.getCell('C35').value).toBe('INGRESAR RUC');
    expect(ws.getCell('C35').fill.fgColor.argb).toBe('FFFFC7CE');
    expect(ws.getCell('H37').value).toBe('INGRESAR TELÉFONO');
    expect(ws.getCell('H37').fill.fgColor.argb).toBe('FFFFC7CE');
    expect(ws.getCell('C58').value).toBe('DD/MM/AAAA');
    expect(ws.getCell('C58').fill.fgColor.argb).toBe('FFFFC7CE');
    expect(ws.getCell('A48').value).toBe('INGRESAR RESUMEN DE ACTIVIDADES');
    expect(ws.getCell('A48').fill.fgColor.argb).toBe('FFFFC7CE');
  });
});
