# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## O que é

Biblioteca Node.js + TypeScript que faz binding (via `koffi`, FFI) das DLLs nativas do **CliSiTef** (Software Express) para integração TEF — comunicação com pinpad/maquineta e controle completo do fluxo de pagamento. **Só roda no Windows.**

## Comandos

```bash
npm install            # instala koffi + toolchain TS
npm run build          # tsc -> dist/  (precisa rodar antes de testar dist/)
npm run watch          # tsc em watch
npm run example:venda  # ts-node examples/venda.ts (precisa de SiTef + pinpad reais)
```

Não há suíte de testes nem linter configurados. A validação é feita por smoke tests manuais com `node -e "..."` contra `dist/` após o build, ex.:

```bash
node -e "const {CliSiTef}=require('D:/lib/dist'); const t=new CliSiTef({dllDir:'D:/lib/dlls/clisitef-7.0.117.112.r12-64'}); t.configure({enderecoSiTef:'127.0.0.1',codigoLoja:'00000000',numeroTerminal:'AMB00001'}); t.close();"
```

Carregar a DLL + chamar `configure` valida os protótipos FFI sem precisar de SiTef/pinpad. Rodar uma `transacao` sem SiTef retorna erro de comunicação rapidamente (não trava) e exercita o loop interativo inteiro.

## Arquitetura (o essencial)

Pipeline em camadas, de baixo para cima:

- `src/native.ts` — **camada FFI**. `loadCliSiTef()` resolve e carrega a DLL e declara os símbolos com os protótipos C corretos. É a fronteira com o código nativo.
- `src/clisitef.ts` — **classe `CliSiTef`** (núcleo). Orquestra o ciclo de vida e implementa o **loop interativo** em `run()`, que é a parte mais importante de entender.
- `src/types.ts` — `InteractionHandler`, params e `TransactionResult`. O `InteractionHandler` é o contrato pelo qual o consumidor controla o pagamento.
- `src/constants.ts` — enums espelhando as tabelas oficiais (funções, comandos, TipoCampo, retornos).
- `src/encoding.ts` — conversão de strings Latin-1 (ver abaixo).
- `src/pinpad.ts` — formatação de display (`centralizarPinpad`, 16 colunas, `|`). Sem dependência de FFI — pode ser importado isolado.
- `src/ini.ts` — leitura/escrita do `CliSiTef.ini` preservando estrutura/comentários (Latin-1). `definirMensagemPadrao`/`lerMensagemPadrao` atuam na chave `[PinPad] MensagemPadrao` (mensagem de repouso aplicada pela CliSiTef, distinta da `mensagemPinpad` de runtime).
- `src/index.ts` — superfície pública.

### O modelo interativo do CliSiTef (entender isto primeiro)

A API nativa é uma **máquina de estados dirigida por comandos**, não chamadas request/response simples:

1. `configure()` → `ConfiguraIntSiTefInterativoEx` (uma vez).
2. `transacao()` → `IniciaFuncaoSiTefInterativo`. Se o retorno for `10000` (`RET_CONTINUA`), entra no loop.
3. Loop: chama `ContinuaFuncaoSiTefInterativo` repetidamente **enquanto o retorno for `10000`**. A cada volta a DLL devolve um **`Comando`** (ver `SiTefCommand`) dizendo o que fazer: exibir mensagem, coletar campo, mostrar menu, sim/não, ou gravar um campo de resultado (`Comando = 0`).
4. `run()` traduz cada comando em um callback do `InteractionHandler` via `dispatchCommand()` (o `switch` por comando). Para coletas, a resposta do handler é escrita de volta no `buffer` e o parâmetro `Continua` controla a navegação: `0` prossegue, `1` volta (`'voltar'`), `-1` encerra (`'cancelar'`).
5. Quando o retorno ≠ `10000`, o loop acaba e esse valor é o código de resultado (`0` = sucesso).
6. `result.confirmar()` / `result.desfazer()` → `FinalizaTransacaoSiTefInterativo`.

Callbacks de coleta não implementados assumem `'cancelar'` por padrão — isso é proposital para o loop **nunca travar** esperando input que não virá.

**Erro lançado por callback = abort limpo.** A chamada de `dispatchCommand()` no loop é envolvida em `try/catch`. Se um callback lançar, `run()` chama `abortInteractive()` (envia `Continua = -1`/`Encerra` em loop até a DLL parar de retornar `10000`, com cap de 100 iterações) para **não deixar a transação pendente no SiTef**, e então **rejeita** a Promise de `transacao()` com erro claro (a exceção original em `.cause`). Isso evita que um throw vaze no meio do loop e vire `unhandledRejection`. Cancelamento normal é via retorno `'cancelar'` de um callback — não feche recursos (ex.: `readline`) por baixo do loop.

## Detalhes não-óbvios (fáceis de quebrar)

- **As DLLs não são distribuídas no pacote.** O consumidor informa a pasta via `dllDir` (ou `dllPath`) no construtor — `loadCliSiTef` lança erro se nenhum for passado. O pacote publicado (campo controlado por `.npmignore`) contém só `dist/`. As DLLs de teste local ficam em `dlls/clisitef-<versão>-{32,64}` mas são `.npmignore`d.
- **32 vs 64 bits = `process.arch`, não a arquitetura do Windows.** O `koffi` carrega a DLL *dentro* do processo Node. Node x64 → `CliSiTef64I.dll`; Node ia32 → `CliSiTef32I.dll`. Um processo não carrega a DLL da outra arquitetura. `native.ts` adiciona o diretório das DLLs ao `PATH` para resolver as dependências (`libcurl*`, `libemv*`, `QREncode*`), que devem estar na mesma pasta.
- **Convenção de chamada `__stdcall`** em todos os protótipos. Irrelevante em x64, mas obrigatória para a build de 32 bits — não remover.
- **Out-params do `ContinuaFuncaoSiTefInterativo`** são passados como `Int32Array(1)` / `Int16Array(1)` (não arrays JS comuns), e o `buffer` é um `Buffer` Node compartilhado (in/out).
- **Encoding Latin-1 / Windows-1252** em toda string que cruza a fronteira FFI (acentuação). Sempre usar os helpers de `encoding.ts` (`toCString`/`fromCBuffer`/`writeCString`) — nunca passar JS string direto a um `char*`.
- **Formato do `Valor`**: separador decimal **vírgula** com 2 casas (R$10,50 → `"10,50"`). `formatValor` converte número→string nesse formato; string é repassada verbatim. **Não** é em centavos.
- **`dataFiscal` = `AAAAMMDD`, `horaFiscal` = `HHMMSS`** (default: agora).
- **Confirmação é obrigatória**: transações de cartão ficam *pendentes* no SiTef até `confirmar()` (após imprimir o comprovante) ou `desfazer()`.
- **Pinpad**: display de 16 colunas/linha, quebra de linha com `|`, sem centralização nativa (`centralizarPinpad()` faz via espaços).
- **`CliSiTef.ini`** é lido do diretório de trabalho do processo (config de porta do pinpad, logs, homologação).

## Fontes da verdade

Os nomes/protótipos das funções foram extraídos dos símbolos exportados da própria DLL e confirmados na documentação da Software Express (links no README.md) e no código do ACBr. Ao alterar bindings, validar contra a tabela oficial, não contra memória.
