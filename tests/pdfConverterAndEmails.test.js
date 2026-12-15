import { describe, it, expect, jest, afterEach } from '@jest/globals';
import { construirNombrePdfAprobado, pdfConverterService } from '../src/application/services/pdfConverterService.js';
import { excelService } from '../src/application/services/excelService.js';
import { expedienteService } from '../src/application/services/expedienteService.js';
import { actividadService } from '../src/application/services/actividadService.js';
import { emailAdapter } from '../src/infrastructure/adapters/emailAdapter.js';
import { AulaVirtual } from '../src/infrastructure/database/models/AulaVirtual.js';
import { AulaConvalidacion } from '../src/infrastructure/database/models/AulaConvalidacion.js';
import { FormularioPendiente } from '../src/infrastructure/database/models/FormularioPendiente.js';
import { FormularioAprobacion } from '../src/infrastructure/database/models/FormularioAprobacion.js';

describe('Conversión Excel a PDF, correos de devolución y envío previo al veredicto final', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('construye los nombres oficiales de PDF para F_AA_119 y FCP-001A', () => {
    expect(
      construirNombrePdfAprobado({
        esConvalidacion: false,
        estudiante: { nombres: 'Jennyfer Ximena', apellidos: 'Guayanay Torres' }
      })
    ).toBe('FAA119_GUAYANAY TORRES JENNYFER XIMENA_APROBADO.pdf');

    expect(
      construirNombrePdfAprobado({
        esConvalidacion: true,
        estudiante: { nombres: 'Carlos Sebastián', apellidos: 'Serrano Félix' }
      })
    ).toBe('FCP001A_SERRANO_FELIX_CARLOS_SEBASTIAN_APROBADO.pdf');
  });

  it('convierte realmente un Excel FCP-001A generado a un PDF válido', async () => {
    const { buffer } = await excelService.generarExcelInformeConvalidacionFcp001a({
      aula: { carrera: '(RRA20) Desarrollo de Software', modalidad: 'servicioComunitario', horasRequeridas: 96 },
      estudiante: { nombres: 'Juan Carlos', apellidos: 'Perez Lopez', cedula: '1723456784', correo: 'juan@epn.edu.ec' },
      docente: { nombres: 'Byron', apellidos: 'Loarte' },
      formularioPendiente: {
        totalHoras: 96,
        entidadReceptora: {
          razonSocial: 'Escuela Politécnica Nacional - Secretaría General',
          areaAsignada: 'Secretaría General',
          ruc: '1760005620001',
          direccion: 'Ladrón de Guevara',
          ciudad: 'Quito',
          telefono: '022976300',
          celular: '0990000000',
          correo: 'info@epn.edu.ec',
          tipoEntidad: 'PÚBLICA',
          campoAmplio: 'TIC',
          campoEspecifico: 'TIC',
          codigoProyecto: 'N/A',
          nombreProyecto: 'N/A'
        },
        contenidoIa: {
          resumenActividades: '* Se realizó soporte técnico y gestión documental.',
          contribucionConocimientos: '* Se fortalecieron competencias del perfil de egreso.',
          resultadosAprendizaje: '* Se aplicaron principios de organización de la información.',
          asignaturasMalla: '* Introducción a las TICS (ICOD142)\n - Ofimática y manejo documental.'
        },
        fechasConvalidacion: { fechaInicio: '10/07/2025', fechaFin: '06/01/2026' },
        declaracionResponsabilidad: { nombresApellidos: 'Juan Carlos Perez Lopez', cedula: '1723456784', fecha: '06/01/2026' }
      }
    });

    const { pdfBuffer, pdfFilename } = await pdfConverterService.convertirExcelBufferAPdf(
      buffer,
      'FCP001A_PEREZ_LOPEZ_JUAN_CARLOS_APROBADO.pdf'
    );

    expect(pdfFilename).toBe('FCP001A_PEREZ_LOPEZ_JUAN_CARLOS_APROBADO.pdf');
    expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
    expect(pdfBuffer.length).toBeGreaterThan(2000);
    expect(pdfBuffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  }, 60000);

  it('envía correo de devolución con observaciones y lista de errores cuando el docente devuelve al estudiante', async () => {
    const mockAula = {
      _id: 'aulaConvDev1',
      modalidad: 'servicioComunitario',
      carrera: '(RRA20) Desarrollo de Software',
      periodo: '2026-B',
      estado: 'abierta',
      expedienteEntregado: true,
      estudiante: {
        _id: 'est1',
        nombres: 'Juan',
        apellidos: 'Perez',
        cedula: '1723456784',
        correo: 'juan.perez@epn.edu.ec',
        telefono: '0987654321'
      },
      docenteTutor: {
        _id: 'doc1',
        nombres: 'Byron',
        apellidos: 'Loarte',
        correo: 'byron.loarte@epn.edu.ec'
      },
      save: jest.fn().mockResolvedValue(true)
    };
    const mockForm = {
      _id: 'formDev1',
      aulaVirtual: 'aulaConvDev1',
      tipoAula: 'convalidacion',
      modalidad: 'servicioComunitario',
      estado: 'en_revision',
      entidadReceptora: { razonSocial: 'EPN', telefono: 'N/A', celular: 'N/A' },
      seguimientoTutor: {},
      save: jest.fn().mockResolvedValue(true)
    };

    jest.spyOn(AulaVirtual, 'findOne').mockReturnValue({ populate: () => ({ populate: () => Promise.resolve(null) }) });
    jest.spyOn(AulaConvalidacion, 'findOne').mockReturnValue({
      populate: () => ({ populate: () => Promise.resolve(mockAula) })
    });
    jest.spyOn(FormularioPendiente, 'findOne').mockResolvedValue(mockForm);
    const mailSpy = jest.spyOn(emailAdapter, 'enviarCorreoDevolucion').mockResolvedValue({
      enviado: true,
      statusCode: 202,
      messageId: 'sg_dev_doc'
    });

    const res = await expedienteService.cerrarProcesoDocente('aulaConvDev1', 'doc1', {
      dictamen: 'No Aprobado',
      observaciones: 'Falta incluir el área en Sección 5 y corregir teléfonos institucionales.',
      seccionesObservadas: ['Sección 5']
    });

    expect(res.success).toBe(true);
    expect(mockAula.expedienteEntregado).toBe(false);
    expect(mockForm.estado).toBe('observado');
    expect(res.notificacionEnviada.enviado).toBe(true);
    expect(mailSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        destinatario: 'juan.perez@epn.edu.ec',
        cc: null,
        rolRevisor: 'Docente Tutor',
        seccionesObservadas: ['Sección 5']
      })
    );
    const args = mailSpy.mock.calls[0][0];
    expect(args.erroresPorSeccion.length).toBeGreaterThan(0);
  });

  it('cuando el administrador devuelve el expediente habilita edición al estudiante y envía correo al tutor con CC al estudiante', async () => {
    const mockAula = {
      _id: 'aulaLabDev1',
      modalidad: 'laboral',
      carrera: '(RRA20) Desarrollo de Software',
      periodo: '2026-B',
      estado: 'abierta',
      expedienteEntregado: true,
      estudiante: {
        _id: 'est1',
        nombres: 'Jennyfer',
        apellidos: 'Guayanay',
        cedula: '1723456784',
        correo: 'jennyfer@epn.edu.ec'
      },
      docenteTutor: {
        _id: 'doc1',
        nombres: 'Byron',
        apellidos: 'Loarte',
        correo: 'byron@epn.edu.ec'
      },
      save: jest.fn().mockResolvedValue(true)
    };
    const mockForm = {
      _id: 'formLabDev1',
      aulaVirtual: 'aulaLabDev1',
      tipoAula: 'laboral',
      modalidad: 'laboral',
      estado: 'aprobado_docente',
      resolucionComision: { pdfEnviado: true },
      save: jest.fn().mockResolvedValue(true)
    };

    jest.spyOn(AulaVirtual, 'findById').mockReturnValue({
      populate: () => ({ populate: () => Promise.resolve(mockAula) })
    });
    jest.spyOn(FormularioPendiente, 'findOne').mockResolvedValue(mockForm);
    jest.spyOn(actividadService, 'calcularHorasAula').mockResolvedValue({ horasAprobadas: 240, cumplioRequisito: true });
    const mailSpy = jest.spyOn(emailAdapter, 'enviarCorreoDevolucion').mockResolvedValue({
      enviado: true,
      statusCode: 202,
      messageId: 'sg_dev_admin'
    });

    const res = await expedienteService.dictamenFinalComision('aulaLabDev1', 'admin1', {
      dictamen: 'No Aprobado',
      observaciones: 'Corregir teléfono institucional y RUC en Sección 1.',
      seccionesObservadas: ['Sección 1']
    });

    expect(res.success).toBe(true);
    expect(mockAula.expedienteEntregado).toBe(false);
    expect(mockForm.estado).toBe('devuelto_a_tutor');
    expect(mockForm.resolucionComision.pdfEnviado).toBe(false);
    expect(mailSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        destinatario: 'byron@epn.edu.ec',
        cc: 'jennyfer@epn.edu.ec',
        rolRevisor: 'Administrador / Comisión PPP'
      })
    );
  });

  it('enviarFormularioPdfAprobado convierte a PDF, envía correo a estudiante con CC al docente y marca pdfEnviado para habilitar el veredicto final', async () => {
    const mockAula = {
      _id: 'aulaLabPdf1',
      modalidad: 'laboral',
      carrera: '(RRA20) Desarrollo de Software',
      estado: 'abierta',
      horasRequeridas: 240,
      estudiante: {
        _id: 'est1',
        nombres: 'Jennyfer Ximena',
        apellidos: 'Guayanay Torres',
        cedula: '1723456784',
        correo: 'jennyfer.guayanay@epn.edu.ec'
      },
      docenteTutor: {
        _id: 'doc1',
        nombres: 'Byron Gustavo',
        apellidos: 'Loarte Cajamarca',
        correo: 'byron.loarte@epn.edu.ec'
      },
      save: jest.fn().mockResolvedValue(true)
    };
    const mockForm = {
      _id: 'formLabPdf1',
      aulaVirtual: 'aulaLabPdf1',
      tipoAula: 'laboral',
      modalidad: 'laboral',
      estado: 'aprobado_docente',
      resolucionComision: {},
      save: jest.fn().mockResolvedValue(true)
    };

    jest.spyOn(AulaVirtual, 'findById').mockReturnValue({
      populate: () => ({ populate: () => Promise.resolve(mockAula) })
    });
    jest.spyOn(FormularioPendiente, 'findOne').mockResolvedValue(mockForm);
    jest.spyOn(FormularioAprobacion, 'findOne').mockResolvedValue(null);
    jest.spyOn(excelService, 'generarExcelInformeLaboral').mockResolvedValue({
      buffer: Buffer.from('excel-dummy'),
      filename: 'F_AA_119_1723456784.xlsx'
    });
    jest.spyOn(pdfConverterService, 'convertirExcelBufferAPdf').mockResolvedValue({
      pdfBuffer: Buffer.from('%PDF-1.7 dummy'),
      pdfFilename: 'FAA119_GUAYANAY TORRES JENNYFER XIMENA_APROBADO.pdf'
    });
    const pdfMailSpy = jest.spyOn(emailAdapter, 'enviarCorreoFormularioPdfAprobado').mockResolvedValue({
      enviado: true,
      statusCode: 202,
      messageId: 'sg_pdf_ok'
    });

    const res = await expedienteService.enviarFormularioPdfAprobado('aulaLabPdf1', 'admin1');

    expect(res.success).toBe(true);
    expect(res.archivoPdf).toBe('FAA119_GUAYANAY TORRES JENNYFER XIMENA_APROBADO.pdf');
    expect(res.destinatario).toBe('jennyfer.guayanay@epn.edu.ec');
    expect(res.cc).toBe('byron.loarte@epn.edu.ec');
    expect(mockForm.resolucionComision.pdfEnviado).toBe(true);
    expect(mockForm.resolucionComision.fechaAutorizacionDecano).toBeInstanceOf(Date);
    expect(mockForm.resolucionComision.fechaRegistroSaew).toBeNull();
    expect(pdfMailSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        destinatario: 'jennyfer.guayanay@epn.edu.ec',
        cc: 'byron.loarte@epn.edu.ec',
        esConvalidacion: false,
        pdfFilename: 'FAA119_GUAYANAY TORRES JENNYFER XIMENA_APROBADO.pdf'
      })
    );
  });

  it('al reenviar PDF tras un rechazo previo del administrador debe marcar avalaAprobacion en true (SI) y limpiar la observacion de rechazo', async () => {
    const mockAula = {
      _id: 'aulaLabReenvio1',
      modalidad: 'laboral',
      carrera: '(RRA20) Desarrollo de Software',
      estado: 'abierta',
      horasRequeridas: 220,
      estudiante: {
        _id: 'est1',
        nombres: 'Juan Carlos',
        apellidos: 'Perez Lopez',
        cedula: '1723456784',
        correo: 'juan.perez@epn.edu.ec'
      },
      docenteTutor: {
        _id: 'doc1',
        nombres: 'Byron',
        apellidos: 'Loarte',
        correo: 'byron.loarte@epn.edu.ec'
      },
      save: jest.fn().mockResolvedValue(true)
    };
    const mockForm = {
      _id: 'formLabReenvio1',
      aulaVirtual: 'aulaLabReenvio1',
      tipoAula: 'laboral',
      modalidad: 'laboral',
      totalHoras: 220,
      estado: 'aprobado_docente',
      resolucionComision: {
        avalaAprobacion: false,
        pdfEnviado: false,
        observacionesComision: 'Devuelto previamente por error en RUC.'
      },
      save: jest.fn().mockResolvedValue(true)
    };

    jest.spyOn(AulaVirtual, 'findById').mockReturnValue({
      populate: () => ({ populate: () => Promise.resolve(mockAula) })
    });
    jest.spyOn(FormularioPendiente, 'findOne').mockResolvedValue(mockForm);
    jest.spyOn(FormularioAprobacion, 'findOne').mockResolvedValue(null);
    jest.spyOn(actividadService, 'calcularHorasAula').mockResolvedValue({ horasAprobadas: 220, cumplioRequisito: true });
    const excelSpy = jest.spyOn(excelService, 'generarExcelInformeLaboral').mockResolvedValue({
      buffer: Buffer.from('excel-dummy'),
      filename: 'F_AA_119_1723456784.xlsx'
    });
    jest.spyOn(pdfConverterService, 'convertirExcelBufferAPdf').mockResolvedValue({
      pdfBuffer: Buffer.from('%PDF-1.7 dummy'),
      pdfFilename: 'FAA119_PEREZ LOPEZ JUAN CARLOS_APROBADO.pdf'
    });
    jest.spyOn(emailAdapter, 'enviarCorreoFormularioPdfAprobado').mockResolvedValue({
      enviado: true,
      statusCode: 202,
      messageId: 'sg_pdf_reenvio'
    });

    const res = await expedienteService.enviarFormularioPdfAprobado('aulaLabReenvio1', 'admin1');

    expect(res.success).toBe(true);
    expect(mockForm.resolucionComision.avalaAprobacion).toBe(true);
    expect(mockForm.resolucionComision.observacionesComision).toBe('Se aprueban 220 horas de prácticas laborales');
    expect(mockForm.resolucionComision.pdfEnviado).toBe(true);
    expect(excelSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        formularioPendiente: expect.objectContaining({
          resolucionComision: expect.objectContaining({ avalaAprobacion: true })
        })
      })
    );
  });
});
