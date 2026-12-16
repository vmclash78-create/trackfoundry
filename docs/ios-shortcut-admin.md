# Publicação Inicial do Atalho iOS (TrackFoundry)

Por exigência de segurança da Apple (iOS 15+), todo atalho instalável em um toque precisa ser **assinado e publicado pelo aplicativo Atalhos (Shortcuts)** em um dispositivo Apple (iPhone, iPad ou Mac conectado a uma conta iCloud) para gerar um link oficial `https://www.icloud.com/shortcuts/...`.

Este documento descreve a especificação completa do atalho que o administrador deve montar **uma única vez** para gerar o link oficial do iCloud e ativar o botão **Usar no iPhone (Atalho iOS)** na interface web.

---

## 1. Especificação completa dos blocos no app Atalhos

Crie um novo atalho chamado **TrackFoundry** no aplicativo **Atalhos** (iPhone, iPad ou Mac) com a sequência abaixo:

1. **Configuração de entrada (Folha de Compartilhamento)**
   - Ative **Mostrar na Folha de Compartilhamento**.
   - Em **Receber**, deixe marcado **URLs** (e opcionalmente *Texto*, pois alguns apps compartilham legenda + link).
   - Em **Se não houver entrada**, escolha **Obter Área de Transferência** (permite executar o atalho também copiando o link e tocando no ícone do atalho).

2. **Detectar a URL automaticamente**
   - **Obter URLs de Entrada** (`Get URLs from Input`) usando a *Entrada do Atalho*.
   - **Obter Item da Lista** -> *Primeiro Item* (salve em variável `LinkRecebido`).
   - **Se `LinkRecebido` não tiver nenhum valor**:
     - **Mostrar Alerta**: `Nenhum link válido foi encontrado.`
     - **Parar Este Atalho**.

3. **Seleção de formato (`auto`, `video`, `audio`, `photo`)**
   - Use **Escolher do Menu** com título `Formato do TrackFoundry`:
     - `Automático` -> Definir variável `FormatoEscolhido` = `auto`
     - `Vídeo (MP4)` -> Definir variável `FormatoEscolhido` = `video`
     - `Áudio (MP3)` -> Definir variável `FormatoEscolhido` = `audio`
     - `Foto / Imagem` -> Definir variável `FormatoEscolhido` = `photo`
   *(Dica: se quiser que o atalho nunca pergunte nada e sempre detecte sozinho, pule o menu e fixe `FormatoEscolhido` = `auto`.)*

4. **Codificar a URL e consultar a API oficial**
   - **Codificar URL** (`URL Encode`): codifique `LinkRecebido` (salve como `UrlCodificada`).
   - **URL** (use a ação URL e insira a variável mágica `UrlCodificada`; não digite os colchetes):
     ```text
     https://trackfoundry.pages.dev/api/shortcut?url=[UrlCodificada]&format=[FormatoEscolhido]&shortcut=1
     ```
   - O parâmetro `shortcut=1` é intencional: a rota `/api/shortcut` do projeto converte erros de validação/resolução em JSON HTTP 200 para facilitar o tratamento dentro do Atalhos. Não o remova.
   - A resposta de sucesso contém `ok`, `platform`, `format`, `kind`, `url`, `downloadUrl`, `filename` e `items[]`. Cada elemento de `items[]` contém `url`, `filename`, `kind` e `downloadUrl`.
   - **Obter Conteúdo de URL** (`GET`) nessa URL.
   - **Obter Dicionário de Entrada** (`Get Dictionary from Input`) no resultado (salve como `RespostaAPI`).

5. **Tratamento de erros da API**
   - **Obter Valor do Dicionário** para a chave `ok` em `RespostaAPI`.
   - **Se `Valor do Dicionário` for `Não` / falso** (ou não existir):
     - **Obter Valor do Dicionário** para a chave `error` em `RespostaAPI`.
     - **Mostrar Alerta** (título `TrackFoundry`, mensagem: valor de `error` ou `"Não foi possível baixar esta mídia."`).
     - **Parar Este Atalho**.

