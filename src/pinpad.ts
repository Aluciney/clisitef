/**
 * Utilitários de formatação para o display do pinpad.
 *
 * O display tem até 16 colunas por linha; a quebra de linha é feita com o
 * caractere `|`. Não há centralização nativa — centralizamos via espaços.
 */

/** Largura padrão do display do pinpad (colunas por linha). */
export const PINPAD_LARGURA = 16;

/**
 * Centraliza uma mensagem para o display do pinpad. Cada linha (separada por `|`)
 * é centralizada dentro de `largura` colunas via espaços à esquerda. Linhas mais
 * longas que a largura são truncadas. Mantém os separadores `|`.
 *
 * @example centralizarPinpad('Ambar Energia|Bem-vindo') // -> ' Ambar Energia|   Bem-vindo'
 */
export function centralizarPinpad(texto: string, largura = PINPAD_LARGURA): string {
  return texto
    .split('|')
    .map((linha) => {
      const l = linha.trim();
      if (l.length >= largura) return l.slice(0, largura);
      const esquerda = Math.floor((largura - l.length) / 2);
      return ' '.repeat(esquerda) + l;
    })
    .join('|');
}
