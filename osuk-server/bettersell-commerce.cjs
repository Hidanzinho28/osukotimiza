'use strict';
const crypto=require('node:crypto');
const rules=require('./payment-rules.cjs');
const {fulfillmentForVerifiedOrder}=require('./fulfillment.cjs');
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(value);
const validKey=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
const isBetterSellToken=value=>typeof value==='string'&&value.startsWith('osukb1_');
const negative=Object.freeze({EXPIRED:'cancelled',CANCELED:'cancelled',CANCELLED:'cancelled',FAILED:'rejected',REFUNDED:'refunded'});

// Campo 54 do código EMV: total efetivamente apresentado ao pagador, incluindo taxa.
function pixTotal(code) {
  for(let offset=0;offset+4<=code.length;) {
    const tag=code.slice(offset,offset+2),size=code.slice(offset+2,offset+4);
    if(!/^\d{2}$/.test(tag)||!/^\d{2}$/.test(size)) return null;
    const end=offset+4+Number(size);if(end>code.length) return null;
    const value=code.slice(offset+4,end);
    if(tag==='54') return /^\d{1,7}\.\d{2}$/.test(value)?rules.amountCents(Number(value)):null;
    offset=end;
  }
  return null;
}

function createService({env=process.env,fetcher=fetch,clock=Date.now,qrCode}={}) {
  function apiKey() {
    const key=env.BETTERSELL_API_KEY?.trim();
    if(!key) throw new rules.PaymentError(503,'Pagamento em configuração. Cadastre BETTERSELL_API_KEY na Vercel.');
    return key;
  }
  const secret=()=>crypto.createHmac('sha256',apiKey()).update('OSUK BetterSell receipt v1').digest();
  const reference=p=>'osukb_'+crypto.createHmac('sha256',secret()).update(JSON.stringify([p.pack,p.email,p.key,p.amountCents])).digest('base64url');
  const description=order=>`OSUK | ${rules.products[order.pack].name} | ${order.key}`;
  function seal(order) {
    const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',secret(),iv);
    const encrypted=Buffer.concat([cipher.update(JSON.stringify(order),'utf8'),cipher.final()]);
    return 'osukb1_'+Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64url');
  }
  function open(token) {
    apiKey();
    try {
      if(typeof token!=='string'||!/^osukb1_[A-Za-z0-9_-]{80,1500}$/.test(token)) throw Error();
      const encoded=token.slice(7),bytes=Buffer.from(encoded,'base64url');
      if(bytes.toString('base64url')!==encoded) throw Error();
      const decipher=crypto.createDecipheriv('aes-256-gcm',secret(),bytes.subarray(0,12));
      decipher.setAuthTag(bytes.subarray(12,28));
      const order=JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8'));
      if(order.v!==1||!Object.hasOwn(rules.products,order.pack)||!/^osukb_[A-Za-z0-9_-]{43}$/.test(order.id)||!validKey(order.key)||
        typeof order.email!=='string'||order.email.length>254||order.amountCents!==rules.products[order.pack].amountCents||
        !Number.isSafeInteger(order.expiresAt)||order.expiresAt<=clock()||
        (order.providerId!==null&&!validId(order.providerId))||
        (order.providerId!==null&&!Number.isFinite(Date.parse(order.pixExpiresAt||'')))) throw Error();
      return order;
    } catch {
      const error=new rules.PaymentError(401,'Este acesso de compra não é mais válido. Se já pagou, fale no Discord para recuperar o pedido.');
      error.code='ORDER_ACCESS_INVALID';throw error;
    }
  }
  async function request(route,body) {
    const operation=body?'criar':'consultar';let response;
    try {
      response=await fetcher('https://bettersell.com.br/api/wallet'+route,{
        method:body?'POST':'GET',redirect:'error',headers:{'X-API-Key':apiKey(),Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},
        body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)
      });
    } catch {
      console.error('OSUK Pix',JSON.stringify({provider:'BetterSell',operation,code:'NETWORK_OR_TIMEOUT'}));
      throw new rules.PaymentError(502,'A comunicação do Pix falhou. Tente novamente com o mesmo e-mail para recuperar a mesma cobrança.');
    }
    let data;try {data=await response.json();} catch {
      console.error('OSUK Pix',JSON.stringify({provider:'BetterSell',operation,httpStatus:response.status,code:'INVALID_JSON'}));
      throw new rules.PaymentError(502,`Resposta inválida da BetterSell (HTTP ${response.status}). Tente novamente com o mesmo e-mail.`);
    }
    if(!response.ok||!data||typeof data!=='object'||Array.isArray(data)||data.error||data.success===false) {
      const code=typeof data?.code==='string'&&/^[A-Za-z][A-Za-z0-9_-]{1,79}$/.test(data.code)?data.code:'PROVIDER_ERROR';
      console.error('OSUK Pix',JSON.stringify({provider:'BetterSell',operation,httpStatus:response.status,code}));
      const hints={wallet_not_activated:'A carteira da loja precisa ser ativada na BetterSell.',wallet_locked:'A carteira da loja está bloqueada. O responsável deve conferir no painel.'};
      const hint=hints[code]||(response.status===401?'A chave da BetterSell não foi aceita.':response.status===403?'Confira as permissões read:wallet e write:wallet da chave.':response.status===429?'Aguarde antes de tentar novamente.':response.status>=500?'A BetterSell não concluiu a solicitação. Tente novamente com o mesmo e-mail.':'Confira o pedido no Discord.');
      throw new rules.PaymentError(response.status===429?429:502,`Falha ao ${operation} Pix (HTTP ${response.status} · ${code}). ${hint}`);
    }
    return data;
  }
  function verify(data,order,created=false) {
    if(!validId(data.id)||rules.amountCents(data.amount)!==order.amountCents||data.description!==description(order)||
      (order.providerId!==null&&data.id!==order.providerId)||
      (created&&data.idempotency_key!==order.key)||
      (data.idempotency_key!=null&&data.idempotency_key!==order.key)||
      typeof data.paid!=='boolean'||typeof data.terminal!=='boolean'||typeof data.status!=='string'||! /^[A-Z_]{1,40}$/.test(data.status))
      throw new rules.PaymentError(502,'A cobrança retornou ID, valor ou referência inesperados. Confira o pedido no Discord.');
    // Estados negativos prevalecem, mesmo se uma resposta inconsistente mantiver paid=true.
    if(Object.hasOwn(negative,data.status)) return negative[data.status];
    if(data.paid===true&&data.terminal===true&&data.status!=='PENDING') return 'approved';
    if(data.paid===false&&data.terminal===false&&data.status==='PENDING') return 'pending';
    throw new rules.PaymentError(502,'O estado do Pix não pôde ser confirmado. Confira o pedido no Discord.');
  }
  async function clientOrder(order,data) {
    const status=data?verify(data,order):'pending';let pix;
    if(data&&status==='pending') {
      const image=typeof data.qr_code_base64==='string'&&data.qr_code_base64.startsWith('data:')?data.qr_code_base64:
        typeof data.qr_code_base64==='string'?'data:image/png;base64,'+data.qr_code_base64:null;
      pix=rules.validatePayment({id:data.id,amount:data.amount,copyPaste:data.copy_paste,qrCodeBase64:image,expiresAt:data.expires_at||order.pixExpiresAt},order).pix;
      if(!pix.qrCodeBase64) pix.qrCodeBase64=await (qrCode||require('qrcode')).toDataURL(pix.copyPaste,{errorCorrectionLevel:'M',margin:4,width:320});
      const total=pixTotal(pix.copyPaste);
      if(total!==null&&total<order.amountCents) throw new rules.PaymentError(502,'O total do Pix não corresponde ao pedido. Confira no Discord.');
      pix.paymentAmountCents=total;pix.payerCoversFee=true;
    }
    return {orderId:order.providerId||order.id,pack:order.pack,amountCents:order.amountCents,status,emailMasked:rules.maskEmail(order.email),
      lookupPending:!data,...(pix?{pix}:{}),...fulfillmentForVerifiedOrder({...order,status})};
  }
  async function prepare(body,idempotencyKey) {
    apiKey();const p=rules.validatePurchase(body,idempotencyKey);
    const order={v:1,id:reference(p),key:p.key,pack:p.pack,email:p.email,amountCents:p.amountCents,providerId:null,pixExpiresAt:null,expiresAt:clock()+30*86400000};
    return {accessToken:seal(order),order:await clientOrder(order,null)};
  }
  async function createOrder(body,idempotencyKey,ip,token) {
    apiKey();const p=rules.validatePurchase(body,idempotencyKey);
    const accessToken=token||(await prepare(body,idempotencyKey)).accessToken,order=open(accessToken);
    if(order.id!==reference(p)||order.key!==p.key||order.pack!==p.pack||order.email!==p.email||order.amountCents!==p.amountCents)
      throw new rules.PaymentError(409,'O acesso não corresponde a esta compra. Reabra o pagamento.');
    if(order.providerId!==null) return {accessToken,order:await current(accessToken)};
    // Retry recupera a mesma cobrança por UUID; a API BetterSell documenta reused=true.
    const data=await request('/pix',{amount:order.amountCents/100,description:description(order),idempotency_key:order.key});
    verify(data,order,true);
    const expiry=Date.parse(data.expires_at||'');
    if(!Number.isFinite(expiry)) throw new rules.PaymentError(502,'O Pix retornou dados incompletos. Tente novamente com o mesmo e-mail para recuperar a cobrança.');
    const saved={...order,providerId:data.id,pixExpiresAt:new Date(expiry).toISOString()},nextToken=seal(saved);
    // A confirmação sempre vem de GET /pix/:id, inclusive quando POST reutiliza um Pix pago.
    if(data.paid===true||data.terminal===true) return {accessToken:nextToken,order:await current(nextToken)};
    return {accessToken:nextToken,order:await clientOrder(saved,data)};
  }
  async function current(token) {
    const order=open(token);
    if(order.providerId===null) return clientOrder(order,null);
    return clientOrder(order,await request('/pix/'+encodeURIComponent(order.providerId)));
  }
  return {prepare,createOrder,current};
}
module.exports={createService,isBetterSellToken,pixTotal};
