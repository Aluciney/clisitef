/**
 * clisitef — integração TEF via CliSiTef (Software Express) para Node.js/TypeScript.
 *
 * @example
 * ```ts
 * import { CliSiTef, SiTefFunction } from 'clisitef';
 *
 * const tef = new CliSiTef(); // carrega CliSiTef64I.dll ou CliSiTef32I.dll conforme process.arch
 * tef.configure({ enderecoSiTef: '127.0.0.1', codigoLoja: '00000000', numeroTerminal: 'AMB00001' });
 *
 * const r = await tef.transacao(
 *   { funcao: SiTefFunction.Credito, valor: 10.5 },
 *   {
 *     onMessage: (m) => console.log(`[${m.target}] ${m.text}`),
 *     menu: () => 0,            // escolhe a primeira opção
 *     confirm: () => true,      // confirma prompts sim/não
 *     field: () => 'cancelar',  // não digita nada
 *   },
 * );
 *
 * if (r.sucesso) {
 *   console.log('NSU:', r.campo(133));
 *   r.confirmar(); // após imprimir o comprovante
 * } else {
 *   console.error(r.descricao);
 * }
 * ```
 */
export { CliSiTef } from './clisitef';
export type { CliSiTefOptions } from './clisitef';
export { centralizarPinpad, PINPAD_LARGURA } from './pinpad';
export { definirMensagemPadrao, lerMensagemPadrao } from './ini';
export type { MensagemPadraoOptions } from './ini';
export { loadCliSiTef } from './native';
export type { NativeFunctions, LoadedLibrary, LoadOptions } from './native';
export * from './constants';
export * from './types';
export { toCString, fromCBuffer, writeCString } from './encoding';
