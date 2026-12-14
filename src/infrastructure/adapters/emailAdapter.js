import sgMail from '@sendgrid/mail';
import { ENV } from '../config/env.js';
import { errorHttp } from '../../domain/utils/errorHttp.js';
import { MODALIDADES } from '../../domain/constants/practicasConstants.js';

function etiquetaModalidadLegible(modalidad) {
  return modalidad === MODALIDADES.COMUNITARIO ? 'Servicio Comunitario' : 'Prácticas Laborales';
}

async function enviarCorreoSendGrid({ destinatario, cc = null, asunto, textoPlano, html, attachments = [] }) {
  const apiKey = ENV.SENDGRID_API_KEY?.trim();
  const remitente = ENV.EMAIL_FROM?.trim();

  if (!apiKey || !apiKey.startsWith('SG.')) {
    throw errorHttp('El servicio de correo (SendGrid) no está configurado. Verifica SENDGRID_API_KEY.', 503);
  }

  if (!remitente) {
    throw errorHttp('El remitente de correo no está configurado. Verifica EMAIL_FROM.', 503);
  }

  if (!destinatario || !String(destinatario).trim()) {
    throw errorHttp('El usuario no tiene un correo destinatario válido.', 400);
  }

  sgMail.setApiKey(apiKey);

  const toClean = String(destinatario).trim();
  const ccClean = cc && String(cc).trim() && String(cc).trim().toLowerCase() !== toClean.toLowerCase()
    ? String(cc).trim()
    : null;

  const payload = {
    to: toClean,
    from: remitente,
    subject: asunto,
    text: textoPlano,
    html
  };
  if (ccClean) {
    payload.cc = ccClean;
  }
  if (Array.isArray(attachments) && attachments.length > 0) {
    payload.attachments = attachments;
  }

  try {
    const [response] = await sgMail.send(payload);

    if (!response || response.statusCode < 200 || response.statusCode >= 300) {
      throw errorHttp(
        `SendGrid rechazó el envío del correo (status ${response?.statusCode || 'desconocido'})`,
        502
      );
    }

    const messageId = response.headers?.['x-message-id'] || null;
    console.log(`[Email] Correo enviado a ${toClean}${ccClean ? ` (CC: ${ccClean})` : ''} (status ${response.statusCode}, id: ${messageId})`);
    return {
      enviado: true,
      statusCode: response.statusCode,
      messageId
    };
  } catch (err) {
    if (err.statusCode) throw err;
    const detalle =
      err.response?.body?.errors?.map((e) => e.message).join('; ') || err.message;
    console.error('[Email Error] No se pudo enviar el correo:', detalle);
    throw errorHttp(`No se pudo enviar el correo: ${detalle}`, 502);
  }
}

