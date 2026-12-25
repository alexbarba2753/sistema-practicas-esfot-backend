import fs from 'fs';
import path from 'path';
import ExcelJS from 'exceljs';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import { errorHttp } from '../../domain/utils/errorHttp.js';

const DESCARGAS_DIR = path.join(process.cwd(), 'archivos_descargados');

const LOCAL_BROWSER_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser'
];

function guardarCopiaLocalPdf(filename, buffer) {
  if (process.env.VERCEL) return;
  try {
    if (!fs.existsSync(DESCARGAS_DIR)) {
      fs.mkdirSync(DESCARGAS_DIR, { recursive: true });
    }
    fs.writeFileSync(path.join(DESCARGAS_DIR, filename), buffer);
  } catch (err) {
    console.error('Error al guardar copia local PDF:', err.message);
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function argbToHex(argb, fallback = null) {
  if (!argb || typeof argb !== 'string') return fallback;
  const clean = argb.replace('#', '').trim();
  if (clean.length === 8) return `#${clean.slice(2).toUpperCase()}`;
  if (clean.length === 6) return `#${clean.toUpperCase()}`;
  return fallback;
}

function resolveColor(colorObj, fallback = null) {
  if (!colorObj) return fallback;
  if (colorObj.argb) return argbToHex(colorObj.argb, fallback);
  return fallback;
}

function borderSideCss(side) {
  if (!side || !side.style) return 'none';
  const color = resolveColor(side.color, '#111827');
  switch (side.style) {
    case 'thick':
      return `1.7pt solid ${color}`;
    case 'medium':
    case 'mediumDashed':
      return `1.2pt solid ${color}`;
    case 'double':
      return `2.1pt double ${color}`;
    case 'dashed':
      return `0.75pt dashed ${color}`;
    case 'dotted':
      return `0.75pt dotted ${color}`;
    case 'hair':
      return `0.45pt solid ${color}`;
    default:
      return `0.65pt solid ${color}`;
  }
}

function formatDateValue(d) {
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const year = d.getUTCFullYear();
  return `${day}/${month}/${year}`;
}

function stripPlaceholderIfSignatureRow(text, rowNum) {
  if (rowNum < 80) return text;
  const trimmed = String(text ?? '').trim();
  if (/^(dd\/mm\/aaaa|nombre)$/i.test(trimmed)) return '';
  return text;
}

function getPlainCellText(cell) {
  const val = cell.value;
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) return formatDateValue(val);
  if (typeof val === 'object') {
    if (Array.isArray(val.richText)) return val.richText.map((r) => r.text || '').join('');
    if ('result' in val && val.result !== undefined && val.result !== null) {
      return val.result instanceof Date ? formatDateValue(val.result) : String(val.result);
    }
    if (val.text !== undefined) return String(val.text);
    return '';
  }
  return String(val);
}

function cellValueToHtml(cell, rowNum) {
  const val = cell.value;
  if (val === null || val === undefined) return '';

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return escapeHtml(formatDateValue(val));
  }

  if (typeof val === 'object') {
    if (Array.isArray(val.richText)) {
      const joined = val.richText.map((r) => r.text || '').join('');
      if (!stripPlaceholderIfSignatureRow(joined, rowNum)) return '';
      return val.richText
        .map((run) => {
          const styles = [];
          const rf = run.font || {};
          if (rf.bold) styles.push('font-weight:700');
          if (rf.italic) styles.push('font-style:italic');
          if (rf.underline) styles.push('text-decoration:underline');
          if (rf.size) styles.push(`font-size:${Math.max(5.8, rf.size * 0.78).toFixed(1)}pt`);
          const col = resolveColor(rf.color);
          if (col) styles.push(`color:${col}`);
          const txt = escapeHtml(run.text || '').replace(/\n/g, '<br>');
          return styles.length ? `<span style="${styles.join(';')}">${txt}</span>` : txt;
        })
        .join('');
    }
    if ('result' in val && val.result !== undefined && val.result !== null) {
      if (val.result instanceof Date && !Number.isNaN(val.result.getTime())) {
        return escapeHtml(formatDateValue(val.result));
      }
      return escapeHtml(stripPlaceholderIfSignatureRow(String(val.result), rowNum)).replace(/\n/g, '<br>');
    }
    if (val.text !== undefined) {
      return escapeHtml(stripPlaceholderIfSignatureRow(String(val.text), rowNum)).replace(/\n/g, '<br>');
    }
    return '';
  }

  const txt = stripPlaceholderIfSignatureRow(String(val), rowNum);
  return escapeHtml(txt).replace(/\n/g, '<br>');
}

