/**
 * Edição do arquivo de configuração `CliSiTef.ini`.
 *
 * Foco principal: ler/escrever a chave `[PinPad] MensagemPadrao`, que define a
 * mensagem de repouso aplicada pela própria CliSiTef (não passa pelo
 * `EscreveMensagemPermanentePinPad`). Opcionalmente centraliza a mensagem.
 *
 * O .ini é tratado como Latin-1/Windows-1252 (acentuação) e a edição preserva
 * o conteúdo, ordem e comentários existentes.
 */
import * as fs from 'node:fs';
import { PINPAD_LARGURA, centralizarPinpad } from './pinpad';

const PINPAD_SECTION = 'PinPad';
const MENSAGEM_PADRAO_KEY = 'MensagemPadrao';

export interface MensagemPadraoOptions {
  /** Centraliza a mensagem (espaços) dentro da largura do display. Default false. */
  centralizar?: boolean;
  /** Largura do display em colunas. Default 16. */
  largura?: number;
  /** Cria o arquivo (e a seção/chave) se não existir. Default true. */
  criarSeNaoExistir?: boolean;
}

/**
 * Define `[PinPad] MensagemPadrao` no `CliSiTef.ini` informado.
 * Use `|` para quebra de linha. Com `centralizar: true`, cada linha é
 * centralizada em `largura` colunas.
 */
export function definirMensagemPadrao(
  iniPath: string,
  mensagem: string,
  opts: MensagemPadraoOptions = {},
): void {
  const valor = opts.centralizar
    ? centralizarPinpad(mensagem, opts.largura ?? PINPAD_LARGURA)
    : mensagem;

  let content = '';
  if (fs.existsSync(iniPath)) {
    content = fs.readFileSync(iniPath, 'latin1');
  } else if (opts.criarSeNaoExistir === false) {
    throw new Error(`Arquivo .ini não encontrado: ${iniPath}`);
  }

  const updated = setIniValue(content, PINPAD_SECTION, MENSAGEM_PADRAO_KEY, valor);
  fs.writeFileSync(iniPath, updated, 'latin1');
}

/** Lê `[PinPad] MensagemPadrao` do `CliSiTef.ini`, ou `undefined` se ausente. */
export function lerMensagemPadrao(iniPath: string): string | undefined {
  if (!fs.existsSync(iniPath)) return undefined;
  const content = fs.readFileSync(iniPath, 'latin1');
  return getIniValue(content, PINPAD_SECTION, MENSAGEM_PADRAO_KEY);
}

// ---------------------------------------------------------------------------
// Editor de .ini minimalista (preserva estrutura/comentários)
// ---------------------------------------------------------------------------

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function headerName(line: string): string | null {
  const m = /^\s*\[(.+?)\]\s*$/.exec(line);
  return m ? m[1].trim().toLowerCase() : null;
}

interface SectionRange {
  start: number; // índice da linha do cabeçalho [secao]
  end: number; // índice da primeira linha após a seção (próximo cabeçalho ou fim)
}

function findSection(lines: string[], section: string): SectionRange | null {
  const target = section.toLowerCase();
  for (let i = 0; i < lines.length; i++) {
    if (headerName(lines[i]) === target) {
      let end = lines.length;
      for (let j = i + 1; j < lines.length; j++) {
        if (headerName(lines[j]) !== null) {
          end = j;
          break;
        }
      }
      return { start: i, end };
    }
  }
  return null;
}

function getIniValue(content: string, section: string, key: string): string | undefined {
  const lines = content.split(/\r?\n/);
  const range = findSection(lines, section);
  if (!range) return undefined;
  const keyRe = new RegExp(`^\\s*${escapeRe(key)}\\s*=(.*)$`, 'i');
  for (let i = range.start + 1; i < range.end; i++) {
    const m = keyRe.exec(lines[i]);
    if (m) return m[1];
  }
  return undefined;
}

function setIniValue(content: string, section: string, key: string, value: string): string {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.length ? content.split(/\r?\n/) : [];
  const range = findSection(lines, section);
  const newLine = `${key}=${value}`;

  if (!range) {
    // Acrescenta a seção ao final.
    const block: string[] = [];
    if (lines.length && lines[lines.length - 1].trim() !== '') block.push('');
    block.push(`[${section}]`, newLine);
    const base = content.length ? content.replace(/[\r\n]*$/, '') + eol : '';
    return base + block.join(eol) + eol;
  }

  const keyRe = new RegExp(`^\\s*${escapeRe(key)}\\s*=`, 'i');
  for (let i = range.start + 1; i < range.end; i++) {
    if (keyRe.test(lines[i])) {
      lines[i] = newLine;
      return lines.join(eol);
    }
  }

  // Chave não existe: insere logo após a última linha não-vazia da seção.
  let insertAt = range.end;
  while (insertAt - 1 > range.start && lines[insertAt - 1].trim() === '') insertAt--;
  lines.splice(insertAt, 0, newLine);
  return lines.join(eol);
}
