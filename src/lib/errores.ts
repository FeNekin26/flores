export function mensajeError(error: { code?: string; message: string }): string {
  switch (error.code) {
    case 'P0001': return error.message;
    case '23505': return 'Ya existe un registro con esos datos';
    case '23503': return 'En uso: desactívelo en lugar de borrarlo';
    default: return 'Ocurrió un error, intente nuevamente';
  }
}