function buildMergeMaps(worksheet) {
  const spanMap = new Map();
  const skipSet = new Set();
  const merges = worksheet.model?.merges || [];

  for (const ref of merges) {
    const [startRef, endRef] = ref.split(':');
    const sc = worksheet.getCell(startRef);
    const ec = worksheet.getCell(endRef);
    const r1 = Number(sc.row);
    const c1 = Number(sc.col);
    const r2 = Number(ec.row);
    const c2 = Number(ec.col);
    spanMap.set(`${r1},${c1}`, {
      rowspan: r2 - r1 + 1,
      colspan: c2 - c1 + 1,
      endRow: r2,
      endCol: c2
    });
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        if (r === r1 && c === c1) continue;
        skipSet.add(`${r},${c}`);
      }
    }
  }
  return { spanMap, skipSet, merges };
}

function findMaxUsedColAndRow(worksheet, merges) {
  let maxCol = 1;
  let maxRow = 1;
  for (const ref of merges) {
    const [sRef, eRef] = ref.split(':');
    const sc = worksheet.getCell(sRef);
    const ec = eRef ? worksheet.getCell(eRef) : sc;
    if (Number(ec.col) > maxCol) maxCol = Number(ec.col);
    if (Number(ec.row) > maxRow) maxRow = Number(ec.row);
  }
  const scanCols = Math.min(Math.max(worksheet.columnCount || 10, maxCol), 16);
  const scanRows = worksheet.rowCount || maxRow;
  for (let r = 1; r <= scanRows; r++) {
    for (let c = 1; c <= scanCols; c++) {
      const cell = worksheet.getCell(r, c);
      const txt = getPlainCellText(cell).trim();
      if (txt) {
        if (c > maxCol) maxCol = c;
        if (r > maxRow) maxRow = r;
      }
    }
  }
  while (maxRow > 1) {
    let hasContent = false;
    for (let c = 1; c <= maxCol; c++) {
      const cell = worksheet.getCell(maxRow, c);
      if (getPlainCellText(cell).trim()) {
        hasContent = true;
        break;
      }
      const b = cell.border || {};
      if (b.bottom?.style || b.left?.style || b.right?.style) {
        hasContent = true;
        break;
      }
    }
    if (hasContent) break;
    maxRow -= 1;
  }
  return { maxCol, maxRow };
}

function pickStrongestBorderSide(sides) {
  const rank = { thick: 5, double: 4, medium: 3, mediumDashed: 3, dashed: 2, dotted: 2, thin: 1, hair: 0.5 };
  let best = null;
  let bestScore = -1;
  for (const s of sides) {
    if (!s || !s.style) continue;
    const sc = rank[s.style] ?? 1;
    if (sc > bestScore) {
      best = s;
      bestScore = sc;
    }
  }
  return best;
}

function getEffectiveBorders(worksheet, r1, c1, r2, c2) {
  const topSides = [];
  const bottomSides = [];
  const leftSides = [];
  const rightSides = [];
  for (let c = c1; c <= c2; c++) {
    topSides.push(worksheet.getCell(r1, c).border?.top);
    bottomSides.push(worksheet.getCell(r2, c).border?.bottom);
  }
  for (let r = r1; r <= r2; r++) {
    leftSides.push(worksheet.getCell(r, c1).border?.left);
    rightSides.push(worksheet.getCell(r, c2).border?.right);
  }
  return {
    top: pickStrongestBorderSide(topSides),
    bottom: pickStrongestBorderSide(bottomSides),
    left: pickStrongestBorderSide(leftSides),
    right: pickStrongestBorderSide(rightSides)
  };
}

