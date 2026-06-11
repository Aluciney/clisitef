/**
 * Exemplo: controlar a MENSAGEM DE TELA DE ESPERA (repouso) do pinpad — a que
 * fica no display quando o terminal está ocioso.
 *
 * Há duas formas de definir essa mensagem:
 *
 *  1) Runtime (imediata): tef.mensagemPinpad(texto, { centralizar: true })
 *     -> chama EscreveMensagemPermanentePinPad. Aparece na hora; mensagem vazia limpa.
 *
 *  2) Fixa no CliSiTef.ini: chave [PinPad] MensagemPadrao
 *     -> aplicada pela própria CliSiTef no repouso. Use definirMensagemPadrao().
 *
 * Rode com:
 *   set CLISITEF_DLL_DIR=D:\lib\dlls\clisitef-7.0.117.112.r12-64
 *   npx ts-node examples/tela-espera.ts
 */
import { CliSiTef, definirMensagemPadrao, lerMensagemPadrao, centralizarPinpad } from '../src';

const DLL_DIR = process.env.CLISITEF_DLL_DIR ?? 'D:/lib/dlls/clisitef-7.0.117.112.r12-64';
const INI = `${DLL_DIR}/CliSiTef.ini`;

// Use '|' para quebrar linha. O display tem ~16 colunas por linha.
const MENSAGEM = 'Ambar Energia|Bem-vindo';

async function main() {
  // Pré-visualização de como cada linha fica centralizada (sem tocar no hardware):
  console.log('Prévia centralizada:');
  console.log(JSON.stringify(centralizarPinpad(MENSAGEM)));

  // --- Forma 2: gravar no CliSiTef.ini (aplica no próximo configure/repouso) ---
  console.log('\nMensagemPadrao no .ini (antes):', JSON.stringify(lerMensagemPadrao(INI)));
  definirMensagemPadrao(INI, MENSAGEM, { centralizar: true });
  console.log('MensagemPadrao no .ini (depois):', JSON.stringify(lerMensagemPadrao(INI)));

  // --- Forma 1: enviar agora para o pinpad ---
  const tef = new CliSiTef({ dllDir: DLL_DIR });
  console.log('\nCarregado:', tef.info);

  tef.configure({
    enderecoSiTef: process.env.SITEF_IP ?? '127.0.0.1',
    codigoLoja: process.env.SITEF_LOJA ?? '00000000',
    numeroTerminal: process.env.SITEF_TERMINAL ?? 'AMB00001',
  });

  const ret = tef.mensagemPinpad(MENSAGEM, { centralizar: true });
  console.log('mensagemPinpad ->', ret, '(0 = ok). Veja o display do pinpad agora.');

  // Para limpar a tela de espera, descomente:
  // tef.mensagemPinpad('');

  tef.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
