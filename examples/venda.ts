/**
 * Exemplo: venda no crédito conduzida pelo terminal/pinpad, com um handler de
 * console (readline) para o operador.
 *
 * Rode com:  npx ts-node examples/venda.ts
 *
 * Pré-requisitos: SiTef acessível (local ou remoto), pinpad conectado e
 * configurado, e Node na MESMA arquitetura da DLL que você quer usar
 * (x64 -> CliSiTef64I.dll, ia32 -> CliSiTef32I.dll).
 */
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { CliSiTef, SiTefField, SiTefFunction } from '../src';

const rl = readline.createInterface({ input, output });

// Forma correta de cancelar: um flag que faz os callbacks retornarem 'cancelar'.
// NÃO feche o readline no meio do fluxo — se a DLL pedir mais um comando, o
// callback tocaria um readline fechado e lançaria ERR_USE_AFTER_CLOSE.
let cancelado = false;
process.on('SIGINT', () => {
  cancelado = true;
  console.log('\n(cancelamento solicitado — encerrando a transação...)');
});

async function main() {
  const tef = new CliSiTef({
    // Pasta com as DLLs do CliSiTef (obrigatório — não acompanham o pacote).
    dllDir: process.env.CLISITEF_DLL_DIR ?? 'D:/lib/dlls/clisitef-7.0.117.112.r12-64',
  });
  console.log('Carregado:', tef.info);

  tef.configure({
    enderecoSiTef: process.env.SITEF_IP ?? '127.0.0.1',
    codigoLoja: process.env.SITEF_LOJA ?? '00000000',
    numeroTerminal: process.env.SITEF_TERMINAL ?? 'AMB00001',
  });

  try {
    const resultado = await tef.transacao(
      { funcao: SiTefFunction.Credito, valor: 10.5, operador: 'CAIXA01' },
      {
        onMessage: (m) => console.log(`  [${m.target}] ${m.text}`),
        onClear: () => {},
        onMenuTitle: (t) => console.log(`  == ${t} ==`),
        onField: (f) => console.log(`  (campo ${f.type}) = ${f.value}`),

        confirm: async (msg) => {
          if (cancelado) return 'cancelar';
          const r = (await rl.question(`${msg} [s/N] `)).trim().toLowerCase();
          return r === 's' || r === 'sim';
        },

        menu: async (req) => {
          if (cancelado) return 'cancelar';
          console.log('  Opções:');
          req.opcoes.forEach((o) => console.log('   ', `${o.id}:`, o.label));
          const r = (await rl.question('Escolha (número, ou "c" p/ cancelar): ')).trim();
          return r.toLowerCase() === 'c' ? 'cancelar' : r;
        },

        field: async (req) => {
          if (cancelado) return 'cancelar';
          const r = await rl.question(
            `${req.prompt} (${req.tamanhoMinimo}-${req.tamanhoMaximo}; vazio = cancelar): `,
          );
          return r.length === 0 ? 'cancelar' : r;
        },

        waitKey: async (msg) => {
          if (cancelado) return;
          await rl.question(`${msg} [Enter] `);
        },

        interrupt: () => cancelado,
      },
    );

    console.log('\n=== RESULTADO ===');
    console.log('retorno:', resultado.returnCode, '-', resultado.descricao);

    if (resultado.sucesso) {
      console.log('NSU SiTef:', resultado.campo(SiTefField.NsuSiTef));
      console.log('Autorização:', resultado.campo(SiTefField.CodigoAutorizacao));
      console.log('Bandeira/Forma:', resultado.campo(SiTefField.FormaPagamentoTexto));

      // Imprima o comprovante AQUI. Se a impressão deu certo, confirme:
      resultado.confirmar();
      console.log('Transação confirmada.');
      // Caso a impressão falhe: resultado.desfazer();
    }
  } finally {
    // Só feche os recursos DEPOIS que a transação terminou (sucesso, erro ou cancel).
    rl.close();
    tef.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
