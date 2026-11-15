'use strict';
const crypto=require('node:crypto');
const rules=require('./payment-rules.cjs');
const {fulfillmentForVerifiedOrder}=require('./fulfillment.cjs');
const states=Object.freeze({pending:'pending',paid:'approved',expired:'cancelled',cancelled:'cancelled',refunded:'refunded'});
const validId=value=>typeof value==='string'&&/^psc_[A-Za-z0-9_-]{1,156}$/.test(value);
const validKey=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
const validPix=value=>typeof value==='string'&&/^000201[\x20-\x7e]{20,4090}$/.test(value);
const isPurinCashToken=value=>typeof value==='string'&&value.startsWith('osukr1_');
function pixAmount(code) {
  for(let offset=0;offset+4<=code.length;) {
    const tag=code.slice(offset,offset+2),size=code.slice(offset+2,offset+4);
    if(!/^\d{2}$/.test(tag)||!/^\d{2}$/.test(size))return null;
    const end=offset+4+Number(size);if(end>code.length)return null;
    if(tag==='54'){const value=code.slice(offset+4,end);return /^\d{1,7}\.\d{2}$/.test(value)?rules.amountCents(Number(value)):NaN;}
    offset=end;
  }
  return null;
}

function createService({env=process.env,fetcher=fetch,clock=Date.now,qrCode}={}) {
  function apiKey() {
    const key=env.PURINCASH_API_KEY?.trim();
    if(!key)throw new rules.PaymentError(503,'Pagamento em configuração. Cadastre PURINCASH_API_KEY na Vercel.');
    // Esta loja entrega arquivos reais. Sandbox não pode liberar produtos reais.
    if(!/^ps_live_[A-Za-z0-9_-]+$/.test(key))throw new rules.PaymentError(503,'Cadastre uma chave de PRODUÇÃO ps_live_ da PurinCash em PURINCASH_API_KEY.');
    return key;
  }
  const secret=()=>crypto.createHmac('sha256',apiKey()).update('OSUK PurinCash receipt v1').digest();
  const reference=p=>'osukr_'+crypto.createHmac('sha256',secret()).update(JSON.stringify([p.pack,p.email,p.key,p.amountCents])).digest('base64url');
  const description=order=>`OSUK | ${rules.products[order.pack].name} | ${order.key}`;
  const metadata=order=>JSON.stringify({orderId:order.id,pack:order.pack,attempt:order.key});
  function unconfirmed(message) {
    const error=new rules.PaymentError(502,message);error.code='PIX_ATTEMPT_UNCONFIRMED';return error;
  }
  function seal(order) {
    const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',secret(),iv);
    const encrypted=Buffer.concat([cipher.update(JSON.stringify(order),'utf8'),cipher.final()]);
    return 'osukr1_'+Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64url');
  }
  function open(token) {
    apiKey();
    try {
      if(typeof token!=='string'||!/^osukr1_[A-Za-z0-9_-]{80,8000}$/.test(token))throw Error();
      const encoded=token.slice(7),bytes=Buffer.from(encoded,'base64url');
      if(bytes.toString('base64url')!==encoded)throw Error();
      const decipher=crypto.createDecipheriv('aes-256-gcm',secret(),bytes.subarray(0,12));
      decipher.setAuthTag(bytes.subarray(12,28));
      const order=JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8'));
      if(order.v!==1||!Object.hasOwn(rules.products,order.pack)||!/^osukr_[A-Za-z0-9_-]{43}$/.test(order.id)||!validKey(order.key)||
        typeof order.email!=='string'||order.email.length>254||!Number.isSafeInteger(order.amountCents)||order.amountCents<80||
        !Number.isSafeInteger(order.expiresAt)||order.expiresAt<=clock()||
        (order.providerId!==null&&(!validId(order.providerId)||!Number.isFinite(Date.parse(order.pixExpiresAt||''))||!validPix(order.brCode))))throw Error();
      return order;
    } catch {
      const error=new rules.PaymentError(401,'Este acesso de compra não é mais válido. Se já pagou, fale no Discord para recuperar o pedido.');
      error.code='ORDER_ACCESS_INVALID';throw error;
    }
  }
  async function request(route,body) {
    const creating=!!body,operation=creating?'criar':'consultar';let response;
    try {
      response=await fetcher('https://api.purin.cash/v1'+route,{
        method:creating?'POST':'GET',redirect:'error',
        headers:{Authorization:'Bearer '+apiKey(),Accept:'application/json',...(creating?{'Content-Type':'application/json'}:{})},
        body:creating?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)
      });
    } catch {
      console.error('OSUK Pix',JSON.stringify({provider:'PurinCash',operation,code:'NETWORK_OR_TIMEOUT'}));
      const message='A comunicação do Pix falhou. Confira a tentativa no Discord antes de gerar outro Pix.';
      throw creating?unconfirmed(message):new rules.PaymentError(502,message);
    }
    let data;try {data=await response.json();} catch {
      console.error('OSUK Pix',JSON.stringify({provider:'PurinCash',operation,httpStatus:response.status,code:'INVALID_JSON'}));
      const message=`Resposta inválida da PurinCash (HTTP ${response.status}). Confira a tentativa no Discord.`;
      throw creating?unconfirmed(message):new rules.PaymentError(502,message);
    }
    if(!response.ok||!data||typeof data!=='object'||Array.isArray(data)||data.error) {
      // O texto livre de error pode conter dados sensíveis: não repassar corpo bruto.
      console.error('OSUK Pix',JSON.stringify({provider:'PurinCash',operation,httpStatus:response.status,code:'PROVIDER_ERROR'}));
      const hints={400:'Confira o valor mínimo e a configuração da conta PurinCash.',401:'A chave da PurinCash não foi aceita. Confira a chave de produção e sua validade.',
        403:'Conclua as permissões ou verificações solicitadas no painel PurinCash.',404:'Cobrança não encontrada nesta conta.',429:'Aguarde antes de consultar novamente.'};
      const message=`Falha ao ${operation} Pix (HTTP ${response.status}). ${hints[response.status]||'A PurinCash não concluiu a solicitação. Confira o pedido no Discord.'}`;
      const error=creating?unconfirmed(message):new rules.PaymentError(response.status===429?429:502,message);
      throw error;
    }
    return data;
  }
  function verify(data,order,created=false) {
    if(!data||!validId(data.paymentId)||!Number.isSafeInteger(data.amountCents)||data.amountCents!==order.amountCents||data.currency!=='BRL'||
      !Object.hasOwn(states,data.status)||(order.providerId!==null&&data.paymentId!==order.providerId)||
      (data.environment!=null&&data.environment!=='live')||data.sandbox===true||(created&&(data.status!=='pending'||data.environment!=='live')))
      throw new rules.PaymentError(502,'A cobrança retornou ID, valor, moeda, ambiente ou status inesperados. Confira no Discord.');
    if(!created) {
      let meta;try{meta=JSON.parse(data.metadata);}catch{}
      if(data.description!==description(order)||data.customer?.email!==order.email||data.customer?.externalId!==order.id||
        meta?.orderId!==order.id||meta?.pack!==order.pack||meta?.attempt!==order.key||
        (data.status==='paid'&&!Number.isFinite(Date.parse(data.paidAt||''))))
        throw new rules.PaymentError(502,'A identificação da cobrança não corresponde a esta compra. Confira no Discord.');
    }
    return states[data.status];
  }
  async function clientOrder(order,data) {
    const status=data?verify(data,order):'pending';let pix;
    if(order.providerId&&status==='pending') {
      // GET /charges/:id não documenta a devolução do Pix: o BR Code fica no recibo autenticado.
      pix=rules.validatePayment({id:order.providerId,amount:order.amountCents/100,copyPaste:order.brCode,expiresAt:order.pixExpiresAt},order).pix;
      pix.qrCodeBase64=await(qrCode||require('qrcode')).toDataURL(pix.copyPaste,{errorCorrectionLevel:'M',margin:4,width:320});
      pix.paymentAmountCents=order.amountCents;pix.payerCoversFee=false;
    }
    return {orderId:order.providerId||order.id,pack:order.pack,amountCents:order.amountCents,status,emailMasked:rules.maskEmail(order.email),
      lookupPending:!data,...(pix?{pix}:{}),...fulfillmentForVerifiedOrder({...order,status})};
  }
  async function prepare(body,idempotencyKey) {
    apiKey();const p=rules.validatePurchase(body,idempotencyKey);
    const order={v:1,id:reference(p),key:p.key,pack:p.pack,email:p.email,amountCents:p.amountCents,providerId:null,pixExpiresAt:null,brCode:null,expiresAt:clock()+30*86400000};
    return {accessToken:seal(order),order:await clientOrder(order,null)};
  }
  async function createOrder(body,idempotencyKey,ip,token) {
    apiKey();const p=rules.validatePurchase(body,idempotencyKey);
    const accessToken=token||(await prepare(body,idempotencyKey)).accessToken,order=open(accessToken);
    if(order.id!==reference(p)||order.key!==p.key||order.pack!==p.pack||order.email!==p.email||order.amountCents!==p.amountCents)
      throw new rules.PaymentError(409,'O acesso não corresponde a esta compra. Reabra o pagamento.');
    if(order.providerId!==null)return {accessToken,order:await current(accessToken)};
    if(body.recoverOnly===true)throw unconfirmed('A tentativa anterior precisa ser conferida no painel. Fale no Discord antes de iniciar outra cobrança.');
    // A documentação não oferece idempotência para POST /charges. Não repetir automaticamente.
    const data=await request('/charges',{valueCents:order.amountCents,description:description(order),
      customer:{email:order.email,externalId:order.id},metadata:metadata(order)});
    try {
      verify(data,order,true);
      const expiry=Date.parse(data.expiresAt||'');
      if(!Number.isFinite(expiry)||!validPix(data.pix?.brCode))throw Error();
      const amount=pixAmount(data.pix.brCode);if(amount!==null&&amount!==order.amountCents)throw Error();
      const saved={...order,providerId:data.paymentId,pixExpiresAt:new Date(expiry).toISOString(),brCode:data.pix.brCode};
      const nextToken=seal(saved);
      if(nextToken.length>8007)throw Error();
      // A criação só mostra o Pix; não libera conteúdo nem presume status paid.
      const orderView={...await clientOrder(saved,null),lookupPending:false};
      return {accessToken:nextToken,order:orderView};
    } catch {
      throw unconfirmed('O Pix foi solicitado, mas retornou dados incompletos ou inesperados. Confira a tentativa no Discord antes de gerar outro.');
    }
  }
  async function current(token) {
    const order=open(token);
    if(order.providerId===null)return clientOrder(order,null);
    return clientOrder(order,await request('/charges/'+encodeURIComponent(order.providerId)));
  }
  return {prepare,createOrder,current};
}
module.exports={createService,isPurinCashToken};
