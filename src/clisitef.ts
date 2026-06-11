/**
 * CliSiTef — wrapper de alto nível sobre a API Interativa.
 *
 * Fluxo:
 *   1. `configure()`              -> ConfiguraIntSiTefInterativoEx
 *   2. `transacao(params, h)`     -> IniciaFuncaoSiTefInterativo + loop ContinuaFuncao
 *   3. `result.confirmar()/desfazer()` -> FinalizaTransacaoSiTefInterativo
 */
import {
  ContinuaNavegacao,
  Finalizacao,
  RET_CONTINUA,
  SiTefCommand,
  SiTefFunction,
  describeReturnCode,
} from './constants';
import { fromCBuffer, toCString, writeCString } from './encoding';
import { LoadOptions, LoadedLibrary, loadCliSiTef } from './native';
import { PINPAD_LARGURA, centralizarPinpad } from './pinpad';
import {
  CliSiTefConfig,
  ClearTarget,
  ControlSignal,
  DisplayTarget,
  InteractionHandler,
  MenuOption,
  TransacaoParams,
  TransactionParams,
  TransactionResult,
} from './types';

/** Tamanho do buffer de troca (array[0..20000] na referência oficial). */
const BUFFER_SIZE = 20 * 1024;

export interface CliSiTefOptions extends LoadOptions {}

export class CliSiTef {
  private readonly lib: LoadedLibrary;
  private configured = false;
  private inTransaction = false;

  constructor(options: CliSiTefOptions = {}) {
    this.lib = loadCliSiTef(options);
  }

  /** Arquitetura/DLL efetivamente carregada. */
  get info(): { arch: string; dllPath: string } {
    return { arch: this.lib.arch, dllPath: this.lib.dllPath };
  }

  /**
   * Configura o módulo. Deve ser chamado uma vez antes de transações.
   * Lança erro se o retorno não for 0.
   */
  configure(config: CliSiTefConfig): void {
    const ret = this.lib.fn.ConfiguraIntSiTefInterativoEx(
      toCString(config.enderecoSiTef),
      toCString(config.codigoLoja),
      toCString(config.numeroTerminal),
      config.reservado ?? 0,
      toCString(config.parametrosAdicionais ?? ''),
    );
    if (ret !== 0) {
      throw new Error(
        `Falha ao configurar CliSiTef (código ${ret}): ${describeReturnCode(ret)}`,
      );
    }
    this.configured = true;
  }

  /**
   * Escreve uma mensagem permanente no display do pinpad (se suportado).
   *
   * O display tem até 16 colunas por linha; use `|` para quebrar linha.
   * Passe `{ centralizar: true }` para centralizar cada linha (preenchendo
   * com espaços). Mensagem vazia limpa o display.
   */
  mensagemPinpad(
    texto: string,
    opts: { centralizar?: boolean; largura?: number } = {},
  ): number | undefined {
    const msg = opts.centralizar ? centralizarPinpad(texto, opts.largura ?? PINPAD_LARGURA) : texto;
    return this.lib.fn.EscreveMensagemPermanentePinPad?.(toCString(msg));
  }

  /**
   * Executa uma transação completa, conduzindo todo o fluxo interativo através
   * do `handler` fornecido. Resolve com o resultado final.
   */
  async transacao(
    params: TransactionParams,
    handler: InteractionHandler = {},
  ): Promise<TransactionResult> {
    if (!this.configured) {
      throw new Error('CliSiTef não configurado. Chame configure() antes de transacao().');
    }
    if (this.inTransaction) {
      throw new Error('Já existe uma transação em andamento.');
    }
    this.inTransaction = true;
    try {
      return await this.run(params, handler);
    } finally {
      this.inTransaction = false;
    }
  }

  /**
   * Cancelamento de transação (função 200). Geralmente requer o valor, a data e
   * o NSU/comprovante da venda original — coletados via fluxo interativo.
   */
  cancelamento(
    params: TransacaoParams = {},
    handler: InteractionHandler = {},
  ): Promise<TransactionResult> {
    return this.transacao({ ...params, funcao: SiTefFunction.Cancelamento }, handler);
  }

  /** Reimpressão de comprovante (função 112). */
  reimpressao(
    params: TransacaoParams = {},
    handler: InteractionHandler = {},
  ): Promise<TransactionResult> {
    return this.transacao({ ...params, funcao: SiTefFunction.Reimpressao }, handler);
  }

  /** Fechamento de lote/dia (função 999). */
  fechamento(
    params: TransacaoParams = {},
    handler: InteractionHandler = {},
  ): Promise<TransactionResult> {
    return this.transacao({ ...params, funcao: SiTefFunction.Fechamento }, handler);
  }

  /** Menu de funções administrativas/gerenciais (função 110). */
  administrativo(
    params: TransacaoParams = {},
    handler: InteractionHandler = {},
  ): Promise<TransactionResult> {
    return this.transacao({ ...params, funcao: SiTefFunction.Administrativo }, handler);
  }

