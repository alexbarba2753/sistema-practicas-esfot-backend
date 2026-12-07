import path from 'path';
import fs from 'fs';
import ExcelJS from 'exceljs';
import { errorHttp } from '../../domain/utils/errorHttp.js';
import {
  construirObservacionComisionEstandar,
  construirTextoSeccion4Estandar,
  construirTextoSeccion7HorasEstandar,
  formatearFechaDDMMAAAA
} from '../../domain/utils/validarConvalidacionFcp001a.js';
import { CARRERA_DEFECTO, MODALIDADES } from '../../domain/constants/practicasConstants.js';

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

function limpiarTextoFcp001a(texto) {
  if (!texto || typeof texto !== 'string') return '';

  return texto
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/^\s*[-*_]{3,}\s*$/gm, '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/([^\n])\s*[•]\s+/g, '$1\n* ')
    .replace(/^\s*[•*]\s+/gm, '* ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function construirRichTextMateriasFcp001a(textoMaterias) {
  const baseFont = { name: 'Tahoma', size: 9, color: { argb: 'FF000000' } };
  const boldFont = { ...baseFont, bold: true };
  const lineasRaw = String(textoMaterias || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const lineasNormalizadas = [];
  for (const linea of lineasRaw) {
    if (/^[-–—]\s+/.test(linea)) {
      lineasNormalizadas.push({ tipo: 'detalle', texto: ` - ${linea.replace(/^[-–—]\s+/, '').trim()}` });
      continue;
    }

    const limpia = linea.replace(/^[•*]\s*/, '').trim();
    const matchDosPartes =
      limpia.match(/^([^:\n]+\([^)\n]+\))\s*:\s*(.+)$/) ||
      limpia.match(/^([^:\n]+)\s*:\s*(.+)$/);

    if (matchDosPartes) {
      lineasNormalizadas.push({ tipo: 'materia', texto: `* ${matchDosPartes[1].trim()}` });
      lineasNormalizadas.push({ tipo: 'detalle', texto: ` - ${matchDosPartes[2].trim()}` });
    } else {
      lineasNormalizadas.push({ tipo: 'materia', texto: `* ${limpia}` });
    }
  }

  const richText = [];
  lineasNormalizadas.forEach((item, idx) => {
    const sufijo = idx < lineasNormalizadas.length - 1 ? '\n' : '';
    richText.push({
      font: item.tipo === 'materia' ? boldFont : baseFont,
      text: `${item.texto}${sufijo}`
    });
  });

  return {
    richText,
    textoPlano: lineasNormalizadas.map((item) => item.texto).join('\n')
  };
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

    const aplicarEstiloCelda = (
      ref,
      { name = 'Tahoma', size = 9, bold = false, horizontal = 'left', vertical = 'middle', wrapText = true } = {}
    ) => {
      const cell = worksheet.getCell(ref);
      cell.style = {
        ...cell.style,
        font: { name, size, bold, color: { argb: 'FF000000' } },
        alignment: { wrapText, vertical, horizontal }
      };
    };

    const escribirCelda = (ref, valor, opciones = {}) => {
      const cell = worksheet.getCell(ref);
      cell.value = valor;
      aplicarEstiloCelda(ref, opciones);
    };

    const escribirCorreoCelda = (ref, valor, { horizontal = 'left' } = {}) => {
      const texto = String(valor || '').trim();
      const cell = worksheet.getCell(ref);
      const matchCorreo = texto.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      if (matchCorreo) {
        cell.value = { text: texto, hyperlink: `mailto:${matchCorreo[0]}` };
        cell.style = {
          ...cell.style,
          font: { name: 'Tahoma', size: 9, bold: false, underline: true, color: { argb: 'FF0563C1' } },
          alignment: { wrapText: true, vertical: 'middle', horizontal }
        };
      } else {
        escribirCelda(ref, texto || 'N/A', { bold: true, horizontal });
      }
    };

    const titulosSeccionIzquierda = [
      'A12', 'A22', 'A25', 'A30', 'A33', 'A46', 'A56', 'A62', 'A67', 'A76', 'A81'
    ];
    for (const ref of titulosSeccionIzquierda) {
      aplicarEstiloCelda(ref, { name: 'Tahoma', size: 10, bold: true, horizontal: 'left' });
    }
    for (const ref of ['A13', 'F13', 'A82', 'F82', 'A90']) {
      aplicarEstiloCelda(ref, { name: 'Tahoma', size: 10, bold: true, horizontal: 'center' });
    }

    const titulosCamposIzquierda = [
      'A26', 'A27', 'A28', 'G28', 'I28',
      'A34', 'A35', 'A36', 'A37', 'G37', 'I37', 'A38', 'A39', 'A40', 'A41', 'A42',
      'A47', 'A49', 'A51', 'A53',
      'A57', 'A58', 'F58', 'A59',
      'A65', 'G65',
      'A68', 'E68', 'A69', 'A70', 'A71', 'A72', 'A74',
      'A77', 'A78', 'F78', 'A79',
      'A83', 'A84', 'A88', 'F83', 'F84', 'F88',
      'C91', 'C92', 'C96', 'A98', 'F98'
    ];
    for (const ref of titulosCamposIzquierda) {
      aplicarEstiloCelda(ref, { name: 'Tahoma', size: 9, bold: true, horizontal: 'left' });
    }
    for (const ref of ['F42', 'G69', 'I69', 'G70', 'I70', 'G71', 'I71']) {
      aplicarEstiloCelda(ref, { name: 'Tahoma', size: 9, bold: true, horizontal: 'center' });
    }

    for (const ref of ['A86', 'A87', 'F86', 'F87', 'C94', 'C95']) {
      aplicarEstiloCelda(ref, { name: 'Tahoma', size: 9, bold: false, horizontal: 'center', vertical: 'middle' });
    }

    // Cabecera: Unidad academica y carrera con jerarquia tipografica oficial
    aplicarEstiloCelda('A3', { name: 'Calibri', size: 16, bold: true, horizontal: 'center' });
    escribirCelda('A4', 'ESCUELA DE FORMACIÓN DE TECNÓLOGOS', {
      name: 'Calibri',
      size: 14,
      bold: true,
      horizontal: 'center'
    });
    aplicarEstiloCelda('A5', { name: 'Calibri', size: 12, bold: true, horizontal: 'left' });
    const carreraTexto = formularioPendiente?.carrera || aula?.carrera || CARRERA_DEFECTO;
    escribirCelda('C5', carreraTexto, {
      name: 'Calibri',
      size: 12,
      bold: true,
      horizontal: 'left'
    });

    // Secciones 1 y 2: Marcar X en las casillas seleccionadas por el estudiante
    const marcas = Array.isArray(formularioPendiente?.seccion1y2Marcas) && formularioPendiente.seccion1y2Marcas.length > 0
      ? formularioPendiente.seccion1y2Marcas
      : (Array.isArray(aula?.seccion1y2Marcas) && aula.seccion1y2Marcas.length > 0
          ? aula.seccion1y2Marcas
          : [aula?.modalidad === MODALIDADES.LABORAL ? 'A14' : 'F14']);

    for (const ref of marcas) {
      escribirCelda(ref, 'X', { bold: true, horizontal: 'center', vertical: 'middle', wrapText: false });
    }

    // Seccion 3: Datos del estudiante (estilo oficial del PDF)
    const nombreSec3 = datosEst.nombresApellidos || nombreCompletoEstudiante;
    const cedulaSec3 = datosEst.cedula || estudiante?.cedula || '';
    const correoSec3 = datosEst.correo || estudiante?.correo || '';
    const telSec3 = datosEst.telefono || obtenerTelefonoFijoEstudiante(datosEst, estudiante?.telefono) || 'N/A';
    const celSec3 = datosEst.celular || estudiante?.telefono || 'N/A';

    escribirCelda('C26', nombreSec3, { bold: true, horizontal: 'left' });
    escribirCelda('C27', cedulaSec3, { bold: true, horizontal: 'left' });
    escribirCorreoCelda('C28', correoSec3, { horizontal: 'left' });
    escribirCelda('H28', telSec3, { bold: true, horizontal: 'center' });
    escribirCelda('J28', celSec3, { bold: true, horizontal: 'center' });

    const calcularLineasEnvueltas = (texto = '', ancho = 138) =>
      String(texto || '')
        .split('\n')
        .reduce((total, linea) => total + Math.max(1, Math.ceil(linea.length / ancho)), 0);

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
    escribirCelda('A31', sec4Texto, { vertical: 'middle', horizontal: 'left' });
    worksheet.getRow(31).height = Math.max(20, Math.ceil(calcularLineasEnvueltas(sec4Texto, 138) * 12.4 + 6));

    // Seccion 5: Informacion de la institucion (estilo oficial del PDF)
    if (entidad.razonSocial) escribirCelda('C34', entidad.razonSocial, { bold: true, horizontal: 'left' });
    if (entidad.ruc) escribirCelda('C35', entidad.ruc, { bold: true, horizontal: 'left' });
    if (entidad.direccion) escribirCelda('C36', entidad.direccion, { bold: true, horizontal: 'left' });
    if (entidad.ciudad) escribirCelda('B37', entidad.ciudad, { bold: true, horizontal: 'left' });
    if (entidad.telefono) escribirCelda('H37', entidad.telefono, { bold: true, horizontal: 'left' });
    if (entidad.celular) escribirCelda('J37', entidad.celular, { bold: true, horizontal: 'left' });
    if (entidad.correo) escribirCorreoCelda('D38', entidad.correo, { horizontal: 'center' });
    if (entidad.tipoEntidad) escribirCelda('D39', entidad.tipoEntidad, { bold: true, horizontal: 'center' });
    if (entidad.campoAmplio) escribirCelda('D40', entidad.campoAmplio, { bold: false, horizontal: 'left' });
    if (entidad.campoEspecifico) escribirCelda('D41', entidad.campoEspecifico, { bold: false, horizontal: 'left' });
    escribirCelda('D42', entidad.codigoProyecto || 'N/A', { bold: true, horizontal: 'center' });
    escribirCelda('H42', entidad.nombreProyecto || 'N/A', { bold: true, horizontal: 'center' });

    // Seccion 6: Informacion de las actividades realizadas (viñetas * y alto ajustado)
    const inyectarCeldaTexto = (
      ref,
      fila,
      texto,
      { ancho = 138, minAlto = 24, horizontal = 'left', vertical = 'top', bold = false } = {}
    ) => {
      if (!texto) return;
      const textoLimpio = limpiarTextoFcp001a(texto);
      escribirCelda(ref, textoLimpio, { vertical, horizontal, bold });
      const lineas = calcularLineasEnvueltas(textoLimpio, ancho);
      worksheet.getRow(fila).height = Math.max(minAlto, Math.ceil(lineas * 12.4 + 6));
    };

    inyectarCeldaTexto('A48', 48, contenido.resumenActividades);
    inyectarCeldaTexto('A50', 50, contenido.contribucionConocimientos);
    inyectarCeldaTexto('A52', 52, contenido.resultadosAprendizaje);
    if (contenido.asignaturasMalla) {
      const { richText, textoPlano } = construirRichTextMateriasFcp001a(contenido.asignaturasMalla);
      const cellA54 = worksheet.getCell('A54');
      cellA54.value = { richText };
      cellA54.style = {
        ...cellA54.style,
        alignment: { wrapText: true, vertical: 'top', horizontal: 'left' }
      };
      const lineas = calcularLineasEnvueltas(textoPlano, 138);
      worksheet.getRow(54).height = Math.max(24, Math.ceil(lineas * 12.4 + 6));
    }

    // Seccion 7: Informacion adicional (fechas DD/MM/AAAA y estandar de horas)
    const fechaIniTxt = fechasConv.fechaInicio || formatearFechaDDMMAAAA(aula?.fechaInicio);
    const fechaFinTxt = fechasConv.fechaFin || formatearFechaDDMMAAAA(aula?.fechaFin);
    if (fechaIniTxt) {
      escribirCelda('C58', fechaIniTxt, { bold: true, horizontal: 'center' });
    }
    if (fechaFinTxt) {
      escribirCelda('H58', fechaFinTxt, { bold: true, horizontal: 'center' });
    }
    const horasFinales = formularioPendiente?.totalHoras || aula?.horasRequeridas || 0;
    escribirCelda('C59', construirTextoSeccion7HorasEstandar(horasFinales, aula?.modalidad), {
      bold: true,
      horizontal: 'center'
    });

    // Seccion 8: Responsabilidad y consentimiento (H65 Firma permanece vacio)
    escribirCelda('B63', declResp.nombresApellidos || nombreSec3, { bold: true, horizontal: 'center' });
    escribirCelda('I63', declResp.cedula || cedulaSec3, { bold: true, horizontal: 'center' });
    const fechaDeclTxt =
      declResp.fecha ||
      formatearFechaDDMMAAAA(formularioPendiente?.fechaDeclaracion || new Date());
    escribirCelda('B65', fechaDeclTxt, { bold: true, horizontal: 'center' });

    // Seccion 9 y 11 azul: Informe del Tutor EPN
    const seg = formularioPendiente?.seguimientoTutor || {};
    const nombreTutorFinal = seg.nombreTutor || nombreCompletoDocente;
    if (seg.completadoPorTutor) {
      if (nombreTutorFinal) escribirCelda('B68', nombreTutorFinal, { bold: true, horizontal: 'center' });
      escribirCelda('G68', seg.unidadAcademica || 'ESFOT', { bold: true, horizontal: 'center' });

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
      const horasSugNum = seg.horasValidadasSugeridas || horasFinales;
      const horasSugTexto =
        seg.horasValidadasSugeridasTexto ||
        construirTextoSeccion7HorasEstandar(horasSugNum, aula?.modalidad);
      escribirCelda('E74', horasSugTexto, { bold: true, horizontal: 'center' });
    }

    const estaAprobadoTutor =
      formularioPendiente?.estado === 'aprobado_docente' || formularioPendiente?.estado === 'aprobado';

    const fechaRecepTutorTxt = formatearFechaDDMMAAAA(
      seg.fechaRecepcionTutor || aula?.fechaEntregaExpediente
    );
    if (fechaRecepTutorTxt) {
      escribirCelda('C83', fechaRecepTutorTxt, { bold: true, horizontal: 'center' });
    }
    if ((seg.completadoPorTutor || estaAprobadoTutor) && seg.fechaRevisionTutor) {
      escribirCelda('C84', formatearFechaDDMMAAAA(seg.fechaRevisionTutor), { bold: true, horizontal: 'center' });
    }
    if (nombreTutorFinal) {
      escribirCelda('B88', nombreTutorFinal, { horizontal: 'center' });
    }

    // Seccion 10 y 11 verde: Comision de Practicas Preprofesionales y Decano/Director
    const resCom = formularioPendiente?.resolucionComision || {};
    if (resCom.avalaAprobacion === true || resCom.completadoPorAdmin === true) {
      const esLaboral = aula?.modalidad === MODALIDADES.LABORAL;
      escribirCelda('C78', esLaboral ? 'X' : '', { bold: true, horizontal: 'center' });
      escribirCelda('H78', esLaboral ? '' : 'X', { bold: true, horizontal: 'center' });

      const horasAprobCom = esLaboral
        ? (resCom.horasAprobadasLaborales ?? horasFinales)
        : (resCom.horasAprobadasComunitarias ?? horasFinales);
      const obsComisionFinal = construirObservacionComisionEstandar(
        horasAprobCom,
        aula?.modalidad,
        resCom.observacionesComision || ''
      );
      inyectarCeldaTexto('C79', 79, obsComisionFinal, {
        ancho: 108,
        minAlto: 22,
        horizontal: 'center',
        vertical: 'middle'
      });

      const fechaRecepComTxt = formatearFechaDDMMAAAA(
        resCom.fechaRecepcionComision || seg.fechaRevisionTutor
      );
      if (fechaRecepComTxt) {
        escribirCelda('H83', fechaRecepComTxt, { bold: true, horizontal: 'center' });
      }
      const fechaAprobComTxt = formatearFechaDDMMAAAA(resCom.fechaResolucion);
      if (fechaAprobComTxt) {
        escribirCelda('H84', fechaAprobComTxt, { bold: true, horizontal: 'center' });
      }
      if (resCom.nombrePresidenteComision) {
        escribirCelda('G88', resCom.nombrePresidenteComision, { horizontal: 'center' });
      }
      const fechaRecepDecTxt = formatearFechaDDMMAAAA(resCom.fechaRecepcionDecano);
      if (fechaRecepDecTxt) {
        escribirCelda('F91', fechaRecepDecTxt, { bold: true, horizontal: 'center' });
      }
      const fechaAutDecTxt = formatearFechaDDMMAAAA(resCom.fechaAutorizacionDecano);
      if (fechaAutDecTxt) {
        escribirCelda('F92', fechaAutDecTxt, { bold: true, horizontal: 'center' });
      }
      if (resCom.nombreDecano) {
        escribirCelda('D96', resCom.nombreDecano, { horizontal: 'center' });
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
