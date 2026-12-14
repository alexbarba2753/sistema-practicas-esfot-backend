import { jest } from '@jest/globals';
import { documentParserService } from '../src/application/services/documentParserService.js';
import ExcelJS from 'exceljs';

describe('Pruebas del servicio de analisis de documentos normativos (documentParserService)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Extraccion y analisis de Carta de Aceptacion (CPP_ESFOT_001)', () => {
    it('debe extraer correctamente horas pactadas, empresa, cedula, cargo, fechas y actividades', () => {
      const textoCarta = `
        Yo, Carlos Mendoza, en mi calidad de Gerente General de TECH SOLUTIONS S.A., a petición verbal de la interesada:
        CERTIFICO:
        Que, el señor Juan Perez con cédula de identidad No. 172345678-9 realizará prácticas pre-profesionales
        de la carrera de Tecnología Superior en Desarrollo de Software en TECH SOLUTIONS S.A.,
        desde el 1 de abril hasta el 31 de mayo de 2026. Realizará las tareas bajo el cargo de Desarrollador Junior,
        en el área de Sistemas e Innovación con una dedicación de 4 horas diarias, completando un total de 80 horas.
        Las actividades que se tiene previsto que realizará el estudiante durante las prácticas serán:
        - Desarrollo de endpoints REST en Node.js
        - Pruebas unitarias con Jest
        Atentamente,
      `;

      const datos = documentParserService.analizarCartaAceptacion(textoCarta);

      expect(datos.esCartaAceptacion).toBe(true);
      expect(datos.totalHoras).toBe(80);
      expect(datos.horasDiarias).toBe(4);
      expect(datos.cedulaEstudiante).toBe('1723456789');
      expect(datos.razonSocial).toBe('TECH SOLUTIONS S.A.');
      expect(datos.areaAsignada).toBe('Sistemas e Innovación');
      expect(datos.cargoEstudiante).toBe('Desarrollador Junior');
      expect(datos.fechaInicio.toISOString().split('T')[0]).toBe('2026-04-01');
      expect(datos.fechaFin.toISOString().split('T')[0]).toBe('2026-05-31');
      expect(datos.actividadesPrevistas).toHaveLength(2);
    });

    it('debe retornar valores por defecto si el texto esta vacio o no contiene coincidencias', () => {
      const datos = documentParserService.analizarCartaAceptacion('');
      expect(datos.totalHoras).toBeNull();
      expect(datos.horasDiarias).toBe(8);
      expect(datos.razonSocial).toBe('');
      expect(datos.cedulaEstudiante).toBe('');
    });
  });

  describe('Analisis de Solicitud de Practicas (FP-001)', () => {
    it('debe extraer estudiante, cedula, empresa receptora y periodo', () => {
      const textoSolicitud = `
        Por medio del presente, yo Juan Perez, con cédula de ciudadanía Nº 1723456789,
        estudiante de la carrera Tecnología Superior en Desarrollo de Software, solicito a Usted autorizar
        la ejecución de las prácticas pre-profesionales laborales:

        INSTITUCIÓN / EMPRESA RECEPTORA: TECH SOLUTIONS S.A.
        PERÍODO: 1 de abril hasta el 31 de mayo de 2026.
      `;

      const datos = documentParserService.analizarSolicitudPracticas(textoSolicitud);

      expect(datos.esSolicitudPracticas).toBe(true);
      expect(datos.cedulaEstudiante).toBe('1723456789');
      expect(datos.razonSocial).toBe('TECH SOLUTIONS S.A.');
      expect(datos.fechaInicio.toISOString().split('T')[0]).toBe('2026-04-01');
      expect(datos.fechaFin.toISOString().split('T')[0]).toBe('2026-05-31');
    });
  });

  describe('Validacion cruzada de ambos PDFs obligatorios para creacion de aula', () => {
    const textoCartaValida = `
      Yo, Carlos Mendoza, en mi calidad de Gerente General de TECH SOLUTIONS S.A., a petición verbal del interesado:
      CERTIFICO:
      Que, el señor Juan Perez con cédula de identidad No. 1723456789 realizará prácticas pre-profesionales
      de la carrera de Tecnología Superior en Desarrollo de Software en TECH SOLUTIONS S.A.,
      desde el 1 de abril hasta el 31 de mayo de 2026. Realizará las tareas bajo el cargo de Desarrollador Junior,
      en el área de Desarrollo Web con una dedicación de 4 horas diarias, completando un total de 80 horas.
      Las actividades que se tiene previsto que realizará el estudiante durante las prácticas serán:
      - Desarrollo de modulos backend en Express
      Atentamente,
      Ing. Carlos Mendoza
      1711223344
      0998765432
      cmendoza@techsolutions.ec
    `;

    const textoSolicitudValida = `
      Por medio del presente, yo Juan Perez, con cédula de ciudadanía Nº 1723456789, solicito a Usted autorizar
      la ejecución de las prácticas pre-profesionales laborales:
      INSTITUCIÓN / EMPRESA RECEPTORA: TECH SOLUTIONS S.A.
      PERÍODO: 1 de abril hasta el 31 de mayo de 2026.
    `;

    const pdfCarta = { originalname: 'carta.pdf', mimetype: 'application/pdf', buffer: Buffer.from('pdf-carta') };
    const pdfSolicitud = { originalname: 'solicitud.pdf', mimetype: 'application/pdf', buffer: Buffer.from('pdf-solicitud') };
    const estudianteDb = { cedula: '1723456789' };

    it('debe rechazar si falta alguno de los dos PDFs o no tienen extension/mimetype PDF', async () => {
      await expect(
        documentParserService.validarDocumentosCreacionAula(null, pdfSolicitud, estudianteDb)
      ).rejects.toThrow('cartaAceptacion');

      await expect(
        documentParserService.validarDocumentosCreacionAula(
          { originalname: 'carta.docx', mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('x') },
          pdfSolicitud,
          estudianteDb
        )
      ).rejects.toThrow('formato PDF');
    });

    it('debe aprobar cuando ambos PDFs estan llenos y concuerdan en cedula, fechas y empresa', async () => {
      jest
        .spyOn(documentParserService, 'extraerTexto')
        .mockResolvedValueOnce(textoCartaValida)
        .mockResolvedValueOnce(textoSolicitudValida);

      const res = await documentParserService.validarDocumentosCreacionAula(pdfCarta, pdfSolicitud, estudianteDb);

      expect(res.carta.totalHoras).toBe(80);
      expect(res.carta.cedulaResponsable).toBe('1711223344');
      expect(res.carta.razonSocial).toBe('TECH SOLUTIONS S.A.');
      expect(res.solicitud.cedulaEstudiante).toBe('1723456789');
    });

    it('debe rechazar si las fechas entre carta y solicitud no coinciden', async () => {
      const solicitudOtraFecha = textoSolicitudValida.replace('31 de mayo de 2026', '15 de junio de 2026');
      jest
        .spyOn(documentParserService, 'extraerTexto')
        .mockResolvedValueOnce(textoCartaValida)
        .mockResolvedValueOnce(solicitudOtraFecha);

      await expect(
        documentParserService.validarDocumentosCreacionAula(pdfCarta, pdfSolicitud, estudianteDb)
      ).rejects.toThrow('no coinciden');
    });

    it('debe rechazar si aun contiene placeholders de la plantilla sin llenar', async () => {
      const cartaConPlaceholder = textoCartaValida.replace('TECH SOLUTIONS S.A.', '(nombre de la empresa)');
      jest
        .spyOn(documentParserService, 'extraerTexto')
        .mockResolvedValueOnce(cartaConPlaceholder)
        .mockResolvedValueOnce(textoSolicitudValida);

      await expect(
        documentParserService.validarDocumentosCreacionAula(pdfCarta, pdfSolicitud, estudianteDb)
      ).rejects.toThrow('sin llenar');
    });
  });

  describe('Extraccion de texto generico', () => {
    it('debe lanzar error 400 si el buffer esta vacio', async () => {
      await expect(documentParserService.extraerTexto(null, 'test.pdf')).rejects.toThrow(
        'El archivo proporcionado se encuentra vacio'
      );
    });

    it('debe extraer texto plano correctamente', async () => {
      const buffer = Buffer.from('Contenido de prueba normativo');
      const resultado = await documentParserService.extraerTexto(buffer, 'norma.txt');
      expect(resultado).toBe('Contenido de prueba normativo');
    });
  });

  describe('Validacion de formulario Excel FCP-001A y certificado PDF de convalidacion', () => {
    const crearExcelFcp001aValido = async (overrides = {}) => {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('FORMULARIO');
      sheet.getCell('J1').value = 'FCP_001A';
      sheet.getCell('C5').value = '(RRA20) Desarrollo de Software';
      sheet.getCell('A6').value = 'INFORME DE CONVALIDACIÓN DE PRÁCTICAS PREPROFESIONALES';
      if (overrides.marca !== null) {
        sheet.getCell(overrides.marca || 'A14').value = 'X';
      }
      sheet.getCell('C26').value = overrides.nombre !== undefined ? overrides.nombre : 'Iván Andrés Panchi Chávez';
      sheet.getCell('C27').value = overrides.cedula !== undefined ? overrides.cedula : '1754768990';
      sheet.getCell('C28').value = overrides.correo !== undefined ? overrides.correo : 'ivan.panchi@epn.edu.ec';
      sheet.getCell('H28').value = overrides.telefono !== undefined ? overrides.telefono : 'N/A';
      sheet.getCell('J28').value = overrides.celular !== undefined ? overrides.celular : '0987654321';
      sheet.getCell('A31').value = overrides.sec4 !== undefined ? overrides.sec4 : 'Se adjunta certificado PDF.';
      sheet.getCell('C34').value = 'Udemy';
      sheet.getCell('C35').value = 'N/A';
      sheet.getCell('C36').value = '600 Harrison St';
      sheet.getCell('B37').value = 'San Francisco / EE.UU.';
      sheet.getCell('H37').value = 'N/A';
      sheet.getCell('J37').value = 'N/A';
      sheet.getCell('D38').value = 'soporte@udemy.com';
      sheet.getCell('D39').value = 'PRIVADA';
      sheet.getCell('D40').value = 'TECNOLOGIAS DE LA INFORMACION Y LA COMUNICACION (TIC)';
      sheet.getCell('D41').value = 'Tecnologías de la información y la comunicación (TIC)';
      sheet.getCell('D42').value = 'N/A';
      sheet.getCell('H42').value = 'N/A';
      sheet.getCell('A48').value = 'Aprendizaje de desarrollo web con HTML y CSS.';
      sheet.getCell('A50').value = 'Fortalecimiento del perfil tecnico.';
      sheet.getCell('A52').value = 'Creacion de interfaces web.';
      sheet.getCell('A54').value = 'Programacion (TDSD214).';
      sheet.getCell('C58').value = new Date('2025-10-15T00:00:00Z');
      sheet.getCell('H58').value = overrides.fechaFin !== undefined ? overrides.fechaFin : new Date('2025-10-15T00:00:00Z');
      sheet.getCell('C59').value = overrides.horas !== undefined ? overrides.horas : '15 horas de prácticas';
      sheet.getCell('B63').value = overrides.nombreResp !== undefined ? overrides.nombreResp : 'Iván Andrés Panchi Chávez';
      sheet.getCell('I63').value = overrides.cedulaResp !== undefined ? overrides.cedulaResp : '1754768990';
      sheet.getCell('B65').value = new Date('2026-01-19T00:00:00Z');
      return await workbook.xlsx.writeBuffer();
    };

    it('no bloquea si faltan campos amarillos o hay fechas irreconocibles: asigna placeholders, normaliza fechas validas y reporta camposPendientes', async () => {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('FORMULARIO');
      sheet.getCell('C58').value = '10 de mayo de 2025';
      sheet.getCell('H58').value = 'mayo 2025';
      sheet.getCell('B65').value = '2026-01-19';
      const buffer = await workbook.xlsx.writeBuffer();

      const res = await documentParserService.validarYProcesarExcelFcp001a(buffer);
      expect(res.success).toBe(true);
      expect(res.tieneCamposPendientes).toBe(true);
      expect(res.camposPendientes.some((c) => c.includes('Nombres y Apellidos (C26)'))).toBe(true);
      expect(res.estudianteNombre).toBe('INGRESAR NOMBRES Y APELLIDOS');
      expect(res.razonSocial).toBe('INGRESAR EMPRESA - ÁREA');
      expect(res.fechaInicioTexto).toBe('10/05/2025');
      expect(res.fechaFinTexto).toBe('DD/MM/AAAA');
      expect(res.fechaFin).toBeNull();
      expect(res.fechaDeclaracionTexto).toBe('19/01/2026');
    });

    it('debe extraer datos sin bloquear por cruces o formato al crear aula si los campos amarillos estan llenos', async () => {
      const excelBuffer = await crearExcelFcp001aValido({
        correo: 'otro.correo@gmail.com',
        fechaFin: new Date('2025-10-10T00:00:00Z')
      });
      jest
        .spyOn(documentParserService, 'extraerTexto')
        .mockResolvedValue('CERTIFICADO\nOTRA PERSONA\nDuración 3.5 horas');

      const res = await documentParserService.validarDocumentosConvalidacion(
        { originalname: 'fcp.xlsx', mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: excelBuffer },
        { originalname: 'cert.pdf', mimetype: 'application/pdf', buffer: Buffer.from('pdf') },
        'laboral',
        { nombres: 'Iván Andrés', apellidos: 'Panchi Chávez', cedula: '1754768990', correo: 'ivan.panchi@epn.edu.ec' }
      );

      expect(res.datosExcel.success).toBe(true);
      expect(res.datosExcel.estudianteNombre).toBe('Iván Andrés Panchi Chávez');
      expect(res.datosExcel.horasSolicitadas).toBe(15);
      expect(res.certificadoAnalisis.horasMaximas).toBe(3.5);
    });

    it('debe rechazar si el certificado no es PDF o el formulario no es Excel al crear aula', async () => {
      const excelBuffer = await crearExcelFcp001aValido();
      const certFile = { originalname: 'cert.docx', mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('x') };
      const excelFile = { originalname: 'fcp.xlsx', mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: excelBuffer };

      await expect(
        documentParserService.validarDocumentosConvalidacion(excelFile, certFile, 'laboral', {})
      ).rejects.toThrow('formato PDF');

      await expect(
        documentParserService.validarDocumentosConvalidacion(
          { originalname: 'fcp.xls', mimetype: 'application/vnd.ms-excel', buffer: excelBuffer },
          { originalname: 'cert.pdf', mimetype: 'application/pdf', buffer: Buffer.from('pdf') },
          'laboral',
          {}
        )
      ).rejects.toThrow('Excel valido');
    });

    it('debe detectar horas en certificados en ingles como freeCodeCamp (hours / hour)', async () => {
      const analisis240 = documentParserService.analizarCertificadoConvalidacion(
        'freeCodeCamp\nThis certifies that Jairo Maigua\nrepresenting approximately 240 hours of work'
      );
      expect(analisis240.horasDetectadas).toContain(240);
      expect(analisis240.horasMaximas).toBe(240);
      expect(analisis240.esCursoPlataforma).toBe(true);

      const analisis300 = documentParserService.analizarCertificadoConvalidacion(
        'This certifies that Jairo Maigua\nrepresenting approximately 300 hours of work'
      );
      expect(analisis300.horasMaximas).toBe(300);
    });
  });
});
