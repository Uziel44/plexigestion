'use strict';

// Errores y limpieza de texto de lo que se edita desde el panel.
class AdminError extends Error {
  constructor(status, code, message, field) {
    super(message);
    this.name = 'AdminError';
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

function cleanText(value, label, max) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new AdminError(400, 'dato_invalido', `${label}: tiene que ser texto.`, label);
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.length > max) throw new AdminError(400, 'dato_invalido', `${label}: puede tener hasta ${max} caracteres.`, label);
  return text;
}

module.exports = { AdminError, cleanText };
