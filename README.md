# OSUK — Site inteiro com PurinCash, pronto para Vercel

Atualização de domínio (14/11/2026): o painel passou para https://purin.cash/dashboardv2 e as cobranças passam por https://api.purin.cash/v1. Em um projeto existente, mantenha PURINCASH_API_KEY se sua chave continuar válida. Trocar a chave invalida os recibos antigos desta versão.

## Só uma variável obrigatória

1. Extraia OSUK-PURINCASH-COMPLETO.zip. Envie TODO o conteúdo da pasta OSUK-PURINCASH-PRONTO à raiz de um repositório privado no GitHub. Deve aparecer public/, api/, osuk-server/, scripts/, package.json e vercel.json. Não envie apenas o ZIP nem apenas public/.
2. Importe o repositório na Vercel. Mantenha Root Directory na raiz. O arquivo vercel.json configura instalação, build e Output Directory public automaticamente. O domínio é reconhecido automaticamente: não precisa editar o código, cadastrar APP_URL ou definir URL de callback.
3. PurinCash → Equipe & API → Developer API, em https://purin.cash/dashboardv2: gere uma chave de PRODUÇÃO ps_live_. Cadastre-a em PURINCASH_API_KEY nas variáveis de ambiente do projeto Vercel. Cole somente a chave, sem Bearer e sem aspas. Não envie a chave no GitHub, config.js, prints ou chat.
4. Clique em Deploy. Se a variável foi adicionada depois, faça Redeploy. No domínio publicado, /api/health deve responder provider PurinCash e configuration_present. Isso verifica presença/prefixo da chave, não sua validade ou uma compra real.

Novas compras dependem somente de PURINCASH_API_KEY, com conta PurinCash apta a cobrar. Não precisa cadastrar produtos na PurinCash, banco, webhook ou credenciais de gateways anteriores. A chave ps_test_ é recusada nesta loja, para impedir que uma confirmação simulada libere packs reais. O build funciona sem chave; o pagamento fica indisponível até cadastrar a chave correta.

## Site preservado

Todas as 8 páginas, imagens, logo animada, favicon, packs e preços, descontos, cronômetro, avaliações, Discord, gráfico de FPS, formulário de e-mail, Pix, foguete e chat de entrega permanecem. O fluxo continua: escolha do pack → confirmação do e-mail → QR Code e copia e cola → aprovação consultada → Acessar pack → tutorial e download do pack comprado.

Ultra R$35,90 = 3590 centavos; Valorant R$22,90 = 2290; Completo R$17,90 = 1790. A taxa da plataforma é tratada na conta PurinCash; o pacote cobra o preço informado, sem acrescentar taxa obrigatória da carteira BetterSell.

## Contrato da API

Base fixa https://api.purin.cash/v1. Autenticação Authorization: Bearer com a chave do servidor. POST /charges envia valueCents, description, customer.email, customer.externalId e metadata como STRING JSON. Não envia método de pagamento, produto, subconta ou parâmetros de outro gateway. customer.externalId e metadata associam a cobrança ao pedido OSUK, não inventam dados de pagador.

A resposta de criação precisa ter paymentId psc_, status pending, amountCents correto, currency BRL, environment live, pix.brCode válido e expiresAt. A criação nunca libera o produto. GET /charges/{paymentId} precisa confirmar paid com valor, ID, descrição, cliente e metadata correspondentes. pending aguarda, expired/cancelled cancela e refunded bloqueia; erro ou status desconhecido não libera arquivos. environment sandbox e cobranças simuladas são recusados. Não existe endpoint de simular pagamento neste projeto.

O QR PNG é calculado localmente a partir do brCode real retornado pela PurinCash. Não geramos chave Pix aleatória, prazo inventado nem confirmação fictícia. O valor embutido no código, quando presente, é conferido. GET /charges/{id} não documenta brCode na resposta: o código e o vencimento são preservados dentro do recibo autenticado e criptografado. Atualizar/reabrir a página com acesso válido conserva o mesmo Pix pendente.

