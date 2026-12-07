export const errorHandler = (err, req, res, next) => {
  if (err?.name === 'CastError') {
    return res.status(400).json({
      success: false,
      message: `Valor invalido para el campo '${err.path || 'id'}'`
    });
  }

  if (err?.name === 'ValidationError') {
    const detalle = Object.values(err.errors || {})
      .map((e) => e.message)
      .join('; ');
    return res.status(400).json({
      success: false,
      message: detalle || 'Datos de entrada invalidos'
    });
  }

  const statusCode = err.statusCode || (res.statusCode !== 200 ? res.statusCode : 500);

  res.status(statusCode).json({
    success: false,
    message: err.message || 'Error interno del servidor',
    ...(err.detalles && { detalles: err.detalles }),
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
};
