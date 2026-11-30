import { errorHttp } from './errorHttp.js';
import { validarCedula } from './validarCedula.js';

const REGEX_SOLO_LETRAS = /^[a-zA-ZáéíóúÁÉÍÓÚüÜñÑ\s'-]+$/;
const REGEX_LETRAS_CON_PUNTOS = /^[a-zA-ZáéíóúÁÉÍÓÚüÜñÑ\s'.-]+$/;
const REGEX_LETRAS_CIUDAD = /^[a-zA-ZáéíóúÁÉÍÓÚüÜñÑ\s'.,/-]+$/;
const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const REGEX_OBJECT_ID = /^[a-fA-F0-9]{24}$/;

export function escaparRegex(texto = '') {
  return String(texto).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function esObjectIdValido(valor) {
  return typeof valor === 'string' && REGEX_OBJECT_ID.test(valor.trim());
}

export function validarSoloLetras(
  valor,
  { campo, min = 2, max = 60, permitirPuntos = false, permitirCiudad = false, permitirVacio = false }
) {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (permitirVacio) return '';
    throw errorHttp(`El campo ${campo} es obligatorio`, 400);
  }

  if (typeof valor !== 'string') {
    throw errorHttp(`El campo ${campo} debe ser un texto valido`, 400);
  }

  const limpio = valor.trim().replace(/\s{2,}/g, ' ');

  if (limpio.length < min || limpio.length > max) {
    throw errorHttp(`El campo ${campo} debe tener entre ${min} y ${max} caracteres`, 400);
  }

  const regex = permitirCiudad
    ? REGEX_LETRAS_CIUDAD
    : permitirPuntos
      ? REGEX_LETRAS_CON_PUNTOS
      : REGEX_SOLO_LETRAS;

  if (!regex.test(limpio)) {
    throw errorHttp(`El campo ${campo} solo puede contener letras y espacios, sin numeros ni simbolos invalidos`, 400);
  }

  return limpio;
}

export function validarLongitudTexto(valor, { campo, min = 1, max = 200, permitirVacio = false }) {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (permitirVacio) return '';
    throw errorHttp(`El campo ${campo} es obligatorio`, 400);
  }

  if (typeof valor !== 'string') {
    throw errorHttp(`El campo ${campo} debe ser un texto valido`, 400);
  }

  const limpio = valor.trim();
  if (limpio.length < min || limpio.length > max) {
    throw errorHttp(`El campo ${campo} debe tener entre ${min} y ${max} caracteres`, 400);
  }

  return limpio;
}

export function validarTelefono(valor, { campo = 'telefono', permitirVacio = false, permitirNA = false } = {}) {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (permitirVacio) return '';
    throw errorHttp(`El campo ${campo} es obligatorio`, 400);
  }

  const limpio = String(valor).trim();
  if (permitirNA && /^n\/?a$/i.test(limpio)) {
    return 'N/A';
  }

  if (!/^\d{7,10}$/.test(limpio)) {
    throw errorHttp(`El campo ${campo} debe contener solo numeros (entre 7 y 10 digitos)`, 400);
  }

  return limpio;
}

export function validarCelular(valor, { campo = 'celular', permitirVacio = false, permitirNA = false } = {}) {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (permitirVacio) return '';
    throw errorHttp(`El campo ${campo} es obligatorio`, 400);
  }

  const limpio = String(valor).trim();
  if (permitirNA && /^n\/?a$/i.test(limpio)) {
    return 'N/A';
  }

  if (!/^09\d{8}$/.test(limpio)) {
    throw errorHttp(`El campo ${campo} debe contener 10 digitos numericos iniciando con 09`, 400);
  }

  return limpio;
}

export function validarRuc(valor, { campo = 'ruc', permitirVacio = false, permitirNA = false } = {}) {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (permitirVacio) return '';
    throw errorHttp(`El campo ${campo} es obligatorio`, 400);
  }

  const limpio = String(valor).trim();
  if (permitirNA && /^n\/?a$/i.test(limpio)) {
    return 'N/A';
  }

  if (!/^\d{13}$/.test(limpio)) {
    throw errorHttp(`El campo ${campo} debe contener exactamente 13 digitos numericos`, 400);
  }

  return limpio;
}

export function validarCedulaOpcional(valor, { campo = 'cedulaResponsable', permitirVacio = true } = {}) {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (permitirVacio) return '';
    throw errorHttp(`El campo ${campo} es obligatorio`, 400);
  }

  const limpio = String(valor).trim();
  if (!validarCedula(limpio)) {
    throw errorHttp(`El campo ${campo} debe ser una cedula ecuatoriana valida de 10 digitos`, 400);
  }

  return limpio;
}

export function validarCorreo(valor, { campo = 'correo', max = 120, permitirVacio = false, permitirNA = false } = {}) {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    if (permitirVacio) return '';
    throw errorHttp(`El campo ${campo} es obligatorio`, 400);
  }

  if (typeof valor !== 'string') {
    throw errorHttp(`El campo ${campo} debe ser un texto valido`, 400);
  }

  const limpio = valor.trim();
  if (permitirNA && /^n\/?a$/i.test(limpio)) {
    return 'N/A';
  }

  if (limpio.length > max || !REGEX_CORREO.test(limpio)) {
    throw errorHttp(`El campo ${campo} no tiene un formato de correo electronico valido`, 400);
  }

  return limpio.toLowerCase();
}

export function validarPasswordPlano(password, { min = 6, max = 72 } = {}) {
  if (typeof password !== 'string' || password.length === 0) {
    throw errorHttp('La contraseña es obligatoria', 400);
  }

  // Bcrypt trunca internamente contraseñas mayores a 72 bytes; se valida antes de hashear
  if (password.length < min || password.length > max) {
    throw errorHttp(`La contraseña debe tener entre ${min} y ${max} caracteres`, 400);
  }

  return password;
}

export function validarNumeroEnRango(valor, { campo, min = 0, max = 1000, entero = false }) {
  if (valor === undefined || valor === null || typeof valor === 'boolean' || String(valor).trim() === '') {
    throw errorHttp(`El campo ${campo} debe ser un valor numerico valido`, 400);
  }

  const num = Number(valor);
  if (!Number.isFinite(num)) {
    throw errorHttp(`El campo ${campo} debe ser un valor numerico valido`, 400);
  }

  if (entero && !Number.isInteger(num)) {
    throw errorHttp(`El campo ${campo} debe ser un numero entero`, 400);
  }

  if (num < min || num > max) {
    throw errorHttp(`El campo ${campo} debe estar entre ${min} y ${max}`, 400);
  }

  return num;
}
