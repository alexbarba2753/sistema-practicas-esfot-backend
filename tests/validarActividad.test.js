import { validarJornadaLaboral } from '../src/domain/utils/validarActividad.js';
import { obtenerFechaHoyEcuadorISO } from '../src/domain/utils/fechaEcuador.js';

describe('Pruebas unitarias de validacion de actividades (validarActividad)', () => {
  const mockAula = {
    fechaInicio: new Date('2026-09-01T00:00:00Z'),
    fechaFin: new Date('2026-12-31T00:00:00Z'),
    horasRequeridas: 240
  };
  const refHoyEcuador = new Date('2026-12-14T23:30:00.000Z'); // 18:30 en Ecuador (2026-12-14)

  it('debe calcular automaticamente las horas descontando 1 hora de almuerzo (10:00 a 16:00 -> 5h)', () => {
    const datos = {
      fecha: '2026-12-12',
      horaEntrada: '10:00',
      horaSalida: '16:00',
      horasAlmuerzo: 1,
      descripcion: 'Desarrollo de modulos backend con Node.js y MongoDB'
    };

    const resultado = validarJornadaLaboral(datos, mockAula, {}, refHoyEcuador);
    expect(resultado.horas).toBe(5);
    expect(resultado.horasAlmuerzo).toBe(1);
    expect(resultado.horaEntrada).toBe('10:00');
    expect(resultado.horaSalida).toBe('16:00');
    expect(resultado.fechaStr).toBe('2026-12-12');
  });

  it('debe permitir jornada completa 08:00 a 17:00 con 1 hora de almuerzo (8h netas)', () => {
    const datos = {
      fecha: '2026-12-14',
      horaEntrada: '08:00',
      horaSalida: '17:00',
      horasAlmuerzo: 1,
      descripcion: 'Implementacion de servicios REST y pruebas unitarias'
    };

    const resultado = validarJornadaLaboral(datos, mockAula, {}, refHoyEcuador);
    expect(resultado.horas).toBe(8);
    expect(resultado.horasAlmuerzo).toBe(1);
  });

  it('debe permitir 0 horas de almuerzo y fracciones como 1.5 horas de almuerzo', () => {
    const sinAlmuerzo = validarJornadaLaboral(
      {
        fecha: '2026-12-10',
        horaEntrada: '07:40',
        horaSalida: '12:40',
        horasAlmuerzo: 0,
        descripcion: 'Mantenimiento de base de datos y revision de consultas'
      },
      mockAula,
      {},
      refHoyEcuador
    );
    expect(sinAlmuerzo.horas).toBe(5);
    expect(sinAlmuerzo.horasAlmuerzo).toBe(0);

    const almuerzoMedio = validarJornadaLaboral(
      {
        fecha: '2026-12-11',
        horaEntrada: '08:00',
        horaSalida: '16:30',
        horasAlmuerzo: 1.5,
        descripcion: 'Integracion de endpoints y validaciones de formularios'
      },
      mockAula,
      {},
      refHoyEcuador
    );
    expect(almuerzoMedio.horas).toBe(7);
    expect(almuerzoMedio.horasAlmuerzo).toBe(1.5);
  });

  it('debe rechazar horas de entrada o salida fuera de bloques de 10 minutos', () => {
    expect(() =>
      validarJornadaLaboral(
        {
          fecha: '2026-12-10',
          horaEntrada: '07:53',
          horaSalida: '12:00',
          horasAlmuerzo: 0,
          descripcion: 'Documentacion y pruebas de cobertura unitaria'
        },
        mockAula,
        {},
        refHoyEcuador
      )
    ).toThrow('bloques de 10 minutos');

    expect(() =>
      validarJornadaLaboral(
        {
          fecha: '2026-12-10',
          horaEntrada: '08:00',
          horaSalida: '12:48',
          horasAlmuerzo: 0,
          descripcion: 'Documentacion y pruebas de cobertura unitaria'
        },
        mockAula,
        {},
        refHoyEcuador
      )
    ).toThrow('bloques de 10 minutos');
  });

  it('debe rechazar si la hora de salida es anterior o igual a la de entrada', () => {
    expect(() =>
      validarJornadaLaboral(
        {
          fecha: '2026-12-10',
          horaEntrada: '14:00',
          horaSalida: '10:00',
          horasAlmuerzo: 0,
          descripcion: 'Correccion de pruebas y endpoints del sistema'
        },
        mockAula,
        {},
        refHoyEcuador
      )
    ).toThrow('La hora de salida debe ser posterior a la hora de entrada');
  });

  it('debe rechazar si las horas netas superan el maximo diario de 8 horas', () => {
    expect(() =>
      validarJornadaLaboral(
        {
          fecha: '2026-12-10',
          horaEntrada: '08:00',
          horaSalida: '18:00',
          horasAlmuerzo: 1,
          descripcion: 'Jornada extendida de soporte tecnico a usuarios'
        },
        mockAula,
        {},
        refHoyEcuador
      )
    ).toThrow('debe estar entre 0.5 y 8 horas diarias reglamentarias');
  });

  it('debe rechazar si las horas de almuerzo son iguales o mayores al tiempo entre entrada y salida', () => {
    expect(() =>
      validarJornadaLaboral(
        {
          fecha: '2026-12-10',
          horaEntrada: '10:00',
          horaSalida: '12:00',
          horasAlmuerzo: 2,
          descripcion: 'Actividad con tiempo de almuerzo excesivo'
        },
        mockAula,
        {},
        refHoyEcuador
      )
    ).toThrow('Las horas de almuerzo no pueden ser iguales o mayores');
  });

  it('debe rechazar fechas futuras incluso en horario nocturno de Ecuador (UTC-5)', () => {
    const nocheEcuador = new Date('2026-12-15T01:30:00.000Z'); // 20:30 del 14 dic en Ecuador
    expect(obtenerFechaHoyEcuadorISO(nocheEcuador)).toBe('2026-12-14');

    expect(() =>
      validarJornadaLaboral(
        {
          fecha: '2026-12-15',
          horaEntrada: '08:00',
          horaSalida: '12:00',
          horasAlmuerzo: 0,
          descripcion: 'Intento de registrar actividad para el dia siguiente'
        },
        mockAula,
        {},
        nocheEcuador
      )
    ).toThrow('No se pueden registrar actividades con fechas futuras');

    const hoyValido = validarJornadaLaboral(
      {
        fecha: '2026-12-14',
        horaEntrada: '08:00',
        horaSalida: '12:00',
        horasAlmuerzo: 0,
        descripcion: 'Registro valido durante la noche del mismo dia en Ecuador'
      },
      mockAula,
      {},
      nocheEcuador
    );
    expect(hoyValido.fechaStr).toBe('2026-12-14');
  });

  it('debe rechazar si la fecha es anterior al inicio o posterior al fin del aula virtual', () => {
    const aulaConRango = {
      fechaInicio: new Date('2026-09-01T00:00:00Z'),
      fechaFin: new Date('2026-10-31T00:00:00Z'),
      horasRequeridas: 240
    };

    expect(() =>
      validarJornadaLaboral(
        {
          fecha: '2026-08-31',
          horaEntrada: '08:00',
          horaSalida: '12:00',
          horasAlmuerzo: 0,
          descripcion: 'Actividad registrada antes del periodo del aula virtual'
        },
        aulaConRango,
        {},
        refHoyEcuador
      )
    ).toThrow('La fecha de la actividad no puede ser anterior al inicio del aula virtual (2026-09-01)');

    expect(() =>
      validarJornadaLaboral(
        {
          fecha: '2026-11-01',
          horaEntrada: '08:00',
          horaSalida: '12:00',
          horasAlmuerzo: 0,
          descripcion: 'Actividad registrada despues del periodo del aula virtual'
        },
        aulaConRango,
        {},
        refHoyEcuador
      )
    ).toThrow('La fecha de la actividad no puede ser posterior a la fecha fin del aula virtual (2026-10-31)');
  });
});
