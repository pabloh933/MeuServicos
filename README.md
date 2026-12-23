# Meu Serviço

Aplicativo para profissionais de TI que prestam serviços a clientes. Ele reúne agenda, clientes, orçamentos e financeiro em um só lugar, para substituir planilhas e outros controles separados.

Ele funciona no celular e no computador, pode ser instalado e abre sem internet. Com a nuvem ligada, os mesmos dados aparecem em todos os aparelhos.

## Arquivos

| Arquivo | Para que serve |
| --- | --- |
| `app/` | O aplicativo atual |
| `PUBLICAR.md` | Passo a passo para publicar e ligar a nuvem |
| `.github/workflows/publicar.yml` | Publica o app no GitHub Pages |
| `firebase.json`, `firestore.rules`, `firestore.indexes.json` | Configuração da nuvem |
| `avisos/`, `.github/workflows/avisos.yml` | Servidor dos avisos no celular |
| `tests/`, `.github/workflows/seguranca.yml` | Testes do app, das regras do banco e vigia de segurança semanal |

## Como começar

1. Publique o app seguindo o [PUBLICAR.md](PUBLICAR.md).
2. Abra o endereço, instale e entre na conta pelo botão da nuvem.
3. Em **Ajustes**, informe seu nome e sua chave Pix.
4. Em **Clientes**, toque em **+** e cadastre o primeiro.

Sem a nuvem ligada, o app funciona, mas os dados ficam só naquele aparelho. Limpar os dados do navegador apaga tudo.

## Nuvem

- Tudo é salvo primeiro no aparelho. Sem internet, as mudanças ficam na fila e são enviadas depois.
- O aparelho só envia com o app aberto. Com o app aberto, procura novidades a cada 30 segundos.
- O botão da nuvem mostra a situação: sincronizado, sem internet, falha.
- Com uma janela aberta, o app espera ela fechar para atualizar os dados.
- Se dois aparelhos mudarem campos diferentes do mesmo registro, as duas mudanças ficam. No mesmo campo, vale a última enviada.
- Se um edita e o outro exclui, a edição fica.
- Se dois aparelhos criarem o mesmo número de OS sem internet, uma delas recebe outro número e o app avisa.
- Só uma aba por vez usa os dados no mesmo navegador.

## Como funciona no dia a dia

1. **Cadastre o cliente.**
2. **Crie o orçamento** e envie pelo WhatsApp.
3. **Se o cliente aceitar**, toque em **Aprovar e agendar**. O formulário de atendimento abre já preenchido; o orçamento vira "Aprovado" quando você salva.
4. **Faça o serviço.** Use **Abrir OS** para anotar o diagnóstico e colher assinaturas. Registre os gastos e as fotos.
5. **Conclua o atendimento** e registre o pagamento.
6. **Emita o recibo** e acompanhe o resultado no Financeiro.

Também é possível agendar direto, sem orçamento.

## O que o aplicativo faz

### Painel

Tela inicial com o próximo atendimento, os valores principais, o saldo de 30 dias, as etapas da bancada e os próximos 7 dias.

### Agenda

- Calendário com os dias que têm serviço, os feriados nacionais e os pontos facultativos. Feriados estaduais e municipais não aparecem.
- Avisos no topo: pagamentos atrasados e orçamentos sem resposta.
- Régua que mostra os horários ocupados do dia.
- Atendimentos com duração e local (no cliente, remoto ou na bancada).
- Alerta ao marcar em feriado ou em horário ocupado.
- Gastos lançados já no agendamento ou depois.
- Repetição semanal, a cada 2 semanas ou mensal.
- Pagamento total, parcial ou em até 24 parcelas mensais.
- Mensagens de WhatsApp para confirmar, avisar que está pronto e cobrar.
- Fotos, recibo e reabertura de serviços encerrados.

### Fila de OS

Há duas formas de ver as ordens de serviço:

- **Quadro:** só as abertas, em colunas por situação. No computador, arraste o cartão para mudar a situação. No celular, abra a OS para mudar.
- **Lista:** todas as OS, com filtros.

As duas têm busca.

### Ordem de serviço (OS)

Cada atendimento recebe um número de OS. Nela ficam:

- problema, diagnóstico, solução e tempo trabalhado;
- situação: agendado, em diagnóstico, esperando peça, esperando aprovação ou pronto para retirar;
- estado do aparelho, acessórios e autorização para apagar dados;
- assinaturas na entrada e na entrega;
- lucro previsto e garantia.

