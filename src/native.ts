/**
 * Camada FFI (koffi): carrega a DLL correta do CliSiTef de acordo com a
 * arquitetura do processo Node e expõe os símbolos nativos com os protótipos
 * corretos.
 *
 * IMPORTANTE sobre 32 vs 64 bits:
 *  - koffi carrega a DLL DENTRO do processo Node. Um processo Node x64 só
 *    consegue carregar a DLL de 64 bits (CliSiTef64I.dll); um Node ia32 (32 bits)
 *    só carrega a de 32 bits (CliSiTef32I.dll).
 *  - A seleção é feita por `process.arch`, NÃO pela arquitetura do Windows.
 *  - Para usar a DLL de 32 bits você precisa rodar com um Node 32 bits
 *    (ou usar uma ponte fora de processo).
 */
import * as path from 'node:path';
import * as fs from 'node:fs';
import koffi from 'koffi';

export interface NativeFunctions {
  /** int ConfiguraIntSiTefInterativoEx(ip, loja, terminal, reservado, params) */
  ConfiguraIntSiTefInterativoEx: (
    ip: Buffer,
    loja: Buffer,
    terminal: Buffer,
    reservado: number,
    parametrosAdicionais: Buffer,
  ) => number;

  /** int IniciaFuncaoSiTefInterativo(funcao, valor, cupom, data, hora, operador, paramAdic) */
  IniciaFuncaoSiTefInterativo: (
    funcao: number,
    valor: Buffer,
    cupomFiscal: Buffer,
    dataFiscal: Buffer,
    horaFiscal: Buffer,
    operador: Buffer,
    paramAdic: Buffer,
  ) => number;

  /** int ContinuaFuncaoSiTefInterativo(*comando, *tipoCampo, *tamMin, *tamMax, buffer, tamBuffer, continua) */
  ContinuaFuncaoSiTefInterativo: (
    comando: Int32Array,
    tipoCampo: Int32Array,
    tamMin: Int16Array,
    tamMax: Int16Array,
    buffer: Buffer,
    tamBuffer: number,
    continua: number,
  ) => number;

  /** void FinalizaTransacaoSiTefInterativo(confirma, cupom, data, hora) */
  FinalizaTransacaoSiTefInterativo: (
    confirma: number,
    cupomFiscal: Buffer,
    dataFiscal: Buffer,
    horaFiscal: Buffer,
  ) => void;

  /** int EscreveMensagemPermanentePinPad(mensagem) */
  EscreveMensagemPermanentePinPad?: (mensagem: Buffer) => number;
}

export interface LoadedLibrary {
  fn: NativeFunctions;
  /** Caminho da DLL carregada. */
  dllPath: string;
  /** Diretório onde a DLL (e suas dependências) reside. */
  dllDir: string;
  /** Arquitetura usada (x64 / ia32). */
  arch: NodeJS.Architecture;
  /** Descarrega a biblioteca. */
  unload(): void;
}

export interface LoadOptions {
  /**
   * Diretório onde estão as DLLs do CliSiTef e suas dependências
   * (`CliSiTef64I.dll`/`CliSiTef32I.dll`, `libcurl*`, `libemv*`, `QREncode*`).
   * Obrigatório (as DLLs não acompanham o pacote). Alternativamente use `dllPath`.
   */
  dllDir?: string;
  /**
   * Caminho completo da DLL principal. Sobrepõe `dllDir` e o nome padrão.
   * As dependências devem estar no mesmo diretório.
   */
  dllPath?: string;
}

const DEFAULT_DLL_NAME: Record<string, string> = {
  x64: 'CliSiTef64I.dll',
  ia32: 'CliSiTef32I.dll',
};

/**
 * Garante que o diretório das DLLs esteja no PATH do processo, para que as
 * dependências (libcurl, libemv, QREncode...) sejam encontradas pelo Windows.
 */
