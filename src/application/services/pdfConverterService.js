import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { errorHttp } from '../../domain/utils/errorHttp.js';

const execFileAsync = promisify(execFile);
const DESCARGAS_DIR = path.join(process.cwd(), 'archivos_descargados');

function guardarCopiaLocalPdf(filename, buffer) {
  try {
    if (!fs.existsSync(DESCARGAS_DIR)) {
      fs.mkdirSync(DESCARGAS_DIR, { recursive: true });
    }
    fs.writeFileSync(path.join(DESCARGAS_DIR, filename), buffer);
  } catch (err) {
    console.error('Error al guardar copia local PDF:', err.message);
  }
}

async function convertirConExcelComWindows(xlsxPath, pdfPath) {
  const escapedXlsx = xlsxPath.replace(/'/g, "''");
  const escapedPdf = pdfPath.replace(/'/g, "''");

  const psScript = `
$ErrorActionPreference = 'Stop'
$excel = $null
$wb = $null
try {
  $excel = New-Object -ComObject Excel.Application
  $excel.Visible = $false
  $excel.DisplayAlerts = $false
  $excel.ScreenUpdating = $false
  $wb = $excel.Workbooks.Open('${escapedXlsx}', 0, $true)
  foreach ($ws in $wb.Worksheets) {
    $ws.PageSetup.Zoom = $false
    $ws.PageSetup.FitToPagesWide = 1
    $ws.PageSetup.FitToPagesTall = $false
  }
  $wb.ExportAsFixedFormat(0, '${escapedPdf}')
} finally {
  if ($wb -ne $null) {
    $wb.Close($false)
    [void][System.Runtime.Interopservices.Marshal]::ReleaseComObject($wb)
  }
  if ($excel -ne $null) {
    $excel.Quit()
    [void][System.Runtime.Interopservices.Marshal]::ReleaseComObject($excel)
  }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
`;

  await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
    { timeout: 60000, windowsHide: true }
  );
}

async function convertirConLibreOffice(xlsxPath, outDir) {
  const candidatos = [
    'soffice',
    'libreoffice',
    'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
    'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'
  ];

  let ultimoError = null;
  for (const bin of candidatos) {
    try {
      await execFileAsync(bin, ['--headless', '--convert-to', 'pdf', '--outdir', outDir, xlsxPath], {
        timeout: 60000,
        windowsHide: true
      });
      return;
    } catch (err) {
      ultimoError = err;
    }
  }
  throw ultimoError || new Error('LibreOffice no está disponible');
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

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esfot-pdf-'));
    const token = crypto.randomBytes(6).toString('hex');
    const xlsxPath = path.join(tmpDir, `formulario_${token}.xlsx`);
    const pdfPath = path.join(tmpDir, `formulario_${token}.pdf`);

    try {
      fs.writeFileSync(xlsxPath, Buffer.from(excelBuffer));

      let convertido = false;
      let errorExcel = null;

      if (process.platform === 'win32') {
        try {
          await convertirConExcelComWindows(xlsxPath, pdfPath);
          convertido = fs.existsSync(pdfPath) && fs.statSync(pdfPath).size > 0;
        } catch (err) {
          errorExcel = err;
        }
      }

      if (!convertido) {
        try {
          await convertirConLibreOffice(xlsxPath, tmpDir);
          convertido = fs.existsSync(pdfPath) && fs.statSync(pdfPath).size > 0;
        } catch (errLibre) {
          const detalle = errorExcel?.message || errLibre?.message || 'Sin conversor disponible';
          throw errorHttp(
            `No se pudo convertir el formulario Excel a PDF. Verifica Microsoft Excel o LibreOffice en el servidor (${detalle})`,
            500
          );
        }
      }

      const pdfBuffer = fs.readFileSync(pdfPath);
      guardarCopiaLocalPdf(pdfFilename, pdfBuffer);
      return { pdfBuffer, pdfFilename };
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // limpieza silenciosa de temporales
      }
    }
  }
};