## Tentativas incertas

POST /charges NÃO documenta idempotência. Por isso o servidor não envia Idempotency-Key nem idempotencyKey inventados e não repete a criação automaticamente. A identificação da tentativa fica salva antes da chamada; depois de receber o ID, usar o mesmo recibo apenas consulta a cobrança.

Se a resposta da criação se perder, o site bloqueia a repetição automática e pede conferência no painel/suporte. Após conferência, Começar nova compra reinicia explicitamente a compra, preservando o acesso anterior, sem criar cobrança por si só. Não associe pedidos pela coincidência do valor. Não há garantia global contra requisições simultâneas feitas fora do fluxo do site; para alto volume, adicione armazenamento persistente e controle de concorrência antes de escalar.

## Confirmação e limitações

Para exigir só uma variável, a página consulta autenticamente a API a cada 60 segundos por até 10 minutos enquanto está visível e oferece Atualizar pagamento manual. Não existe webhook ativo nem banco de dados nesta versão. A PurinCash recomenda usar webhook assinado junto da reconciliação; isso é uma evolução posterior com persistência e segredo do webhook. Não se promete entrega em segundo plano ou por e-mail.

E-mail identifica a compra e é enviado à PurinCash em customer.email. O conteúdo é entregue no chat. Recibos criptografados osukr1_ ficam em sessionStorage da aba, duram 30 dias e incluem o BR Code da compra; não guardam e-mail em texto. Até 10 acessos anteriores podem ser preservados para consulta. Trocar a chave invalida esses recibos. Perder a sessão exige suporte; não há recuperação por e-mail integrada. Preços do recibo preservam o valor cobrado em pedidos anteriores.

Novas compras usam PurinCash. A consulta de recibos de gateways legados da versão anterior continua disponível se a credencial correspondente estiver configurada. Compras BukioPay continuam no projeto anterior e não são migradas automaticamente. Preserve o projeto anterior se houver clientes com pedidos/acessos dele. Não remova suas chaves anteriores antes de recuperar esses pedidos.

O catálogo de tutorial e Drive fica no servidor, por isso o repositório deve ser privado. Links recebidos podem ser compartilhados depois de liberados; não há autenticação própria nos arquivos Drive/YouTube. Após reembolso, novas consultas bloqueiam a entrega, mas não revogam URLs já recebidas. Saques, transferências, assinaturas e subcontas não são usados.

## Erros e diagnóstico

/api/health: configuration_required pede PURINCASH_API_KEY; production_key_required pede ps_live_. HTTP401 significa chave recusada/revogada; confira validade e se copiou sem aspas. HTTP400 indica dados ou valor mínimo recusado; verifique o mínimo da conta. HTTP403 exige conferir permissões/verificação no painel. HTTP404 indica cobrança não encontrada naquela conta. HTTP429 pede espera. HTTP500/502/503 ou timeout exigem conferência antes de nova cobrança.

O corpo de erro da PurinCash é texto livre em error. Não repassamos esse corpo bruto ao cliente nem aos logs, para não expor credenciais/dados pessoais. Logs registram provedor, etapa e HTTP; o suporte deve correlacionar a tentativa no painel por descrição/metadata. O site não resolve falhas internas do serviço ou bloqueios da conta.

## Validação

Testes offline cobrem três preços, Bearer, QR válido, preservação do Pix em recarga, aprovação por GET, valor/ID/metadata/cliente divergentes, sandbox, expiração, reembolso, recibo adulterado, resposta perdida e bloqueio de repetição. Nenhuma cobrança real foi criada e nenhuma chave foi solicitada. O funcionamento com sua conta ainda precisa ser verificado após publicar e cadastrar a chave.

Fontes oficiais:
- https://docs.purin.cash/guias/autenticacao
- https://docs.purin.cash/api-reference/cobrancas/create-charge
- https://docs.purin.cash/api-reference/cobrancas/get-charge
- https://docs.purin.cash/guias/pix