export const emailAdapter = {
  async enviarCorreoRecuperacion(destinatario, token) {
    const enlace = `${ENV.CLIENT_URL}/reset-password?token=${token}`;
    const asunto = 'Recuperación de contraseña - Sistema de Prácticas ESFOT';
    const textoPlano = [
      'Sistema de Prácticas y Convalidaciones - ESFOT (EPN)',
      '',
      'Has solicitado restablecer tu contraseña.',
      `Abre el siguiente enlace para crear una nueva contraseña (válido por 1 hora): ${enlace}`,
      '',
      'Si no solicitaste este cambio, puedes ignorar este correo.'
    ].join('\n');

    const contenido = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      </head>
      <body style="margin: 0; padding: 0; background-color: #f4f6f9; font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #1f2937;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f4f6f9; padding: 32px 16px;">
          <tr>
            <td align="center">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 600px; background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
                <tr>
                  <td style="background-color: #003366; padding: 24px 32px; text-align: center; border-bottom: 4px solid #b91c1c;">
                    <p style="margin: 0; font-size: 12px; letter-spacing: 1.5px; text-transform: uppercase; color: #cbd5e1; font-weight: 600;">
                      Escuela Politécnica Nacional
                    </p>
                    <h1 style="margin: 6px 0 0 0; font-size: 20px; line-height: 1.3; color: #ffffff; font-weight: 700;">
                      ESFOT - Sistema de Prácticas y Convalidaciones
                    </h1>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 32px;">
                    <h2 style="margin: 0 0 16px 0; font-size: 20px; color: #003366; font-weight: 700;">
                      Recuperación de contraseña
                    </h2>
                    <p style="margin: 0 0 14px 0; font-size: 15px; line-height: 1.6; color: #374151;">
                      Recibimos una solicitud para restablecer la contraseña de tu cuenta en la plataforma de Prácticas Preprofesionales y Convalidaciones.
                    </p>
                    <p style="margin: 0 0 24px 0; font-size: 15px; line-height: 1.6; color: #374151;">
                      Haz clic en el siguiente botón para definir una nueva contraseña:
                    </p>
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: 0 auto 24px auto;">
                      <tr>
                        <td align="center" style="background-color: #003366; border-radius: 6px;">
                          <a href="${enlace}" target="_blank" style="display: inline-block; padding: 13px 28px; font-size: 15px; font-weight: 600; color: #ffffff; text-decoration: none; border-radius: 6px;">
                            Restablecer Contraseña
                          </a>
                        </td>
                      </tr>
                    </table>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #fef3c7; border-left: 4px solid #d97706; border-radius: 4px; margin-bottom: 22px;">
                      <tr>
                        <td style="padding: 12px 16px; font-size: 13px; line-height: 1.5; color: #92400e;">
                          <strong>Importante:</strong> Este enlace es de un solo uso y expirará automáticamente en <strong>1 hora</strong>.
                        </td>
                      </tr>
                    </table>
                    <p style="margin: 0; font-size: 13px; line-height: 1.5; color: #6b7280;">
                      Si no solicitaste restablecer tu contraseña, puedes ignorar este mensaje de forma segura.
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="background-color: #f9fafb; padding: 18px 32px; text-align: center; border-top: 1px solid #e5e7eb;">
                    <p style="margin: 0; font-size: 12px; color: #6b7280;">
                      Escuela de Formación de Tecnólogos (ESFOT) - EPN
                    </p>
                    <p style="margin: 4px 0 0 0; font-size: 11px; color: #9ca3af;">
                      Mensaje automático del sistema. Por favor, no respondas a este correo.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `;

    return await enviarCorreoSendGrid({ destinatario, asunto, textoPlano, html: contenido });
  },

  async enviarCorreoAprobacionFinal({
    destinatario,
    nombreDestinatario = 'Estimado/a',
    nombreEstudiante,
    nombreDocente,
    tipoFormulario,
    modalidad,
    periodo,
    horasAprobadas,
    carrera,
    nombreAula,
    observaciones,
    fechaResolucion = new Date()
  }) {
    const etiquetaModalidad = etiquetaModalidadLegible(modalidad);
    const fechaTexto = new Date(fechaResolucion).toLocaleDateString('es-EC', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    const asunto = `Aprobación de ${tipoFormulario} - Comisión de Prácticas ESFOT`;

    const textoPlano = [
      'Escuela Politécnica Nacional - ESFOT',
      'Sistema de Prácticas y Convalidaciones',
      '',
      `Estimado/a ${nombreDestinatario},`,
      `Le informamos que el formulario ${tipoFormulario} (${etiquetaModalidad}) del estudiante ${nombreEstudiante} con ${horasAprobadas} horas ha sido APROBADO por la Comisión de Prácticas Preprofesionales.`,
      periodo ? `Periodo: ${periodo}` : '',
      `Modalidad: ${etiquetaModalidad}`,
      `Docente Tutor: ${nombreDocente}`,
      `Carrera: ${carrera || 'ESFOT'}`,
      `Fecha de resolución: ${fechaTexto}`,
      observaciones ? `Observaciones: ${observaciones}` : ''
    ]
      .filter(Boolean)
      .join('\n');

    const filaPeriodo = periodo
      ? `
        <tr>
          <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; border-top: 1px solid #e5e7eb;"><strong>Periodo:</strong></td>
          <td style="padding: 10px 14px; font-size: 13px; color: #1f2937; border-top: 1px solid #e5e7eb;">${periodo}</td>
        </tr>
      `
      : '';

    const filaObservaciones = observaciones
      ? `
        <tr>
          <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; border-top: 1px solid #e5e7eb; width: 38%;"><strong>Observaciones:</strong></td>
          <td style="padding: 10px 14px; font-size: 13px; color: #1f2937; border-top: 1px solid #e5e7eb;">${observaciones}</td>
        </tr>
      `
      : '';

    const contenido = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      </head>
      <body style="margin: 0; padding: 0; background-color: #f4f6f9; font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #1f2937;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f4f6f9; padding: 32px 16px;">
          <tr>
            <td align="center">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 600px; background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
                <tr>
                  <td style="background-color: #003366; padding: 24px 32px; text-align: center; border-bottom: 4px solid #b91c1c;">
                    <p style="margin: 0; font-size: 12px; letter-spacing: 1.5px; text-transform: uppercase; color: #cbd5e1; font-weight: 600;">
                      Escuela Politécnica Nacional
                    </p>
                    <h1 style="margin: 6px 0 0 0; font-size: 20px; line-height: 1.3; color: #ffffff; font-weight: 700;">
                      ESFOT - Sistema de Prácticas y Convalidaciones
                    </h1>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 32px;">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-bottom: 18px;">
                      <tr>
                        <td style="background-color: #dcfce7; border: 1px solid #86efac; color: #166534; font-size: 12px; font-weight: 700; letter-spacing: 0.6px; padding: 6px 14px; border-radius: 999px; text-transform: uppercase;">
                          Dictamen Final: Aprobado
                        </td>
                      </tr>
                    </table>
                    <h2 style="margin: 0 0 14px 0; font-size: 20px; color: #003366; font-weight: 700;">
                      Resolución de la Comisión de Prácticas
                    </h2>
                    <p style="margin: 0 0 14px 0; font-size: 15px; line-height: 1.6; color: #374151;">
                      Estimado/a <strong>${nombreDestinatario}</strong>,
                    </p>
                    <p style="margin: 0 0 22px 0; font-size: 15px; line-height: 1.6; color: #374151;">
                      Le informamos que el formulario <strong>${tipoFormulario}</strong> correspondiente al estudiante <strong>${nombreEstudiante}</strong>, con un total de <strong>${horasAprobadas} horas</strong>, ha sido revisado y <strong>aprobado definitivamente</strong> por la Comisión de Prácticas Preprofesionales de la ESFOT.
                    </p>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; margin-bottom: 22px;">
                      <tr>
                        <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; width: 38%;"><strong>Proceso / Formulario:</strong></td>
                        <td style="padding: 10px 14px; font-size: 13px; color: #1f2937; font-weight: 600;">${tipoFormulario}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; border-top: 1px solid #e5e7eb;"><strong>Modalidad:</strong></td>
                        <td style="padding: 10px 14px; font-size: 13px; color: #1f2937; border-top: 1px solid #e5e7eb;">${etiquetaModalidad}</td>
                      </tr>
                      ${filaPeriodo}
                      <tr>
                        <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; border-top: 1px solid #e5e7eb;"><strong>Carrera:</strong></td>
                        <td style="padding: 10px 14px; font-size: 13px; color: #1f2937; border-top: 1px solid #e5e7eb;">${carrera || 'ESFOT'}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; border-top: 1px solid #e5e7eb;"><strong>Estudiante:</strong></td>
                        <td style="padding: 10px 14px; font-size: 13px; color: #1f2937; border-top: 1px solid #e5e7eb;">${nombreEstudiante}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; border-top: 1px solid #e5e7eb;"><strong>Docente Tutor:</strong></td>
                        <td style="padding: 10px 14px; font-size: 13px; color: #1f2937; border-top: 1px solid #e5e7eb;">${nombreDocente}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; border-top: 1px solid #e5e7eb;"><strong>Horas Aprobadas:</strong></td>
                        <td style="padding: 10px 14px; font-size: 13px; color: #166534; font-weight: 700; border-top: 1px solid #e5e7eb;">${horasAprobadas} horas</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; border-top: 1px solid #e5e7eb;"><strong>Fecha de Resolución:</strong></td>
                        <td style="padding: 10px 14px; font-size: 13px; color: #1f2937; border-top: 1px solid #e5e7eb;">${fechaTexto}</td>
                      </tr>
                      ${filaObservaciones}
                    </table>
                    <p style="margin: 0; font-size: 13px; line-height: 1.5; color: #6b7280;">
                      El aula virtual ha sido cerrada formalmente, el formulario quedó aprobado y ya está listo para su descarga y firma por parte del estudiante y del docente tutor.
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="background-color: #f9fafb; padding: 18px 32px; text-align: center; border-top: 1px solid #e5e7eb;">
                    <p style="margin: 0; font-size: 12px; color: #6b7280;">
                      Escuela de Formación de Tecnólogos (ESFOT) - EPN
                    </p>
                    <p style="margin: 4px 0 0 0; font-size: 11px; color: #9ca3af;">
                      Mensaje automático del sistema. Por favor, no respondas a este correo.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `;

    return await enviarCorreoSendGrid({ destinatario, asunto, textoPlano, html: contenido });
  },

  async enviarCorreoCreacionAula({
    destinatario,
    nombreDestinatario = 'Estimado/a',
    nombreEstudiante,
    nombreDocente,
    tipoFormulario,
    modalidad,
    carrera,
    nombreAula,
    periodo,
    camposPendientes = []
  }) {
    const etiquetaModalidad = etiquetaModalidadLegible(modalidad);
    const asunto = `Asignación de ${tipoFormulario} - Sistema de Prácticas ESFOT`;
    const pendientes = Array.isArray(camposPendientes) ? camposPendientes.filter(Boolean) : [];
    const tienePendientes = pendientes.length > 0;

    const textoPlano = [
      'Escuela Politécnica Nacional - ESFOT',
      'Sistema de Prácticas y Convalidaciones',
      '',
      `Estimado/a ${nombreDestinatario},`,
      `Le informamos que al estudiante ${nombreEstudiante} se le ha asignado el docente tutor ${nombreDocente} para el proceso de ${tipoFormulario} (${etiquetaModalidad}).`,
      `Carrera: ${carrera || 'Desarrollo de Software'}`,
      periodo ? `Periodo: ${periodo}` : '',
      tienePendientes ? '' : '',
      tienePendientes
        ? 'AVISO IMPORTANTE: El formulario cargado contiene campos vacíos o fechas con formato pendiente que fueron marcados con placeholders. El estudiante debe ingresar a la plataforma para completarlos y corregirlos antes de entregar el expediente al docente tutor.'
        : '',
      '',
      'Ya pueden ingresar al sistema para continuar con las actividades correspondientes.'
    ]
      .filter(Boolean)
      .join('\n');

    const bloqueAvisoPendientes = tienePendientes
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #fef2f2; border-left: 4px solid #dc2626; border-radius: 4px; margin-bottom: 22px;">
          <tr>
            <td style="padding: 12px 16px; font-size: 13px; line-height: 1.5; color: #991b1b;">
              <strong>Aviso de campos pendientes:</strong> Se detectaron campos vacíos o fechas con formato pendiente en el formulario cargado. El estudiante debe completar y corregir estos campos en la plataforma (y ejecutar la validación) antes de entregar el expediente al docente tutor.
            </td>
          </tr>
        </table>`
      : '';

    const contenido = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      </head>
      <body style="margin: 0; padding: 0; background-color: #f4f6f9; font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #1f2937;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f4f6f9; padding: 32px 16px;">
          <tr>
            <td align="center">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 600px; background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
                <tr>
                  <td style="background-color: #003366; padding: 24px 32px; text-align: center; border-bottom: 4px solid #b91c1c;">
                    <p style="margin: 0; font-size: 12px; letter-spacing: 1.5px; text-transform: uppercase; color: #cbd5e1; font-weight: 600;">
                      Escuela Politécnica Nacional
                    </p>
                    <h1 style="margin: 6px 0 0 0; font-size: 20px; line-height: 1.3; color: #ffffff; font-weight: 700;">
                      ESFOT - Sistema de Prácticas y Convalidaciones
                    </h1>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 32px;">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-bottom: 18px;">
                      <tr>
                        <td style="background-color: #dbeafe; border: 1px solid #93c5fd; color: #1e40af; font-size: 12px; font-weight: 700; letter-spacing: 0.6px; padding: 6px 14px; border-radius: 999px; text-transform: uppercase;">
                          Proceso Habilitado
                        </td>
                      </tr>
                    </table>
                    <h2 style="margin: 0 0 14px 0; font-size: 20px; color: #003366; font-weight: 700;">
                      Asignación de seguimiento académico
                    </h2>
                    <p style="margin: 0 0 14px 0; font-size: 15px; line-height: 1.6; color: #374151;">
                      Estimado/a <strong>${nombreDestinatario}</strong>,
                    </p>
                    <p style="margin: 0 0 22px 0; font-size: 15px; line-height: 1.6; color: #374151;">
                      Le informamos que al estudiante <strong>${nombreEstudiante}</strong> se le ha asignado al docente tutor <strong>${nombreDocente}</strong> para el trámite de <strong>${tipoFormulario}</strong> (${etiquetaModalidad}). El registro ya se encuentra habilitado en el sistema para continuar con las actividades correspondientes.
                    </p>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; margin-bottom: 22px;">
                      <tr>
                        <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; width: 38%;"><strong>Proceso / Formulario:</strong></td>
                        <td style="padding: 10px 14px; font-size: 13px; color: #1f2937; font-weight: 600;">${tipoFormulario}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; border-top: 1px solid #e5e7eb;"><strong>Modalidad:</strong></td>
                        <td style="padding: 10px 14px; font-size: 13px; color: #1f2937; border-top: 1px solid #e5e7eb;">${etiquetaModalidad}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; border-top: 1px solid #e5e7eb;"><strong>Estudiante:</strong></td>
                        <td style="padding: 10px 14px; font-size: 13px; color: #1f2937; border-top: 1px solid #e5e7eb;">${nombreEstudiante}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; border-top: 1px solid #e5e7eb;"><strong>Docente Tutor:</strong></td>
                        <td style="padding: 10px 14px; font-size: 13px; color: #1f2937; border-top: 1px solid #e5e7eb;">${nombreDocente}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; border-top: 1px solid #e5e7eb;"><strong>Carrera:</strong></td>
                        <td style="padding: 10px 14px; font-size: 13px; color: #1f2937; border-top: 1px solid #e5e7eb;">${carrera || 'Desarrollo de Software'}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 14px; font-size: 13px; color: #6b7280; border-top: 1px solid #e5e7eb;"><strong>Periodo:</strong></td>
                        <td style="padding: 10px 14px; font-size: 13px; color: #1f2937; border-top: 1px solid #e5e7eb;">${periodo || 'Vigente'}</td>
                      </tr>
                    </table>
                    ${bloqueAvisoPendientes}
                    <p style="margin: 0; font-size: 13px; line-height: 1.5; color: #6b7280;">
                      Ya pueden ingresar a la plataforma para realizar las revisiones, validaciones y registros correspondientes.
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="background-color: #f9fafb; padding: 18px 32px; text-align: center; border-top: 1px solid #e5e7eb;">
                    <p style="margin: 0; font-size: 12px; color: #6b7280;">
                      Escuela de Formación de Tecnólogos (ESFOT) - EPN
                    </p>
                    <p style="margin: 4px 0 0 0; font-size: 11px; color: #9ca3af;">
                      Mensaje automático del sistema. Por favor, no respondas a este correo.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `;

    return await enviarCorreoSendGrid({ destinatario, asunto, textoPlano, html: contenido });
  },

  async enviarCorreoDevolucion({
    destinatario,
    cc = null,
    nombreDestinatario = 'Estimado/a',
    nombreEstudiante,
    nombreDocente,
    rolRevisor = 'Docente Tutor',
    tipoFormulario,
    modalidad,
    carrera,
    periodo,
    observaciones = '',
    seccionesObservadas = [],
    erroresPorSeccion = []
  }) {
    const etiquetaModalidad = etiquetaModalidadLegible(modalidad);
    const asunto = `Observaciones y correcciones requeridas (${tipoFormulario}) - Sistema de Prácticas ESFOT`;
    const secciones = Array.isArray(seccionesObservadas) ? seccionesObservadas.filter(Boolean) : [];
    const gruposErrores = Array.isArray(erroresPorSeccion) ? erroresPorSeccion : [];

    const lineasErroresTexto = [];
    for (const grupo of gruposErrores) {
      lineasErroresTexto.push(`- ${grupo.seccion}:`);
      for (const item of grupo.campos || []) {
        const celdaTxt = item.celda ? ` (${item.celda})` : '';
        lineasErroresTexto.push(`    * ${item.etiqueta}${celdaTxt}: ${item.mensaje}`);
      }
    }

    const textoPlano = [
      'Escuela Politécnica Nacional - ESFOT',
      'Sistema de Prácticas y Convalidaciones',
      '',
      `Estimado/a ${nombreDestinatario},`,
      `El expediente de ${tipoFormulario} (${etiquetaModalidad}) del estudiante ${nombreEstudiante} (Tutor: ${nombreDocente}) ha sido devuelto por ${rolRevisor} para realizar correcciones.`,
      carrera ? `Carrera: ${carrera}` : '',
      periodo ? `Periodo: ${periodo}` : '',
      observaciones ? `\nObservaciones de ${rolRevisor}:\n${observaciones}` : '',
      secciones.length > 0 ? `\nSecciones observadas: ${secciones.join(', ')}` : '',
      lineasErroresTexto.length > 0
        ? `\nCampos con errores detectados en el formulario:\n${lineasErroresTexto.join('\n')}`
        : '',
      '',
      'El formulario ha sido habilitado nuevamente para que el estudiante corrija los campos indicados, ejecute la validación y vuelva a entregar el expediente.'
    ]
      .filter(Boolean)
      .join('\n');

    const bloqueSecciones = secciones.length > 0
      ? `<p style="margin: 0 0 14px 0; font-size: 13px; color: #374151;"><strong>Secciones observadas:</strong> ${secciones.join(', ')}</p>`
      : '';

    const bloqueErroresHtml = gruposErrores.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; margin-bottom: 20px;">
          <tr>
            <td style="padding: 14px 16px;">
              <p style="margin: 0 0 10px 0; font-size: 13px; font-weight: 700; color: #991b1b;">Campos con errores detectados en el formulario:</p>
              ${gruposErrores
                .map(
                  (g) => `
                  <p style="margin: 8px 0 4px 0; font-size: 12px; font-weight: 700; color: #7f1d1d;">${g.seccion}</p>
                  <ul style="margin: 0 0 6px 0; padding-left: 18px; font-size: 12px; line-height: 1.5; color: #7f1d1d;">
                    ${(g.campos || [])
                      .map(
                        (c) =>
                          `<li><strong>${c.etiqueta}${c.celda ? ` (${c.celda})` : ''}:</strong> ${c.mensaje}</li>`
                      )
                      .join('')}
                  </ul>`
                )
                .join('')}
            </td>
          </tr>
        </table>`
      : '';

    const contenido = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      </head>
      <body style="margin: 0; padding: 0; background-color: #f4f6f9; font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #1f2937;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f4f6f9; padding: 32px 16px;">
          <tr>
            <td align="center">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 620px; background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
                <tr>
                  <td style="background-color: #003366; padding: 24px 32px; text-align: center; border-bottom: 4px solid #b91c1c;">
                    <p style="margin: 0; font-size: 12px; letter-spacing: 1.5px; text-transform: uppercase; color: #cbd5e1; font-weight: 600;">
                      Escuela Politécnica Nacional
                    </p>
                    <h1 style="margin: 6px 0 0 0; font-size: 20px; line-height: 1.3; color: #ffffff; font-weight: 700;">
                      ESFOT - Sistema de Prácticas y Convalidaciones
                    </h1>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 32px;">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-bottom: 18px;">
                      <tr>
                        <td style="background-color: #fee2e2; border: 1px solid #fca5a5; color: #991b1b; font-size: 12px; font-weight: 700; letter-spacing: 0.6px; padding: 6px 14px; border-radius: 999px; text-transform: uppercase;">
                          Devuelto con Observaciones
                        </td>
                      </tr>
                    </table>
                    <h2 style="margin: 0 0 14px 0; font-size: 20px; color: #003366; font-weight: 700;">
                      Correcciones requeridas en el formulario
                    </h2>
                    <p style="margin: 0 0 14px 0; font-size: 15px; line-height: 1.6; color: #374151;">
                      Estimado/a <strong>${nombreDestinatario}</strong>,
                    </p>
                    <p style="margin: 0 0 18px 0; font-size: 14px; line-height: 1.6; color: #374151;">
                      El expediente de <strong>${tipoFormulario}</strong> (${etiquetaModalidad}) correspondiente al estudiante <strong>${nombreEstudiante}</strong> (Docente Tutor: <strong>${nombreDocente}</strong>) ha sido devuelto por <strong>${rolRevisor}</strong> para correcciones.
                    </p>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #fffbeb; border-left: 4px solid #d97706; border-radius: 4px; margin-bottom: 18px;">
                      <tr>
                        <td style="padding: 12px 16px; font-size: 13px; line-height: 1.5; color: #92400e;">
                          <strong>Observaciones de ${rolRevisor}:</strong><br />
                          ${observaciones || 'Revisar las inconsistencias detectadas en el formulario.'}
                        </td>
                      </tr>
                    </table>
                    ${bloqueSecciones}
                    ${bloqueErroresHtml}
                    <p style="margin: 0; font-size: 13px; line-height: 1.5; color: #6b7280;">
                      El formulario se encuentra habilitado nuevamente en la plataforma para corregir los errores señalados, ejecutar la validación y remitir otra vez el expediente.
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="background-color: #f9fafb; padding: 18px 32px; text-align: center; border-top: 1px solid #e5e7eb;">
                    <p style="margin: 0; font-size: 12px; color: #6b7280;">
                      Escuela de Formación de Tecnólogos (ESFOT) - EPN
                    </p>
                    <p style="margin: 4px 0 0 0; font-size: 11px; color: #9ca3af;">
                      Mensaje automático del sistema. Por favor, no respondas a este correo.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `;

    return await enviarCorreoSendGrid({ destinatario, cc, asunto, textoPlano, html: contenido });
  },

  async enviarCorreoFormularioPdfAprobado({
    destinatario,
    cc = null,
    esConvalidacion = false,
    modalidad,
    pdfBuffer,
    pdfFilename
  }) {
    const descripcionFormulario = esConvalidacion
      ? modalidad === MODALIDADES.COMUNITARIO
        ? 'convalidación de prácticas de servicio comunitario'
        : 'convalidación de prácticas preprofesionales'
      : 'prácticas laborales';

    const asunto = esConvalidacion
      ? 'Formularios de convalidación aprobados'
      : 'Formularios de práctica aprobados';

    const instruccionFirmas = esConvalidacion
      ? 'Se solicita imprimir el documento a una sola cara del papel y entregarlo debidamente firmado por el estudiante y por el tutor de prácticas.'
      : 'Se solicita imprimir el documento a una sola cara del papel y entregarlo debidamente firmado por el tutor de prácticas y por la entidad receptora, incluyendo de manera obligatoria el sello institucional de la entidad receptora.';

    const textoPlano = [
      'Estimados tutor y estudiante,',
      '',
      `Por medio del presente, se adjunta el formulario de ${descripcionFormulario} aprobado por la comisión.`,
      '',
      instruccionFirmas,
      '',
      'La entrega deberá efectuarse en el Centro de Cómputo de la ESFOT a la Ing. Geovanna Suquillo.',
      'En el caso de que el formulario no sea entregado a tiempo se deberá iniciar un nuevo proceso de aprobación y registro.',
      '',
      'Saludos cordiales,',
      'Comisión PPP - ESFOT'
    ].join('\n');

    const contenido = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      </head>
      <body style="margin: 0; padding: 0; background-color: #f4f6f9; font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #1f2937;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f4f6f9; padding: 32px 16px;">
          <tr>
            <td align="center">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 600px; background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
                <tr>
                  <td style="background-color: #003366; padding: 24px 32px; text-align: center; border-bottom: 4px solid #b91c1c;">
                    <p style="margin: 0; font-size: 12px; letter-spacing: 1.5px; text-transform: uppercase; color: #cbd5e1; font-weight: 600;">
                      Escuela Politécnica Nacional
                    </p>
                    <h1 style="margin: 6px 0 0 0; font-size: 20px; line-height: 1.3; color: #ffffff; font-weight: 700;">
                      Comisión de Prácticas Preprofesionales y Vinculación Social - ESFOT
                    </h1>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 32px;">
                    <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #1f2937;">
                      Estimados tutor y estudiante,
                    </p>
                    <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #374151;">
                      Por medio del presente, se adjunta el formulario de <strong>${descripcionFormulario}</strong> aprobado por la comisión.
                    </p>
                    <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #374151;">
                      ${instruccionFirmas}
                    </p>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #eff6ff; border-left: 4px solid #1d4ed8; border-radius: 4px; margin-bottom: 18px;">
                      <tr>
                        <td style="padding: 12px 16px; font-size: 14px; line-height: 1.5; color: #1e3a8a;">
                          La entrega deberá efectuarse en el <strong>Centro de Cómputo de la ESFOT</strong> a la <strong>Ing. Geovanna Suquillo</strong>.
                        </td>
                      </tr>
                    </table>
                    <p style="margin: 0 0 22px 0; font-size: 14px; line-height: 1.6; color: #991b1b;">
                      En el caso de que el formulario no sea entregado a tiempo se deberá iniciar un nuevo proceso de aprobación y registro.
                    </p>
                    <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #374151;">
                      Saludos cordiales,<br />
                      <strong>Comisión PPP - ESFOT</strong>
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="background-color: #f9fafb; padding: 18px 32px; text-align: center; border-top: 1px solid #e5e7eb;">
                    <p style="margin: 0; font-size: 12px; color: #6b7280;">
                      Escuela de Formación de Tecnólogos (ESFOT) - EPN
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `;

    const attachments = [
      {
        content: Buffer.from(pdfBuffer).toString('base64'),
        filename: pdfFilename,
        type: 'application/pdf',
        disposition: 'attachment'
      }
    ];

    return await enviarCorreoSendGrid({ destinatario, cc, asunto, textoPlano, html: contenido, attachments });
  }
};
