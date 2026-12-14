import Groq from 'groq-sdk';
import { ENV } from '../../infrastructure/config/env.js';
import { FuenteInstitucional } from '../../infrastructure/database/models/FuenteInstitucional.js';
import { AulaVirtual } from '../../infrastructure/database/models/AulaVirtual.js';
import { AulaConvalidacion } from '../../infrastructure/database/models/AulaConvalidacion.js';
import { ActividadLaboral } from '../../infrastructure/database/models/ActividadLaboral.js';
import { FormularioPendiente } from '../../infrastructure/database/models/FormularioPendiente.js';
import { MODALIDADES } from '../../domain/constants/practicasConstants.js';
import { actividadService } from './actividadService.js';
import { errorHttp } from '../../domain/utils/errorHttp.js';
import { construirTextoSeccion4Estandar } from '../../domain/utils/validarConvalidacionFcp001a.js';
import {
  formatearFormularioConvalidacionFcp001aDto,
  formatearFormularioLaboralFaa119Dto
} from '../dtos/index.js';

let groqClient = null;
const getGroqClient = () => {
  if (!groqClient && ENV.GROQ_API_KEY && ENV.GROQ_API_KEY.trim()) {
    groqClient = new Groq({ apiKey: ENV.GROQ_API_KEY.trim() });
  }
  return groqClient;
};

const normalizarTexto = (txt = '') =>
  String(txt)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const ES_MATERIA_TITULACION = (texto = '') => {
  const norm = normalizarTexto(texto);
  return (
    norm.includes('integracion curricular') ||
    norm.includes('examen complexivo') ||
    norm.includes('caracter complexivo') ||
    /\btitd\d+/i.test(texto)
  );
};

async function obtenerContextoMallaCurricular(carrera = '') {
  let fuentes = [];
  try {
    fuentes = await FuenteInstitucional.find({ activo: true });
  } catch {
    return { contextoMalla: '' };
  }

  if (!Array.isArray(fuentes) || fuentes.length === 0) {
    return { contextoMalla: '' };
  }

  const carreraNorm = normalizarTexto(carrera);
  const palabrasCarrera = carreraNorm.split(/\s+/).filter((w) => w.length >= 4);

  const fuenteMalla =
    fuentes.find((f) => {
      const tituloNorm = normalizarTexto(f.titulo);
      return /malla|pensum|curricular/.test(tituloNorm) &&
        (palabrasCarrera.length === 0 || palabrasCarrera.some((p) => tituloNorm.includes(p)));
    }) ||
    fuentes.find((f) => /malla|pensum|curricular/i.test(f.titulo || ''));

  if (!fuenteMalla || !Array.isArray(fuenteMalla.fragmentos)) {
    return { contextoMalla: '' };
  }

  const fragmentosConMaterias = fuenteMalla.fragmentos
    .map((fr) => fr.texto || '')
    .filter((t) => /c[oó]digo:/i.test(t))
    .map((t) =>
      t
        .split('\n')
        .filter((linea) => !ES_MATERIA_TITULACION(linea))
        .join('\n')
    )
    .filter(Boolean);

  const contextoMalla = fragmentosConMaterias.join('\n').slice(0, 15000);

  return {
    tituloFuente: fuenteMalla.titulo,
    contextoMalla
  };
}

