# Como publicar o app e ligar a nuvem

Você faz isto uma vez. Precisa de uma conta Google, uma conta no GitHub e do [Git](https://git-scm.com) no computador.
O nome dos botões do Firebase pode mudar um pouco.

## 1. Criar o projeto

1. Entre em <https://console.firebase.google.com> e crie um projeto no plano grátis (Spark). Pode desligar o Google Analytics.
2. Em **Firestore Database**, crie o banco no modo **produção**. Para ficar no Brasil, escolha `southamerica-east1` (São Paulo). O local não pode ser trocado depois.
3. Em **Authentication > Método de login**, ative **E-mail/senha**.
4. Em **Authentication > Usuários**, adicione o e-mail e a senha de quem vai usar o app.
5. Em **Authentication > Configurações > Ações do usuário**, desligue a criação de contas. Assim, só você cria contas.

## 2. Preencher o config.js

1. Em **Configurações do projeto > Seus apps**, adicione um app **Web**.
2. Copie `apiKey` e `projectId` para o arquivo `app/config.js`.

Esses dois valores não são senhas. Quem protege os dados são o login e as regras do arquivo `firestore.rules`.

O `apiKey` começa com `AIza`. Se algum valor estiver errado, o GitHub não publica e mostra um aviso.

## 3. Proteger o banco

Sem este passo, o app entra na conta, mas não sincroniza.

1. No Firebase, abra **Firestore Database > Regras**.
2. Apague o que estiver lá e cole todo o conteúdo do arquivo `firestore.rules`.
3. Clique em **Publicar**.

## 4. Publicar pelo GitHub

1. Em <https://github.com/new>, crie um repositório vazio, sem README. No plano grátis, ele precisa ser **público**. Isso deixa o código visível para todos, mas não os dados dos clientes.
2. No repositório, abra **Settings > Pages**. Em **Source**, escolha **GitHub Actions**.
3. Abra o terminal na pasta do projeto. Troque `USUARIO` e `REPOSITORIO` e rode:

```
git init -b main
git add .
git commit -m "Primeira versão"
git remote add origin https://github.com/USUARIO/REPOSITORIO.git
git push -u origin main
```

4. Na aba **Actions**, espere a publicação ficar verde.
5. O app estará em `https://USUARIO.github.io/REPOSITORIO/`.

Se o Git pedir seu nome, rode `git config user.name "Seu nome"` e `git config user.email "seu e-mail"`. Em repositório público, o e-mail fica visível; em **Settings > Emails**, o GitHub oferece um e-mail que esconde o seu.

O GitHub pode avisar que achou uma chave do Google. É o `apiKey`, que pode ser público. Para limitar o uso dele, abra <https://console.cloud.google.com/apis/credentials>, escolha a chave e, em **Sites**, permita só `https://USUARIO.github.io/*`.

## 5. Levar os dados atuais

1. Abra o app antigo (`meu-servico-atualizado.html`), no navegador onde estão os dados.
2. Em **Ajustes**, toque em **Exportar backup**.
3. Abra o endereço novo **no computador** e entre na conta, pelo botão da nuvem.
4. Em **Ajustes**, toque em **Importar backup** e escolha o arquivo.
5. Espere aparecer **Sincronizado**. Só depois entre na conta pelo celular.

A partir daí, use só o app novo. O antigo não sincroniza.

## 6. Instalar

- **Android (Chrome):** menu > **Instalar app** ou **Adicionar à tela inicial**.
- **iPhone (Safari):** **Compartilhar > Adicionar à Tela de Início**. Abra pelo ícone e só então entre na conta, porque o ícone não usa os dados do Safari.
- **Computador (Chrome ou Edge):** ícone de instalar na barra de endereço.

Abra uma vez com internet. Depois, funciona sem.

## Para atualizar o app

Depois de mudar os arquivos, rode:

```
git add .
git commit -m "O que mudou"
git push
```

O GitHub publica sozinho. A mudança aparece depois de fechar e abrir o app. Se mudar o `firestore.rules`, repita o passo 3.

## Avisos no celular (opcional)

Com isto, o app avisa no celular, mesmo fechado, os atendimentos de hoje e amanhã, o que está a receber, garantias vencendo e orçamentos sem resposta. Quem manda é o GitHub, a cada 10 minutos, de graça. Depende da nuvem já configurada.

1. **Regras:** copie o conteúdo de `firestore.rules` e publique em **Firestore Database > Regras** (há uma regra nova para o cadastro dos avisos).
2. **Chave do servidor:** no Firebase, abra **Configurações do projeto > Contas de serviço** e clique em **Gerar nova chave privada**. Vai baixar um arquivo `.json`.
3. **Segredos no GitHub:** em **Settings > Secrets and variables > Actions > New repository secret**, crie dois:
   - `FIREBASE_SERVICE_ACCOUNT`: cole **todo** o conteúdo do arquivo `.json`.
   - `VAPID_PRIVATE_KEY`: a chave privada dos avisos (a pública já está no `app/config.js`, campo `vapid`).
4. **Testar:** na aba **Actions**, escolha **Avisos**, clique em **Run workflow**, marque **Enviar agora** e rode. No log deve aparecer "Enviados: 1" (ou mais).
5. **Em cada aparelho:** abra o app, entre na nuvem, vá em **Ajustes > Avisos no celular** e toque em **Ativar avisos neste aparelho**. No iPhone o app precisa estar instalado na tela inicial (iOS 16.4 ou mais novo).

O app manda ao servidor só uma lista curta (nome do cliente, data e valor), no seu cadastro, que só você lê. O log do GitHub é público, mas o programa não escreve nomes nem valores nele.
Para trocar as chaves, rode `node avisos/gerar-chaves.mjs`, ponha a pública em `app/config.js`, a privada no segredo `VAPID_PRIVATE_KEY`, e ative os avisos de novo em cada aparelho.
O GitHub desliga agendamentos de repositórios sem atividade por 60 dias. Se isso acontecer, reative em **Actions > Avisos**.
