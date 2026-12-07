export function extraerObjetoPlano(valor) {
  if (!valor) return {};
  return typeof valor.toObject === 'function' ? valor.toObject() : valor;
}

export function resolverEstudianteObjeto(formulario, aula) {
  if (formulario?.estudiante && typeof formulario.estudiante === 'object' && formulario.estudiante.nombres) {
    return formulario.estudiante;
  }
  if (aula?.estudiante && typeof aula.estudiante === 'object') {
    return aula.estudiante;
  }
  return {};
}

export function construirBaseFormularioDto(formulario, tipoAula) {
  return {
    _id: formulario._id,
    aulaVirtual: formulario.aulaVirtual?._id || formulario.aulaVirtual,
    modalidad: formulario.modalidad,
    tipoAula,
    estado: formulario.estado,
    totalHoras: formulario.totalHoras || 0,
    fechaGeneracionIa: formulario.fechaGeneracionIa || null,
    ultimaEdicionEstudiante: formulario.ultimaEdicionEstudiante || null
  };
}