export const asistenteIaService = {
  // Responde preguntas del estudiante sobre reglamentos y normativas institucionales usando RAG
  async consultarNormativa(pregunta) {
    if (!pregunta || typeof pregunta !== 'string' || !pregunta.trim()) {
      throw errorHttp('Debe ingresar una pregunta valida para consultar al asistente', 400);
    }

    const fuentes = await FuenteInstitucional.find({ activo: true });
    const fragmentosRelevantes = [];

    const palabrasClave = pregunta
      .toLowerCase()
      .replace(/[^\w\sáéíóúüñ]/gi, '')
      .split(/\s+/)
      .filter((p) => p.length > 3);

    for (const fuente of fuentes) {
      for (const frag of fuente.fragmentos || []) {
        const textoMin = frag.texto.toLowerCase();
        let coincidencias = 0;
        for (const palabra of palabrasClave) {
          if (textoMin.includes(palabra)) coincidencias++;
        }
        if (coincidencias > 0) {
          fragmentosRelevantes.push({
            tituloFuente: fuente.titulo,
            categoria: fuente.categoria,
            texto: frag.texto,
            coincidencias
          });
        }
      }
    }

    // Ordenar por mayor coincidencia y tomar los 3 mejores fragmentos
    fragmentosRelevantes.sort((a, b) => b.coincidencias - a.coincidencias);
    const topFragmentos = fragmentosRelevantes.slice(0, 3);

    const contexto = topFragmentos.map((f) => `[${f.tituloFuente} - ${f.categoria}]:\n${f.texto}`).join('\n\n');

    const client = getGroqClient();
    if (client && contexto) {
      try {
        const completion = await client.chat.completions.create({
          model: ENV.GROQ_MODEL || 'openai/gpt-oss-120b',
          messages: [
            {
              role: 'system',
              content:
                'Eres el Asistente Virtual Oficial de Practicas Preprofesionales de la ESFOT (EPN). Responde con precision y tono academico formal basandote unicamente en los fragmentos normativos provistos.'
            },
            {
              role: 'user',
              content: `Contexto normativo institucional:\n${contexto}\n\nPregunta del estudiante: ${pregunta}`
            }
          ],
          temperature: 0.3,
          max_completion_tokens: 2048,
          top_p: 1,
          reasoning_effort: 'medium',
          stream: false
        });

        return {
          success: true,
          respuesta: completion.choices[0]?.message?.content || 'No se obtuvo respuesta del modelo.',
          fuentesConsultadas: topFragmentos.map((f) => f.tituloFuente)
        };
      } catch (err) {
        // En caso de fallo de red o limite de cuota, responder con los fragmentos institucionales recuperados
      }
    }

    return {
      success: true,
      respuesta: topFragmentos.length > 0
        ? `Segun la normativa institucional consultada:\n\n${topFragmentos.map((f) => f.texto).join('\n\n')}`
        : 'Las practicas preprofesionales en la ESFOT comprenden 240 horas de practicas laborales y 96 horas de servicio comunitario reglamentarias.',
      fuentesConsultadas: topFragmentos.map((f) => f.tituloFuente)
    };
  },

  // Genera el borrador del informe tecnico asistido por IA basado en las bitacoras acumuladas
  async generarBorradorInforme(aulaId, estudianteId) {
    const aula = await AulaVirtual.findById(aulaId);
    if (!aula) throw errorHttp('Aula virtual no encontrada', 404);

    if (aula.estudiante && estudianteId && aula.estudiante.toString() !== estudianteId.toString()) {
      throw errorHttp('No tienes permiso para generar el informe de esta aula virtual', 403);
    }

    let formulario = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
    if (!formulario) {
      throw errorHttp('Primero debes consultar y completar los datos generales del formulario antes de generar con IA', 400);
    }

    if (aula.expedienteEntregado && formulario.estado !== 'observado' && formulario.estado !== 'devuelto_a_tutor') {
      throw errorHttp('El expediente ya fue entregado a revision; no puedes regenerar el borrador hasta que el docente lo devuelva', 403);
    }

    // 1. Validar que todos los datos generales obligatorios del F_AA_119 esten completos
    const er = formulario.entidadReceptora || {};
    const hs = formulario.horarioSemanal || {};
    const camposEntidad = [
      ['razonSocial', 'Razón social'],
      ['ruc', 'RUC'],
      ['direccion', 'Dirección'],
      ['correo', 'Correo electrónico'],
      ['ciudad', 'Ciudad'],
      ['telefono', 'Teléfono'],
      ['celular', 'Celular'],
      ['tipoEntidad', 'Tipo de entidad'],
      ['responsable', 'Responsable de la entidad receptora'],
      ['areaAsignada', 'Área asignada']
    ];

    const faltantes = [];
    for (const [key, label] of camposEntidad) {
      if (!er[key] || String(er[key]).trim() === '') {
        faltantes.push(label);
      }
    }
    if (!formulario.creditosAprobados || Number(formulario.creditosAprobados) <= 0) {
      faltantes.push('Créditos aprobados');
    }
    if (!hs.horasSemanales || Number(hs.horasSemanales) <= 0) {
      faltantes.push('Horario semanal configurado');
    }

    if (faltantes.length > 0) {
      throw errorHttp(
        `Debes completar todos los datos generales del formulario antes de generar el borrador con IA. Faltan: ${faltantes.join(', ')}`,
        400
      );
    }

    // 2. Validar que el estudiante haya culminado el 100% de las horas pactadas del aula
    const resumenHoras = await actividadService.calcularHorasAula(aulaId);
    if (!resumenHoras.cumplioRequisito) {
      throw errorHttp(
        `Debes completar el 100% de las horas del aula antes de generar el borrador con IA (${resumenHoras.horasAprobadas}/${aula.horasRequeridas}h aprobadas)`,
        400
      );
    }

    const registro = await ActividadLaboral.findOne({ aulaVirtual: aulaId });
    const actividades = [...(registro?.actividades || [])].sort((a, b) => new Date(a.fecha) - new Date(b.fecha));

    if (actividades.length === 0) {
      throw errorHttp('No existen actividades registradas en la bitacora para generar el informe', 400);
    }

    const totalHoras = resumenHoras.horasAprobadas;
    formulario.totalHoras = totalHoras;

    const bitacoraTexto = actividades
      .map((a, idx) => `${idx + 1}. (${a.horas}h) ${a.descripcion}`)
      .join('\n');

    if (aula.modalidad !== MODALIDADES.LABORAL) {
      throw errorHttp('La generacion de borrador desde bitacora aplica unicamente a practicas laborales', 400);
    }

    const { contextoMalla } = await obtenerContextoMallaCurricular(
      aula.carrera || 'Desarrollo de Software'
    );

    const client = getGroqClient();
    if (!client) {
      throw errorHttp('El servicio de IA (Groq) no está configurado. Verifica GROQ_API_KEY.', 503);
    }

    let generado = null;
    try {
        const completion = await client.chat.completions.create({
          model: ENV.GROQ_MODEL || 'openai/gpt-oss-120b',
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'Eres un redactor académico técnico de la ESFOT (Escuela Politécnica Nacional) que redacta el informe EXCLUSIVAMENTE EN TERCERA PERSONA / VOZ IMPERSONAL ACADÉMICA (ej.: "Se realizó...", "Se desarrolló...", "Se aplicaron...", "Se fortalecieron...", "Se investigó..."; PROHIBIDO usar primera persona como "realicé", "aprendí", "hice", "tuve", "apliqué", "mi"). Devuelves EXCLUSIVAMENTE un objeto JSON válido con las claves exactas: "asignaturasUtilidad", "principalesActividades", "habilidadesAdquiridas", "observacionesTemas". Redactas en español formal académico, sintetizando y enriqueciendo técnicamente el contenido sin copiar literalmente las entradas de la bitácora, usando únicamente asignaturas reales de la malla provista y colocando cada viñeta en su propia línea.'
            },
            {
              role: 'user',
              content: `Carrera: ${aula.carrera || 'Desarrollo de Software'}
Área asignada: ${er.areaAsignada || 'Desarrollo de Software'}
Total de horas cumplidas: ${totalHoras}h

Malla Curricular oficial (Fuente RAG):
${contextoMalla || 'No disponible'}

Bitácora completa de actividades registradas por el estudiante:
${bitacoraTexto.slice(0, 8000)}

Genera el JSON siguiendo estas reglas estrictas (TODO redactado en TERCERA PERSONA / VOZ IMPERSONAL, nunca en primera persona como "hice" o "aprendí"):
1. "asignaturasUtilidad": Analiza TODAS las actividades de la bitácora y selecciona de la Malla Curricular oficial provista todas las asignaturas profesionales pertinentes a lo ejecutado (idealmente entre 3 y 6 asignaturas).
   - PROHIBIDO incluir asignaturas de titulación o examen complexivo (como "Diseño de Trabajo de Integración Curricular", "Preparación Examen Complexivo", "Trabajo de Integración Curricular" o "Examen de Carácter Complexivo").
   - Formato EXACTO OBLIGATORIO de DOS LÍNEAS por cada asignatura:
     * Nombre exacto de la asignatura (CÓDIGO):
      - Temáticas concretas de esa materia aplicadas en la práctica.
   - Ejemplo:
     * Bases de Datos (TDSD343):
      - Diseño de esquemas, consultas y administración de información institucional.
     * Redes de Computadores (TDSD243):
      - Configuración básica de equipos y solución de conectividad.
2. "principalesActividades": Sintetiza y agrupa todas las actividades de la bitácora en 4 a 6 viñetas técnicas concretas en TERCERA PERSONA / VOZ IMPERSONAL (ej.: "* Se implementó...", "* Se efectuó...") usando EXCLUSIVAMENTE el formato de viñeta "* " (asterisco y espacio) al inicio de cada línea, separadas por "\\n".
3. "habilidadesAdquiridas": Redacta entre 3 y 5 viñetas concretas en TERCERA PERSONA / VOZ IMPERSONAL (ej.: "* Se fortalecieron competencias en...", "* Se adquirió destreza en...") sobre las habilidades, destrezas y conocimientos técnicos adquiridos durante la práctica, usando EXCLUSIVAMENTE el formato "* " al inicio de cada línea, separadas por "\\n".
4. "observacionesTemas": Redacta 1 o 2 viñetas en TERCERA PERSONA / VOZ IMPERSONAL empezando con "* " sobre herramientas, estándares o temáticas adicionales que se investigaron o aplicaron durante la práctica.`
            }
          ],
          temperature: 0.4,
          max_completion_tokens: 4096,
          top_p: 1,
          reasoning_effort: 'medium',
          stream: false
        });

        const rawJson = completion.choices[0]?.message?.content;
        if (!rawJson) {
          throw new Error('La respuesta del modelo llegó vacía');
        }
        const limpioJson = rawJson.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        generado = JSON.parse(limpioJson);
      } catch (err) {
        console.error('Error al generar informe con Groq:', err.message);
        throw errorHttp(`No se pudo generar el informe con IA (Groq): ${err.message}`, 502);
      }

      const lineasAsigRaw = String(generado?.asignaturasUtilidad || '').split('\n');
      const lineasAsigFiltradas = [];
      let omitirDetalle = false;
      for (const linea of lineasAsigRaw) {
        const limpia = linea.trim();
        if (!limpia) continue;
        const esSubLinea = /^[-–—]\s+/.test(limpia);
        if (esSubLinea) {
          if (!omitirDetalle) {
            lineasAsigFiltradas.push(` - ${limpia.replace(/^[-–—]\s+/, '').trim()}`);
          }
          continue;
        }
        if (ES_MATERIA_TITULACION(limpia)) {
          omitirDetalle = true;
          continue;
        }
        omitirDetalle = false;
        const sinVinieta = limpia.replace(/^[•*]\s*/, '').trim();
        lineasAsigFiltradas.push(`* ${sinVinieta}`);
      }
      const asignaturasFiltradas = lineasAsigFiltradas.join('\n');

      const principalesActividades = String(generado?.principalesActividades || '').trim();
      const habilidadesAdquiridas = String(generado?.habilidadesAdquiridas || '').trim();
      const observacionesTemas = String(generado?.observacionesTemas || '').trim();

      if (!asignaturasFiltradas || !principalesActividades || !habilidadesAdquiridas || !observacionesTemas) {
        throw errorHttp(
          'La IA devolvió campos vacíos o incompletos al generar el informe. Intenta nuevamente.',
          502
        );
      }

      formulario.contenidoIa.asignaturasUtilidad = asignaturasFiltradas;
      formulario.contenidoIa.principalesActividades = principalesActividades;
      formulario.contenidoIa.habilidadesAdquiridas = habilidadesAdquiridas;
      formulario.contenidoIa.observacionesTemas = observacionesTemas;
      formulario.fechaGeneracionIa = new Date();

      await formulario.save();

      return {
        success: true,
        message: 'Borrador del informe generado exitosamente con IA a partir de la bitácora',
        formulario: formatearFormularioLaboralFaa119Dto(formulario, aula)
      };
  },

  // Mejora y amplia con IA la Seccion 6 del formulario FCP-001A de convalidacion usando el borrador y el certificado PDF
  async mejorarFormularioConvalidacionIA(aulaId, estudianteId) {
    const aula = await AulaConvalidacion.findById(aulaId);
    if (!aula) throw errorHttp('Aula de convalidacion no encontrada', 404);

    if (aula.estudiante && estudianteId && aula.estudiante.toString() !== estudianteId.toString()) {
      throw errorHttp('No tienes permiso para mejorar el formulario de esta aula de convalidacion', 403);
    }

    const formulario = await FormularioPendiente.findOne({ aulaVirtual: aulaId });
    if (!formulario) {
      throw errorHttp('No se encontro el formulario pendiente de esta aula de convalidacion', 404);
    }

    if (aula.expedienteEntregado && formulario.estado !== 'observado' && formulario.estado !== 'devuelto_a_tutor') {
      throw errorHttp('El expediente ya fue entregado a revision; no puedes modificarlo hasta que el docente lo devuelva', 403);
    }

    const ci = formulario.contenidoIa || {};
    const resumenOriginal = ci.resumenActividades || '';
    const contribucionOriginal = ci.contribucionConocimientos || '';
    const resultadosOriginal = ci.resultadosAprendizaje || '';
    const asignaturasOriginal = ci.asignaturasMalla || '';

    if (!resumenOriginal && !contribucionOriginal && !resultadosOriginal && !asignaturasOriginal) {
      throw errorHttp('El formulario no contiene informacion en la Seccion 6 para mejorar', 400);
    }

    const textoCertificado = aula.certificadoPdf?.textoExtraido || '';
    const { contextoMalla } = await obtenerContextoMallaCurricular(
      aula.carrera || 'Desarrollo de Software'
    );

    const client = getGroqClient();
    if (!client) {
      throw errorHttp('El servicio de IA (Groq) no está configurado. Verifica GROQ_API_KEY.', 503);
    }

    let mejorado = null;
    try {
      const completion = await client.chat.completions.create({
        model: ENV.GROQ_MODEL || 'openai/gpt-oss-120b',
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Eres un asesor académico oficial de la ESFOT (Escuela Politécnica Nacional) que redacta el informe EXCLUSIVAMENTE EN TERCERA PERSONA / VOZ IMPERSONAL ACADÉMICA (ej.: "Se brindó apoyo...", "Se realizaron...", "Se aplicaron...", "Se fortalecieron..."; PROHIBIDO escribir en primera persona como "realicé", "aprendí", "hice", "mi práctica"). Tu tarea es corregir cualquier falta ortográfica, gramatical o de concordancia del borrador y transformar la Sección 6 del formulario FCP-001A en una redacción técnica, formal, amplia y bien estructurada en español académico, integrando lo escrito por el estudiante, la información real del certificado PDF (en español o inglés) y la malla curricular oficial. Devuelve EXCLUSIVAMENTE un objeto JSON válido con las claves exactas: "tituloCertificado", "resumenActividades", "contribucionConocimientos", "resultadosAprendizaje", "asignaturasMalla". No inventes instituciones, horas ni fechas distintas a las provistas y coloca cada viñeta en su propia línea separada por "\\n".'
          },
          {
            role: 'user',
            content: `Carrera: ${aula.carrera || 'Desarrollo de Software'}
Modalidad de convalidación: ${aula.modalidad}
Horas solicitadas: ${aula.horasRequeridas}h
Institución / Plataforma: ${aula.datosInstitucion?.razonSocial || formulario.entidadReceptora?.razonSocial || 'N/A'}

Texto extraído del certificado PDF (puede estar en español o inglés):
${textoCertificado.slice(0, 4000) || 'No disponible'}

Campos actuales de la Sección 6 ingresados por el estudiante (pueden contener errores ortográficos o redacción básica):
- Breve resumen de actividades realizadas: ${resumenOriginal}
- Contribución al perfil de egreso: ${contribucionOriginal}
- Resultados de aprendizaje del perfil de egreso: ${resultadosOriginal}
- Asignaturas de la malla curricular y temáticas: ${asignaturasOriginal}

Malla Curricular oficial (Fuente RAG):
${contextoMalla || 'No disponible'}

Instrucciones estrictas para el JSON (TODO redactado en TERCERA PERSONA / VOZ IMPERSONAL, nunca en primera persona como "hice" o "aprendí"):
1. "tituloCertificado": Extrae del texto del certificado PDF el título o nombre exacto del curso, programa o actividad certificada (en su idioma original español o inglés, o traducido brevemente al español si ayuda a la claridad). Si el certificado no menciona un título explícito, redacta un título corto y preciso acorde a las actividades ejecutadas.
2. "resumenActividades": Corrige errores y amplía sustancialmente EN TERCERA PERSONA / VOZ IMPERSONAL (110 a 170 palabras) en 3 a 5 viñetas detalladas en líneas separadas por "\\n", empezando cada viñeta con "* " (ej.: "* Se brindó apoyo en...", "* Se ejecutaron actividades de...") que expliquen con rigor técnico/operativo cada actividad ejecutada según el borrador y el certificado PDF (sin copiar textualmente).
3. "contribucionConocimientos": Corrige errores y redacta 1 a 3 viñetas amplias, argumentadas y formales EN TERCERA PERSONA / VOZ IMPERSONAL (90 a 140 palabras), empezando cada línea con "* ", explicando cómo estas actividades contribuyeron a la formación profesional y al perfil de egreso de la carrera.
4. "resultadosAprendizaje": Corrige errores y desarrolla 2 a 4 viñetas claras y estructuradas EN TERCERA PERSONA / VOZ IMPERSONAL (80 a 130 palabras) en líneas separadas por "\\n", empezando cada línea con "* ", que detallen los resultados de aprendizaje específicos del perfil de egreso alcanzados o reforzados.
5. "asignaturasMalla": Lee las actividades y el borrador, y selecciona entre 3 y 5 asignaturas reales de la Malla Curricular oficial provista (con su nombre y código exactos entre paréntesis). Para cada asignatura usa EXACTAMENTE DOS LÍNEAS separadas por "\\n": primero la asignatura con asterisco "* Nombre exacto (CÓDIGO)" y en la línea inmediatamente siguiente las temáticas aplicadas empezando con " - Temáticas concretas aplicadas". Ejemplo exacto:
* Introducción a las TICS (ICOD142)
 - Ofimática, hojas de cálculo y gestión de información digital
* Comunicación Oral y Escrita (CSHD111)
 - Comunicación efectiva, redacción de informes y trabajo en equipo
PROHIBIDO incluir asignaturas de Trabajo de Integración Curricular o Examen Complexivo.`
          }
        ],
        temperature: 0.4,
        max_completion_tokens: 4096,
        top_p: 1,
        reasoning_effort: 'medium',
        stream: false
      });

      const rawJson = completion.choices[0]?.message?.content;
      if (!rawJson) {
        throw new Error('La respuesta del modelo llegó vacía');
      }
      const limpioJson = rawJson.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      mejorado = JSON.parse(limpioJson);
    } catch (err) {
      console.error('Error al mejorar formulario de convalidacion con Groq:', err.message);
      throw errorHttp(`No se pudo mejorar el formulario con IA (Groq): ${err.message}`, 502);
    }

    const lineasMallaRaw = String(mejorado?.asignaturasMalla || '').split('\n');
    const lineasMallaLimpias = [];
    let omitirSiguienteDetalle = false;
    for (const linea of lineasMallaRaw) {
      const trimmed = linea.trim();
      if (!trimmed) continue;
      if (ES_MATERIA_TITULACION(trimmed)) {
        omitirSiguienteDetalle = true;
        continue;
      }
      if (omitirSiguienteDetalle && /^[-–—]\s*/.test(trimmed)) {
        omitirSiguienteDetalle = false;
        continue;
      }
      omitirSiguienteDetalle = false;
      if (/^[-–—]\s*/.test(trimmed)) {
        lineasMallaLimpias.push(` - ${trimmed.replace(/^[-–—]\s*/, '')}`);
      } else {
        lineasMallaLimpias.push(trimmed);
      }
    }
    const asignaturasFiltradas = lineasMallaLimpias.join('\n');

    const resumenActividades = String(mejorado?.resumenActividades || '').trim();
    const contribucionConocimientos = String(mejorado?.contribucionConocimientos || '').trim();
    const resultadosAprendizaje = String(mejorado?.resultadosAprendizaje || '').trim();

    if (!resumenActividades || !contribucionConocimientos || !resultadosAprendizaje || !asignaturasFiltradas) {
      throw errorHttp(
        'La IA devolvió campos vacíos o incompletos al mejorar la Sección 6. Intenta nuevamente.',
        502
      );
    }

    const tituloCertificado = String(mejorado?.tituloCertificado || '').trim();
    if (tituloCertificado) {
      formulario.tituloCertificado = tituloCertificado;
    }

    const areaOEmpresa =
      formulario.entidadReceptora?.razonSocial ||
      aula.datosInstitucion?.razonSocial ||
      'Institución Formadora';
    const areaSec5 =
      formulario.entidadReceptora?.areaAsignada ||
      aula.datosInstitucion?.areaAsignada ||
      '';
    const horasCert =
      aula.certificadoPdf?.horasDetectadas ||
      formulario.horasCertificado ||
      formulario.totalHoras ||
      aula.horasRequeridas;

    formulario.documentacionSoporte = construirTextoSeccion4Estandar({
      modalidad: aula.modalidad,
      empresa: areaOEmpresa,
      area: areaSec5,
      tituloCertificado: tituloCertificado || formulario.tituloCertificado || 'Certificado de Actividades',
      horasCertificado: horasCert
    });

    formulario.contenidoIa.resumenActividades = resumenActividades;
    formulario.contenidoIa.contribucionConocimientos = contribucionConocimientos;
    formulario.contenidoIa.resultadosAprendizaje = resultadosAprendizaje;
    formulario.contenidoIa.asignaturasMalla = asignaturasFiltradas;
    formulario.fechaGeneracionIa = new Date();

    await formulario.save();

    return {
      success: true,
      message: 'Seccion 6 del formulario FCP-001A mejorada y ampliada exitosamente con IA a partir del borrador y certificado',
      formulario: formatearFormularioConvalidacionFcp001aDto(formulario, aula)
    };
  }
};