  private async run(
    params: TransactionParams,
    handler: InteractionHandler,
  ): Promise<TransactionResult> {
    const { date, time } = nowFiscal();
    const valor = formatValor(params.valor);

    let ret = this.lib.fn.IniciaFuncaoSiTefInterativo(
      Number(params.funcao),
      toCString(valor),
      toCString(params.cupomFiscal ?? ''),
      toCString(params.dataFiscal ?? date),
      toCString(params.horaFiscal ?? time),
      toCString(params.operador ?? ''),
      toCString(params.parametrosAdicionais ?? ''),
    );

    const campos: Array<{ type: number; value: string }> = [];

    if (ret === RET_CONTINUA) {
      const buffer = Buffer.alloc(BUFFER_SIZE);
      let continua: number = ContinuaNavegacao.Prossegue;

      // eslint-disable-next-line no-constant-condition
      while (true) {
        const comando = new Int32Array(1);
        const tipoCampo = new Int32Array(1);
        const tamMin = new Int16Array(1);
        const tamMax = new Int16Array(1);

        ret = this.lib.fn.ContinuaFuncaoSiTefInterativo(
          comando,
          tipoCampo,
          tamMin,
          tamMax,
          buffer,
          BUFFER_SIZE,
          continua,
        );

        if (ret !== RET_CONTINUA) break;

        const cmd = comando[0] as SiTefCommand;
        const text = fromCBuffer(buffer);
        try {
          continua = await this.dispatchCommand(
            cmd,
            text,
            tipoCampo,
            tamMin,
            tamMax,
            buffer,
            handler,
            campos,
          );
        } catch (err) {
          // Um callback do handler lançou exceção. Encerra o fluxo interativo de
          // forma limpa (para não deixar a transação pendente no SiTef) e propaga
          // um erro claro, em vez de vazar no meio do loop como unhandledRejection.
          this.abortInteractive(buffer);
          const wrapped = new Error(
            `Erro em um callback do InteractionHandler durante a transação: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
          (wrapped as Error & { cause?: unknown }).cause = err;
          throw wrapped;
        }
      }
    }

    return this.buildResult(ret, campos);
  }

  /**
   * Despacha um comando do loop interativo para o callback correspondente do
   * handler. Retorna o valor de navegação (`continua`) para a próxima volta.
   */
  private async dispatchCommand(
    cmd: SiTefCommand,
    text: string,
    tipoCampo: Int32Array,
    tamMin: Int16Array,
    tamMax: Int16Array,
    buffer: Buffer,
    handler: InteractionHandler,
    campos: Array<{ type: number; value: string }>,
  ): Promise<number> {
    let continua: number = ContinuaNavegacao.Prossegue;
    switch (cmd) {
      case SiTefCommand.GravaInformacao:
        campos.push({ type: tipoCampo[0], value: text });
        await handler.onField?.({ type: tipoCampo[0], value: text });
        break;

      case SiTefCommand.MensagemOperador:
        await handler.onMessage?.({ target: 'operador', text });
        break;
      case SiTefCommand.MensagemCliente:
        await handler.onMessage?.({ target: 'cliente', text });
        break;
      case SiTefCommand.MensagemAmbas:
        await handler.onMessage?.({ target: 'ambas', text });
        break;
      case SiTefCommand.CabecalhoInfo:
        await handler.onMessage?.({ target: 'operador', text, cabecalho: true });
        break;

      case SiTefCommand.TituloMenu:
        await handler.onMenuTitle?.(text);
        break;

      case SiTefCommand.LimpaOperador:
        await clear(handler, 'operador');
        break;
      case SiTefCommand.LimpaCliente:
        await clear(handler, 'cliente');
        break;
      case SiTefCommand.LimpaAmbas:
        await clear(handler, 'ambas');
        break;
      case SiTefCommand.LimpaTituloMenu:
        await clear(handler, 'tituloMenu');
        break;
      case SiTefCommand.RemoveCabecalho:
        await clear(handler, 'cabecalho');
        break;

      case SiTefCommand.ConfirmaSimNao: {
        const ans = handler.confirm
          ? await handler.confirm(text)
          : ('cancelar' as ControlSignal);
        if (isControl(ans)) {
          continua = controlToContinua(ans);
        } else {
          writeCString(buffer, ans ? '1' : '0');
        }
        break;
      }

      case SiTefCommand.Menu:
      case SiTefCommand.MenuIdentificado: {
        const ans = handler.menu
          ? await handler.menu({ command: cmd, raw: text, opcoes: parseMenu(text) })
          : ('cancelar' as ControlSignal);
        if (isControl(ans)) {
          continua = controlToContinua(ans);
        } else {
          writeCString(buffer, String(ans));
        }
        break;
      }

      case SiTefCommand.ColetaAutomatica:
        // Coleta automática (ex.: pinpad). Apenas prossegue.
        break;

      case SiTefCommand.LeCampo:
      case SiTefCommand.LeCheque:
      case SiTefCommand.LeMonetario:
      case SiTefCommand.LeCodigoBarras:
      case SiTefCommand.LeCampoMascarado: {
        const ans = handler.field
          ? await handler.field({
              command: cmd,
              prompt: text,
              tamanhoMinimo: tamMin[0],
              tamanhoMaximo: tamMax[0],
            })
          : ('cancelar' as ControlSignal);
        if (isControl(ans)) {
          continua = controlToContinua(ans);
        } else {
          writeCString(buffer, ans);
        }
        break;
      }

      case SiTefCommand.AguardaTecla:
        await handler.waitKey?.(text);
        break;

      case SiTefCommand.PerguntaInterrompe: {
        const interromper = handler.interrupt ? await handler.interrupt() : false;
        writeCString(buffer, interromper ? '1' : '0');
        break;
      }

      default:
        // Comando não tratado: por especificação, basta prosseguir.
        break;
    }
    return continua;
  }

  /**
   * Encerra o fluxo interativo em andamento de forma limpa, enviando o sinal
   * `Encerra` até a DLL parar de pedir continuação. Evita deixar a transação
   * pendente no SiTef quando o loop é abortado (ex.: callback lançou exceção).
   */
  private abortInteractive(buffer: Buffer): void {
    for (let i = 0; i < 100; i++) {
      const comando = new Int32Array(1);
      const tipoCampo = new Int32Array(1);
      const tamMin = new Int16Array(1);
      const tamMax = new Int16Array(1);
      const r = this.lib.fn.ContinuaFuncaoSiTefInterativo(
        comando,
        tipoCampo,
        tamMin,
        tamMax,
        buffer,
        BUFFER_SIZE,
        ContinuaNavegacao.Encerra,
      );
      if (r !== RET_CONTINUA) break;
    }
  }

  private buildResult(
    returnCode: number,
    campos: Array<{ type: number; value: string }>,
  ): TransactionResult {
    const fn = this.lib.fn;
    const { date, time } = nowFiscal();
    const finaliza = (confirma: Finalizacao, cupom?: string, data?: string, hora?: string) => {
      fn.FinalizaTransacaoSiTefInterativo(
        confirma,
        toCString(cupom ?? ''),
        toCString(data ?? date),
        toCString(hora ?? time),
      );
    };
    return {
      returnCode,
      sucesso: returnCode === 0,
      descricao: describeReturnCode(returnCode),
      campos,
      campo(type: number) {
        for (let i = campos.length - 1; i >= 0; i--) {
          if (campos[i].type === type) return campos[i].value;
        }
        return undefined;
      },
      confirmar(cupom?, data?, hora?) {
        if (returnCode === 0) finaliza(Finalizacao.Confirma, cupom, data, hora);
      },
      desfazer(cupom?, data?, hora?) {
        finaliza(Finalizacao.Desfaz, cupom, data, hora);
      },
    };
  }

  /** Descarrega a DLL. */
  close(): void {
    this.lib.unload();
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isControl(v: unknown): v is ControlSignal {
  return v === 'voltar' || v === 'cancelar';
}

function controlToContinua(signal: ControlSignal): number {
  return signal === 'voltar' ? ContinuaNavegacao.CampoAnterior : ContinuaNavegacao.Encerra;
}

async function clear(handler: InteractionHandler, target: ClearTarget): Promise<void> {
  await handler.onClear?.(target);
}

/**
 * Formata o valor para a CliSiTef. Conforme a especificação, o valor deve conter
 * o separador decimal vírgula e sempre 2 casas decimais (ex.: 10.5 -> '10,50').
 * String é repassada como veio (você controla o formato).
 */
function formatValor(valor: string | number | undefined): string {
  if (valor === undefined || valor === null) return '';
  if (typeof valor === 'number') return valor.toFixed(2).replace('.', ',');
  return valor;
}

/**
 * Separa as opções de um menu (melhor esforço). A CliSiTef costuma devolver no
 * formato `id:label;id:label;` (ex.: `1:A Vista;2:Parcelado pelo Estabelecimento;`),
 * mas também pode usar NUL ou quebras de linha como separador. Cada opção é
 * devolvida como `{ id, label }`; quando não há prefixo `id:`, o id assume a
 * posição (1-indexado). `raw` continua disponível em `MenuRequest`.
 */
function parseMenu(raw: string): MenuOption[] {
  const sep = raw.includes('\0') ? '\0' : raw.includes(';') ? ';' : /\r?\n/;
  return raw
    .split(sep)
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .map((p, i) => {
      const m = p.match(/^(\d+):(.*)$/);
      return m
        ? { id: Number(m[1]), label: m[2].trim() }
        : { id: i + 1, label: p };
    });
}

/** Data/hora fiscal atuais nos formatos AAAAMMDD / HHMMSS. */
function nowFiscal(): { date: string; time: string } {
  const d = new Date();
  const p = (n: number, l = 2) => String(n).padStart(l, '0');
  const date = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  const time = `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  return { date, time };
}
