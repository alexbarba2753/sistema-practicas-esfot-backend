import { describe, it, expect } from '@jest/globals';
import ExcelJS from 'exceljs';
import { excelService, limpiarTextoParaExcel } from '../src/application/services/excelService.js';

describe('Servicio de generacion de reportes e informes en Excel', () => {
  describe('limpiarTextoParaExcel', () => {
    it('debe limpiar marcas de formato markdown y asteriscos', () => {
      const textoMarkdown = '## Actividades\n**Desarrollo de API** y pruebas *unitarias*.\n- Tarea 1\n- Tarea 2';
      const textoLimpio = limpiarTextoParaExcel(textoMarkdown);

      expect(textoLimpio).not.toContain('##');
      expect(textoLimpio).not.toContain('**');
      expect(textoLimpio).toContain('Desarrollo de API');
      expect(textoLimpio).toContain('• Tarea 1');
    });

    it('debe retornar cadena vacia si el texto es nulo o indefinido', () => {
      expect(limpiarTextoParaExcel(null)).toBe('');
      expect(limpiarTextoParaExcel(undefined)).toBe('');
      expect(limpiarTextoParaExcel('')).toBe('');
    });
  });

  describe('generarExcelInformeLaboral', () => {
    it('debe generar el buffer y el nombre oficial de archivo F_AA_119 con datos del practicante', async () => {
      const datosMock = {
        aula: {
          fechaInicio: new Date('2026-06-01'),
          fechaFin: new Date('2026-08-31'),
          horasRequeridas: 240
        },
        estudiante: {
          nombres: 'Carlos',
          apellidos: 'Mendoza',
          cedula: '1723456789'
        },
        docente: {
          nombres: 'Ing. Fernando',
          apellidos: 'Gomez',
          cedula: '1712345678'
        },
        formularioPendiente: {
          entidadReceptora: {
            razonSocial: 'Tech Solutions S.A.',
            ruc: '1790011223001',
            direccion: 'Av. Amazonas y Eloy Alfaro',
            correo: 'contacto@techsolutions.ec',
            ciudad: 'Quito',
            telefono: '022345678',
            celular: '0991234567',
            tipoEntidad: 'Privada',
            responsable: 'Lic. Maria Perez',
            tutorEmpresarial: 'Ing. Roberto Silva',
            areaAsignada: 'Desarrollo Backend'
          },
          horarioSemanal: {
            horaInicio: '08:30',
            horaFin: '17:00',
            horasSemanales: 40
          },
          totalHoras: 240,
          contenidoIa: {
            asignaturasUtilidad: 'Bases de Datos, Ingenieria de Software, Redes',
            principalesActividades: 'Construccion de microservicios y despliegues en contenedores.',
            habilidadesAdquiridas: 'Arquitectura de software modular y buenas practicas.',
            observacionesTemas: 'Practicas realizadas de forma exitosa.'
          }
        }
      };

      const resultado = await excelService.generarExcelInformeLaboral(datosMock);

      expect(resultado).toBeDefined();
      expect(resultado.filename).toContain('F_AA_119_Informe_Practicas_Laborales_1723456789.xlsx');
      expect(resultado.buffer).toBeDefined();
      expect(resultado.buffer.length).toBeGreaterThan(1000);

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(resultado.buffer);
      const ws = wb.getWorksheet('FORMULARIO');
      expect(ws.getCell('C5').value).toBe('(RRA20) Desarrollo de Software');
      expect(ws.getCell('C6').value).toBe('PRESENCIAL');
      expect(ws.getCell('C10').value).toBe('Tech Solutions S.A.');
      expect(ws.getCell('C13').value).toEqual({
        text: 'contacto@techsolutions.ec',
        hyperlink: 'mailto:contacto@techsolutions.ec'
      });
      expect(ws.getCell('D21').value).toBe('Carlos Mendoza');
      expect(ws.getCell('D49').value).toBe('01/06/2026');
      expect(ws.getCell('G49').value).toBe('31/08/2026');
      expect(ws.getCell('H54').value).toBe(240);
      expect(ws.getCell('C10').fill?.fgColor?.argb).not.toBe('FFFFFF00');
    });

    it('debe llenar secciones 6, 7 y 8 del F_AA_119 con observaciones estandar y fechas encadenadas', async () => {
      const { buffer } = await excelService.generarExcelInformeLaboral({
        aula: {
          carrera: '(RRA20) Desarrollo de Software',
          modalidad: 'laboral',
          fechaInicio: new Date('2026-04-01T00:00:00Z'),
          fechaFin: new Date('2026-05-31T00:00:00Z'),
          horasRequeridas: 240,
          fechaEntregaExpediente: new Date('2026-06-01T00:00:00Z')
        },
        estudiante: { nombres: 'Juan Carlos', apellidos: 'Perez Lopez', cedula: '1723456784' },
        docente: { nombres: 'Byron Gustavo', apellidos: 'Loarte Cajamarca', cedula: '1717653222' },
        formularioPendiente: {
          estado: 'aprobado',
          carrera: '(RRA20) Desarrollo de Software',
          modalidadEstudio: 'PRESENCIAL',
          creditosAprobados: 51,
          totalHoras: 240,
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
            areaAsignada: 'Sistemas e Innovacion'
          },
          contenidoIa: {
            asignaturasUtilidad: '* Programación (TDSD214):\n - Desarrollo de APIs REST.',
            principalesActividades: '* Implementación de servicios backend.',
            habilidadesAdquiridas: '* Trabajo en equipo y control de versiones.',
            observacionesTemas: '* Se reforzó pruebas automatizadas con Jest.'
          },
          evaluacionCualitativa: {
            asistenciaPuntualidad: 'Excelente',
            desempeno: 'Excelente',
            motivacion: 'Muy Buena',
            conocimientosDestrezas: 'Excelente'
          },
          seguimientoTutor: {
            completadoPorTutor: true,
            conformidadPlan: true,
            observacionesPlan: 'Cumple con el plan de practicas.',
            novedades: 'Sin novedades.',
            actividadesSeguimiento: [
              { actividad: 'Contacto inicial', fecha: new Date('2026-04-10T00:00:00Z'), resultados: 'Proceso socializado.' }
            ],
            evaluacionCualitativaTutor: { recomiendaEntidad: true, aportaPerfilEgreso: true, recomiendaAprobacion: true },
            observacionesMejora: 'Buen desempeno.',
            fechaRevisionTutor: new Date('2026-06-05T00:00:00Z')
          },
          resolucionComision: {
            avalaAprobacion: true,
            completadoPorAdmin: true,
            horasAprobadasLaborales: 240,
            observacionesComision: 'Aprobado en sesion CPP.',
            fechaRevisionEntidad: new Date('2026-06-01T00:00:00Z'),
            fechaRecepcionComision: new Date('2026-06-05T00:00:00Z'),
            nombrePresidenteComision: 'Ing. Eduardo Mauricio Vásquez Falcones, MSc.',
            cedulaPresidenteComision: '0603299058',
            fechaRecepcionDecano: new Date('2026-06-05T00:00:00Z'),
            fechaAutorizacionDecano: new Date('2026-06-08T00:00:00Z'),
            fechaRegistroSaew: new Date('2026-06-10T00:00:00Z'),
            nombreDecano: 'Dra. Ing. Eliana Jiménez Álvaro'
          }
        }
      });

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer);
      const ws = wb.getWorksheet('FORMULARIO');
      expect(ws.getCell('A43').value).toEqual({
        richText: [
          { font: { name: 'Tahoma', size: 9, bold: true, color: { argb: 'FF000000' } }, text: '* Programación (TDSD214):\n' },
          { font: { name: 'Tahoma', size: 9, color: { argb: 'FF000000' } }, text: ' - Desarrollo de APIs REST.' }
        ]
      });
      expect(ws.getCell('B95').value).toBe('X');
      expect(ws.getCell('G95').value).toBe('Se aprueban 240 horas de prácticas laborales. Aprobado en sesion CPP.');
      expect(ws.getCell('C99').value).toBe('05/06/2026');
      expect(ws.getCell('H99').value).toBe('01/06/2026');
      expect(ws.getCell('C107').value).toBe('05/06/2026');
      expect(ws.getCell('I107').value).toBe('05/06/2026');
      expect(ws.getCell('I108').value).toBe('08/06/2026');
      expect(ws.getCell('I109').value).toBe('10/06/2026');
      expect(ws.getCell('B113').value).toBe('Ing. Eduardo Mauricio Vásquez Falcones, MSc.');
      expect(ws.getCell('B114').value).toBe('0603299058');
      expect(ws.getCell('G113').value).toBe('Dra. Ing. Eliana Jiménez Álvaro');
    });

    it('debe renderizar G74 (observacionesPlan) y A88 (observacionesMejora) aunque se actualicen manualmente sin completadoPorTutor', async () => {
      const { buffer } = await excelService.generarExcelInformeLaboral({
        aula: { carrera: '(RRA20) Desarrollo de Software', modalidad: 'laboral', horasRequeridas: 240 },
        estudiante: { nombres: 'Ana', apellidos: 'Lopez', cedula: '1723456799' },
        docente: { nombres: 'Byron', apellidos: 'Loarte' },
        formularioPendiente: {
          seguimientoTutor: {
            completadoPorTutor: false,
            observacionesPlan: 'Observación manual para celda G74.',
            observacionesMejora: 'Acción de mejora manual para celda A88.'
          }
        }
      });

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer);
      const ws = wb.getWorksheet('FORMULARIO');
      expect(ws.getCell('G74').value).toBe('Observación manual para celda G74.');
      expect(ws.getCell('A88').value).toEqual({
        richText: [
          { font: { name: 'Tahoma', size: 9, bold: true, color: { argb: 'FF000000' } }, text: 'Observaciones / acciones de mejora: ' },
          { font: { name: 'Tahoma', size: 9, color: { argb: 'FF000000' } }, text: 'Acción de mejora manual para celda A88.' }
        ]
      });
      expect(ws.getCell('I109').value).toBe('');
    });

    it('debe dejar en blanco sin DD/MM/AAAA la fecha de registro SAEw (D98) en FCP-001A cuando no se especifica', async () => {
      const { buffer } = await excelService.generarExcelInformeConvalidacionFcp001a({
        aula: { carrera: '(RRA20) Desarrollo de Software', modalidad: 'servicioComunitario', horasRequeridas: 96 },
        estudiante: { nombres: 'Juan', apellidos: 'Perez', cedula: '1723456784', correo: 'juan@epn.edu.ec' },
        docente: { nombres: 'Byron', apellidos: 'Loarte' },
        formularioPendiente: {
          totalHoras: 96,
          resolucionComision: {
            avalaAprobacion: true,
            completadoPorAdmin: true,
            horasAprobadasComunitarias: 96,
            fechaAutorizacionDecano: new Date('2026-12-14T00:00:00Z')
          }
        }
      });

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer);
      const ws = wb.worksheets[0];
      expect(ws.getCell('F92').value).toBe('14/12/2026');
      expect(ws.getCell('D98').value).toBe('');
    });

    it('debe resaltar en rojo los campos con error en F_AA_119 y quitar el rojo al corregirlos', async () => {
      const baseAula = {
        carrera: '(RRA20) Desarrollo de Software',
        modalidad: 'laboral',
        horasRequeridas: 240,
        fechaInicio: new Date('2026-04-01T00:00:00Z'),
        fechaFin: new Date('2026-06-01T00:00:00Z')
      };
      const baseEst = {
        nombres: 'Juan Carlos',
        apellidos: 'Perez Lopez',
        cedula: '1723456784'
      };
      const baseDoc = { nombres: 'Byron', apellidos: 'Loarte' };

      const formConErrores = {
        carrera: '(RRA20) Desarrollo de Software',
        modalidadEstudio: 'PRESENCIAL',
        creditosAprobados: 90,
        totalHoras: 240,
        datosEstudiante: { nombresApellidos: 'Juan Carlos Perez Lopez', cedula: '0000000000' },
        declaracionResponsabilidad: { nombresApellidos: 'Juan Carlos Perez Lopez', cedula: '1723456784' },
        entidadReceptora: {
          razonSocial: 'TECH SOLUTIONS S.A.',
          ruc: '12345',
          direccion: 'Av. Amazonas N34-12',
          correo: 'correo-invalido',
          ciudad: 'Quito',
          telefono: '022456789',
          celular: '0998765432',
          tipoEntidad: 'PRIVADA',
          responsable: 'Ing. Carlos Mendoza',
          cedulaResponsable: '1723456784',
          areaAsignada: 'Desarrollo de Software',
          campoAmplio: 'TIC',
          campoEspecifico: 'TIC'
        },
        fechasPractica: { fechaInicio: '01/04/2026', fechaFin: '01/06/2026' },
        horarioSemanal: { horasSemanales: 20, lunes: [{ horaInicio: '08:00', horaFin: '12:00' }] },
        contenidoIa: {
          asignaturasUtilidad: '* Programación (TDSD214):\n - APIs REST.',
          principalesActividades: '* Se implementaron endpoints.',
          habilidadesAdquiridas: '* Se fortalecieron habilidades.',
          observacionesTemas: '* Se recomienda reforzar pruebas.'
        },
        evaluacionCualitativa: {
          asistenciaPuntualidad: 'Invalido',
          desempeno: 'Excelente',
          motivacion: 'Excelente',
          conocimientosDestrezas: 'Excelente'
        }
      };

      const { buffer: bufErr } = await excelService.generarExcelInformeLaboral({
        aula: baseAula,
        estudiante: baseEst,
        docente: baseDoc,
        formularioPendiente: formConErrores
      });
      const wbErr = new ExcelJS.Workbook();
      await wbErr.xlsx.load(bufErr);
      const wsErr = wbErr.getWorksheet('FORMULARIO');

      expect(wsErr.getCell('C11').fill.fgColor.argb).toBe('FFFFC7CE');
      expect(wsErr.getCell('C11').font.color.argb).toBe('FF9C0006');
      expect(wsErr.getCell('C13').fill.fgColor.argb).toBe('FFFFC7CE');
      expect(wsErr.getCell('D22').fill.fgColor.argb).toBe('FFFFC7CE');
      expect(wsErr.getCell('G66').fill.fgColor.argb).toBe('FFFFC7CE');

      const formCorregido = {
        ...formConErrores,
        datosEstudiante: { nombresApellidos: 'Juan Carlos Perez Lopez', cedula: '1723456784' },
        entidadReceptora: {
          ...formConErrores.entidadReceptora,
          ruc: '1790012345001',
          correo: 'contacto@techsolutions.ec'
        },
        evaluacionCualitativa: {
          ...formConErrores.evaluacionCualitativa,
          asistenciaPuntualidad: 'Excelente'
        }
      };

      const { buffer: bufOk } = await excelService.generarExcelInformeLaboral({
        aula: baseAula,
        estudiante: baseEst,
        docente: baseDoc,
        formularioPendiente: formCorregido
      });
      const wbOk = new ExcelJS.Workbook();
      await wbOk.xlsx.load(bufOk);
      const wsOk = wbOk.getWorksheet('FORMULARIO');

      expect(wsOk.getCell('C11').fill?.fgColor?.argb).not.toBe('FFFFC7CE');
      expect(wsOk.getCell('C13').fill?.fgColor?.argb).not.toBe('FFFFC7CE');
      expect(wsOk.getCell('D22').fill?.fgColor?.argb).not.toBe('FFFFC7CE');
      expect(wsOk.getCell('G66').fill?.fgColor?.argb).not.toBe('FFFFC7CE');
    });
  });
});
