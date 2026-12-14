import mongoose from 'mongoose';
import { ESTADOS_ACTIVIDAD } from '../../../domain/constants/practicasConstants.js';

const jornadaLaboralSchema = new mongoose.Schema(
  {
    fecha: {
      type: Date,
      required: [true, 'La fecha de la actividad es obligatoria']
    },
    horaEntrada: {
      type: String,
      required: [true, 'La hora de entrada es obligatoria (formato HH:mm)'],
      trim: true
    },
    horaSalida: {
      type: String,
      required: [true, 'La hora de salida es obligatoria (formato HH:mm)'],
      trim: true
    },
    horasAlmuerzo: {
      type: Number,
      default: 0,
      min: [0, 'Las horas de almuerzo no pueden ser negativas']
    },
    horas: {
      type: Number,
      required: [true, 'El total de horas cumplidas es obligatorio'],
      min: [0.5, 'Minimo media hora diaria'],
      max: [8, 'Maximo 8 horas por jornada diaria reglamentaria']
    },
    descripcion: {
      type: String,
      required: [true, 'La descripcion tecnica de las actividades es obligatoria'],
      trim: true
    },
    estadoAprobacion: {
      type: String,
      enum: Object.values(ESTADOS_ACTIVIDAD),
      default: ESTADOS_ACTIVIDAD.PENDIENTE
    },
    observacionesDocente: {
      type: String,
      trim: true,
      default: ''
    }
  },
  {
    timestamps: true
  }
);

const actividadLaboralSchema = new mongoose.Schema(
  {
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
    actividades: {
      type: [jornadaLaboralSchema],
      default: []
    }
  },
  {
    collection: 'actividades_laborales',
    timestamps: true
  }
);

export const ActividadLaboral = mongoose.model('ActividadLaboral', actividadLaboralSchema);
