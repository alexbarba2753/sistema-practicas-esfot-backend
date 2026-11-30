import jwt from 'jsonwebtoken';
import { ENV } from '../../infrastructure/config/env.js';
import { usuarioService } from './usuarioService.js';
import { emailAdapter } from '../../infrastructure/adapters/emailAdapter.js';
import { errorHttp } from '../../domain/utils/errorHttp.js';
import { validarCorreo, validarPasswordPlano } from '../../domain/utils/validadoresEntrada.js';

export const authService = {
  // Inicio de sesion y generacion de token JWT
  async iniciarSesion(correo, password) {
    if (!correo || !password) {
      throw errorHttp('Debe ingresar correo y contraseña', 400);
    }

    const usuario = await usuarioService.buscarPorCorreo(correo);
    if (!usuario) {
      throw errorHttp('Credenciales inválidas', 401);
    }

    const passwordValido = await usuarioService.compararPassword(password, usuario.password);
    if (!passwordValido) {
      throw errorHttp('Credenciales inválidas', 401);
    }

    if (usuario.estado !== 'activo') {
      throw errorHttp('Tu cuenta se encuentra inactiva, consulta con administración', 403);
    }

    const token = jwt.sign(
      { id: usuario._id, correo: usuario.correo, rol: usuario.rol },
      ENV.JWT_SECRET,
      { expiresIn: ENV.JWT_EXPIRES_IN }
    );

    return {
      success: true,
      message: 'Inicio de sesión exitoso',
      token,
      usuario: {
        id: usuario._id,
        cedula: usuario.cedula,
        nombres: usuario.nombres,
        apellidos: usuario.apellidos,
        correo: usuario.correo,
        rol: usuario.rol,
        telefono: usuario.telefono,
        estado: usuario.estado
      }
    };
  },

  // Consulta los datos del usuario autenticado
  async obtenerMiPerfil(usuarioId) {
    const usuario = await usuarioService.buscarPorId(usuarioId);
    return {
      success: true,
      usuario
    };
  },

  // Envia token temporal para recuperacion de clave por correo
  async solicitarRecuperacionClave(correo) {
    if (!correo) {
      throw errorHttp('Debe ingresar su correo electrónico', 400);
    }

    const correoLimpio = validarCorreo(correo, { campo: 'correo', max: 120 });

    const usuario = await usuarioService.buscarPorCorreo(correoLimpio);
    if (!usuario) {
      return {
        success: true,
        message: 'Si el correo está registrado, se enviará un enlace de recuperación'
      };
    }

    const resetToken = jwt.sign(
      { id: usuario._id, accion: 'recuperar_clave' },
      ENV.JWT_RESET_SECRET,
      { expiresIn: ENV.JWT_RESET_EXPIRES_IN }
    );

    usuario.token = resetToken;
    usuario.tokenExpiracion = new Date(Date.now() + 3600000);
    await usuario.save();

    let envio;
    try {
      envio = await emailAdapter.enviarCorreoRecuperacion(usuario.correo, resetToken);
      if (!envio?.enviado) {
        throw errorHttp('No se pudo verificar el envío del correo de recuperación', 502);
      }
    } catch (err) {
      usuario.token = undefined;
      usuario.tokenExpiracion = undefined;
      await usuario.save();
      throw err;
    }

    return {
      success: true,
      message: 'Correo de recuperación enviado exitosamente',
      correoEnviado: true,
      messageId: envio.messageId || null,
      token: resetToken
    };
  },

  // Actualiza la contrasena usando el token recibido
  async restablecerClave(token, nuevoPassword) {
    if (!token || !nuevoPassword) {
      throw errorHttp('Token y nueva contraseña son obligatorios', 400);
    }

    validarPasswordPlano(nuevoPassword, { min: 6, max: 72 });

    let decoded;
    try {
      decoded = jwt.verify(token, ENV.JWT_RESET_SECRET);
    } catch {
      throw errorHttp('El enlace de recuperación es inválido o ha expirado', 400);
    }

    const usuario = await usuarioService.buscarPorId(decoded.id);

    if (!usuario.token || usuario.token !== token || usuario.tokenExpiracion < new Date()) {
      throw errorHttp('El enlace de recuperación es inválido, ya fue utilizado o ha expirado', 400);
    }

    usuario.password = nuevoPassword;
    usuario.token = null;
    usuario.tokenExpiracion = null;
    await usuario.save();

    return {
      success: true,
      message: 'Contraseña actualizada exitosamente. Ya puedes iniciar sesión con tu nueva clave'
    };
  }
};
