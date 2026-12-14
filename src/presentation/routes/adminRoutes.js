import { Router } from 'express';
import { adminController } from '../controllers/adminController.js';
import { authMiddleware } from '../middlewares/authMiddleware.js';
import { requireRole } from '../middlewares/roleMiddleware.js';
import {
  procesarArchivoNormativo,
  uploadAulasArchivos,
  uploadConvalidacionArchivos
} from '../middlewares/uploadMiddleware.js';
import { ROLES } from '../../domain/constants/practicasConstants.js';
import { registrarValidacionObjectId } from '../middlewares/validateObjectId.js';

const router = Router();
registrarValidacionObjectId(router, ['id', 'aulaId']);

// Todas las rutas de administracion requieren sesion activa y rol de administrador
router.use(authMiddleware, requireRole(ROLES.ADMINISTRADOR));

// 1. Administracion de Cuentas de Usuarios
router.post('/usuarios', adminController.crearUsuario);
router.get('/usuarios', adminController.listarUsuarios);
router.get('/usuarios/:id', adminController.obtenerUsuario);
router.put('/usuarios/:id', adminController.actualizarUsuario);
router.patch('/usuarios/:id/estado', adminController.cambiarEstadoUsuario);

// 2. Parametrizacion y Gestion de Aulas Virtuales
router.post('/aulas-virtuales/laboral', uploadAulasArchivos, adminController.crearAulaLaboral);
router.post('/aulas-virtuales/convalidaciones', uploadConvalidacionArchivos, adminController.crearAulaConvalidacion);
router.get('/aulas-virtuales/pendientes-comision', adminController.listarExpedientesPendientesComision);
router.post('/aulas-virtuales/:aulaId/validar-formulario', adminController.validarFormularioConvalidacion);
router.put('/aulas-virtuales/:aulaId/formulario-pendiente', adminController.actualizarFormularioAdmin);
router.post('/aulas-virtuales/:aulaId/comision-formulario', adminController.llenarComisionFormulario);
router.put('/aulas-virtuales/:aulaId/comision-formulario', adminController.actualizarComisionFormulario);
router.get('/aulas-virtuales/:aulaId/descargar-informe', adminController.descargarInforme);
router.post('/aulas-virtuales/:aulaId/enviar-formulario-pdf', adminController.enviarFormularioPdfAprobado);
router.post('/aulas-virtuales/:aulaId/dictamen-comision', adminController.dictamenFinalComision);
router.get('/aulas-virtuales', adminController.listarAulas);
router.get('/aulas-virtuales/:id', adminController.obtenerAula);
router.put('/aulas-virtuales/:id', adminController.actualizarAula);
router.patch('/aulas-virtuales/:id/estado', adminController.cambiarEstadoAula);

// 3. Ingesta y Gestion de Fuentes Normativas RAG
router.post('/fuentes', procesarArchivoNormativo, adminController.ingestarFuente);
router.get('/fuentes', adminController.listarFuentes);
router.get('/fuentes/:id', adminController.obtenerFuente);
router.put('/fuentes/:id', procesarArchivoNormativo, adminController.actualizarFuente);
router.patch('/fuentes/:id/estado', adminController.cambiarEstadoFuente);

export default router;