6. **Baixar cada item e salvar no destino correto (`Fotos` ou `Arquivos`)**
   - **Obter Valor do Dicionário** para a chave `items` em `RespostaAPI`.
   - Se `items` estiver vazio/ausente, use os campos de nível superior `downloadUrl`, `filename` e `kind` como um único item. A implementação atual normalmente devolve `items[]`, mas esse fallback evita falhas com respostas de arquivo único.
   - **Repetir com Cada Item** em `items`:
     - **Obter Valor do Dicionário** para a chave `downloadUrl` no `Item de Repetição`.
     - **Obter Valor do Dicionário** para a chave `kind` no `Item de Repetição`.
     - **Obter Conteúdo de URL** (`GET`) em `downloadUrl`. A API entrega os bytes diretamente quando consegue fazer proxy seguro (por exemplo, CDNs de imagens suportadas) e, nos demais casos, redireciona para a URL HTTPS do arquivo. O Atalhos deve consumir a resposta final como arquivo; o nome/MIME podem depender dos cabeçalhos enviados pela CDN.
     - **Se `kind` for exatamente `audio`**:
       - **Salvar Arquivo** (`Save File`) para guardar o MP3 no app **Arquivos** (iCloud Drive / No Meu iPhone). Desative `Perguntar Onde Salvar` somente se você definir previamente uma pasta fixa; caso contrário, deixe o seletor aparecer.
     - **Caso contrário** (`video` ou `photo`):
       - **Salvar no Álbum de Fotos** (`Save to Photo Album` -> *Recentes*).

7. **Confirmação visual opcional**
   - **Mostrar Notificação**: `Mídia salva pelo TrackFoundry!`

---

## 2. Validar e publicar o link oficial no iCloud

1. Antes de publicar, confirme que a variável `VITE_IOS_SHORTCUT_URL` está vazia até existir um link real. O botão do site permanece desabilitado corretamente enquanto isso.
2. Teste o atalho no iPhone pela Folha de Compartilhamento com:
   - Um vídeo/reel público (`video` / `auto`) -> verificar salvamento em **Fotos**.
   - Um pin/foto (`photo` / `auto`) -> verificar salvamento em **Fotos**.
   - Uma música do SoundCloud/YouTube (`audio`) -> verificar salvamento de MP3 em **Arquivos**.
   - Um link inválido/privado -> verificar exibição da mensagem de erro do TrackFoundry.
3. No aplicativo **Atalhos**, toque no botão **Compartilhar** do atalho **TrackFoundry** e escolha **Copiar Link do iCloud**.
4. O link oficial terá o formato:
   ```text
   https://www.icloud.com/shortcuts/<ID_DO_ATALHO>
   ```

---

## 3. Ativar o link no site TrackFoundry

Configure a variável de ambiente de build `VITE_IOS_SHORTCUT_URL` com o link real gerado pela Apple:

- **Cloudflare Pages** (Settings -> Environment Variables -> Production & Preview):
  ```text
  VITE_IOS_SHORTCUT_URL=https://www.icloud.com/shortcuts/<ID_DO_ATALHO>
  ```
- **Ambiente local** (`.env.local` ou `.env`):
  ```env
  VITE_IOS_SHORTCUT_URL="https://www.icloud.com/shortcuts/<ID_DO_ATALHO>"
  ```

Em seguida, faça um novo build/deploy (`bun run build` / deploy no Cloudflare Pages). Assim que `VITE_IOS_SHORTCUT_URL` estiver preenchida com uma URL válida do iCloud, o botão **Instalar no iPhone** abrirá diretamente o instalador nativo do iOS em um clique.

## 4. Experiência de instalação no iPhone

Com a variável publicada, o cartão no TrackFoundry oferece dois caminhos seguros:

1. **Instalar no iPhone** abre o link oficial do iCloud e instala o atalho assinado pela Apple.
2. **Abrir TrackFoundry** usa `shortcuts://run-shortcut?name=TrackFoundry` para abrir diretamente o atalho que já estiver instalado.

O segundo botão não substitui a instalação inicial: o iOS só permite executar atalhos que o usuário já instalou. Mantenha o nome publicado exatamente como **TrackFoundry** para que a abertura direta encontre o atalho.
