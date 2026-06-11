/**
 * Constantes da API Interativa do CliSiTef.
 *
 * Fontes oficiais (Software Express - Portal do Desenvolvedor):
 *  - Tabela de códigos de funções
 *  - Tabela de códigos de Comando
 *  - Tabela de valores para TipoCampo
 *  - Continuação do processo de coleta interativo
 */

/**
 * Funções (modalidade) passadas para `IniciaFuncaoSiTefInterativo`.
 * Lista parcial com as funções mais usadas. Códigos não listados aqui ainda
 * podem ser passados diretamente como número.
 */
export enum SiTefFunction {
  /** Pagamento genérico — o operador/cliente escolhe a forma no menu. */
  PagamentoGenerico = 0,
  /** Cheque. */
  Cheque = 1,
  /** Cartão de débito. */
  Debito = 2,
  /** Cartão de crédito. */
  Credito = 3,
  /** Menu de transações administrativas / funções gerenciais. */
  Administrativo = 110,
  /** Teste de comunicação com o SiTef. */
  TesteComunicacao = 111,
  /** Reimpressão (menu). */
  Reimpressao = 112,
  /** Pré-autorização. */
  PreAutorizacao = 115,
  /** Cancelamento de transação. */
  Cancelamento = 200,
  /** Fechamento (batch / fechamento do dia). */
  Fechamento = 999,
}

/**
 * Códigos de Comando retornados em `Comando` por `ContinuaFuncaoSiTefInterativo`.
 * Indicam o que a automação deve fazer a seguir.
 */
export enum SiTefCommand {
  /** Está devolvendo um valor (campo de resultado) identificado por TipoCampo. */
  GravaInformacao = 0,
  /** Exibe mensagem na tela do operador (caixa). */
  MensagemOperador = 1,
  /** Exibe mensagem na tela do cliente. */
  MensagemCliente = 2,
  /** Exibe mensagem em ambas as telas. */
  MensagemAmbas = 3,
  /** Texto usado como título de menu. */
  TituloMenu = 4,
  /** Limpa a mensagem da tela do operador. */
  LimpaOperador = 11,
  /** Limpa a mensagem da tela do cliente. */
  LimpaCliente = 12,
  /** Limpa as mensagens de ambas as telas. */
  LimpaAmbas = 13,
  /** Limpa o título do menu. */
  LimpaTituloMenu = 14,
  /** Cabeçalho para exibição de informações adicionais da transação. */
  CabecalhoInfo = 15,
  /** Remove o cabeçalho do comando 15. */
  RemoveCabecalho = 16,
  /** Confirmação Sim/Não. */
  ConfirmaSimNao = 20,
  /** Apresenta opções de menu para seleção. */
  Menu = 21,
  /** Exibe mensagem e aguarda o operador pressionar tecla. */
  AguardaTecla = 22,
  /** Pergunta se deve interromper o processo de coleta. */
  PerguntaInterrompe = 23,
  /** Coleta de campo sem intervenção do operador (automática). */
  ColetaAutomatica = 29,
  /** Lê campo dentro dos parâmetros de tamanho. */
  LeCampo = 30,
  /** Lê número de cheque via CMC-7 ou digitação. */
  LeCheque = 31,
  /** Lê campo monetário (com separador decimal). */
  LeMonetario = 34,
  /** Lê código de barras (manual ou via scanner). */
  LeCodigoBarras = 35,
  /** Lê campo mascarado (similar ao 30). */
  LeCampoMascarado = 41,
  /** Menu identificado com opções de pagamento classificadas. */
  MenuIdentificado = 42,
}

/**
 * Valor de retorno das funções `IniciaFuncao`/`ContinuaFuncao` que indica que o
 * processo interativo deve continuar (chamar `ContinuaFuncaoSiTefInterativo`).
 */
export const RET_CONTINUA = 10000;

/**
 * Valores do parâmetro `Continua` (continuaNavegacao) de
 * `ContinuaFuncaoSiTefInterativo`.
 */