function ensureOnPath(dir: string): void {
  const sep = path.delimiter;
  const current = process.env.PATH ?? '';
  const parts = current.split(sep).map((p) => p.toLowerCase());
  if (!parts.includes(dir.toLowerCase())) {
    process.env.PATH = `${dir}${sep}${current}`;
  }
}

/**
 * Carrega a DLL CliSiTef adequada à arquitetura do processo e devolve as
 * funções nativas tipadas.
 */
export function loadCliSiTef(options: LoadOptions = {}): LoadedLibrary {
  if (process.platform !== 'win32') {
    throw new Error(
      `Esta biblioteca usa as DLLs do CliSiTef e só funciona no Windows (plataforma atual: ${process.platform}).`,
    );
  }

  const arch = process.arch;
  if (arch !== 'x64' && arch !== 'ia32') {
    throw new Error(
      `Arquitetura de processo não suportada: ${arch}. Use Node x64 (CliSiTef64I.dll) ou ia32 (CliSiTef32I.dll).`,
    );
  }

  if (!options.dllPath && !options.dllDir) {
    throw new Error(
      'Caminho das DLLs não informado. As DLLs do CliSiTef não acompanham o pacote: ' +
        'passe `dllDir` (pasta com as DLLs) ou `dllPath` (caminho da DLL principal) ' +
        'em new CliSiTef({ dllDir: "C:/caminho/para/clisitef" }).',
    );
  }

  const dllPath =
    options.dllPath ?? path.join(options.dllDir as string, DEFAULT_DLL_NAME[arch]);
  const resolvedDir = path.dirname(dllPath);

  if (!fs.existsSync(dllPath)) {
    throw new Error(
      `DLL do CliSiTef não encontrada em "${dllPath}". ` +
        `Verifique a opção dllDir/dllPath. (arch=${arch})`,
    );
  }

  // As dependências (libcurl*, libemv*, QREncode*) ficam ao lado da DLL.
  ensureOnPath(resolvedDir);

  const lib = koffi.load(dllPath);

  // No Windows a convenção é __stdcall (relevante para a build de 32 bits).
  const fn: NativeFunctions = {
    ConfiguraIntSiTefInterativoEx: lib.func(
      'int __stdcall ConfiguraIntSiTefInterativoEx(const char *ip, const char *loja, const char *terminal, int16_t reservado, const char *params)',
    ) as NativeFunctions['ConfiguraIntSiTefInterativoEx'],

    IniciaFuncaoSiTefInterativo: lib.func(
      'int __stdcall IniciaFuncaoSiTefInterativo(int funcao, const char *valor, const char *cupom, const char *data, const char *hora, const char *operador, const char *paramAdic)',
    ) as NativeFunctions['IniciaFuncaoSiTefInterativo'],

    ContinuaFuncaoSiTefInterativo: lib.func(
      'int __stdcall ContinuaFuncaoSiTefInterativo(_Out_ int *comando, _Out_ int *tipoCampo, _Out_ int16_t *tamMin, _Out_ int16_t *tamMax, _Inout_ char *buffer, int tamBuffer, int continua)',
    ) as NativeFunctions['ContinuaFuncaoSiTefInterativo'],

    FinalizaTransacaoSiTefInterativo: lib.func(
      'void __stdcall FinalizaTransacaoSiTefInterativo(int confirma, const char *cupom, const char *data, const char *hora)',
    ) as NativeFunctions['FinalizaTransacaoSiTefInterativo'],
  };

  try {
    fn.EscreveMensagemPermanentePinPad = lib.func(
      'int __stdcall EscreveMensagemPermanentePinPad(const char *mensagem)',
    ) as NativeFunctions['EscreveMensagemPermanentePinPad'];
  } catch {
    // Símbolo opcional; ignora se não existir nesta versão da DLL.
  }

  return {
    fn,
    dllPath,
    dllDir: resolvedDir,
    arch,
    unload: () => lib.unload(),
  };
}
