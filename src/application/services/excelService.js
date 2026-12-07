import path from 'path';
import fs from 'fs';
import ExcelJS from 'exceljs';
import { errorHttp } from '../../domain/utils/errorHttp.js';
import {
  construirTextoSeccion4Estandar,
  construirTextoSeccion7HorasEstandar,
  formatearFechaDDMMAAAA
} from '../../domain/utils/validarConvalidacionFcp001a.js';

const TEMPLATES_DIR = path.join(process.cwd(), 'documentacion');
const DESCARGAS_DIR = path.join(process.cwd(), 'archivos_descargados');
const PLANTILLA_LABORAL = path.join(TEMPLATES_DIR, 'f_aa_119_informe_de_practicas_preprofesionales_1.xlsx');
const PLANTILLA_COMUNITARIO = path.join(TEMPLATES_DIR, 'fcp_001a_informe_convalidacion_reconocimiento_pp.xlsx');

// Limpia marcas de formato o saltos para que el texto encaje limpio en las celdas de Excel
export function limpiarTextoParaExcel(texto) {
  if (!texto || typeof texto !== 'string') return '';

  let limpio = texto
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/^\s*[-*_]{3,}\s*$/gm, '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\|[-:| ]+\|\s*$/gm, '');

  const lineas = limpio.split('\n');
  const lineasProcesadas = [];

  for (const linea of lineas) {
    const l = linea.trim();
    if (l.startsWith('|') && l.endsWith('|')) {
      const celdas = l.split('|').map((c) => c.trim()).filter((c) => c.length > 0);
      if (celdas.some((c) => /código|asignatura|temática|evidencia/i.test(c))) {
        continue;
      }
      if (celdas.length >= 2) {
        lineasProcesadas.push(`• ${celdas[0]}: ${celdas.slice(1).join(' - ')}`);
      } else if (celdas.length === 1) {
        lineasProcesadas.push(`• ${celdas[0]}`);
      }
    } else {
      lineasProcesadas.push(linea);
    }
  }

  limpio = lineasProcesadas.join('\n');
  limpio = limpio
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/([^\n])\s*•\s+/g, '$1\n   • ')
    .replace(/^\s*[-*•]\s+/gm, '   • ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return limpio;
}

function guardarCopiaLocal(filename, buffer) {
  try {
    if (!fs.existsSync(DESCARGAS_DIR)) {
      fs.mkdirSync(DESCARGAS_DIR, { recursive: true });
    }
    const rutaDestino = path.join(DESCARGAS_DIR, filename);
    fs.writeFileSync(rutaDestino, buffer);
  } catch (err) {
    console.error('Error al guardar copia local:', err.message);
  }
}

function construirRichTextMaterias(textoMaterias) {
  const baseFont = { name: 'Tahoma', size: 9, color: { argb: 'FF000000' } };
  const boldFont = { ...baseFont, bold: true };
  const lineas = textoMaterias.split('\n');
  const richText = [];

  lineas.forEach((linea, idx) => {
    const sufijo = idx < lineas.length - 1 ? '\n' : '';
    const match = linea.match(/^(\s*•\s*[^:\n]+\([^)\n]+\)\s*:?)(.*)$/) || linea.match(/^(\s*•\s*[^:\n]+:)(.*)$/);

    if (match) {
      richText.push({ font: boldFont, text: match[1] });
      richText.push({ font: baseFont, text: `${match[2]}${sufijo}` });
    } else {
      richText.push({ font: baseFont, text: `${linea}${sufijo}` });
    }
  });

  return { richText };
}

function normalizarTablasWorkbook(workbook) {
  // ExcelJS interpreta las tablas de la plantilla sin headerRowCount como headerRow=false y genera XML inválido con autoFilter
  for (const ws of workbook.worksheets) {
    const tables = ws.getTables ? ws.getTables() : Object.values(ws.tables || {});
    for (const tableWrapper of tables) {
      if (tableWrapper?.table && tableWrapper.table.headerRow === false) {
        tableWrapper.table.headerRow = true;
      }
    }
  }
}

function formatearFechaSoloDia(fecha) {
  if (!fecha) return '';
  const d = new Date(fecha);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-EC', { timeZone: 'UTC' });
}

function formatearFechaLocal(fecha) {
  if (!fecha) return '';
  const d = new Date(fecha);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-EC', { timeZone: 'America/Guayaquil' });
}

