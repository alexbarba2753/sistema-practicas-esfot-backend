import mongoose from 'mongoose';
import { MODALIDADES } from '../../../domain/constants/practicasConstants.js';

const bloqueHorarioSchema = new mongoose.Schema(
  {
    horaInicio: { type: String, required: true, trim: true },
    horaFin: { type: String, required: true, trim: true }
  },
  { _id: false }
);

const horarioSemanalSchema = new mongoose.Schema(
  {
    lunes: { type: [bloqueHorarioSchema], default: [] },
    martes: { type: [bloqueHorarioSchema], default: [] },
    miercoles: { type: [bloqueHorarioSchema], default: [] },
    jueves: { type: [bloqueHorarioSchema], default: [] },
    viernes: { type: [bloqueHorarioSchema], default: [] },
    sabado: { type: [bloqueHorarioSchema], default: [] },
    domingo: { type: [bloqueHorarioSchema], default: [] },
    horasSemanales: { type: Number, default: 0 },
    horasProyectadas: { type: Number, default: 0 },
    observacionesFechas: { type: String, default: '' }
  },
  { _id: false }
);

export function crearDefinicionFormulario() {
  return {
    aulaVirtual: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AulaVirtual',
      required: true,
      unique: true,
      index: true
    },
    estudiante: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Usuario',
      required: true,
      index: true
    },
    modalidad: {
      type: String,
      enum: Object.values(MODALIDADES),
      required: true
    },
    tipoAula: {
      type: String,
      enum: ['laboral', 'convalidacion'],
      default: 'laboral'
    },
    estado: {
      type: String,
      enum: ['borrador', 'en_revision', 'observado', 'aprobado_docente', 'devuelto_a_tutor', 'pendiente_comision', 'aprobado', 'rechazado'],
      default: 'borrador'
    },
    carrera: {
      type: String,
      default: undefined
    },
    modalidadEstudio: {
      type: String,
      default: undefined
    },
    fechasPractica: {
      type: {
        fechaInicio: { type: String, default: '' },
        fechaFin: { type: String, default: '' }
      },
      default: undefined
    },
    relacionPractica: {
      type: {
        convenio: {
          aplica: { type: Boolean, default: false },
          codigo: { type: String, default: '' },
          titulo: { type: String, default: '' }
        },
        proyectoInvestigacion: {
          aplica: { type: Boolean, default: false },
          codigo: { type: String, default: '' },
          titulo: { type: String, default: '' }
        },
        proyectoVinculacion: {
          aplica: { type: Boolean, default: false },
          codigo: { type: String, default: '' },
          titulo: { type: String, default: '' }
        }
      },
      default: undefined
    },
    tutorRealizoSeguimiento: {
      type: Boolean,
      default: undefined
    },
    documentacionSoporte: {
      type: String,
      default: undefined
    },
    tituloCertificado: {
      type: String,
      default: undefined
    },
    horasCertificado: {
      type: Number,
      default: undefined
    },
    seccion1y2Marcas: {
      type: [String],
      default: undefined
    },
    datosEstudiante: {
      type: {
        nombresApellidos: { type: String, default: '' },
        cedula: { type: String, default: '' },
        correo: { type: String, default: '' },
        telefono: { type: String, default: '' },
        celular: { type: String, default: '' }
      },
      default: undefined
    },
    fechasConvalidacion: {
      type: {
        fechaInicio: { type: String, default: '' },
        fechaFin: { type: String, default: '' },
        horasSolicitadasRaw: { type: String, default: '' }
      },
      default: undefined
    },
    declaracionResponsabilidad: {
      type: {
        nombresApellidos: { type: String, default: '' },
        cedula: { type: String, default: '' },
        fecha: { type: String, default: '' }
      },
      default: undefined
    },
    validadoPorEstudiante: {
      type: Boolean,
      default: false
    },
    validadoPorDocente: {
      type: Boolean,
      default: false
    },
    seccionesObservadas: {
      type: [String],
      default: undefined
    },
    entidadReceptora: {
      razonSocial: { type: String, default: '' },
      ruc: { type: String, default: '' },
      direccion: { type: String, default: '' },
      correo: { type: String, default: '' },
      ciudad: { type: String, default: 'Quito' },
      telefono: { type: String, default: '' },
      celular: { type: String, default: '' },
      tipoEntidad: { type: String, default: 'Privada' },
      responsable: { type: String, default: '' },
      areaAsignada: { type: String, default: '' },
      cedulaResponsable: { type: String, default: undefined },
      campoAmplio: { type: String, default: undefined },
      campoEspecifico: { type: String, default: undefined },
      codigoProyecto: { type: String, default: undefined },
      nombreProyecto: { type: String, default: undefined }
    },
    creditosAprobados: {
      type: Number,
      default: undefined
    },
    evaluacionCualitativa: {
      type: {
        asistenciaPuntualidad: { type: String, default: '' },
        desempeno: { type: String, default: '' },
        motivacion: { type: String, default: '' },
        conocimientosDestrezas: { type: String, default: '' }
      },
      default: undefined
    },
    fechaDeclaracion: {
      type: Date,
      default: undefined
    },
    horarioSemanal: {
      type: horarioSemanalSchema,
      default: undefined
    },
    contenidoIa: {
      asignaturasUtilidad: { type: String, default: undefined },
      principalesActividades: { type: String, default: undefined },
      habilidadesAdquiridas: { type: String, default: undefined },
      observacionesTemas: { type: String, default: undefined },
      resumenActividades: { type: String, default: undefined },
      contribucionConocimientos: { type: String, default: undefined },
      resultadosAprendizaje: { type: String, default: undefined },
      asignaturasMalla: { type: String, default: undefined }
    },
    // Seccion 6 del F_AA_119 / Seccion 9 del FCP_001A (Seguimiento obligatorio del Tutor EPN)
    seguimientoTutor: {
      conformidadPlan: { type: Boolean, default: true },
      observacionesPlan: { type: String, default: 'Las actividades realizadas se cumplen según lo planificado al inicio de la práctica.' },
      novedades: { type: String, default: 'Las prácticas preprofesionales se llevaron a cabo con normalidad.' },
      actividadesSeguimiento: [
        {
          actividad: { type: String, required: true },
          fecha: { type: Date, default: Date.now },
          resultados: { type: String, default: '' }
        }
      ],
      evaluacionCualitativaTutor: {
        recomiendaEntidad: { type: Boolean, default: true },
        aportaPerfilEgreso: { type: Boolean, default: true },
        recomiendaAprobacion: { type: Boolean, default: true }
      },
      observacionesEvaluacionTutor: {
        recomiendaEntidad: { type: String, default: '' },
        aportaPerfilEgreso: { type: String, default: '' },
        recomiendaAprobacion: { type: String, default: '' }
      },
      nombreTutor: { type: String, default: undefined },
      cedulaTutor: { type: String, default: undefined },
      unidadAcademica: { type: String, default: undefined },
      observacionesMejora: { type: String, default: '' },
      horasValidadasSugeridas: { type: Number, default: 0 },
      horasValidadasSugeridasTexto: { type: String, default: '' },
      completadoPorTutor: { type: Boolean, default: false },
      fechaRecepcionTutor: { type: Date, default: null },
      fechaRevisionTutor: { type: Date, default: null }
    },
    // Seccion 7 del F_AA_119 / Seccion 10 del FCP_001A (Dictamen del Administrador)
    resolucionComision: {
      avalaAprobacion: { type: Boolean, default: null },
      completadoPorAdmin: { type: Boolean, default: false },
      horasAprobadasLaborales: { type: Number, default: undefined },
      horasAprobadasComunitarias: { type: Number, default: undefined },
      observacionesComision: { type: String, default: '' },
      fechaRevisionEntidad: { type: Date, default: null },
      fechaRecepcionComision: { type: Date, default: null },
      fechaResolucion: { type: Date, default: null },
      nombrePresidenteComision: { type: String, default: '' },
      cedulaPresidenteComision: { type: String, default: '' },
      fechaRecepcionDecano: { type: Date, default: null },
      fechaAutorizacionDecano: { type: Date, default: null },
      fechaRegistroSaew: { type: Date, default: null },
      nombreDecano: { type: String, default: '' },
      pdfEnviado: { type: Boolean, default: false },
      fechaEnvioPdf: { type: Date, default: null },
      revisadoPorAdmin: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null }
    },
    totalHoras: {
      type: Number,
      required: true,
      min: 0,
      default: 0
    },
    fechaGeneracionIa: {
      type: Date,
      default: null
    },
    ultimaEdicionEstudiante: {
      type: Date,
      default: null
    }
  };
}

const formularioPendienteSchema = new mongoose.Schema(crearDefinicionFormulario(), {
  collection: 'formularios_pendientes',
  timestamps: true
});

export const FormularioPendiente = mongoose.model('FormularioPendiente', formularioPendienteSchema);
