import { describe, it, expect } from '@jest/globals';
import {
  escaparRegex,
  esObjectIdValido,
  validarCedulaOpcional,
  validarCelular,
  validarCorreo,
  validarLongitudTexto,
  validarNumeroEnRango,
  validarPasswordPlano,
  validarRuc,
  validarSoloLetras,
  validarTelefono
} from '../src/domain/utils/validadoresEntrada.js';

describe('Validadores centralizados de entrada', () => {
  describe('validarSoloLetras', () => {
    it('acepta nombres, tildes, ñ y puntos en titulos academicos cuando corresponde', () => {
      expect(validarSoloLetras('  María José  ', { campo: 'nombres', min: 2, max: 60 })).toBe('María José');
      expect(validarSoloLetras('Ing. Carlos Mendoza', { campo: 'responsable', min: 3, max: 80, permitirPuntos: true })).toBe(
        'Ing. Carlos Mendoza'
      );
      expect(validarSoloLetras('Quito / Ecuador', { campo: 'ciudad', min: 2, max: 60, permitirCiudad: true })).toBe(
        'Quito / Ecuador'
      );
    });

    it('rechaza numeros, simbolos invalidos o textos fuera de longitud', () => {
      expect(() => validarSoloLetras('Juan123', { campo: 'nombres', min: 2, max: 60 })).toThrow();
      expect(() => validarSoloLetras('A', { campo: 'nombres', min: 2, max: 60 })).toThrow();
      expect(() => validarSoloLetras('a'.repeat(65), { campo: 'nombres', min: 2, max: 60 })).toThrow();
      expect(() => validarSoloLetras('Quito 2026', { campo: 'ciudad', min: 2, max: 60, permitirCiudad: true })).toThrow();
    });
  });

  describe('validarTelefono, validarCelular, validarRuc y validarCedulaOpcional', () => {
    it('acepta solo digitos en formatos ecuatorianos validos', () => {
      expect(validarTelefono('022456789')).toBe('022456789');
      expect(validarCelular('0998765432')).toBe('0998765432');
      expect(validarRuc('1790000000001')).toBe('1790000000001');
      expect(validarCedulaOpcional('1723456784')).toBe('1723456784');
    });

    it('rechaza letras o longitudes invalidas en campos numericos', () => {
      expect(() => validarTelefono('02245abc9')).toThrow();
      expect(() => validarTelefono('123')).toThrow();
      expect(() => validarCelular('0898765432')).toThrow();
      expect(() => validarCelular('09987abc32')).toThrow();
      expect(() => validarRuc('179000000000a')).toThrow();
      expect(() => validarRuc('17900000')).toThrow();
      expect(() => validarCedulaOpcional('1723456789')).toThrow();
    });

    it('permite N/A solo cuando esta habilitado para convalidacion', () => {
      expect(validarRuc('N/A', { permitirNA: true })).toBe('N/A');
      expect(() => validarRuc('N/A', { permitirNA: false })).toThrow();
    });
  });

  describe('validarCorreo y validarPasswordPlano', () => {
    it('valida formato de correo y normaliza a minusculas', () => {
      expect(validarCorreo('Usuario.Test@EPN.edu.ec')).toBe('usuario.test@epn.edu.ec');
      expect(() => validarCorreo('correo-invalido')).toThrow();
      expect(() => validarCorreo('a@b')).toThrow();
    });

    it('valida contrasena plana entre 6 y 72 caracteres sin afectar bcrypt', () => {
      expect(validarPasswordPlano('ClaveSegura2026!')).toBe('ClaveSegura2026!');
      expect(() => validarPasswordPlano('12345')).toThrow();
      expect(() => validarPasswordPlano('a'.repeat(73))).toThrow();
    });
  });

  describe('validarNumeroEnRango y validarLongitudTexto', () => {
    it('rechaza negativos, NaN, booleanos y valores fuera de rango', () => {
      expect(validarNumeroEnRango(90, { campo: 'creditosAprobados', min: 0, max: 300, entero: true })).toBe(90);
      expect(() => validarNumeroEnRango(-5, { campo: 'creditosAprobados', min: 0, max: 300, entero: true })).toThrow();
      expect(() => validarNumeroEnRango('abc', { campo: 'totalHoras', min: 1, max: 1000 })).toThrow();
      expect(() => validarNumeroEnRango(10.5, { campo: 'creditosAprobados', min: 0, max: 300, entero: true })).toThrow();
      expect(() => validarNumeroEnRango(true, { campo: 'totalHoras', min: 1, max: 1000 })).toThrow();
    });

    it('valida longitud maxima de textos libres', () => {
      expect(validarLongitudTexto('  Texto valido  ', { campo: 'observaciones', min: 1, max: 50 })).toBe('Texto valido');
      expect(() => validarLongitudTexto('x'.repeat(51), { campo: 'observaciones', min: 1, max: 50 })).toThrow();
    });
  });

  describe('esObjectIdValido y escaparRegex', () => {
    it('identifica ObjectIds hexadecimales de 24 caracteres', () => {
      expect(esObjectIdValido('65f1a2b3c4d5e6f7a8b9c0d1')).toBe(true);
      expect(esObjectIdValido('123456789012')).toBe(false);
      expect(esObjectIdValido('id-invalido')).toBe(false);
    });

    it('escapa caracteres especiales de expresiones regulares', () => {
      const seguro = escaparRegex('C++ (2026)*');
      expect(() => new RegExp(seguro, 'i')).not.toThrow();
      expect(new RegExp(seguro, 'i').test('C++ (2026)*')).toBe(true);
    });
  });
});
