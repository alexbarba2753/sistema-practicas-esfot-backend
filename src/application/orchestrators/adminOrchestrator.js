import { usuarioService } from '../services/usuarioService.js';
import { aulaService } from '../services/aulaService.js';
import { fuenteService } from '../services/fuenteService.js';
import { expedienteService } from '../services/expedienteService.js';
import { ROLES } from '../../domain/constants/practicasConstants.js';

// orquestador para coordinar las operaciones del administrador
export const adminOrchestrator = {
  // registra un nuevo estudiante o docente en el sistema validando la cedula ecuatoriana
  async crearUsuario(datos) {
    return await usuarioService.crear(datos);
  },

  // saca la lista de usuarios registrados con opciones de filtrado por rol o estado
  async listarUsuarios(filtros) {
    return await usuarioService.listarUsuarios(filtros);
  },

  // busca un usuario especifico usando su id para ver sus datos completos
  async obtenerUsuario(id) {
    return await usuarioService.obtenerUsuarioPorId(id);
  },

  // actualiza los datos personales o de contacto del usuario seleccionado
  async actualizarUsuario(id, datos) {
    return await usuarioService.actualizar(id, datos);
  },

  // activa o desactiva la cuenta de un usuario para permitir o bloquear su acceso
  async cambiarEstadoUsuario(id, estado) {
    return await usuarioService.cambiarEstadoUsuario(id, estado);
  },

  // crea una nueva aula virtual laboral para asignar al estudiante con su tutor, procesando obligatoriamente los PDFs iniciales
  async crearAulaLaboral(datos, archivos = null) {
    return await aulaService.crearAula({ ...datos, modalidad: 'laboral' }, archivos);
  },

  // crea un aula temporal de convalidacion validando el excel FCP-001A y certificado PDF
  async crearAulaConvalidacion(datos, archivos = null) {
    return await aulaService.crearAulaConvalidacion(datos, archivos);
  },

  // lista las aulas virtuales registradas segun el periodo o la modalidad laboral o comunitaria
  async listarAulas(filtros) {
    return await aulaService.listarAulas(filtros);
  },

  // obtiene todos los datos de un aula especifica por su id
  async obtenerAula(id) {
    return await aulaService.obtenerAulaPorId(id);
  },

  // permite modificar fechas o informacion basica del aula virtual
  async actualizarAula(id, datos) {
    return await aulaService.actualizarAula(id, datos);
  },

  // cambia el estado del aula para abrirla o cerrarla segun avance el periodo
  async cambiarEstadoAula(id, estado) {
    return await aulaService.cambiarEstadoAula(id, estado);
  },

  // lista los expedientes entregados por tutores para dictamen y resolucion de la comision
  async listarExpedientesPendientesComision() {
    return await expedienteService.listarExpedientesPendientesComision();
  },

  // emite el dictamen final de la comision aprobando la practica o devolviendo al tutor con observaciones
  async dictamenFinalComision(aulaId, adminId, datos) {
    return await expedienteService.dictamenFinalComision(aulaId, adminId, datos);
  },

  // convierte el formulario Excel a PDF y lo envia por correo a estudiante (Para) y docente (CC) previo al veredicto final
  async enviarFormularioPdfAprobado(aulaId, adminId) {
    return await expedienteService.enviarFormularioPdfAprobado(aulaId, adminId);
  },

  // permite al administrador actualizar libremente cualquier campo del formulario (incluso con aula cerrada)
  async actualizarFormularioAdmin(aulaId, datos) {
    return await expedienteService.actualizarFormularioAdmin(aulaId, datos);
  },

  async validarFormularioConvalidacion(aulaId, adminId) {
    return await expedienteService.validarFormularioConvalidacion(aulaId, adminId, ROLES.ADMINISTRADOR);
  },

  // llena los campos verdes de la comision y decanato (secciones 10 y 11)
  async llenarComisionFormulario(aulaId, adminId, datos) {
    return await expedienteService.guardarComisionFormularioAdmin(aulaId, adminId, datos, false);
  },

  // actualiza los campos verdes de la comision y decanato (incluso despues de emitir dictamen)
  async actualizarComisionFormulario(aulaId, adminId, datos) {
    return await expedienteService.guardarComisionFormularioAdmin(aulaId, adminId, datos, true);
  },

  // descarga el formulario excel actualizado por el administrador
  async descargarInforme(aulaId, adminId) {
    return await expedienteService.descargarInformeExcel(aulaId, adminId, ROLES.ADMINISTRADOR);
  },

  // procesa y sube un nuevo reglamento o normativa institucional dividiendolo en partes
  async ingestarFuente(datos, adminId) {
    return await fuenteService.ingestarFuente(datos, adminId);
  },

  // lista los reglamentos y documentos que estan subidos en el sistema
  async listarFuentes(filtros) {
    return await fuenteService.listarFuentes(filtros);
  },

  // busca una normativa o fuente institucional por su id
  async obtenerFuente(id) {
    return await fuenteService.obtenerFuentePorId(id);
  },

  // actualiza el titulo, categoria o texto de una normativa registrada
  async actualizarFuente(id, datos) {
    return await fuenteService.actualizarFuente(id, datos);
  },

  // activa o desactiva un documento normativo para que el asistente lo use o lo ignore
  async cambiarEstadoFuente(id, activo) {
    return await fuenteService.cambiarEstadoFuente(id, activo);
  }
};