function formatearFechaFlexible(fecha) {
  if (!fecha) return '';
  const d = new Date(fecha);
  if (isNaN(d.getTime())) return '';
  const esMedianocheUtc =
    d.getUTCHours() === 0 &&
    d.getUTCMinutes() === 0 &&
    d.getUTCSeconds() === 0 &&
    d.getUTCMilliseconds() === 0;
  return esMedianocheUtc ? formatearFechaSoloDia(d) : formatearFechaLocal(d);
}

function obtenerTelefonoFijoEstudiante(datosEstudiante, celularRegistrado = '') {
  const tel = String(datosEstudiante?.telefono || '').trim();
  if (!tel) return '';
  const digitosTel = tel.replace(/\D/g, '');
  const digitosCel = String(celularRegistrado || '').replace(/\D/g, '');
  if (digitosTel && digitosCel && digitosTel === digitosCel) {
    return '';
  }
  return tel;
}

export const excelService = {
  // Genera el archivo Excel F_AA_119 para practicas empresariales y laborales
  async generarExcelInformeLaboral({ aula, estudiante, docente, formularioPendiente }) {
    const workbook = new ExcelJS.Workbook();
    let worksheet;

    if (fs.existsSync(PLANTILLA_LABORAL)) {
      await workbook.xlsx.readFile(PLANTILLA_LABORAL);
      worksheet = workbook.getWorksheet('FORMULARIO') || workbook.worksheets[0];
    } else {
      worksheet = workbook.addWorksheet('FORMULARIO');
      worksheet.getCell('A1').value = 'INFORME F_AA_119 - PRACTICAS PREPROFESIONALES';
    }

    const nombreCompletoEstudiante = `${estudiante?.nombres || ''} ${estudiante?.apellidos || ''}`.trim();
    const nombreCompletoDocente = docente ? `${docente?.nombres || ''} ${docente?.apellidos || ''}`.trim() : '';
    const entidad = formularioPendiente?.entidadReceptora || {};
    const contenido = formularioPendiente?.contenidoIa || {};

    // 1. Datos de la entidad receptora
    if (entidad.razonSocial) worksheet.getCell('D10').value = entidad.razonSocial;
    if (entidad.ruc) worksheet.getCell('D11').value = entidad.ruc;
    if (entidad.direccion) worksheet.getCell('D12').value = entidad.direccion;
    if (entidad.correo) worksheet.getCell('D13').value = entidad.correo;
    if (entidad.ciudad) worksheet.getCell('C14').value = entidad.ciudad;
    if (entidad.telefono) worksheet.getCell('H14').value = entidad.telefono;
    if (entidad.celular) worksheet.getCell('J14').value = entidad.celular;
    if (entidad.tipoEntidad) worksheet.getCell('E15').value = entidad.tipoEntidad;
    if (entidad.responsable) worksheet.getCell('E16').value = entidad.responsable;

    // 2. Datos del practicante
    worksheet.getCell('E21').value = nombreCompletoEstudiante;
    worksheet.getCell('E22').value = estudiante?.cedula || '';
    worksheet.getCell('E23').value = formularioPendiente?.creditosAprobados || '';

    // 3. Responsabilidad y consentimiento
    worksheet.getCell('B26').value = nombreCompletoEstudiante;
    worksheet.getCell('I26').value = estudiante?.cedula || '';

    // 4. Datos de la practica
    if (nombreCompletoDocente) worksheet.getCell('D33').value = nombreCompletoDocente;
    const cellA43 = worksheet.getCell('A43');
    if (contenido.asignaturasUtilidad) {
      const textoMaterias = limpiarTextoParaExcel(contenido.asignaturasUtilidad)
        .replace(/;\s*/g, '\n   • ')
        .replace(/^([^•\n\s])/, '   • $1');
      cellA43.value = construirRichTextMaterias(textoMaterias);
      cellA43.alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
      const numLineasMaterias = Math.max(textoMaterias.split('\n').length, Math.ceil(textoMaterias.length / 100));
      worksheet.getRow(43).height = Math.max(45, numLineasMaterias * 15 + 8);
    } else {
      cellA43.value = '';
    }

    // 5. Actividades desarrolladas
    worksheet.getCell('D47').value = entidad.areaAsignada || 'Desarrollo de Software / TI';
    if (aula?.fechaInicio) {
      worksheet.getCell('E49').value = formatearFechaSoloDia(aula.fechaInicio);
    }
    if (aula?.fechaFin) {
      worksheet.getCell('H49').value = formatearFechaSoloDia(aula.fechaFin);
    }

    const horario = formularioPendiente?.horarioSemanal || {};
    const diasCols = [
      ['B', 'lunes'],
      ['C', 'martes'],
      ['D', 'miercoles'],
      ['E', 'jueves'],
      ['F', 'viernes'],
      ['G', 'sabado'],
      ['H', 'domingo']
    ];
    const tienePorDias = diasCols.some(([, dia]) => Array.isArray(horario[dia]));

    diasCols.forEach(([col, dia], idx) => {
      let valIni = '';
      let valFin = '';

      if (tienePorDias) {
        const bloques = Array.isArray(horario[dia]) ? horario[dia] : [];
        if (bloques.length === 1) {
          valIni = bloques[0].horaInicio || '';
          valFin = bloques[0].horaFin || '';
        } else if (bloques.length >= 2) {
          valIni = `${bloques[0].horaInicio} - ${bloques[0].horaFin}`;
          valFin = bloques
            .slice(1)
            .map((b) => `${b.horaInicio} - ${b.horaFin}`)
            .join(' / ');
        }
      } else if (idx < 5) {
        valIni = horario.horaInicio || '';
        valFin = horario.horaFin || '';
      }

      const cIni = worksheet.getCell(`${col}51`);
      cIni.value = valIni;
      cIni.font = { name: 'Tahoma', size: 8, bold: true, color: { argb: 'FF000000' } };
      cIni.alignment = { vertical: 'middle', horizontal: 'center' };

      const cFin = worksheet.getCell(`${col}52`);
      cFin.value = valFin;
      cFin.font = { name: 'Tahoma', size: 8, bold: true, color: { argb: 'FF000000' } };
      cFin.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    if (horario.observacionesFechas) {
      const cellObs = worksheet.getCell('B53');
      cellObs.value = horario.observacionesFechas;
      cellObs.font = { name: 'Tahoma', size: 8, color: { argb: 'FF000000' } };
      cellObs.alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
    }

    const cellHorasSem = worksheet.getCell('I52');
    cellHorasSem.value = horario.horasSemanales || 0;
    cellHorasSem.font = { name: 'Tahoma', size: 9, bold: true, color: { argb: 'FF000000' } };
    cellHorasSem.alignment = { vertical: 'middle', horizontal: 'center' };

    worksheet.getCell('I54').value =
      formularioPendiente?.totalHoras || horario.horasProyectadas || aula?.horasRequeridas || 240;

    const cellA56 = worksheet.getCell('A56');
    if (contenido.principalesActividades) {
      const textoAct = limpiarTextoParaExcel(contenido.principalesActividades);
      cellA56.value = textoAct;
      cellA56.font = { name: 'Tahoma', size: 9, color: { argb: 'FF000000' } };
      cellA56.alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
      const lineasAct = Math.max(textoAct.split('\n').length, Math.ceil(textoAct.length / 110));
      worksheet.getRow(56).height = Math.max(60, lineasAct * 14 + 10);
    } else {
      cellA56.value = '';
    }

    const cellA58 = worksheet.getCell('A58');
    if (contenido.habilidadesAdquiridas) {
      const textoHab = limpiarTextoParaExcel(contenido.habilidadesAdquiridas);
      cellA58.value = textoHab;
      cellA58.font = { name: 'Tahoma', size: 9, color: { argb: 'FF000000' } };
      cellA58.alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
      const lineasHab = Math.max(textoHab.split('\n').length, Math.ceil(textoHab.length / 110));
      worksheet.getRow(58).height = Math.max(45, lineasHab * 14 + 10);
    } else {
      cellA58.value = '';
    }

    const cellA62 = worksheet.getCell('A62');
    if (contenido.observacionesTemas) {
      const textoObs = limpiarTextoParaExcel(contenido.observacionesTemas);
      cellA62.value = textoObs;
      cellA62.font = { name: 'Tahoma', size: 9, color: { argb: 'FF000000' } };
      cellA62.alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
      const lineasObs = Math.max(textoObs.split('\n').length, Math.ceil(textoObs.length / 110));
      worksheet.getRow(62).height = Math.max(40, lineasObs * 14 + 10);
    } else {
      cellA62.value = '';
    }

    // Evaluacion cualitativa (Seccion 5): solo marcar si fue llenada en evaluacionCualitativa
    const evalCual = formularioPendiente?.evaluacionCualitativa || {};
    const colPorNivel = {
      Excelente: 'G',
      'Muy Buena': 'H',
      Satisfactoria: 'I',
      Deficiente: 'J'
    };
    const filasEval = [
      [66, evalCual.asistenciaPuntualidad],
      [67, evalCual.desempeno],
      [68, evalCual.motivacion],
      [69, evalCual.conocimientosDestrezas]
    ];
    filasEval.forEach(([fila, valor]) => {
      ['G', 'H', 'I', 'J'].forEach((col) => {
        worksheet.getCell(`${col}${fila}`).value = '';
      });
      const colElegida = colPorNivel[valor];
      if (colElegida) {
        const c = worksheet.getCell(`${colElegida}${fila}`);
        c.value = 'X';
        c.font = { name: 'Tahoma', size: 9, bold: true, color: { argb: 'FF000000' } };
        c.alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });

    // 6. Seguimiento y evaluacion del tutor academico (solo se llena cuando el docente completa el endpoint de Seccion 6)
    const seg = formularioPendiente?.seguimientoTutor || {};
    if (seg.completadoPorTutor) {
      worksheet.getCell('B74').value = seg.conformidadPlan !== false ? 'X' : '';
      worksheet.getCell('D74').value = seg.conformidadPlan === false ? 'X' : '';
      if (seg.observacionesPlan) worksheet.getCell('G74').value = seg.observacionesPlan;
      if (seg.novedades) worksheet.getCell('A76').value = seg.novedades;

      const actsSeg = Array.isArray(seg.actividadesSeguimiento) ? seg.actividadesSeguimiento : [];
      [79, 80, 81].forEach((fila, idx) => {
        if (actsSeg[idx]) {
          if (actsSeg[idx].actividad) worksheet.getCell(`A${fila}`).value = actsSeg[idx].actividad;
          if (actsSeg[idx].fecha) {
            worksheet.getCell(`D${fila}`).value = formatearFechaFlexible(actsSeg[idx].fecha);
          }
          if (actsSeg[idx].resultados) worksheet.getCell(`F${fila}`).value = actsSeg[idx].resultados;
        }
      });

      const evalT = seg.evaluacionCualitativaTutor || {};
      worksheet.getCell('G85').value = evalT.recomiendaEntidad !== false ? 'X' : '';
      worksheet.getCell('H85').value = evalT.recomiendaEntidad === false ? 'X' : '';
      worksheet.getCell('G86').value = evalT.aportaPerfilEgreso !== false ? 'X' : '';
      worksheet.getCell('H86').value = evalT.aportaPerfilEgreso === false ? 'X' : '';
      worksheet.getCell('G87').value = evalT.recomiendaAprobacion !== false ? 'X' : '';
      worksheet.getCell('H87').value = evalT.recomiendaAprobacion === false ? 'X' : '';
      if (seg.observacionesMejora) {
        worksheet.getCell('A88').value = `Observaciones / acciones de mejora: ${seg.observacionesMejora}`;
      }
    }

    // 8. Firmas de responsabilidad: izquierda Tutor EPN (fecha cuando aprueba el tutor), derecha Entidad Receptora
    if ((formularioPendiente?.estado === 'aprobado_docente' || formularioPendiente?.estado === 'aprobado') && seg.fechaRevisionTutor) {
      worksheet.getCell('C99').value = formatearFechaLocal(seg.fechaRevisionTutor);
    }
    if (nombreCompletoDocente) worksheet.getCell('B103').value = nombreCompletoDocente;
    if (docente?.cedula) worksheet.getCell('B104').value = docente.cedula;
    worksheet.getCell('G103').value = entidad.responsable || '';
    worksheet.getCell('G104').value = entidad.cedulaResponsable || '';

    normalizarTablasWorkbook(workbook);
    const buffer = await workbook.xlsx.writeBuffer();
    const safeCedula = (estudiante?.cedula || 'ESTUDIANTE').replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = `F_AA_119_Informe_Practicas_Laborales_${safeCedula}.xlsx`;

    guardarCopiaLocal(filename, buffer);

    return { buffer, filename };
  },

  // Genera el archivo Excel FCP_001A para convalidacion y servicio comunitario
  async generarExcelInformeComunitario({ aula, estudiante, docente, formularioPendiente }) {
    const workbook = new ExcelJS.Workbook();
    let worksheet;

    if (fs.existsSync(PLANTILLA_COMUNITARIO)) {
      await workbook.xlsx.readFile(PLANTILLA_COMUNITARIO);
      worksheet = workbook.getWorksheet('FORMULARIO') || workbook.worksheets[0];
    } else {
      worksheet = workbook.addWorksheet('FORMULARIO');
      worksheet.getCell('A1').value = 'INFORME FCP_001A - CONVALIDACION Y SERVICIO COMUNITARIO';
    }

    const nombreCompletoEstudiante = `${estudiante?.nombres || ''} ${estudiante?.apellidos || ''}`.trim();
    const nombreCompletoDocente = docente ? `${docente?.nombres || ''} ${docente?.apellidos || ''}`.trim() : '';
    const entidad = formularioPendiente?.entidadReceptora || {};
    const contenido = formularioPendiente?.contenidoIa || {};

    // 2. Tipo de convalidacion solicitada
    worksheet.getCell('F18').value = 'X';

    // 3. Informacion personal del estudiante
    worksheet.getCell('C26').value = nombreCompletoEstudiante;
    worksheet.getCell('C27').value = estudiante?.cedula || '';
    worksheet.getCell('C28').value = estudiante?.correo || '';
    worksheet.getCell('H28').value = '';
    worksheet.getCell('J28').value = estudiante?.telefono || '';

    // 4. Documentacion soporte
    worksheet.getCell('A31').value = 'Bitacoras aprobadas en plataforma digital, registro de beneficiarios comunitarios y memoria de impacto social.';

    // 5. Entidad u organizacion comunitaria
    if (entidad.razonSocial) worksheet.getCell('C34').value = entidad.razonSocial;
    if (entidad.ruc) worksheet.getCell('C35').value = entidad.ruc;
    if (entidad.direccion) worksheet.getCell('C36').value = entidad.direccion;
    if (entidad.ciudad) worksheet.getCell('C37').value = entidad.ciudad;
    if (entidad.telefono) worksheet.getCell('H37').value = entidad.telefono;
    if (entidad.correo) worksheet.getCell('C38').value = entidad.correo;
    if (entidad.tipoEntidad) worksheet.getCell('C39').value = entidad.tipoEntidad;

    // 6. Actividades comunitarias desarrolladas
    if (contenido.resumenActividades) {
      const cell = worksheet.getCell('A48');
      cell.value = limpiarTextoParaExcel(contenido.resumenActividades);
      cell.font = { name: 'Tahoma', size: 9, color: { argb: 'FF000000' } };
      cell.alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
    }
    if (contenido.contribucionConocimientos) {
      const cell = worksheet.getCell('A50');
      cell.value = limpiarTextoParaExcel(contenido.contribucionConocimientos);
      cell.font = { name: 'Tahoma', size: 9, color: { argb: 'FF000000' } };
      cell.alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
    }
    if (contenido.resultadosAprendizaje) {
      const cell = worksheet.getCell('A52');
      cell.value = limpiarTextoParaExcel(contenido.resultadosAprendizaje);
      cell.font = { name: 'Tahoma', size: 9, color: { argb: 'FF000000' } };
      cell.alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
    }
    if (contenido.asignaturasMalla) {
      const cell = worksheet.getCell('A54');
      cell.value = limpiarTextoParaExcel(contenido.asignaturasMalla);
      cell.font = { name: 'Tahoma', size: 9, color: { argb: 'FF000000' } };
      cell.alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
    }

    // 7. Fechas y horas reportadas
    if (aula?.fechaInicio) {
      worksheet.getCell('C58').value = formatearFechaSoloDia(aula.fechaInicio);
    }
    if (aula?.fechaFin) {
      worksheet.getCell('H58').value = formatearFechaSoloDia(aula.fechaFin);
    }
    worksheet.getCell('C59').value = formularioPendiente?.totalHoras || aula?.horasRequeridas || 96;

    // 8. Responsabilidad de la declaracion
    worksheet.getCell('B63').value = nombreCompletoEstudiante;
    worksheet.getCell('I63').value = estudiante?.cedula || '';
    worksheet.getCell('B65').value = formatearFechaLocal(new Date());

    // 9. Dictamen inicial del tutor academico
    if (nombreCompletoDocente) worksheet.getCell('C68').value = nombreCompletoDocente;
    worksheet.getCell('H68').value = 'ESFOT';
    worksheet.getCell('H69').value = 'X';
    worksheet.getCell('H70').value = 'X';
    worksheet.getCell('H71').value = 'X';
    worksheet.getCell('F74').value = formularioPendiente?.totalHoras || aula?.horasRequeridas || 96;

    normalizarTablasWorkbook(workbook);
    const buffer = await workbook.xlsx.writeBuffer();
    const safeCedula = (estudiante?.cedula || 'ESTUDIANTE').replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = `FCP_001A_Informe_Convalidacion_Comunitario_${safeCedula}.xlsx`;

    guardarCopiaLocal(filename, buffer);

    return { buffer, filename };
  },

  // Genera el archivo Excel FCP_001A desde plantilla limpia para aulas de convalidacion (laboral o comunitaria)
  async generarExcelInformeConvalidacionFcp001a({ aula, estudiante, docente, formularioPendiente }) {
    const workbook = new ExcelJS.Workbook();
    let worksheet;

    if (fs.existsSync(PLANTILLA_COMUNITARIO)) {
      await workbook.xlsx.readFile(PLANTILLA_COMUNITARIO);
      worksheet = workbook.getWorksheet('FORMULARIO') || workbook.worksheets[0];
    } else {
      worksheet = workbook.addWorksheet('FORMULARIO');
      worksheet.getCell('A1').value = 'INFORME FCP_001A - CONVALIDACION';
    }

    const nombreCompletoEstudiante = `${estudiante?.nombres || ''} ${estudiante?.apellidos || ''}`.trim();
    const nombreCompletoDocente = docente ? `${docente?.nombres || ''} ${docente?.apellidos || ''}`.trim() : '';
    const entidad = formularioPendiente?.entidadReceptora || {};
    const contenido = formularioPendiente?.contenidoIa || {};
    const datosEst = formularioPendiente?.datosEstudiante || {};
    const declResp = formularioPendiente?.declaracionResponsabilidad || {};
    const fechasConv = formularioPendiente?.fechasConvalidacion || {};

    const escribirCelda = (ref, valor, { bold = false, horizontal = 'left', vertical = 'middle', wrapText = true } = {}) => {
      const cell = worksheet.getCell(ref);
      cell.value = valor;
      cell.font = { name: 'Tahoma', size: 9, bold, color: { argb: 'FF000000' } };
      cell.alignment = { wrapText, vertical, horizontal };
    };

    // Cabecera: Unidad academica y carrera
    escribirCelda('A4', 'ESCUELA DE FORMACIÓN DE TECNÓLOGOS', { bold: true });
    const carreraTexto = formularioPendiente?.carrera || aula?.carrera;
    if (carreraTexto) {
      escribirCelda('C5', carreraTexto);
    }

    // Secciones 1 y 2: Marcar X en las casillas seleccionadas por el estudiante
    const marcas = Array.isArray(formularioPendiente?.seccion1y2Marcas) && formularioPendiente.seccion1y2Marcas.length > 0
      ? formularioPendiente.seccion1y2Marcas
      : (Array.isArray(aula?.seccion1y2Marcas) && aula.seccion1y2Marcas.length > 0
          ? aula.seccion1y2Marcas
          : [aula?.modalidad === 'laboral' ? 'A14' : 'F14']);

    for (const ref of marcas) {
      escribirCelda(ref, 'X', { bold: true, horizontal: 'center', vertical: 'middle', wrapText: false });
    }

    // Seccion 3: Datos del estudiante
    const nombreSec3 = datosEst.nombresApellidos || nombreCompletoEstudiante;
    const cedulaSec3 = datosEst.cedula || estudiante?.cedula || '';
    const correoSec3 = datosEst.correo || estudiante?.correo || '';
    const telSec3 = datosEst.telefono || obtenerTelefonoFijoEstudiante(datosEst, estudiante?.telefono) || 'N/A';
    const celSec3 = datosEst.celular || estudiante?.telefono || 'N/A';

    escribirCelda('C26', nombreSec3);
    escribirCelda('C27', cedulaSec3);
    escribirCelda('C28', correoSec3);
    escribirCelda('H28', telSec3);
    escribirCelda('J28', celSec3);

    // Seccion 4: Documentacion soporte estandarizada
    const horasCert =
      formularioPendiente?.horasCertificado ||
      aula?.certificadoPdf?.horasDetectadas ||
      formularioPendiente?.totalHoras ||
      aula?.horasRequeridas;
    const sec4Texto =
      formularioPendiente?.documentacionSoporte ||
      construirTextoSeccion4Estandar({
        modalidad: aula?.modalidad,
        areaOEmpresa: entidad.razonSocial || aula?.datosInstitucion?.razonSocial,
        tituloCertificado: formularioPendiente?.tituloCertificado,
        horasCertificado: horasCert
      });
    escribirCelda('A31', sec4Texto, { vertical: 'top' });

    // Seccion 5: Informacion de la institucion
    if (entidad.razonSocial) escribirCelda('C34', entidad.razonSocial);
    if (entidad.ruc) escribirCelda('C35', entidad.ruc);
    if (entidad.direccion) escribirCelda('C36', entidad.direccion);
    if (entidad.ciudad) escribirCelda('B37', entidad.ciudad);
    if (entidad.telefono) escribirCelda('H37', entidad.telefono);
    if (entidad.celular) escribirCelda('J37', entidad.celular);
    if (entidad.correo) escribirCelda('D38', entidad.correo);
    if (entidad.tipoEntidad) escribirCelda('D39', entidad.tipoEntidad);
    if (entidad.campoAmplio) escribirCelda('D40', entidad.campoAmplio);
    if (entidad.campoEspecifico) escribirCelda('D41', entidad.campoEspecifico);
    escribirCelda('D42', entidad.codigoProyecto || 'N/A');
    escribirCelda('H42', entidad.nombreProyecto || 'N/A');

    // Seccion 6: Informacion de las actividades realizadas (mejorada por IA / editada)
    const calcularLineasEnvueltas = (texto = '', ancho = 100) =>
      texto
        .split('\n')
        .reduce((total, linea) => total + Math.max(1, Math.ceil(linea.length / ancho)), 0);

    const inyectarCeldaTexto = (ref, fila, texto) => {
      if (!texto) return;
      const textoLimpio = limpiarTextoParaExcel(texto);
      escribirCelda(ref, textoLimpio, { vertical: 'top', horizontal: 'left' });
      const lineas = calcularLineasEnvueltas(textoLimpio, 100);
      worksheet.getRow(fila).height = Math.max(45, lineas * 14 + 12);
    };

    inyectarCeldaTexto('A48', 48, contenido.resumenActividades);
    inyectarCeldaTexto('A50', 50, contenido.contribucionConocimientos);
    inyectarCeldaTexto('A52', 52, contenido.resultadosAprendizaje);
    if (contenido.asignaturasMalla) {
      const textoMalla = limpiarTextoParaExcel(contenido.asignaturasMalla)
        .replace(/;\s*/g, '\n   • ')
        .replace(/^([^•\n\s])/, '   • $1');
      const cellA54 = worksheet.getCell('A54');
      cellA54.value = construirRichTextMaterias(textoMalla);
      cellA54.alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
      const lineas = calcularLineasEnvueltas(textoMalla, 100);
      worksheet.getRow(54).height = Math.max(45, lineas * 14 + 12);
    }

    // Seccion 7: Informacion adicional (fechas DD/MM/AAAA y estandar de horas)
    const fechaIniTxt = fechasConv.fechaInicio || formatearFechaDDMMAAAA(aula?.fechaInicio);
    const fechaFinTxt = fechasConv.fechaFin || formatearFechaDDMMAAAA(aula?.fechaFin);
    if (fechaIniTxt) {
      escribirCelda('C58', fechaIniTxt, { horizontal: 'center' });
    }
    if (fechaFinTxt) {
      escribirCelda('H58', fechaFinTxt, { horizontal: 'center' });
    }
    const horasFinales = formularioPendiente?.totalHoras || aula?.horasRequeridas || 0;
    escribirCelda('C59', construirTextoSeccion7HorasEstandar(horasFinales, aula?.modalidad));

    // Seccion 8: Responsabilidad y consentimiento (H65 Firma permanece vacio)
    escribirCelda('B63', declResp.nombresApellidos || nombreSec3);
    escribirCelda('I63', declResp.cedula || cedulaSec3);
    const fechaDeclTxt =
      declResp.fecha ||
      formatearFechaDDMMAAAA(formularioPendiente?.fechaDeclaracion || new Date());
    escribirCelda('B65', fechaDeclTxt, { horizontal: 'center' });

    // Seccion 9 y 11 azul: Informe del Tutor EPN
    const seg = formularioPendiente?.seguimientoTutor || {};
    const nombreTutorFinal = seg.nombreTutor || nombreCompletoDocente;
    if (seg.completadoPorTutor) {
      if (nombreTutorFinal) escribirCelda('B68', nombreTutorFinal);
      escribirCelda('G68', seg.unidadAcademica || 'ESFOT');

      const evalT = seg.evaluacionCualitativaTutor || {};
      const q1 = evalT.recomiendaEntidad !== false;
      const q2 = evalT.aportaPerfilEgreso !== false;
      const q3 = evalT.recomiendaAprobacion !== false;

      escribirCelda('H69', q1 ? 'X' : '', { bold: true, horizontal: 'center' });
      escribirCelda('J69', q1 ? '' : 'X', { bold: true, horizontal: 'center' });
      escribirCelda('H70', q2 ? 'X' : '', { bold: true, horizontal: 'center' });
      escribirCelda('J70', q2 ? '' : 'X', { bold: true, horizontal: 'center' });
      escribirCelda('H71', q3 ? 'X' : '', { bold: true, horizontal: 'center' });
      escribirCelda('J71', q3 ? '' : 'X', { bold: true, horizontal: 'center' });

      const analisis = seg.observacionesPlan || seg.observacionesMejora || '';
      if (analisis) {
        inyectarCeldaTexto('A73', 73, analisis);
      }
      escribirCelda('E74', seg.horasValidadasSugeridas || horasFinales, { horizontal: 'center' });
    }

    const estaAprobadoTutor =
      formularioPendiente?.estado === 'aprobado_docente' || formularioPendiente?.estado === 'aprobado';

    const fechaRecepTutorTxt = formatearFechaDDMMAAAA(
      seg.fechaRecepcionTutor || aula?.fechaEntregaExpediente
    );
    if (fechaRecepTutorTxt) {
      escribirCelda('C83', fechaRecepTutorTxt, { horizontal: 'center' });
    }
    if ((seg.completadoPorTutor || estaAprobadoTutor) && seg.fechaRevisionTutor) {
      escribirCelda('C84', formatearFechaDDMMAAAA(seg.fechaRevisionTutor), { horizontal: 'center' });
    }
    if (nombreTutorFinal) {
      escribirCelda('B88', nombreTutorFinal);
    }

    // Seccion 10 y 11 verde: Comision de Practicas Preprofesionales y Decano/Director
    const resCom = formularioPendiente?.resolucionComision || {};
    if (resCom.avalaAprobacion === true || resCom.completadoPorAdmin === true) {
      if (aula?.modalidad === 'laboral') {
        escribirCelda('C78', resCom.horasAprobadasLaborales ?? horasFinales, { horizontal: 'center' });
      } else {
        escribirCelda('H78', resCom.horasAprobadasComunitarias ?? horasFinales, { horizontal: 'center' });
      }
      if (resCom.observacionesComision) {
        inyectarCeldaTexto('C79', 79, resCom.observacionesComision);
      }

      const fechaRecepComTxt = formatearFechaDDMMAAAA(
        resCom.fechaRecepcionComision || seg.fechaRevisionTutor
      );
      if (fechaRecepComTxt) {
        escribirCelda('H83', fechaRecepComTxt, { horizontal: 'center' });
      }
      const fechaAprobComTxt = formatearFechaDDMMAAAA(resCom.fechaResolucion);
      if (fechaAprobComTxt) {
        escribirCelda('H84', fechaAprobComTxt, { horizontal: 'center' });
      }
      if (resCom.nombrePresidenteComision) {
        escribirCelda('G88', resCom.nombrePresidenteComision);
      }
      const fechaRecepDecTxt = formatearFechaDDMMAAAA(resCom.fechaRecepcionDecano);
      if (fechaRecepDecTxt) {
        escribirCelda('F91', fechaRecepDecTxt, { horizontal: 'center' });
      }
      const fechaAutDecTxt = formatearFechaDDMMAAAA(resCom.fechaAutorizacionDecano);
      if (fechaAutDecTxt) {
        escribirCelda('F92', fechaAutDecTxt, { horizontal: 'center' });
      }
      if (resCom.nombreDecano) {
        escribirCelda('D96', resCom.nombreDecano);
      }
    }

    normalizarTablasWorkbook(workbook);
    const buffer = await workbook.xlsx.writeBuffer();
    const safeCedula = (cedulaSec3 || 'ESTUDIANTE').replace(/[^a-zA-Z0-9_-]/g, '');
    const prefijoMod = aula?.modalidad === 'laboral' ? 'Laboral' : 'Comunitario';
    const filename = `FCP_001A_Convalidacion_${prefijoMod}_${safeCedula}.xlsx`;

    guardarCopiaLocal(filename, buffer);

    return { buffer, filename };
  }
};
