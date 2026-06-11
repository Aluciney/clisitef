/**
 * Tipos públicos: configuração, parâmetros de transação, handler de interação
 * e resultado.
 */
import { SiTefCommand, SiTefFunction } from './constants';

/** Configuração do módulo (ConfiguraIntSiTefInterativoEx). */
export interface CliSiTefConfig {
  /**
   * Endereço do servidor SiTef. Para SiTef local use o IP/host local
   * (ex.: '127.0.0.1' ou o IP da máquina rodando o SiTef).
   */
  enderecoSiTef: string;
  /** Código da loja (fornecido pela adquirente/SiTef). */
  codigoLoja: string;
  /** Número/identificação do terminal (ex.: 'AMB00001'). */
  numeroTerminal: string;
  /**
   * Parâmetros adicionais de configuração (formato chave=valor separados por ';').
   * Ex.: 'CaminhoLog=./logs;ParametrosAdicionais=...'. Opcional.
   */
  parametrosAdicionais?: string;
  /** Reservado (default 0). */
  reservado?: number;
}

/** Telas/destinos de exibição de mensagem. */
export type DisplayTarget = 'operador' | 'cliente' | 'ambas';

/** Alvos de limpeza de tela. */
export type ClearTarget = DisplayTarget | 'tituloMenu' | 'cabecalho';

/** Sinal de controle para navegação durante a coleta. */
export type ControlSignal =
  | 'voltar' // volta ao campo/menu anterior (Continua = 1)
  | 'cancelar'; // cancela a operação (Continua = -1)

/** Requisição de coleta de campo (comandos 29/30/31/34/35/41). */
export interface FieldRequest {
  command: SiTefCommand;
  /** Texto/prompt atual associado ao campo (conteúdo do buffer). */
  prompt: string;
  tamanhoMinimo: number;
  tamanhoMaximo: number;
}

/** Uma opção de menu já parseada. */
export interface MenuOption {
  /** Id da opção, conforme enviado pela CliSiTef (valor a devolver na seleção). */
  id: number;
  /** Texto da opção (sem o prefixo `id:`). */
  label: string;
}

/** Requisição de seleção em menu (comandos 21/42). */
export interface MenuRequest {
  command: SiTefCommand;
  /** Texto bruto do menu (conteúdo do buffer). */
  raw: string;
  /** Opções já separadas (melhor esforço), com id e label. */
  opcoes: MenuOption[];
}

/** Resposta de coleta: dado (string) ou sinal de controle. */
export type FieldAnswer = string | ControlSignal;

/**
 * Resposta de menu: número da opção (conforme exibido), índice já como string,
 * ou sinal de controle.
 */
export type MenuAnswer = number | string | ControlSignal;

/** Resposta sim/não: boolean ou sinal de controle. */
export type YesNoAnswer = boolean | ControlSignal;

/**
 * Handler que conduz a interação. Todos os métodos são opcionais; os de coleta
 * (confirm/menu/field/waitKey/interrupt) têm comportamento-padrão "cancelar"
 * quando não implementados, para nunca travar o loop.
 */
export interface InteractionHandler {
  /** Mensagem para exibição (comandos 1/2/3/15). */
  onMessage?(msg: { target: DisplayTarget; text: string; cabecalho?: boolean }): void | Promise<void>;
  /** Limpeza de tela (comandos 11/12/13/14/16). */
  onClear?(target: ClearTarget): void | Promise<void>;
  /** Título de menu (comando 4). */
  onMenuTitle?(title: string): void | Promise<void>;
  /** Campo de resultado devolvido pela CliSiTef (comando 0). */
  onField?(field: { type: number; value: string }): void | Promise<void>;

  /** Confirmação Sim/Não (comando 20). */
  confirm?(message: string): YesNoAnswer | Promise<YesNoAnswer>;
  /** Seleção de menu (comandos 21/42). */
  menu?(req: MenuRequest): MenuAnswer | Promise<MenuAnswer>;
  /** Coleta de campo (comandos 29/30/31/34/35/41). */
  field?(req: FieldRequest): FieldAnswer | Promise<FieldAnswer>;
  /** Aguarda tecla do operador (comando 22). */
  waitKey?(message: string): void | Promise<void>;
  /** Pergunta se deve interromper a coleta (comando 23). Default: false. */
  interrupt?(): boolean | Promise<boolean>;
}

/** Parâmetros para iniciar uma transação. */
export interface TransactionParams {
  /** Função/modalidade (use {@link SiTefFunction} ou um número). */
  funcao: SiTefFunction | number;
  /** Valor da transação em reais como string (ex.: '10.50') ou número. */
  valor?: string | number;
  /** Número do cupom fiscal/comprovante. */
  cupomFiscal?: string;
  /** Data fiscal no formato AAAAMMDD. Default: data atual. */
  dataFiscal?: string;
  /** Hora fiscal no formato HHMMSS. Default: hora atual. */
  horaFiscal?: string;
  /** Identificação do operador. */
  operador?: string;
  /** Parâmetros adicionais da transação. */
  parametrosAdicionais?: string;
}

/** Parâmetros de transação sem a `funcao` (usado pelos helpers que já a fixam). */
export type TransacaoParams = Omit<TransactionParams, 'funcao'>;

/** Resultado final de uma transação. */
export interface TransactionResult {
  /** Código de retorno final (0 = sucesso). */
  returnCode: number;
  /** true se returnCode === 0. */
  sucesso: boolean;
  /** Descrição textual do código de retorno. */
  descricao: string;
  /** Todos os campos de resultado (TipoCampo -> valor), incluindo repetidos. */
  campos: Array<{ type: number; value: string }>;
  /** Mapa do último valor de cada TipoCampo, para acesso rápido. */
  campo(type: number): string | undefined;
  /**
   * Confirma a transação pendente no SiTef (use após imprimir o comprovante
   * com sucesso). Sem efeito se a transação não foi bem-sucedida.
   */
  confirmar(cupomFiscal?: string, dataFiscal?: string, horaFiscal?: string): void;
  /** Desfaz/estorna a transação pendente no SiTef. */
  desfazer(cupomFiscal?: string, dataFiscal?: string, horaFiscal?: string): void;
}
