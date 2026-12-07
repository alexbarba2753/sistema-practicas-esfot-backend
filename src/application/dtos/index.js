import { formatearFormularioConvalidacionFcp001aDto } from './formularioConvalidacionFcp001aDto.js';
import { formatearFormularioLaboralFaa119Dto } from './formularioLaboralFaa119Dto.js';

export {
  formatearFormularioConvalidacionFcp001aDto,
  formatearFormularioLaboralFaa119Dto
};

export function formatearFormularioDto(formulario, aula = null, esConvalidacionOpcional = null) {
  const esConvalidacion =
    esConvalidacionOpcional !== null
      ? esConvalidacionOpcional
      : formulario?.tipoAula === 'convalidacion';

  return esConvalidacion
    ? formatearFormularioConvalidacionFcp001aDto(formulario, aula)
    : formatearFormularioLaboralFaa119Dto(formulario, aula);
}
