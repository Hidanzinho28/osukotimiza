# OSUK — Site completo com Pix BetterSell

## Atualizar GitHub e Vercel

1. Extraia OSUK-BetterSell-completo.zip. Envie TODO o conteúdo da pasta OSUK-BetterSell para a raiz do mesmo repositório privado no GitHub. Não envie apenas o ZIP nem uma pasta adicional envolvendo os arquivos. Não precisa criar outro projeto.
2. Vercel: Framework Preset Other, Root Directory raiz, Output Directory public, Build Command vazio, instalação padrão das dependências.
3. Na BetterSell, ative a carteira da loja. Na aba API, gere uma chave com read:wallet e write:wallet. Esta integração não precisa de aprovação manual de pedidos, saques nem acesso aos produtos.
4. Vercel → Settings → Environment Variables → Production: cadastre BETTERSELL_API_KEY com a chave da BetterSell. Não coloque a chave no GitHub, em public/config.js ou no chat. Nenhuma chave real está incluída neste pacote.
5. Faça Redeploy. Abra /api/health: provider deve ser BetterSell. configuration_present confirma apenas que a variável existe, não a validade da chave nem a ativação da carteira.

Este pacote está ajustado para https://osukgames.vercel.app. Após publicar, confira https://osukgames.vercel.app/api/health. Se existir a variável opcional APP_URL com o domínio antigo, altere-a para https://osukgames.vercel.app ou remova-a para usar o domínio de produção fornecido pela Vercel. Root Directory deve ficar na raiz; apenas Output Directory é public. api/ e osuk-server/ ficam fora de public/.

A pasta contém public/, api/, osuk-server/, package.json, package-lock.json, vercel.json, .gitignore, .env.example e README.md. Não envie node_modules nem arquivos .env com segredos. O catálogo de entrega deve ficar em repositório privado.

## Compra e entrega

Cliente escolhe o pack → informa e confirma o e-mail → gera Pix → paga → aguarda a confirmação ou usa Atualizar pagamento → Acessar pack → chat com tutorial passo a passo e download do pack correspondente. O foguete de aprovação e as demais páginas, imagens, animações e recursos do site continuam no pacote.

Uma variável obrigatória para novas compras: BETTERSELL_API_KEY. As integrações anteriores continuam presentes apenas para recuperar recibos antigos; preserve as chaves anteriores se houver pedidos a recuperar. O navegador não reutiliza um recibo de outro provedor em novas compras BetterSell e oferece Consultar compra anterior.

## Contrato da API

Base fixa https://bettersell.com.br/api/wallet, cabeçalho X-API-Key. POST /pix envia amount em REAIS (35.90, 22.90, 17.90), description exclusiva da compra e idempotency_key UUID. payer é opcional na documentação e não é inventado. O e-mail identifica a compra no recibo criptografado OSUK; não é enviado como pagador fictício.

GET /pix/{id} consulta a cobrança na fonte antes de liberar os links. O servidor valida ID, descrição e valor do pack; paid deve ser boolean true e terminal true. EXPIRED, CANCELED, FAILED e REFUNDED bloqueiam a entrega, mesmo em respostas contraditórias. A criação de um Pix não aprova o pedido: até uma resposta POST de cobrança reaproveitada e paga precisa ser confirmada por GET.

O recibo criptografado é salvo antes da criação e guarda o UUID. Repetir a tentativa com o mesmo e-mail, na mesma sessão, mantém o mesmo idempotency_key e recupera a cobrança existente. Após obter o ID, novas consultas usam GET. Não crie uma tentativa nova para repetir um erro: conserve a sessão e o e-mail. A proteção depende também do comportamento idempotente documentado pela BetterSell; não prometemos retenção eterna da chave no provedor.

## Carteira e taxa

Este fluxo gera uma cobrança que credita a CARTEIRA da loja BetterSell, como Adicionar saldo no painel. Não cria pedido no catálogo BetterSell e não dispara os webhooks order.approved da loja. O pedido e o chat são geridos pelo site OSUK.

A documentação informa que o pagador cobre a taxa da carteira (coverFee). O checkout avisa isso antes de gerar o Pix. Quando o campo 54 do código Pix informa o valor final, ele é mostrado como Total no banco, sem estimar taxas. Se o código não informar esse valor, o cliente deve conferir o total no aplicativo do banco. O preço do pack e o valor recebido na carteira são conferidos separadamente do total pago.

A documentação BetterSell menciona GoatPay como infraestrutura da carteira. A chave usada aqui é da BETTERSELL, não da GoatPay. Esta migração não comprova que a conta/carteira está habilitada nem garante ausência de falhas nesse serviço subjacente.

## Confirmação e acesso

Não precisa cadastrar banco ou webhook para esta versão. A página aberta consulta a cada 60 segundos por até 10 minutos, pausa em segundo plano e permite atualização manual. Não libera entrega a partir de parâmetro da URL, retorno do checkout ou mensagem enviada pelo navegador. Não há aprovação manual via API admin.

O recibo de acesso dura 30 dias, é criptografado com segredo derivado da chave do servidor e fica no sessionStorage da aba. Até 10 recibos anteriores podem ser preservados para recuperação. Trocar a chave invalida esses recibos. Perder a sessão exige suporte. Não existe envio ou recuperação por e-mail integrado: pack e tutorial são entregues no chat.

Não fazemos saques ou transferências. O saldo e os repasses são administrados pelo lojista no painel BetterSell. Links Drive/YouTube podem ser compartilhados depois de recebidos; a integração não transforma esses arquivos em downloads com autenticação própria. Após reembolso, novas consultas bloqueiam a entrega, mas não revogam links já recebidos.

## Diagnóstico

wallet_not_activated (404): ative a carteira. wallet_locked (403): confira a carteira no painel/suporte BetterSell. HTTP 401: chave não aceita. HTTP 403: confira read:wallet e write:wallet. HTTP 429: aguarde. HTTP 500 ou falha de comunicação: tente novamente com o mesmo e-mail e a mesma sessão, conservando a chave de idempotência. Os logs mostram só provedor, operação, HTTP e código, sem credenciais, e-mail ou corpo bruto.

Todos os testes foram offline, com respostas simuladas da API. Não foi criada cobrança real nem efetuado pagamento. A publicação, a chave válida e a carteira ativa ainda precisam ser configuradas nas suas contas.

Documentação oficial consultada: https://docs.bettersell.com.br/
