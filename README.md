# clisitef-dll

Biblioteca **Node.js + TypeScript** para integração TEF via **CliSiTef** (Software Express),
usando [`koffi`](https://koffi.dev) (FFI) para chamar as DLLs nativas. Carrega
automaticamente a DLL de **32 ou 64 bits** conforme a arquitetura do processo e
oferece **controle completo do fluxo interativo** de pagamento com a maquineta/pinpad.

> Baseada na *Interface Simplificada* (funções `*SiTefInterativo`) do CliSiTef
> versão `7.0.117.112.r12`.

---

## Como funciona

A CliSiTef usa um modelo **interativo**: você inicia uma função (venda, cancelamento,
etc.) e depois chama `ContinuaFuncaoSiTefInterativo` em loop. A cada volta a DLL
devolve um **comando** dizendo o que a automação deve fazer (exibir mensagem, coletar
um campo, mostrar menu, perguntar sim/não, gravar um campo de resultado...). Esta lib
encapsula esse loop e expõe um **handler** com callbacks para cada situação.

```
configure()  ->  ConfiguraIntSiTefInterativoEx
transacao()  ->  IniciaFuncaoSiTefInterativo  +  loop ContinuaFuncaoSiTefInterativo
confirmar()  ->  FinalizaTransacaoSiTefInterativo (confirma = 1)
desfazer()   ->  FinalizaTransacaoSiTefInterativo (confirma = 0)
```

---

## ⚠️ 32 vs 64 bits (leia antes!)

- O `koffi` carrega a DLL **dentro do processo Node**. Um processo Node **x64** só
  carrega a DLL de **64 bits** (`CliSiTef64I.dll`); um Node **32 bits** (`ia32`) só
  carrega a de **32 bits** (`CliSiTef32I.dll`).
- A escolha é feita por `process.arch` — **não** pela arquitetura do Windows.
- Seu Node atual: rode `node -p "process.arch"`. Se for `x64`, será usada a DLL de 64 bits.
- Para usar a DLL de 32 bits, rode um Node 32 bits (ou faça uma ponte fora de processo).

**As DLLs NÃO acompanham o pacote.** Você informa a pasta onde elas estão via
`dllDir` (ou o caminho completo via `dllPath`). Essa pasta deve conter a DLL
principal (`CliSiTef64I.dll` / `CliSiTef32I.dll`) **e** as dependências
(`libcurl*`, `libemv*`, `QREncode*`). A lib adiciona esse diretório ao `PATH` do
processo para que as dependências sejam resolvidas.

> **Somente Windows.**

---

## Instalação

```bash
npm install
npm run build
```

Dependências: `koffi` (runtime), `typescript`/`@types/node` (dev).

---

## Uso

```ts
import { CliSiTef, SiTefFunction, SiTefField } from 'clisitef';

const tef = new CliSiTef({
  dllDir: 'C:/clisitef',              // pasta com as DLLs (obrigatório)
});
console.log(tef.info);                // { arch, dllPath }

tef.configure({
  enderecoSiTef: '127.0.0.1',         // SiTef local
  codigoLoja: '00000000',
  numeroTerminal: 'AMB00001',
});

const r = await tef.transacao(
  { funcao: SiTefFunction.Credito, valor: 10.5, operador: 'CAIXA01' },
  {
    onMessage: (m) => console.log(`[${m.target}] ${m.text}`),
    onField:   (f) => console.log(`campo ${f.type} = ${f.value}`),
    confirm:   (msg) => true,                 // responde sim/não
    menu:      (req) => 0,                     // escolhe opção
    field:     (req) => '...',                 // digita um campo (ou 'cancelar')
    waitKey:   () => {},
    interrupt: () => false,
  },
);

if (r.sucesso) {
  console.log('NSU:', r.campo(SiTefField.NsuSiTef));
  console.log('Autorização:', r.campo(SiTefField.CodigoAutorizacao));
  r.confirmar();                       // após imprimir o comprovante
} else {
  console.error(r.returnCode, r.descricao);
}

tef.close();
```

Exemplo interativo completo (com readline): [`examples/venda.ts`](examples/venda.ts).

---

## API

### `new CliSiTef(options)`
- `options.dllDir` — diretório das DLLs (**obrigatório**; as DLLs não vêm no pacote).
- `options.dllPath` — caminho completo da DLL principal (alternativa a `dllDir`).

> É obrigatório informar `dllDir` **ou** `dllPath` — caso contrário o construtor lança erro.

### `configure(config)`
Mapeia `ConfiguraIntSiTefInterativoEx`. Lança erro se o retorno ≠ 0.
- `enderecoSiTef`, `codigoLoja`, `numeroTerminal`, `parametrosAdicionais?`, `reservado?`.

### `transacao(params, handler) => Promise<TransactionResult>`
- `params.funcao` — `SiTefFunction` ou número (0 = pagamento genérico, 2 = débito,
  3 = crédito, 200 = cancelamento, 110 = administrativo, ...).
- `params.valor` — número (ex.: `10.5` → `"10,50"`) ou string já formatada
  (vírgula decimal, 2 casas).
- `params.cupomFiscal?`, `dataFiscal?` (AAAAMMDD), `horaFiscal?` (HHMMSS),
  `operador?`, `parametrosAdicionais?`.

### `InteractionHandler` (todos opcionais)
| callback | comandos CliSiTef | retorno esperado |
|---|---|---|
| `onMessage({target,text,cabecalho})` | 1, 2, 3, 15 | — |
| `onClear(target)` | 11–14, 16 | — |
| `onMenuTitle(title)` | 4 | — |
| `onField({type,value})` | 0 (campos de resultado) | — |
| `confirm(message)` | 20 | `boolean` \| `'voltar'` \| `'cancelar'` |
| `menu(req)` | 21, 42 | número/string da opção \| `'voltar'` \| `'cancelar'` |
| `field(req)` | 29, 30, 31, 34, 35, 41 | `string` \| `'voltar'` \| `'cancelar'` |
| `waitKey(message)` | 22 | — |
| `interrupt()` | 23 | `boolean` (default `false`) |

> Callbacks de coleta não implementados assumem `'cancelar'` (o loop nunca trava).
> `'voltar'` → `Continua = 1` (campo anterior); `'cancelar'` → `Continua = -1` (encerra).

### `TransactionResult`
- `returnCode`, `sucesso`, `descricao`.
- `campos: { type, value }[]` — todos os campos de resultado.
- `campo(type)` — último valor de um `TipoCampo` (veja `SiTefField`).
- `confirmar(cupom?, data?, hora?)` — `FinalizaTransacaoSiTefInterativo(1, ...)` (só se sucesso).
- `desfazer(cupom?, data?, hora?)` — `FinalizaTransacaoSiTefInterativo(0, ...)`.

### `mensagemPinpad(texto)`
`EscreveMensagemPermanentePinPad` (se disponível na DLL).

---

## Campos de resultado úteis (`SiTefField`)
`100/101/102` forma de pagamento · `105` data/hora · `131` instituição ·
`132` tipo de cartão · `133` NSU SiTef · `134` NSU host · `135` autorização ·
`136` BIN · `157` estabelecimento · `158` rede. (Tabela completa de `TipoCampo` na
documentação oficial.)

---

## Notas importantes

- **Confirmação obrigatória:** transações de cartão ficam *pendentes* no SiTef até
  você chamar `confirmar()` (após imprimir o comprovante) ou `desfazer()`. Não deixe
  de finalizar.
- **`CliSiTef.ini`** é lido do diretório de trabalho do processo. Ajuste porta do
  pinpad, logs etc. (há exemplos em `dlls/.../CliSiTef.ini`).
- **Encoding:** strings trafegam em Latin-1/Windows-1252 (acentuação preservada
  automaticamente).
- **Homologação:** o `CliSiTef.ini` incluso está com `EmAmbienteDeHomologacao=1`.

---

## Referências (Software Express — Portal do Desenvolvedor)
- [Especificação Técnica CliSiTef](https://dev.softwareexpress.com.br/docs/clisitef/clisitef_documento_principal/)
- [Início da transação de Pagamento](https://dev.softwareexpress.com.br/docs/clisitef/inicio_transacao_pagamento/)
- [Continuação do processo de coleta iterativo](https://dev.softwareexpress.com.br/docs/clisitef/continuacao_proc_coleta_interativo/)
- [Tabela de códigos de Comando](https://dev.softwareexpress.com.br/docs/clisitef/tabela_codigos_de_comandos/)
- [Tabela de códigos de funções](https://dev.softwareexpress.com.br/docs/clisitef/tabela_codigos_funcoes/)
- [Tabela de valores para TipoCampo](https://dev.softwareexpress.com.br/docs/clisitef/tabela_valores_tipocampo/)

## Licença
MIT (o código desta lib). As DLLs do CliSiTef são da Software Express e regidas pelas
suas próprias licenças — veja os arquivos em `dlls/`.