export enum ContinuaNavegacao {
  /** Prossegue normalmente com o valor coletado. */
  Prossegue = 0,
  /** Volta para o campo/menu anterior. */
  CampoAnterior = 1,
  /** Cancela o pagamento atual. */
  CancelaPagamento = 2,
  /** Campo pré-coletado (já preenchido pela automação). */
  PreColetado = 10000,
  /** Encerra/cancela toda a operação. */
  Encerra = -1,
}

/** Valor do parâmetro `Confirma` de `FinalizaTransacaoSiTefInterativo`. */
export enum Finalizacao {
  /** Desfaz/estorna a transação pendente. */
  Desfaz = 0,
  /** Confirma/efetiva a transação pendente. */
  Confirma = 1,
}

/**
 * Códigos de retorno mais comuns. 0 = sucesso. Valores negativos são erros.
 * Lista parcial — use {@link describeReturnCode} para uma descrição.
 */
export enum SiTefReturn {
  Sucesso = 0,
  /** Continuar o processo interativo. */
  Continua = RET_CONTINUA,
  /** Sem dados disponíveis / função não disponível. */
  ErroSemFuncao = -1,
  /** Cancelado pelo operador. */
  CanceladoOperador = -2,
  /** Cancelado pelo usuário no pinpad. */
  CanceladoUsuario = -6,
  /** A automação não tratou um comando obrigatório. */
  ComandoNaoTratado = -3,
  /** Erro de comunicação com o SiTef. */
  ErroComunicacao = -100,
}

const RETURN_CODE_TEXT: Record<number, string> = {
  0: 'Transação efetuada com sucesso.',
  [RET_CONTINUA]: 'Continuar o processo interativo (chamar ContinuaFuncaoSiTefInterativo).',
  '-1': 'Módulo não inicializado / função indisponível.',
  '-2': 'Operação cancelada pelo operador.',
  '-3': 'Comando inválido ou não tratado pela automação.',
  '-4': 'Falta de memória.',
  '-5': 'Sem comunicação com o SiTef (ou já em uma transação).',
  '-6': 'Operação cancelada pelo usuário (pinpad).',
  '-40': 'Transação negada pelo SiTef.',
  '-43': 'Pinpad não está presente / não respondeu.',
  '-100': 'Erro de comunicação na inicialização do módulo.',
};

/** Retorna uma descrição textual para um código de retorno do CliSiTef. */
export function describeReturnCode(code: number): string {
  if (code in RETURN_CODE_TEXT) return RETURN_CODE_TEXT[code];
  if (code > 0 && code !== RET_CONTINUA) {
    return `Erro/aviso retornado pelo SiTef (código ${code}). Consulte a tabela de retornos do CliSiTef.`;
  }
  return `Código de retorno ${code}. Consulte a tabela de retornos do CliSiTef.`;
}

/**
 * Valores de TipoCampo (campos de resultado retornados com Comando = 0).
 * Lista dos campos mais utilizados — há muitos outros na documentação oficial.
 */
export enum SiTefField {
  /** Coleta da transação concluída; iniciando interação com o SiTef. */
  InicioInteracaoSiTef = 0,
  /** Código da forma de pagamento (xxnn). */
  FormaPagamento = 100,
  /** Texto descritivo completo da forma de pagamento. */
  FormaPagamentoTexto = 101,
  /** Texto da forma de pagamento para o cupom fiscal. */
  FormaPagamentoCupom = 102,
  /** Data/hora da transação (AAAAMMDDHHMMSS). */
  DataHoraTransacao = 105,
  /** Instituição. */
  Instituicao = 131,
  /** Tipo de cartão. */
  TipoCartao = 132,
  /** NSU SiTef (6 posições). */
  NsuSiTef = 133,
  /** NSU do host/autorizadora (até 20 posições). */
  NsuHost = 134,
  /** Código de autorização (até 15 posições). */
  CodigoAutorizacao = 135,
  /** Primeiras 6 posições do cartão (BIN). */
  BinCartao = 136,
  /** Número do estabelecimento. */
  CodigoEstabelecimento = 157,
  /** Rede autorizadora. */
  Rede = 158,
}
