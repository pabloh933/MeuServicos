# Meu Dinheiro

App para organizar o dinheiro de casa. Funciona no celular e no computador, com ou sem internet.

## O que dá para fazer

| Tela | Para que serve |
|---|---|
| **Painel** | Ver o saldo de hoje, o que falta pagar e receber e a previsão dos próximos 30 dias. |
| **Contas** | Controlar contas a pagar e a receber, únicas ou repetidas (aluguel, internet, salário). Marque várias contas para ver a soma abaixo do calendário e dar baixa em todas de uma vez. |
| **Extrato** | Ver tudo o que entrou e saiu. Importar o extrato do banco. |
| **Cartões** | Acompanhar faturas, compras parceladas, assinaturas e limite. |
| **Dívidas** | Anotar empréstimos e cheque especial, e montar um plano para quitar. |
| **Planos** | Definir limite de gasto por categoria, criar metas e ver relatórios. |

O botão do olho esconde os valores na tela.

## Cada pessoa tem os próprios dados

Cada pessoa da família entra com seu e-mail e senha. Uma conta não vê nem muda os dados da outra.
Quem usa a mesma conta em dois aparelhos vê os mesmos dados nos dois.

No mesmo aparelho, use um perfil de navegador para cada pessoa.

## Como começar

1. Cadastre suas contas de banco, com o saldo atual.
2. Cadastre cartões e dívidas.
3. Cadastre as contas que se repetem todo mês.
4. Nos **Planos**, defina seus limites de gasto.

## Como o app faz as contas

- **Compra no cartão** conta como gasto no mês da compra. Pagar a fatura não conta de novo.
- **Transferência** entre contas suas não é gasto nem entrada.
- **Previsão de 30 dias** considera que as contas atrasadas serão pagas hoje.
- **Plano para quitar** é uma estimativa. Usa as taxas que você informou e não inclui multas nem tarifas.

## Importar extrato

Aceita arquivos **OFX** e **CSV** baixados do site ou do app do banco. Antes de gravar, o app mostra cada linha, marca as repetidas e reconhece contas que você já tinha anotado. Confira a coluna e o sinal dos valores no CSV, porque cada banco usa um formato.

## Segurança

- Os dados ficam no aparelho e no Firebase da família.
- O app não se conecta ao banco e não pede senha do banco.
- O app não tem senha própria para abrir. Proteja o aparelho com senha.
- Quem administra o projeto no Firebase consegue ver os dados de todos pelo console.
- Faça um backup de vez em quando, em **Ajustes**. O arquivo não é protegido por senha.

## Para quem mantém o código

Não precisa instalar nada nem compilar. É HTML, CSS e JavaScript.

| Arquivo | Conteúdo |
|---|---|
| `app/index.html` | Telas, estilo e regras de cálculo |
| `app/sync.js` | Login e sincronização com o Firebase |
| `app/config.js` | `apiKey` e `projectId` do Firebase |
| `app/sw.js` | Uso sem internet |
| `firestore.rules` | Impede uma conta de acessar os dados da outra |

Para testar no computador: `python -m http.server 8000 -d app` e abra <http://localhost:8000>.

Para publicar, siga o [PUBLICAR.md](PUBLICAR.md).

## Tela de boas-vindas

Ao abrir, o app mostra uma tela com o logo e o nome de quem criou (Pablo Henrique e Adriano Boas). Ela sai ao tocar em **Entrar**, apertar Enter/Espaço/Esc ou sozinha depois de poucos segundos. Para desligar, use **Não mostrar esta tela de novo** na própria tela ou **Ajustes > Tela de boas-vindas**. A escolha vale só para o aparelho em que foi feita.

## Pix nas contas

Ao lançar um gasto que ainda não foi pago, cole o **Pix copia e cola** no campo próprio. O app confere se o código está completo e, se o valor ou o nome do recebedor estiverem vazios, preenche com o que vem no Pix. Na lista de Contas aparece o botão **Pix**, que mostra o **QR Code**, o recebedor e o botão **Copiar código Pix**. Ao pagar, **Já paguei** abre a confirmação de pagamento. O QR Code é gerado no próprio aparelho, sem internet.

## Cartões: recolher, dividir por pessoa e valores

- **Cartões compactos:** a lista mostra cada cartão só com o nome e o total da fatura atual. A **setinha** à esquerda abre a gaveta com limite, mês da fatura, pessoas e compras ali mesmo; tocar no **nome do cartão** abre uma tela só dele (o botão de voltar leva de volta à lista). O botão de setas no topo recolhe ou expande todos. A gaveta fica guardada no aparelho.
- **Pessoas:** em **Pessoas** (menu do cartão ou painel Quem gastou) você cadastra quem divide o cartão. Ao lançar uma compra no cartão, o campo **Quem gastou** coloca a compra na soma da pessoa. Para compras antigas, marque várias e toque em **Quem gastou**, ou use **Atribuir pelos nomes** (acha o nome na descrição ou na categoria).
- **Somas:** cada fatura mostra o total de cada pessoa em botões; tocar em um deles mostra só as compras dela. O painel **Quem gastou** soma por pessoa em todos os cartões, mês a mês. Marcando compras, a soma delas aparece na hora.
- **Valores:** nos campos de dinheiro os números entram pelos centavos e a vírgula aparece sozinha (1234 vira 12,34). Para R$ 135,00, digite 13500.
- **Visual:** cada cartão tem uma cor própria e aparece como um cartão de verdade, com a barra de limite e o total da fatura atual. Na tela do cartão há o anel de limite usado, a fatura atual e a próxima, a faixa colorida com a divisão entre as pessoas e as compras agrupadas por dia, com um avatar colorido de quem gastou.

## Atualizações e versão do app
O app guarda uma cópia no aparelho e só troca por uma nova quando o `VERSION` do `app/sw.js` muda (o fluxo do GitHub faz isso sozinho a cada envio). Em **Ajustes > Versão do app** aparece o código da versão instalada em cada aparelho e o botão **Procurar atualização**. Quando uma versão nova é instalada em segundo plano, aparece o aviso **Nova versão do app instalada** com o botão **Atualizar agora**.

