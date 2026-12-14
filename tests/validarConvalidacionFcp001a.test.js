import { describe, it, expect } from '@jest/globals';
import {
  construirObservacionComisionEstandar,
  construirTextoSeccion4Estandar,
  construirTextoSeccion7HorasEstandar,
  detectarIdiomaCertificado,
  extraerEmpresaYArea,
  formatearFechaDDMMAAAA,
  normalizarFechaTolerante,
  parsearFechaDDMMAAAA,
  validarCamposAmarillosLlenos,
  validarFormularioConvalidacionCompleto
} from '../src/domain/utils/validarConvalidacionFcp001a.js';

describe('Validaciones especializadas FCP-001A Convalidacion', () => {
  describe('parsearFechaDDMMAAAA y formatearFechaDDMMAAAA', () => {
    it('acepta formato estricto DD/MM/AAAA y rechaza otros formatos o fechas inexistentes', () => {
      const parsed = parsearFechaDDMMAAAA('15/05/2026', 'fechaInicio');
      expect(parsed.texto).toBe('15/05/2026');
      expect(parsed.date.toISOString().split('T')[0]).toBe('2026-05-15');

      expect(() => parsearFechaDDMMAAAA('2026-05-15', 'fechaInicio')).toThrow('DD/MM/AAAA');
      expect(() => parsearFechaDDMMAAAA('15-05-2026', 'fechaInicio')).toThrow('DD/MM/AAAA');
      expect(() => parsearFechaDDMMAAAA('31/02/2026', 'fechaInicio')).toThrow('no existe en el calendario');
    });

    it('formatea Date UTC e ISO a DD/MM/AAAA sin desfase de zona horaria', () => {
      expect(formatearFechaDDMMAAAA(new Date('2025-07-10T00:00:00Z'))).toBe('10/07/2025');
      expect(formatearFechaDDMMAAAA('2026-01-06T00:00:00Z')).toBe('06/01/2026');
    });

    it('normaliza fechas en formatos alternativos y devuelve placeholder DD/MM/AAAA cuando no reconoce la fecha', () => {
      expect(normalizarFechaTolerante('2025-07-10')).toMatchObject({ valida: true, texto: '10/07/2025' });
      expect(normalizarFechaTolerante('10-07-2025')).toMatchObject({ valida: true, texto: '10/07/2025' });
      expect(normalizarFechaTolerante('10 de mayo de 2025')).toMatchObject({ valida: true, texto: '10/05/2025' });
      expect(normalizarFechaTolerante('mayo 2025')).toMatchObject({ valida: false, texto: 'DD/MM/AAAA' });
      expect(normalizarFechaTolerante('31/02/2026')).toMatchObject({ valida: false, texto: 'DD/MM/AAAA' });
      expect(normalizarFechaTolerante('10 de mayoo de 2025')).toMatchObject({ valida: false, texto: 'DD/MM/AAAA' });
    });
  });

  describe('Estandares de Seccion 4 y Seccion 7', () => {
    it('construye los textos estandar correctamente para laboral y comunitario', () => {
      expect(
        construirTextoSeccion4Estandar({
          modalidad: 'servicioComunitario',
          empresa: 'Escuela Politécnica Nacional',
          area: 'Secretaría General',
          tituloCertificado: 'Gestión Documental',
          horasCertificado: 96
        })
      ).toBe('Certificado de Prácticas de Servicio Comunitario - Escuela Politécnica Nacional - Secretaría General - Gestión Documental (96 horas)');

      expect(extraerEmpresaYArea('EPN - Secretaría General')).toMatchObject({
        empresa: 'EPN',
        area: 'Secretaría General',
        completo: true
      });
      expect(extraerEmpresaYArea('EPN')).toMatchObject({
        empresa: 'EPN',
        area: '',
        completo: false
      });

      expect(construirTextoSeccion7HorasEstandar(40, 'laboral')).toBe('40 horas de Prácticas Pre-Profesionales');
      expect(construirTextoSeccion7HorasEstandar(96, 'servicioComunitario')).toBe('96 horas de Prácticas de Servicio Comunitario');
    });

    it('antepone aprobacion de horas en observaciones de la comision sin duplicar', () => {
      expect(construirObservacionComisionEstandar(96, 'servicioComunitario', '')).toBe(
        'Se aprueban 96 horas de servicio comunitario'
      );
      expect(construirObservacionComisionEstandar(96, 'servicioComunitario', 'Expediente conforme.')).toBe(
        'Se aprueban 96 horas de servicio comunitario. Expediente conforme.'
      );
      expect(construirObservacionComisionEstandar(40, 'laboral', 'Revisado en sesión.')).toBe(
        'Se aprueban 40 horas de prácticas preprofesionales. Revisado en sesión.'
      );
      expect(
        construirObservacionComisionEstandar(
          96,
          'servicioComunitario',
          'Se aprueban 96 horas de servicio comunitario. Ya incluido.'
        )
      ).toBe('Se aprueban 96 horas de servicio comunitario. Ya incluido.');
    });
  });

  describe('detectarIdiomaCertificado', () => {
    it('reconoce certificados en español e ingles y advierte en otros idiomas', () => {
      expect(
        detectarIdiomaCertificado('La Escuela Politécnica Nacional certifica que el estudiante completó 96 horas de servicio comunitario').soportado
      ).toBe(true);
      expect(
        detectarIdiomaCertificado('This certifies that the student completed the course representing 40 hours of training').soportado
      ).toBe(true);
      expect(
        detectarIdiomaCertificado('Dieses Zertifikat bescheinigt die erfolgreiche Teilnahme am Kurs mit dreißig Stunden').soportado
      ).toBe(false);
    });
  });

  describe('validarCamposAmarillosLlenos', () => {
    it('reporta faltantes agrupados por seccion con columna y fila, aceptando N/A y omitiendo firma H65', () => {
      const res = validarCamposAmarillosLlenos({
        carrera: '(RRA20) Desarrollo de Software',
        estudianteNombre: '',
        cedula: '1754768990',
        correo: 'ivan@epn.edu.ec',
        telefonoEstudiante: 'N/A',
        celularEstudiante: '0985510920'
      });

      expect(res.completo).toBe(false);
      expect(res.mensajeFormateado).toContain('Faltan campos obligatorios');
      expect(res.mensajeFormateado).toContain('Sección 3 - DATOS DEL ESTUDIANTE');
      expect(res.mensajeFormateado).toContain('Nombres y Apellidos (Columna C Fila 26)');
      expect(res.mensajeFormateado).toContain('Código de Proyecto/Convenio (Columna D Fila 42)');
      expect(res.mensajeFormateado).not.toContain('Firma');
      expect(res.faltantesPorSeccion[0].campos[0]).toEqual({
        etiqueta: 'Nombres y Apellidos',
        celda: 'C26'
      });
    });
  });

  describe('validarFormularioConvalidacionCompleto', () => {
    const baseFormulario = () => ({
      carrera: 'Desarrollo de Software',
      seccion1y2Marcas: ['A14'],
      documentacionSoporte: 'Certificado PDF adjunto',
      totalHoras: 20,
      datosEstudiante: {
        nombresApellidos: 'Iván Andrés Panchi Chávez',
        cedula: '1754768990',
        correo: 'ivan.panchi@epn.edu.ec',
        telefono: 'N/A',
        celular: '0985510920'
      },
      entidadReceptora: {
        razonSocial: 'Platzi - Escuela de Software',
        areaAsignada: 'Escuela de Software',
        ruc: 'N/A',
        direccion: 'Calle 7',
        ciudad: 'Bogota',
        telefono: '022555123',
        celular: '0991112233',
        correo: 'N/A',
        tipoEntidad: 'PRIVADA',
        campoAmplio: 'TIC',
        campoEspecifico: 'TIC',
        codigoProyecto: 'N/A',
        nombreProyecto: 'N/A'
      },
      contenidoIa: {
        resumenActividades: 'Resumen',
        contribucionConocimientos: 'Contribucion',
        resultadosAprendizaje: 'Resultados',
        asignaturasMalla: 'Programacion (TDSD214)'
      },
      fechasConvalidacion: {
        fechaInicio: '10/05/2026',
        fechaFin: '18/05/2026',
        horasSolicitadasRaw: '20'
      },
      declaracionResponsabilidad: {
        nombresApellidos: 'Iván Andrés Panchi Chávez',
        cedula: '1754768990',
        fecha: '20/05/2026'
      }
    });

    const estudianteDb = {
      nombres: 'Iván Andrés',
      apellidos: 'Panchi Chávez',
      cedula: '1754768990',
      correo: 'ivan.panchi@epn.edu.ec',
      telefono: '0985510920'
    };

    const aulaBase = { modalidad: 'laboral', seccion1y2Marcas: ['A14'] };

    it('aprueba cuando horas solicitadas son menores o iguales al certificado (ej. 10 de 15 o 240 de 300)', () => {
      const f = baseFormulario();
      f.totalHoras = 240;
      f.fechasConvalidacion.horasSolicitadasRaw = '240';

      const res = validarFormularioConvalidacionCompleto({
        formulario: f,
        aula: aulaBase,
        estudianteDb,
        certificadoAnalisis: { horasDetectadas: [300], horasMaximas: 300, cedulaDetectada: '', esComunitarioExplicito: false, esLaboralExplicito: false, esCursoPlataforma: true },
        textoCertificado: 'This certificate confirms that Iván Andrés Panchi Chávez completed 300 hours of software training'
      });

      expect(res.valido).toBe(true);
      expect(res.totalErrores).toBe(0);
    });

    it('rechaza si fecha fin es menor a fecha inicio, si supera tope o supera certificado, y advierte si < 10h u otro idioma', () => {
      const f = baseFormulario();
      f.fechasConvalidacion.fechaInicio = '18/05/2026';
      f.fechasConvalidacion.fechaFin = '15/05/2026';
      f.totalHoras = 8;
      f.fechasConvalidacion.horasSolicitadasRaw = '8';

      const res = validarFormularioConvalidacionCompleto({
        formulario: f,
        aula: aulaBase,
        estudianteDb,
        certificadoAnalisis: { horasDetectadas: [5], horasMaximas: 5 },
        textoCertificado: 'Dieses Zertifikat bestätigt acht Stunden Teilnahme'
      });

      expect(res.valido).toBe(false);
      expect(res).not.toHaveProperty('resumenTexto');
      expect(res).not.toHaveProperty('faltantesPorSeccion');
      const mensajesErr = res.erroresPorSeccion.flatMap((g) => g.campos.map((c) => c.mensaje));
      expect(res.erroresPorSeccion[0].campos[0]).not.toHaveProperty('texto');
      expect(res.erroresPorSeccion[0].campos[0]).not.toHaveProperty('seccion');
      expect(res.erroresPorSeccion[0].campos[0]).not.toHaveProperty('columna');
      expect(res.erroresPorSeccion[0].campos[0]).not.toHaveProperty('fila');
      expect(mensajesErr.some((m) => m.includes('no puede ser anterior a la fecha inicio'))).toBe(true);
      expect(res.advertencias.some((a) => a.mensaje.includes('mínimo sugerido de 10 horas'))).toBe(true);
      expect(res.advertencias.some((a) => a.mensaje.includes('idioma distinto a español o inglés'))).toBe(true);

      const fSupera = baseFormulario();
      fSupera.totalHoras = 300;
      fSupera.fechasConvalidacion.horasSolicitadasRaw = '300';
      const resSupera = validarFormularioConvalidacionCompleto({
        formulario: fSupera,
        aula: aulaBase,
        estudianteDb,
        certificadoAnalisis: { horasDetectadas: [20], horasMaximas: 20 },
        textoCertificado: 'Certificado para Iván Andrés Panchi Chávez por 20 horas de prácticas'
      });

      expect(resSupera.valido).toBe(false);
      const mensajesSupera = resSupera.erroresPorSeccion.flatMap((g) => g.campos.map((c) => c.mensaje));
      expect(mensajesSupera.some((m) => m.includes('máximo reglamentario de 240 horas'))).toBe(true);
      expect(mensajesSupera.some((m) => m.includes('supera las 20 horas indicadas en el certificado PDF'))).toBe(true);
    });

    it('reporta error en Seccion 5 si falta Area en C34 o si telefono/celular institucional es N/A', () => {
      const f = baseFormulario();
      f.entidadReceptora.razonSocial = 'Platzi';
      f.entidadReceptora.areaAsignada = '';
      f.entidadReceptora.telefono = 'N/A';
      f.entidadReceptora.celular = 'N/A';

      const res = validarFormularioConvalidacionCompleto({
        formulario: f,
        aula: aulaBase,
        estudianteDb
      });

      const celdasErr = res.erroresPorSeccion.flatMap((g) => g.campos.map((c) => c.celda));
      expect(res.valido).toBe(false);
      expect(celdasErr).toContain('C34');
      expect(celdasErr).toContain('H37');
      expect(celdasErr).toContain('J37');
    });
  });
});