A garantia começa no dia da conclusão. Se o cliente voltar dentro do prazo, o formulário oferece a opção "Retorno em garantia", com valor zero.

### Clientes

- Cadastro com telefone, endereço e observações, e busca por nome, telefone ou cidade.
- Equipamentos com modelo, número de série e histórico de consertos.
- Ficha com serviços e total faturado.
- Atalhos para WhatsApp e Google Maps.

O "total faturado" soma os serviços concluídos, mesmo não pagos.

### Orçamentos

- Itens com quantidade, custo e preço de venda. O cliente não vê o custo.
- Desconto em reais ou porcentagem, e data de validade.
- Envio e lembrete por WhatsApp.
- Edição enquanto o orçamento não for aprovado.
- Ao aprovar, as peças ficam prontas para serem lançadas como gasto.

### Financeiro

- Entradas, gastos e saldo do mês, além do saldo geral.
- Número de serviços concluídos e valor médio dos serviços pagos (ticket médio).
- Lista de valores a receber, com destaque para atrasos e botão de cobrança por WhatsApp.
- Na lista **A receber**, marque as contas com a caixa de seleção (ou **Selecionar todas**). A barra no fim da lista mostra quantas estão marcadas e a soma. **Marcar como pago** registra todas as marcadas como recebidas hoje e tem **Desfazer**.
- Categorias de gasto: Peças e equipamentos, Licenças e software, Deslocamento, Ferramentas, Internet e telefonia, Alimentação e Outros. Gastos antigos mantêm a categoria original.
- Relatórios dos últimos 6 meses com movimento, gastos por categoria (todo o período) e lucro por cliente e por tipo de serviço.

Parcelas futuras só entram no saldo quando você toca em **Receber**. Se o cliente pagar antes, as parcelas que sobrarem são reduzidas ou removidas automaticamente. Parcelas mensais que cairiam num dia inexistente vão para o último dia do mês.

## Backup

Em **Ajustes**, use **Exportar backup** para baixar um arquivo `.json`. Para recuperar os dados, use **Importar backup**.

- A importação **substitui** os dados atuais. Com a nuvem ligada, substitui em todos os aparelhos.
- O backup inclui tudo, até fotos e assinaturas. Backups antigos, sem fotos, ainda funcionam e não apagam as fotos atuais.
- Se não houver espaço para restaurar, nada é alterado.
- O arquivo contém dados de clientes e não tem senha. Guarde em local seguro.
- O aplicativo mostra um lembrete se o último backup tiver 7 dias ou mais.

A nuvem não substitui o backup: uma exclusão por engano também chega aos outros aparelhos.

## Internet e privacidade

A internet é usada para:

- sincronizar com o Firebase (Google), se a nuvem estiver ligada: vão todos os dados, inclusive fotos e assinaturas;
- abrir o WhatsApp, que recebe o telefone e a mensagem do cliente;
- buscar um endereço no site ViaCEP, que recebe o CEP, só quando você toca em **Buscar**;
- abrir o Google Maps, que recebe o endereço do cliente.

Cada conta só acessa os próprios dados na nuvem. Quem administra o projeto no Firebase também consegue vê-los. O login protege a nuvem, mas não tranca o app: quem usar o aparelho desbloqueado vê os dados. Em aparelho de outra pessoa, use **Sair e apagar deste aparelho**.

## Segurança

- **Login e senha** ficam no Firebase Authentication, que guarda a senha embaralhada, limita tentativas e faz o link de redefinição expirar.
- **Banco:** `firestore.rules` só deixa cada conta ler e gravar os próprios registros, no formato certo. Mudou o arquivo? Publique de novo no Firebase.
- **App:** a política no topo do `index.html` (Content-Security-Policy) só permite falar com o Firebase e o ViaCEP. Serviço novo precisa entrar nela.
- **Segredos** ficam só em **Settings > Secrets** do GitHub. O `apiKey` e a chave `vapid` do `config.js` são públicos por natureza.
- **Vigia:** toda segunda, o GitHub procura segredos no histórico, dependências com falha, ataca as regras num simulador e tenta entrar no banco sem login. Se algo falhar, chega um e-mail.

## Limitações atuais

