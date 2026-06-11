/**
 * Helpers de codificação de strings para a CliSiTef.
 *
 * A CliSiTef trabalha com strings ANSI (Windows-1252 / Latin-1). Para preservar
 * acentuação corretamente, convertemos JS string <-> Buffer usando 'latin1'.
 */

/**
 * Converte uma string JS em um Buffer latin1 terminado em NUL, pronto para ser
 * passado a um parâmetro `const char *`.
 */
export function toCString(value: string): Buffer {
  const body = Buffer.from(value ?? '', 'latin1');
  const out = Buffer.alloc(body.length + 1); // + NUL
  body.copy(out);
  return out;
}

/**
 * Lê uma string C (terminada em NUL) de um Buffer, decodificando como latin1.
 */
export function fromCBuffer(buffer: Buffer): string {
  const nul = buffer.indexOf(0);
  const end = nul === -1 ? buffer.length : nul;
  return buffer.toString('latin1', 0, end);
}

/**
 * Escreve uma string JS em um Buffer existente (in-place), em latin1 e com NUL
 * final, truncando se necessário. Usado para devolver dados coletados à
 * CliSiTef pelo mesmo buffer da chamada anterior.
 */
export function writeCString(buffer: Buffer, value: string): void {
  buffer.fill(0);
  const body = Buffer.from(value ?? '', 'latin1');
  const len = Math.min(body.length, buffer.length - 1);
  body.copy(buffer, 0, 0, len);
  buffer[len] = 0;
}
