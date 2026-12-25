import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import ExcelJS from 'exceljs';
import { errorHttp } from '../../domain/utils/errorHttp.js';
import {
  PLACEHOLDERS_FCP001A,
  construirObservacionComisionEstandar,
  construirTextoSeccion4Estandar,
  construirTextoSeccion7HorasEstandar,
  esValorVacioOPlaceholder,
  extraerEmpresaYArea,
  formatearFechaDDMMAAAA,
  normalizarFechaTolerante,
  validarFormularioConvalidacionCompleto
} from '../../domain/utils/validarConvalidacionFcp001a.js';
import { validarFormularioLaboralCompleto } from '../../domain/utils/validarLaboralFaa119.js';
import { CARRERA_DEFECTO, MODALIDADES } from '../../domain/constants/practicasConstants.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TEMPLATES_DIR = path.resolve(__dirname, '../../infrastructure/templates');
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

function construirRichTextMateriasFcp001a(textoMaterias, { incluirDosPuntos = false } = {}) {
  const baseFont = { name: 'Tahoma', size: 9, color: { argb: 'FF000000' } };
  const boldFont = { ...baseFont, bold: true };
  const lineasRaw = String(textoMaterias || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const formatearTitulo = (titulo) => {
    const limpio = titulo.replace(/:+\s*$/, '').trim();
    return incluirDosPuntos ? `* ${limpio}:` : `* ${limpio}`;
  };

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
      lineasNormalizadas.push({ tipo: 'materia', texto: formatearTitulo(matchDosPartes[1]) });
      lineasNormalizadas.push({ tipo: 'detalle', texto: ` - ${matchDosPartes[2].trim()}` });
    } else {
      lineasNormalizadas.push({ tipo: 'materia', texto: formatearTitulo(limpia) });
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

function limpiarRellenoAmarilloHoja(worksheet) {
  for (let r = 1; r <= worksheet.rowCount; r++) {
    const row = worksheet.getRow(r);
    for (let c = 1; c <= 10; c++) {
      const cell = row.getCell(c);
      if (cell.fill?.type === 'pattern' && cell.fill?.fgColor?.argb === 'FFFFFF00') {
        cell.style = {
          ...cell.style,
          fill: { type: 'pattern', pattern: 'none' }
        };
      }
    }
  }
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

function resaltarCeldasConError(worksheet, erroresPorSeccion = []) {
  const celdas = new Set();
  for (const grupo of erroresPorSeccion || []) {
    for (const campo of grupo.campos || []) {
      const ref = String(campo?.celda || '').trim().toUpperCase();
      if (/^[A-Z]{1,3}\d+$/.test(ref)) {
        celdas.add(ref);
      }
    }
  }

  for (const ref of celdas) {
    const cell = worksheet.getCell(ref);
    const prevFont = cell.style?.font || {};
    const prevAlign = cell.style?.alignment || { wrapText: true, vertical: 'middle', horizontal: 'left' };

    if (cell.value && typeof cell.value === 'object' && Array.isArray(cell.value.richText)) {
      cell.value = {
        richText: cell.value.richText.map((run) => ({
          ...run,
          font: { ...(run.font || {}), bold: true, color: { argb: 'FF9C0006' } }
        }))
      };
    }

    cell.style = {
      ...cell.style,
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC7CE' } },
      font: {
        name: prevFont.name || 'Tahoma',
        size: prevFont.size || 9,
        ...prevFont,
        bold: true,
        color: { argb: 'FF9C0006' }
      },
      alignment: prevAlign
    };
  }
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
  // Genera el archivo Excel F_AA_119 para practicas empresariales y laborales alineado al PDF oficial
  async generarExcelInformeLaboral({
    aula,
    estudiante,
    docente,
    formularioPendiente,
    resumenHoras = null,
    evaluacionDocumentos = null
  }) {
    const workbook = new ExcelJS.Workbook();
    let worksheet;

    if (fs.existsSync(PLANTILLA_LABORAL)) {
      await workbook.xlsx.readFile(PLANTILLA_LABORAL);
      worksheet = workbook.getWorksheet('FORMULARIO') || workbook.worksheets[0];
    } else {
      worksheet = workbook.addWorksheet('FORMULARIO');
      worksheet.getCell('A1').value = 'INFORME F_AA_119 - PRACTICAS PREPROFESIONALES';
    }

    limpiarRellenoAmarilloHoja(worksheet);

    const nombreCompletoEstudiante = `${estudiante?.nombres || ''} ${estudiante?.apellidos || ''}`.trim();
    const nombreCompletoDocente = docente ? `${docente?.nombres || ''} ${docente?.apellidos || ''}`.trim() : '';
    const entidad = formularioPendiente?.entidadReceptora || aula?.datosEmpresa || {};
    const contenido = formularioPendiente?.contenidoIa || {};
    const datosEst = formularioPendiente?.datosEstudiante || {};
    const declResp = formularioPendiente?.declaracionResponsabilidad || {};
    const fechasPrac = formularioPendiente?.fechasPractica || {};
    const rel = formularioPendiente?.relacionPractica || {};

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
        escribirCelda(ref, texto, { bold: true, horizontal });
      }
    };

    const calcularLineasEnvueltas = (texto = '', ancho = 138) =>
      String(texto || '')
        .split('\n')
        .reduce((total, linea) => total + Math.max(1, Math.ceil(linea.length / ancho)), 0);

    const inyectarTexto = (
      ref,
      fila,
      texto,
      { ancho = 138, minAlto = 22, horizontal = 'left', vertical = 'top', bold = false, size = 9 } = {}
    ) => {
      const limpio = limpiarTextoFcp001a(texto);
      escribirCelda(ref, limpio, { vertical, horizontal, bold, size });
      if (limpio) {
        const lineas = calcularLineasEnvueltas(limpio, ancho);
        worksheet.getRow(fila).height = Math.max(minAlto, Math.ceil(lineas * (size + 3.4) + 6));
      }
    };

    // Jerarquia tipografica de cabecera y titulos de seccion/campos
    aplicarEstiloCelda('A3', { name: 'Calibri', size: 16, bold: true, horizontal: 'center' });
    escribirCelda('A4', 'ESCUELA DE FORMACIÓN DE TECNÓLOGOS', {
      name: 'Calibri',
      size: 14,
      bold: true,
      horizontal: 'center'
    });
    aplicarEstiloCelda('A5', { name: 'Calibri', size: 12, bold: true, horizontal: 'left' });
    escribirCelda('C5', formularioPendiente?.carrera || aula?.carrera || CARRERA_DEFECTO, {
      name: 'Calibri',
      size: 12,
      bold: true,
      horizontal: 'left'
    });
    aplicarEstiloCelda('A6', { name: 'Calibri', size: 12, bold: true, horizontal: 'left' });
    escribirCelda('C6', String(formularioPendiente?.modalidadEstudio || 'PRESENCIAL').toUpperCase(), {
      name: 'Calibri',
      size: 11,
      bold: true,
      horizontal: 'left'
    });
    aplicarEstiloCelda('A7', { name: 'Calibri', size: 12, bold: true, horizontal: 'center' });

    for (const ref of ['A9', 'A20', 'A25', 'A29', 'A45', 'A71', 'A91', 'A97']) {
      aplicarEstiloCelda(ref, { name: 'Tahoma', size: 10, bold: true, horizontal: 'left' });
    }
    for (const ref of ['A98', 'F98', 'A106', 'F106']) {
      aplicarEstiloCelda(ref, { name: 'Tahoma', size: 10, bold: true, horizontal: 'center' });
    }
    for (const ref of [
      'A10', 'A11', 'A12', 'A13', 'A14', 'G14', 'I14', 'A15', 'A16',
      'A21', 'A22', 'A23', 'A30', 'A31', 'A32', 'A33', 'A42',
      'A47', 'A48', 'A54', 'A55', 'A57', 'A59', 'A61', 'A64',
      'A66', 'A67', 'A68', 'A69', 'A73', 'A75', 'A77', 'A83', 'A93'
    ]) {
      aplicarEstiloCelda(ref, { name: 'Tahoma', size: 9, bold: true, horizontal: 'left' });
    }
    for (const ref of ['A100', 'A101', 'F100', 'F101', 'A110', 'A111', 'F110', 'G111']) {
      aplicarEstiloCelda(ref, { name: 'Tahoma', size: 9, bold: false, horizontal: 'center', vertical: 'middle' });
    }

    // 1. Datos de la entidad receptora
    if (entidad.razonSocial) escribirCelda('C10', entidad.razonSocial, { bold: true, horizontal: 'left' });
    if (entidad.ruc) escribirCelda('C11', entidad.ruc, { bold: true, horizontal: 'left' });
    if (entidad.direccion) escribirCelda('C12', entidad.direccion, { bold: true, horizontal: 'left' });
    if (entidad.correo) escribirCorreoCelda('C13', entidad.correo, { horizontal: 'left' });
    if (entidad.ciudad) escribirCelda('B14', entidad.ciudad, { bold: true, horizontal: 'left' });
    if (entidad.telefono) escribirCelda('H14', entidad.telefono, { bold: false, horizontal: 'left' });
    if (entidad.celular) escribirCelda('J14', entidad.celular, { bold: false, horizontal: 'left' });
    if (entidad.tipoEntidad) escribirCelda('D15', String(entidad.tipoEntidad).toUpperCase(), { bold: true, horizontal: 'center' });
    if (entidad.responsable) escribirCelda('D16', entidad.responsable, { bold: true, horizontal: 'center' });

    // 2. Datos del practicante
    const nombrePrac = datosEst.nombresApellidos || nombreCompletoEstudiante;
    const cedulaPrac = datosEst.cedula || estudiante?.cedula || '';
    escribirCelda('D21', nombrePrac, { bold: true, horizontal: 'center' });
    escribirCelda('D22', cedulaPrac, { bold: true, horizontal: 'center' });
    escribirCelda('D23', formularioPendiente?.creditosAprobados ?? '', { bold: true, horizontal: 'center' });

    // 3. Responsabilidad y consentimiento
    escribirCelda('B26', declResp.nombresApellidos || nombrePrac, { bold: true, horizontal: 'center' });
    escribirCelda('I26', declResp.cedula || cedulaPrac, { bold: true, horizontal: 'center' });

    // 4. Informacion sobre las practicas preprofesionales
    escribirCelda('D30', 'LABORAL', { bold: true, horizontal: 'center' });
    escribirCelda(
      'D31',
      entidad.campoAmplio || 'TECNOLOGIAS DE LA INFORMACION Y LA COMUNICACION (TIC)',
      { bold: false, horizontal: 'left' }
    );
    escribirCelda(
      'D32',
      entidad.campoEspecifico || 'Tecnologías de la información y la comunicación (TIC)',
      { bold: false, horizontal: 'left' }
    );
    const seg = formularioPendiente?.seguimientoTutor || {};
    const nombreTutorFinal = seg.nombreTutor || nombreCompletoDocente;
    if (nombreTutorFinal) {
      escribirCelda('D33', nombreTutorFinal, { bold: true, horizontal: 'center' });
    }

    const marcarRelacion = (item, colSi, colNo, refCod, refTit) => {
      const aplica = Boolean(item?.aplica);
      escribirCelda(colSi, aplica ? 'X' : '', { bold: true, horizontal: 'center' });
      escribirCelda(colNo, aplica ? '' : 'X', { bold: true, horizontal: 'center' });
      escribirCelda(refCod, aplica ? (item?.codigo || '') : '', { bold: false, horizontal: 'left' });
      escribirCelda(refTit, aplica ? (item?.titulo || '') : '', { bold: false, horizontal: 'left' });
    };
    marcarRelacion(rel.convenio, 'C36', 'D36', 'F36', 'F37');
    marcarRelacion(rel.proyectoInvestigacion, 'C38', 'D38', 'F38', 'F39');
    marcarRelacion(rel.proyectoVinculacion, 'C40', 'D40', 'F40', 'F41');

    const cellA43 = worksheet.getCell('A43');
    if (contenido.asignaturasUtilidad) {
      const { richText, textoPlano } = construirRichTextMateriasFcp001a(contenido.asignaturasUtilidad, {
        incluirDosPuntos: true
      });
      cellA43.value = { richText };
      cellA43.style = {
        ...cellA43.style,
        alignment: { wrapText: true, vertical: 'top', horizontal: 'left' }
      };
      const lineasMat = calcularLineasEnvueltas(textoPlano, 138);
      worksheet.getRow(43).height = Math.max(30, Math.ceil(lineasMat * 12.6 + 8));
    } else {
      escribirCelda('A43', '', { vertical: 'top', horizontal: 'left' });
    }

    // 5. Informacion sobre las actividades realizadas por el estudiante
    escribirCelda('C47', entidad.areaAsignada || '', { bold: true, horizontal: 'center' });
    const fechaIniTxt = fechasPrac.fechaInicio || formatearFechaDDMMAAAA(aula?.fechaInicio);
    const fechaFinTxt = fechasPrac.fechaFin || formatearFechaDDMMAAAA(aula?.fechaFin);
    if (fechaIniTxt) escribirCelda('D49', fechaIniTxt, { bold: true, horizontal: 'center' });
    if (fechaFinTxt) escribirCelda('G49', fechaFinTxt, { bold: true, horizontal: 'center' });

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

      escribirCelda(`${col}51`, valIni, { size: 8, bold: true, horizontal: 'center' });
      escribirCelda(`${col}52`, valFin, { size: 8, bold: true, horizontal: 'center' });
    });

    if (horario.observacionesFechas) {
      inyectarTexto('B53', 53, horario.observacionesFechas, { ancho: 120, minAlto: 22, size: 8, vertical: 'middle' });
    } else {
      escribirCelda('B53', '', { size: 8 });
    }

    escribirCelda('I52', horario.horasSemanales || 0, { bold: true, horizontal: 'center' });
    const horasFinales =
      formularioPendiente?.totalHoras || horario.horasProyectadas || aula?.horasRequeridas || 240;
    escribirCelda('H54', horasFinales, { bold: true, horizontal: 'center' });

    inyectarTexto('A56', 56, contenido.principalesActividades || '', { ancho: 138, minAlto: 32 });
    inyectarTexto('A58', 58, contenido.habilidadesAdquiridas || '', { ancho: 138, minAlto: 28 });

    const tutorSeguimiento = formularioPendiente?.tutorRealizoSeguimiento !== false;
    escribirCelda('J59', tutorSeguimiento ? 'X' : '', { bold: true, horizontal: 'center' });
    escribirCelda('J60', tutorSeguimiento ? '' : 'X', { bold: true, horizontal: 'center' });

    inyectarTexto('A62', 62, contenido.observacionesTemas || '', { ancho: 138, minAlto: 24 });

    // Evaluacion cualitativa (Seccion 5)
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
        escribirCelda(`${col}${fila}`, '', { bold: true, horizontal: 'center' });
      });
      const colElegida = colPorNivel[valor];
      if (colElegida) {
        escribirCelda(`${colElegida}${fila}`, 'X', { bold: true, horizontal: 'center' });
      }
    });

    // 6. Seguimiento y evaluacion del tutor academico (Azul)
    const tieneDatosSeguimiento =
      Boolean(seg.completadoPorTutor) ||
      Boolean(seg.observacionesPlan) ||
      Boolean(seg.observacionesMejora) ||
      Boolean(seg.novedades) ||
      (Array.isArray(seg.actividadesSeguimiento) && seg.actividadesSeguimiento.length > 0);

    if (tieneDatosSeguimiento) {
      if (seg.completadoPorTutor) {
        escribirCelda('B74', seg.conformidadPlan !== false ? 'X' : '', { bold: true, horizontal: 'center' });
        escribirCelda('D74', seg.conformidadPlan === false ? 'X' : '', { bold: true, horizontal: 'center' });
      }
      if (seg.observacionesPlan !== undefined && seg.observacionesPlan !== null && String(seg.observacionesPlan).trim() !== '') {
        inyectarTexto('G74', 74, seg.observacionesPlan, { ancho: 46, minAlto: 26, vertical: 'middle' });
      }
      if (seg.novedades) {
        inyectarTexto('A76', 76, seg.novedades, { ancho: 138, minAlto: 24, vertical: 'top' });
      }

      const actsSeg = Array.isArray(seg.actividadesSeguimiento) ? seg.actividadesSeguimiento : [];
      [79, 80, 81].forEach((fila, idx) => {
        if (actsSeg[idx]) {
          const actTxt = String(actsSeg[idx].actividad || '').trim();
          const fechaTxt = formatearFechaDDMMAAAA(actsSeg[idx].fecha);
          const resTxt = String(actsSeg[idx].resultados || '').trim();
          escribirCelda(`A${fila}`, actTxt, { size: 8, horizontal: 'center', vertical: 'middle' });
          escribirCelda(`D${fila}`, fechaTxt, { size: 8, bold: true, horizontal: 'center', vertical: 'middle' });
          escribirCelda(`F${fila}`, resTxt, { size: 8, horizontal: 'center', vertical: 'middle' });
          const maxLineas = Math.max(
            calcularLineasEnvueltas(actTxt, 44),
            calcularLineasEnvueltas(resTxt, 64)
          );
          worksheet.getRow(fila).height = Math.max(24, Math.ceil(maxLineas * 11.5 + 6));
        }
      });

      if (seg.completadoPorTutor) {
        const evalT = seg.evaluacionCualitativaTutor || {};
        const obsEvalT = seg.observacionesEvaluacionTutor || {};
        escribirCelda('G85', evalT.recomiendaEntidad !== false ? 'X' : '', { bold: true, horizontal: 'center' });
        escribirCelda('H85', evalT.recomiendaEntidad === false ? 'X' : '', { bold: true, horizontal: 'center' });
        if (obsEvalT.recomiendaEntidad) escribirCelda('I85', obsEvalT.recomiendaEntidad, { size: 8 });

        escribirCelda('G86', evalT.aportaPerfilEgreso !== false ? 'X' : '', { bold: true, horizontal: 'center' });
        escribirCelda('H86', evalT.aportaPerfilEgreso === false ? 'X' : '', { bold: true, horizontal: 'center' });
        if (obsEvalT.aportaPerfilEgreso) escribirCelda('I86', obsEvalT.aportaPerfilEgreso, { size: 8 });

        escribirCelda('G87', evalT.recomiendaAprobacion !== false ? 'X' : '', { bold: true, horizontal: 'center' });
        escribirCelda('H87', evalT.recomiendaAprobacion === false ? 'X' : '', { bold: true, horizontal: 'center' });
        if (obsEvalT.recomiendaAprobacion) escribirCelda('I87', obsEvalT.recomiendaAprobacion, { size: 8 });
      }

      if (seg.observacionesMejora !== undefined && seg.observacionesMejora !== null && String(seg.observacionesMejora).trim() !== '') {
        const obsLimpia = limpiarTextoFcp001a(seg.observacionesMejora);
        const cellA88 = worksheet.getCell('A88');
        cellA88.value = {
          richText: [
            { font: { name: 'Tahoma', size: 9, bold: true, color: { argb: 'FF000000' } }, text: 'Observaciones / acciones de mejora: ' },
            { font: { name: 'Tahoma', size: 9, bold: false, color: { argb: 'FF000000' } }, text: obsLimpia }
          ]
        };
        cellA88.style = {
          ...cellA88.style,
          alignment: { wrapText: true, vertical: 'top', horizontal: 'left' }
        };
        const totalAlto = Math.max(30, Math.ceil(calcularLineasEnvueltas(`Observaciones / acciones de mejora: ${obsLimpia}`, 138) * 12.6 + 8));
        worksheet.getRow(88).height = Math.ceil(totalAlto / 2);
        worksheet.getRow(89).height = Math.ceil(totalAlto / 2);
      }
    }

    // 7. Recomendacion de la Comision de Practicas Preprofesionales (Verde)
    const resCom = formularioPendiente?.resolucionComision || {};
    if (resCom.avalaAprobacion !== null && resCom.avalaAprobacion !== undefined || resCom.completadoPorAdmin === true) {
      const avala = resCom.avalaAprobacion !== false;
      escribirCelda('B95', avala ? 'X' : '', { bold: true, horizontal: 'center' });
      escribirCelda('D95', avala ? '' : 'X', { bold: true, horizontal: 'center' });
      const horasAprob = resCom.horasAprobadasLaborales ?? horasFinales;
      const obsComisionFinal = avala
        ? construirObservacionComisionEstandar(horasAprob, MODALIDADES.LABORAL, resCom.observacionesComision || '', {
            esPracticaLaboralFaa119: true
          })
        : (resCom.observacionesComision || '');
      inyectarTexto('G95', 95, obsComisionFinal, {
        ancho: 52,
        minAlto: 22,
        horizontal: 'center',
        vertical: 'middle',
        bold: true
      });
    }

    // 8. Firmas de responsabilidad (fechas en cadena DD/MM/AAAA y nombres centrados)
    const estaAprobadoTutor =
      formularioPendiente?.estado === 'aprobado_docente' || formularioPendiente?.estado === 'aprobado';
    const fechaRevTutorTxt =
      (seg.completadoPorTutor || estaAprobadoTutor) && seg.fechaRevisionTutor
        ? formatearFechaDDMMAAAA(seg.fechaRevisionTutor)
        : '';
    escribirCelda('C99', fechaRevTutorTxt, { bold: true, horizontal: 'center' });
    if (nombreTutorFinal) escribirCelda('B103', nombreTutorFinal, { horizontal: 'center' });
    const cedulaTutorFinal = seg.cedulaTutor || docente?.cedula || '';
    if (cedulaTutorFinal) escribirCelda('B104', cedulaTutorFinal, { horizontal: 'center' });

    const fechaRevEntidadTxt = formatearFechaDDMMAAAA(resCom.fechaRevisionEntidad || aula?.fechaEntregaExpediente);
    escribirCelda('H99', fechaRevEntidadTxt, { bold: true, horizontal: 'center' });
    escribirCelda('G103', entidad.responsable || '', { horizontal: 'center' });
    escribirCelda('G104', entidad.cedulaResponsable || '', { horizontal: 'center' });

    const fechaRevComTxt = formatearFechaDDMMAAAA(resCom.fechaRecepcionComision);
    escribirCelda('C107', fechaRevComTxt || '', { bold: true, horizontal: 'center' });
    if (resCom.nombrePresidenteComision) {
      escribirCelda('B113', resCom.nombrePresidenteComision, { horizontal: 'center' });
    } else {
      aplicarEstiloCelda('B113', { horizontal: 'center' });
    }
    if (resCom.cedulaPresidenteComision) {
      escribirCelda('B114', resCom.cedulaPresidenteComision, { horizontal: 'center' });
    } else {
      aplicarEstiloCelda('B114', { horizontal: 'center' });
    }

    const fechaEntDecTxt = formatearFechaDDMMAAAA(resCom.fechaRecepcionDecano);
    escribirCelda('I107', fechaEntDecTxt || '', { bold: true, horizontal: 'center' });
    const fechaAprobDecTxt = formatearFechaDDMMAAAA(resCom.fechaAutorizacionDecano);
    escribirCelda('I108', fechaAprobDecTxt || '', { bold: true, horizontal: 'center' });
    const fechaSaewTxt = formatearFechaDDMMAAAA(resCom.fechaRegistroSaew);
    escribirCelda('I109', fechaSaewTxt || '', { bold: true, horizontal: 'center' });
    if (resCom.nombreDecano) {
      escribirCelda('G113', resCom.nombreDecano, { horizontal: 'center' });
    } else {
      aplicarEstiloCelda('G113', { horizontal: 'center' });
    }
    const row97 = worksheet.getRow(97);
    if (!row97.height || row97.height < 22) {
      row97.height = 22;
    }

    const validacionLab = validarFormularioLaboralCompleto({
      formulario: formularioPendiente,
      aula,
      estudianteDb: estudiante,
      resumenHoras,
      evaluacionDocumentos
    });
    resaltarCeldasConError(worksheet, validacionLab.erroresPorSeccion);

    normalizarTablasWorkbook(workbook);
    const buffer = await workbook.xlsx.writeBuffer();
    const safeCedula = (cedulaPrac || 'ESTUDIANTE').replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = `F_AA_119_Informe_Practicas_Laborales_${safeCedula}.xlsx`;

    guardarCopiaLocal(filename, buffer);

    return { buffer, filename };
  },

  async generarExcelInformeConvalidacionFcp001a({
    aula,
    estudiante,
    docente,
    formularioPendiente,
    certificadoAnalisis = null,
    textoCertificado = ''
  }) {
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

    const escribirCeldaAlerta = (
      ref,
      placeholderTexto,
      { name = 'Tahoma', size = 9, horizontal = 'left', vertical = 'middle', wrapText = true } = {}
    ) => {
      const cell = worksheet.getCell(ref);
      cell.value = placeholderTexto;
      cell.style = {
        ...cell.style,
        fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC7CE' } },
        font: { name, size, bold: true, color: { argb: 'FF9C0006' } },
        alignment: { wrapText, vertical, horizontal }
      };
    };

    const escribirCampoConPlaceholder = (ref, valor, placeholderKey, opciones = {}) => {
      if (esValorVacioOPlaceholder(valor)) {
        escribirCeldaAlerta(ref, PLACEHOLDERS_FCP001A[placeholderKey] || 'INGRESAR DATO', opciones);
        return false;
      }
      escribirCelda(ref, String(valor).trim(), opciones);
      return true;
    };

    const escribirCorreoCelda = (ref, valor, { horizontal = 'left', placeholderKey = 'correo' } = {}) => {
      const texto = String(valor || '').trim();
      if (esValorVacioOPlaceholder(texto)) {
        escribirCeldaAlerta(ref, PLACEHOLDERS_FCP001A[placeholderKey] || 'INGRESAR CORREO ELECTRÓNICO', { horizontal });
        return;
      }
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

    escribirCampoConPlaceholder('C26', nombreSec3, 'estudianteNombre', { bold: true, horizontal: 'left' });
    escribirCampoConPlaceholder('C27', cedulaSec3, 'cedula', { bold: true, horizontal: 'left' });
    escribirCorreoCelda('C28', correoSec3, { horizontal: 'left', placeholderKey: 'correo' });
    if (esValorVacioOPlaceholder(datosEst.telefono) && String(datosEst.telefono || '').trim()) {
      escribirCeldaAlerta('H28', PLACEHOLDERS_FCP001A.telefonoEstudiante, { horizontal: 'center' });
    } else {
      escribirCelda('H28', telSec3, { bold: true, horizontal: 'center' });
    }
    if (esValorVacioOPlaceholder(datosEst.celular) && String(datosEst.celular || '').trim()) {
      escribirCeldaAlerta('J28', PLACEHOLDERS_FCP001A.celularEstudiante, { horizontal: 'center' });
    } else {
      escribirCelda('J28', celSec3, { bold: true, horizontal: 'center' });
    }

    const calcularLineasEnvueltas = (texto = '', ancho = 138) =>
      String(texto || '')
        .split('\n')
        .reduce((total, linea) => total + Math.max(1, Math.ceil(linea.length / ancho)), 0);

    // Seccion 4: Documentacion soporte estandarizada (usando empresa y area de Seccion 5)
    const infoEmpAreaSec5 = extraerEmpresaYArea(
      entidad.razonSocial || aula?.datosInstitucion?.razonSocial || '',
      entidad.areaAsignada || aula?.datosInstitucion?.areaAsignada || ''
    );
    const horasCert =
      formularioPendiente?.horasCertificado ||
      aula?.certificadoPdf?.horasDetectadas ||
      formularioPendiente?.totalHoras ||
      aula?.horasRequeridas;
    const docSoporteRaw = formularioPendiente?.documentacionSoporte;
    if (esValorVacioOPlaceholder(docSoporteRaw) && String(docSoporteRaw || '').trim()) {
      escribirCeldaAlerta('A31', PLACEHOLDERS_FCP001A.documentacionSoporte, { vertical: 'middle', horizontal: 'left' });
      worksheet.getRow(31).height = 22;
    } else {
      const sec4Texto =
        (!esValorVacioOPlaceholder(docSoporteRaw) ? docSoporteRaw : '') ||
        construirTextoSeccion4Estandar({
          modalidad: aula?.modalidad,
          empresa: infoEmpAreaSec5.empresa || entidad.razonSocial || aula?.datosInstitucion?.razonSocial,
          area: infoEmpAreaSec5.area,
          tituloCertificado: formularioPendiente?.tituloCertificado,
          horasCertificado: horasCert
        });
      escribirCelda('A31', sec4Texto, { vertical: 'middle', horizontal: 'left' });
      worksheet.getRow(31).height = Math.max(20, Math.ceil(calcularLineasEnvueltas(sec4Texto, 138) * 12.4 + 6));
    }

    // Seccion 5: Informacion de la institucion (estilo oficial del PDF; alerta roja si falta dato o area)
    if (esValorVacioOPlaceholder(entidad.razonSocial)) {
      escribirCeldaAlerta('C34', PLACEHOLDERS_FCP001A.razonSocial, { horizontal: 'left' });
    } else if (!infoEmpAreaSec5.completo) {
      escribirCeldaAlerta('C34', `${infoEmpAreaSec5.empresa} - INGRESAR ÁREA`, { horizontal: 'left' });
    } else {
      escribirCelda('C34', infoEmpAreaSec5.textoCombinado, { bold: true, horizontal: 'left' });
    }
    escribirCampoConPlaceholder('C35', entidad.ruc, 'ruc', { bold: true, horizontal: 'left' });
    escribirCampoConPlaceholder('C36', entidad.direccion, 'direccion', { bold: true, horizontal: 'left' });
    escribirCampoConPlaceholder('B37', entidad.ciudad, 'ciudad', { bold: true, horizontal: 'left' });
    if (esValorVacioOPlaceholder(entidad.telefono) || /^n\/?a$/i.test(String(entidad.telefono || '').trim())) {
      escribirCeldaAlerta('H37', PLACEHOLDERS_FCP001A.telefonoInst, { horizontal: 'left' });
    } else {
      escribirCelda('H37', String(entidad.telefono).trim(), { bold: true, horizontal: 'left' });
    }
    if (esValorVacioOPlaceholder(entidad.celular) || /^n\/?a$/i.test(String(entidad.celular || '').trim())) {
      escribirCeldaAlerta('J37', PLACEHOLDERS_FCP001A.celularInst, { horizontal: 'left' });
    } else {
      escribirCelda('J37', String(entidad.celular).trim(), { bold: true, horizontal: 'left' });
    }
    escribirCorreoCelda('D38', entidad.correo, { horizontal: 'center', placeholderKey: 'correoInst' });
    escribirCampoConPlaceholder('D39', entidad.tipoEntidad, 'tipoInstitucion', { bold: true, horizontal: 'center' });
    escribirCampoConPlaceholder('D40', entidad.campoAmplio, 'campoAmplio', { bold: false, horizontal: 'left' });
    escribirCampoConPlaceholder('D41', entidad.campoEspecifico, 'campoEspecifico', { bold: false, horizontal: 'left' });
    escribirCampoConPlaceholder('D42', entidad.codigoProyecto, 'codigoProyecto', { bold: true, horizontal: 'center' });
    escribirCampoConPlaceholder('H42', entidad.nombreProyecto, 'nombreProyecto', { bold: true, horizontal: 'center' });

    // Seccion 6: Informacion de las actividades realizadas (viñetas * y alto ajustado)
    const inyectarCeldaTexto = (
      ref,
      fila,
      texto,
      { ancho = 138, minAlto = 24, horizontal = 'left', vertical = 'top', bold = false, placeholderKey = null } = {}
    ) => {
      if (placeholderKey && esValorVacioOPlaceholder(texto)) {
        escribirCeldaAlerta(ref, PLACEHOLDERS_FCP001A[placeholderKey], { vertical, horizontal });
        worksheet.getRow(fila).height = minAlto;
        return;
      }
      if (!texto) return;
      const textoLimpio = limpiarTextoFcp001a(texto);
      escribirCelda(ref, textoLimpio, { vertical, horizontal, bold });
      const lineas = calcularLineasEnvueltas(textoLimpio, ancho);
      worksheet.getRow(fila).height = Math.max(minAlto, Math.ceil(lineas * 12.4 + 6));
    };

    inyectarCeldaTexto('A48', 48, contenido.resumenActividades, { placeholderKey: 'resumenActividades' });
    inyectarCeldaTexto('A50', 50, contenido.contribucionConocimientos, { placeholderKey: 'contribucionConocimientos' });
    inyectarCeldaTexto('A52', 52, contenido.resultadosAprendizaje, { placeholderKey: 'resultadosAprendizaje' });
    if (esValorVacioOPlaceholder(contenido.asignaturasMalla)) {
      escribirCeldaAlerta('A54', PLACEHOLDERS_FCP001A.asignaturasMalla, { vertical: 'top', horizontal: 'left' });
      worksheet.getRow(54).height = 24;
    } else {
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
    const fechaIniNorm = normalizarFechaTolerante(fechasConv.fechaInicio || aula?.fechaInicio);
    const fechaFinNorm = normalizarFechaTolerante(fechasConv.fechaFin || aula?.fechaFin);
    if (fechaIniNorm.valida) {
      escribirCelda('C58', fechaIniNorm.texto, { bold: true, horizontal: 'center' });
    } else {
      escribirCeldaAlerta('C58', PLACEHOLDERS_FCP001A.fechaInicioTexto, { horizontal: 'center' });
    }
    if (fechaFinNorm.valida) {
      escribirCelda('H58', fechaFinNorm.texto, { bold: true, horizontal: 'center' });
    } else {
      escribirCeldaAlerta('H58', PLACEHOLDERS_FCP001A.fechaFinTexto, { horizontal: 'center' });
    }
    const horasFinales = formularioPendiente?.totalHoras || aula?.horasRequeridas || 0;
    if (horasFinales > 0) {
      escribirCelda('C59', construirTextoSeccion7HorasEstandar(horasFinales, aula?.modalidad), {
        bold: true,
        horizontal: 'center'
      });
    } else {
      escribirCeldaAlerta('C59', PLACEHOLDERS_FCP001A.horasSolicitadasRaw, { horizontal: 'center' });
    }

    // Seccion 8: Responsabilidad y consentimiento (H65 Firma permanece vacio)
    escribirCampoConPlaceholder('B63', declResp.nombresApellidos || nombreSec3, 'nombreResponsabilidad', {
      bold: true,
      horizontal: 'center'
    });
    escribirCampoConPlaceholder('I63', declResp.cedula || cedulaSec3, 'cedulaResponsabilidad', {
      bold: true,
      horizontal: 'center'
    });
    const fechaDeclNorm = normalizarFechaTolerante(declResp.fecha || formularioPendiente?.fechaDeclaracion);
    if (fechaDeclNorm.valida) {
      escribirCelda('B65', fechaDeclNorm.texto, { bold: true, horizontal: 'center' });
    } else {
      escribirCeldaAlerta('B65', PLACEHOLDERS_FCP001A.fechaDeclaracionTexto, { horizontal: 'center' });
    }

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
    escribirCelda('C83', fechaRecepTutorTxt || '', { bold: true, horizontal: 'center' });
    const fechaRevTutorConvTxt =
      (seg.completadoPorTutor || estaAprobadoTutor) && seg.fechaRevisionTutor
        ? formatearFechaDDMMAAAA(seg.fechaRevisionTutor)
        : '';
    escribirCelda('C84', fechaRevTutorConvTxt || '', { bold: true, horizontal: 'center' });
    if (nombreTutorFinal) {
      escribirCelda('B88', nombreTutorFinal, { horizontal: 'center' });
    }

    // Seccion 10 y 11 verde: Comision de Practicas Preprofesionales y Decano/Director
    const resCom = formularioPendiente?.resolucionComision || {};
    escribirCelda('H83', '', { bold: true, horizontal: 'center' });
    escribirCelda('H84', '', { bold: true, horizontal: 'center' });
    escribirCelda('F91', '', { bold: true, horizontal: 'center' });
    escribirCelda('F92', '', { bold: true, horizontal: 'center' });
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

    const fechaSaewConvTxt = formatearFechaDDMMAAAA(resCom.fechaRegistroSaew);
    escribirCelda('D98', fechaSaewConvTxt || '', { bold: true, horizontal: 'center' });
    escribirCelda('I98', resCom.responsableRegistroSaew || '', { horizontal: 'center' });

    const validacionConv = validarFormularioConvalidacionCompleto({
      formulario: formularioPendiente,
      aula,
      estudianteDb: estudiante,
      certificadoAnalisis,
      textoCertificado
    });
    resaltarCeldasConError(worksheet, validacionConv.erroresPorSeccion);

    normalizarTablasWorkbook(workbook);
    const buffer = await workbook.xlsx.writeBuffer();
    const safeCedula = (cedulaSec3 || 'ESTUDIANTE').replace(/[^a-zA-Z0-9_-]/g, '');
    const prefijoMod = aula?.modalidad === 'laboral' ? 'Laboral' : 'Comunitario';
    const filename = `FCP_001A_Convalidacion_${prefijoMod}_${safeCedula}.xlsx`;

    guardarCopiaLocal(filename, buffer);

    return { buffer, filename };
  }
};