- Uma conta por pessoa. Não há equipe com permissões diferentes.
- O plano grátis do Firebase tem limite diário de leituras e gravações, e 1 GB no total.
- Os textos e assinaturas têm limite de cerca de 5 MB por aparelho. As fotos ficam separadas e usam o espaço do aparelho.
- O WhatsApp usa o código do Brasil (55).
- As mensagens de WhatsApp abrem prontas, mas é você quem envia.
- Não guarde senhas de clientes: os dados não são protegidos.
- Excluir um cliente apaga tudo que está ligado a ele, inclusive lançamentos financeiros.

## Para quem vai mexer no código

Feito com HTML, CSS e JavaScript puros, sem bibliotecas nem etapa de build. Tela e regras estão em `app/index.html`; fotos e nuvem, em `app/sync.js`; o uso sem internet, em `app/sw.js`. O GitHub troca `VERSION` no `sw.js` a cada publicação.

### Onde os dados ficam

| Lugar | Conteúdo |
| --- | --- |
| `localStorage`, chave `ms_data` | Todos os dados, exceto as fotos (objeto `S`) |
| `localStorage`, chave `ms_auth` | Conta conectada |
| IndexedDB `meu-servico`, `photos` | Fotos em JPEG, até 900 px no lado maior (lista `PH`) |
| IndexedDB `meu-servico`, `kv` | O que já foi sincronizado |
| Firestore, `users/{conta}/items` | Um documento por registro: `j` (conteúdo), `del` (excluído), `t` (hora do servidor) |

O objeto `S` tem estas partes:

| Campo | Conteúdo | Valores importantes |
| --- | --- | --- |
| `clients` | Clientes | |
| `appts` | Atendimentos, ligados ao cliente por `clientId` | `status`: `pending`, `diag`, `part`, `approval`, `ready`, `done` ou `cancel` |
| `fin` | Lançamentos, que podem ter `apptId` ou `clientId` | `type`: `in` ou `out`; `pend: true` indica valor a receber |
| `quotes` | Orçamentos, ligados ao cliente por `clientId` | `status`: `open`, `ok` ou `no` |
| `equips` | Equipamentos dos clientes | |
| `meta` | Ajustes | `biz`, `pix`, `lastBackup`, `nextOs` (próximo número de OS) |

### Como o código se organiza

O padrão é: alterar `S`, chamar `save()` para gravar e `render()` para redesenhar a tela.

| Funções | O que fazem |
| --- | --- |
| `vPainel`, `vAgenda`, `vOS`, `vClientes`, `vQuotes`, `vFin` | Montam as seis telas |
| `migrate` | Atualiza dados antigos para o formato atual |
| `openOS`, `signOS`, `printOS` | Cuidam da ordem de serviço |
| `conflicts`, `warrEnd` | Acham choques de horário e o fim da garantia |
| `formClient`, `formAppt`, `formQuote`, `formFin` | Abrem os formulários de criação |
| `finish`, `formReceive`, `receive` | Concluem serviços e registram pagamentos |
| `recd`, `expOf` | Somam o recebido e listam os gastos de um serviço |
| `trimPend` | Impede que as parcelas passem do que falta receber |
| `holidays` | Calcula os feriados de um ano |
| `photos`, `receipt` | Cuidam das fotos e dos recibos |
| `Cloud.sync` (`pull`, `receive`, `push`) | Recebem, juntam e enviam as mudanças |
| `backup`, `restoreBackup` | Exportam e importam os dados |

### Interface

- **Cores e fontes:** ficam no início do CSS. O tema claro está em `:root` e o escuro em `data-theme=dark`.
- **Identidade:** as cores vêm dos pares do cabo de rede (padrão T568B).
- **Movimento:** usa recursos do próprio navegador e respeita a opção de reduzir animações do sistema. Navegadores antigos mostram as telas sem alguns efeitos.
- **Desfazer:** `snapshot()` guarda o estado antes de excluir. Vale até a próxima alteração.
- **Ícones:** são desenhos SVG na lista `ICONS`. Use `ico('nome')`.
- **Campos:** use `inp`, `money`, `whole`, `sel`, `area` e `seg`. Leia valores em reais com `num()`.
- **Janelas:** use `openSheet` (formulários), `ask` (perguntas) e `toast` (avisos rápidos). Não use `alert`, `confirm` ou `prompt`.

Textos digitados pelo usuário devem passar por `esc()` antes de entrar no HTML, para evitar a execução de código indevido.