function hasCrossingMerge(rowIndex, merges, worksheet) {
  for (const ref of merges) {
    const [sRef, eRef] = ref.split(':');
    if (!eRef) continue;
    const r1 = Number(worksheet.getCell(sRef).row);
    const r2 = Number(worksheet.getCell(eRef).row);
    if (r1 < rowIndex && r2 >= rowIndex) return true;
  }
  return false;
}

function isSectionStartRow(worksheet, r, maxCol) {
  for (let c = 1; c <= Math.min(maxCol, 3); c++) {
    const cell = worksheet.getCell(r, c);
    if (cell.isMerged && cell.address !== cell.master.address) continue;
    const cleaned = getPlainCellText(cell).replace(/\s+/g, ' ').trim();
    if (/^\d{1,2}\.\s+[A-ZÁÉÍÓÚÑ]{3,}/.test(cleaned)) {
      return true;
    }
  }
  return false;
}

function extractLogoDataUri(workbook, worksheet) {
  try {
    const images = worksheet.getImages ? worksheet.getImages() : [];
    if (!images || images.length === 0) return null;
    const imgData = workbook.getImage(images[0].imageId);
    if (!imgData?.buffer) return null;
    const ext = (imgData.extension || 'png').toLowerCase();
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`;
    return `data:${mime};base64,${Buffer.from(imgData.buffer).toString('base64')}`;
  } catch {
    return null;
  }
}

async function workbookBufferToHtml(excelBuffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(excelBuffer));
  const worksheet = workbook.getWorksheet('FORMULARIO') || workbook.worksheets[0];
  if (!worksheet) {
    throw errorHttp('La hoja de formulario no existe en el libro Excel generado.', 500);
  }

  const { spanMap, skipSet, merges } = buildMergeMaps(worksheet);
  const { maxCol, maxRow } = findMaxUsedColAndRow(worksheet, merges);
  const defaultColW = worksheet.properties?.defaultColWidth || 11.5;

  const rawWidths = [];
  for (let c = 1; c <= maxCol; c++) {
    const col = worksheet.getColumn(c);
    rawWidths.push(col?.width && col.width > 0 ? col.width : defaultColW);
  }
  const totalWidth = rawWidths.reduce((a, b) => a + b, 0) || 1;
  const colgroupHtml =
    '<colgroup>' +
    rawWidths.map((w) => `<col style="width:${((w / totalWidth) * 100).toFixed(3)}%">`).join('') +
    '</colgroup>';

  const sections = [];
  let current = { startRow: 1, endRow: maxRow, isHeader: true };
  for (let r = 2; r <= maxRow; r++) {
    if (isSectionStartRow(worksheet, r, maxCol) && !hasCrossingMerge(r, merges, worksheet)) {
      current.endRow = r - 1;
      sections.push(current);
      current = { startRow: r, endRow: maxRow, isHeader: false };
    }
  }
  sections.push(current);

  const logoUri = extractLogoDataUri(workbook, worksheet);

  const sectionsHtml = sections
    .map((sec) => {
      const rowsHtml = [];
      for (let r = sec.startRow; r <= sec.endRow; r++) {
        const rowObj = worksheet.getRow(r);
        const rawH = rowObj.height ? Number(rowObj.height) : 14;
        const minH = Math.max(10.5, rawH * 0.84);
        const cellsHtml = [];

        let c = 1;
        while (c <= maxCol) {
          const key = `${r},${c}`;
          if (skipSet.has(key)) {
            c += 1;
            continue;
          }

          const cell = worksheet.getCell(r, c);
          const span = spanMap.get(key) || { rowspan: 1, colspan: 1, endRow: r, endCol: c };
          let effColspan = span.colspan;
          let effEndCol = span.endCol;

          // Emula el desborde horizontal de Excel cuando la celda no es combinada y las contiguas están vacías
          const plainTxt = stripPlaceholderIfSignatureRow(getPlainCellText(cell), r).trim();
          const allowOverflow =
            span.rowspan === 1 &&
            plainTxt.length > 0 &&
            (!cell.alignment?.wrapText || isSectionStartRow(worksheet, r, maxCol));

          if (allowOverflow && !cell.border?.right?.style) {
            const availChars = rawWidths.slice(c - 1, effEndCol).reduce((a, b) => a + b, 0) * 1.15;
            const estChars = plainTxt.length * (cell.font?.bold ? 1.08 : 1.0);
            if (estChars > availChars || isSectionStartRow(worksheet, r, maxCol)) {
              let nextC = effEndCol + 1;
              while (nextC <= maxCol) {
                const nextKey = `${r},${nextC}`;
                if (skipSet.has(nextKey) || spanMap.has(nextKey)) break;
                const nc = worksheet.getCell(r, nextC);
                if (getPlainCellText(nc).trim() !== '') break;
                if (nc.border?.left?.style) break;
                effEndCol = nextC;
                effColspan += 1;
                if (nc.border?.right?.style) break;
                const newAvail = rawWidths.slice(c - 1, effEndCol).reduce((a, b) => a + b, 0) * 1.15;
                if (!isSectionStartRow(worksheet, r, maxCol) && estChars <= newAvail) break;
                nextC += 1;
              }
            }
          }

          const styles = [];
          const font = cell.font || {};
          const fSize = font.size ? Math.max(5.8, font.size * 0.78) : 7.0;
          styles.push(`font-size:${fSize.toFixed(1)}pt`);
          if (font.bold) styles.push('font-weight:700');
          if (font.italic) styles.push('font-style:italic');
          if (font.underline) styles.push('text-decoration:underline');
          const fColor = resolveColor(font.color, '#111827');
          if (fColor) styles.push(`color:${fColor}`);

          const fill = cell.fill;
          if (fill && fill.type === 'pattern' && fill.pattern !== 'none') {
            const bg = resolveColor(fill.fgColor);
            if (bg && bg !== '#FFFFFF') {
              styles.push(`background-color:${bg}`);
            }
          }

          const eb = getEffectiveBorders(worksheet, r, c, span.endRow, effEndCol);
          styles.push(`border-top:${borderSideCss(eb.top)}`);
          styles.push(`border-right:${borderSideCss(eb.right)}`);
          styles.push(`border-bottom:${borderSideCss(eb.bottom)}`);
          styles.push(`border-left:${borderSideCss(eb.left)}`);

          const al = cell.alignment || {};
          styles.push(`text-align:${al.horizontal && al.horizontal !== 'fill' ? al.horizontal : 'left'}`);
          if (al.vertical === 'top') styles.push('vertical-align:top');
          else if (al.vertical === 'bottom') styles.push('vertical-align:bottom');
          else styles.push('vertical-align:middle');

          if (span.rowspan > 1) {
            let accH = 0;
            for (let rr = r; rr <= span.endRow; rr++) {
              const rh = worksheet.getRow(rr).height ? Number(worksheet.getRow(rr).height) : 14;
              accH += Math.max(10.5, rh * 0.84);
            }
            styles.push(`height:${accH.toFixed(1)}pt`);
          }

          const attrs = [];
          if (span.rowspan > 1) attrs.push(`rowspan="${span.rowspan}"`);
          if (effColspan > 1) attrs.push(`colspan="${effColspan}"`);
          attrs.push(`style="${styles.join(';')}"`);

          let inner = cellValueToHtml(cell, r);
          if (sec.isHeader && r === 1 && c === 1 && logoUri && !inner) {
            inner = `<img src="${logoUri}" class="logo-epn" alt="EPN">`;
          }
          cellsHtml.push(`<td ${attrs.join(' ')}>${inner}</td>`);
          c = effEndCol + 1;
        }

        rowsHtml.push(`<tr style="min-height:${minH.toFixed(1)}pt;height:auto;">${cellsHtml.join('')}</tr>`);
      }

      const cls = sec.isHeader ? 'header-block' : 'section-block';
      const floatingLogo =
        sec.isHeader && logoUri && !rowsHtml.some((row) => row.includes('class="logo-epn"'))
          ? `<img src="${logoUri}" class="logo-overlay" alt="EPN">`
          : '';

      return `<div class="${cls}">${floatingLogo}<table class="sheet">${colgroupHtml}<tbody>${rowsHtml.join('')}</tbody></table></div>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<style>
  @page {
    size: A4 portrait;
    margin: 8mm 8mm 9mm 8mm;
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    font-family: Arial, Helvetica, "Liberation Sans", sans-serif;
    color: #111827;
  }
  .header-block {
    position: relative;
    break-inside: avoid;
    page-break-inside: avoid;
    margin-bottom: 1.5pt;
  }
  .section-block {
    break-inside: avoid;
    page-break-inside: avoid;
    margin-top: 2pt;
    margin-bottom: 1.5pt;
  }
  .logo-epn {
    max-width: 100%;
    max-height: 46pt;
    width: auto;
    height: auto;
    display: block;
    margin: 1pt auto;
  }
  .logo-overlay {
    position: absolute;
    left: 6pt;
    top: 4pt;
    max-height: 44pt;
    width: auto;
    z-index: 5;
  }
  table.sheet {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    margin: 0;
  }
  table.sheet tr {
    height: auto;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  table.sheet td {
    padding: 1.8pt 3pt;
    line-height: 1.18;
    word-break: normal;
    overflow-wrap: normal;
    white-space: normal;
    overflow: visible;
    vertical-align: middle;
  }
</style>
</head>
<body>
${sectionsHtml}
</body>
</html>`;
}

async function resolveBrowserLaunchOptions() {
  if (process.env.VERCEL || process.platform === 'linux') {
    const linuxLocal = LOCAL_BROWSER_CANDIDATES.find(
      (p) => p.startsWith('/usr/') && fs.existsSync(p)
    );
    if (!process.env.VERCEL && linuxLocal) {
      return { executablePath: linuxLocal, headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] };
    }
    const execPath = await chromium.executablePath();
    return {
      executablePath: execPath,
      headless: chromium.headless,
      args: [...chromium.args, '--no-sandbox', '--disable-setuid-sandbox']
    };
  }

  const localExec = LOCAL_BROWSER_CANDIDATES.find((p) => fs.existsSync(p));
  if (localExec) {
    return {
      executablePath: localExec,
      headless: 'new',
      args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage']
    };
  }

  const execPath = await chromium.executablePath();
  return {
    executablePath: execPath,
    headless: chromium.headless,
    args: chromium.args
  };
}

export function construirNombrePdfAprobado({ esConvalidacion, estudiante, datosEstudiante }) {
  const prefijo = esConvalidacion ? 'FCP001A' : 'FAA119';
  const apellidos = String(estudiante?.apellidos || '').trim();
  const nombres = String(estudiante?.nombres || '').trim();
  const nombreCrudo =
    apellidos || nombres
      ? `${apellidos} ${nombres}`.trim()
      : String(datosEstudiante?.nombresApellidos || estudiante?.cedula || 'ESTUDIANTE').trim();

  const limpio = nombreCrudo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s_-]/g, '')
    .replace(/\s+/g, esConvalidacion ? '_' : ' ')
    .trim();

  return `${prefijo}_${limpio || 'ESTUDIANTE'}_APROBADO.pdf`;
}

export const pdfConverterService = {
  async convertirExcelBufferAPdf(excelBuffer, pdfFilename = 'FORMULARIO_APROBADO.pdf') {
    if (!excelBuffer || !Buffer.isBuffer(Buffer.from(excelBuffer))) {
      throw errorHttp('Buffer de Excel inválido para convertir a PDF', 400);
    }

    const htmlDoc = await workbookBufferToHtml(excelBuffer);
    let browser = null;
    try {
      const launchOptions = await resolveBrowserLaunchOptions();
      browser = await puppeteer.launch(launchOptions);
      const page = await browser.newPage();
      await page.setContent(htmlDoc, { waitUntil: 'load' });
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        margin: { top: '8mm', right: '8mm', bottom: '9mm', left: '8mm' }
      });
      const pdfBuffer = Buffer.from(pdfBytes);
      guardarCopiaLocalPdf(pdfFilename, pdfBuffer);
      return { pdfBuffer, pdfFilename };
    } catch (err) {
      throw errorHttp(`No se pudo convertir el formulario Excel a PDF (${err.message})`, 500);
    } finally {
      if (browser) {
        await browser.close().catch(() => {});
      }
    }
  }
};
