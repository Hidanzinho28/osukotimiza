'use strict';
const crypto=require('node:crypto');
const derive=require('node:util').promisify(crypto.scrypt);
const {PaymentError}=require('./payment-rules.cjs');
const blob=require('@vercel/blob');
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const random=()=>crypto.randomBytes(32).toString('hex');
const cookie='__Host-osuk';
const lifetime=30*86400;
const fail=(code,msg)=>{throw new PaymentError(code,msg);};
const storage={
  async read(key){
    const obj=await blob.get('members/v1/'+key+'.json',{access:'private',useCache:false});
    if(!obj)return null;
    return {value:await new Response(obj.stream).json(),etag:obj.blob.etag};
  },
  async write(key,value,etag){
    try{
      await blob.put('members/v1/'+key+'.json',JSON.stringify(value),{
        access:'private',contentType:'application/json',addRandomSuffix:false,
        ...(etag?{allowOverwrite:true,ifMatch:etag}:{allowOverwrite:false})
      });
      return true;
    }catch(e){
      if(e instanceof blob.BlobPreconditionFailedError || /already exists/i.test(e.message))return false;
      throw e;
    }
  },
  async remove(key){await blob.del('members/v1/'+key+'.json');}
};
function members(db=storage,service=require('./torviko-commerce.cjs').createService()){
  async function change(key,fn){
    for(let tries=0;tries<4;tries++){
      const old=await db.read(key), next=fn(old?.value);
      if(next===old?.value || await db.write(key,next,old?.etag))return next;
    }
    fail(409,'Tente novamente em alguns segundos.');
  }
  async function throttle(key,max){
    await change('limits/'+digest(key),old=>{
      const now=Date.now();
      if(!old||now>=old.end)return {n:1,end:now+600000};
      if(old.n>=max)fail(429,'Muitas tentativas. Tente novamente em 10 minutos.');
      return {...old,n:old.n+1};
    });
  }
  function sessionKey(req){
    const token=(req.headers.cookie||'').match(/(?:^|;\s*)__Host-osuk=([a-f0-9]{64})(?:;|$)/)?.[1];
    return token?'sessions/'+digest(token):null;
  }
  async function session(req){
    const key=sessionKey(req);
    const user=key&&(await db.read(key))?.value;
    return user&&user.until>Date.now()?user:null;
  }
  function setCookie(res,id){
    res.setHeader('Set-Cookie',cookie+'='+id+'; Path=/; Max-Age='+(id?lifetime:0)+'; Secure; HttpOnly; SameSite=Lax');
  }
  async function auth(req,res,body){
    const email=typeof body.email==='string'?body.email.trim().toLowerCase():'', pass=body.password;
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||typeof pass!=='string'||pass.length<10||pass.length>128)
      fail(400,'Confira o e-mail e use uma senha de 10 a 128 caracteres.');
    const ip=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'local').split(',')[0];
    await throttle('ip:'+ip,25);
    await throttle('login:'+email,10);
    const key='users/'+digest(email), signup=body.action==='register';
    const old=(await db.read(key))?.value;
    const salt=old?.salt||random();
    const hash=await derive(pass,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
    let uid=old?.uid;
    if(signup){
      uid=random();
      if(old||!await db.write(key,{uid,salt,hash:hash.toString('hex')}))fail(409,'Não foi possível cadastrar esse e-mail. Se já tem conta, use Entrar.');
    }else if(!old||!crypto.timingSafeEqual(hash,Buffer.from(old.hash,'hex')))fail(401,'E-mail ou senha incorretos.');
    const id=random();
    if(!await db.write('sessions/'+digest(id),{email,uid,until:Date.now()+lifetime*1000}))fail(503,'Tente entrar novamente.');
    setCookie(res,id);
    return {email};
  }
  async function save(user,token){
    // Only accept an authenticated Torviko receipt, never a client-supplied order ID or payment status.
    const info=service.receipt(token);
    if(!info || info.email.toLowerCase()!==user.email)fail(403,'Entre com o e-mail usado na compra e confira o pedido.');
    await change('shelves/'+user.uid,(s=[])=>{
      if(s.some(x=>x.id===info.id))return s;
      return [{id:info.id,pack:info.pack,date:info.date,token},...s];
    });
    return {saved:true};
  }
  async function handle(req,res,body){
    const action=body?.action;
    if(action==='register'||action==='login')return auth(req,res,body);
    if(action==='logout'){
      const key=sessionKey(req);setCookie(res,'');
      if(key)await db.remove(key);
      return {ok:true};
    }
    if(action==='reviews'){
      const rows=(await db.read('tune/ratings'))?.value||[];
      return {reviews:rows.map(({stars,topic})=>({stars,topic}))};
    }
    const user=await session(req);
    if(action==='me')return {email:user?.email||null};
    if(!user)fail(401,'Entre na sua conta para continuar.');
    if(action==='rate'){
      const {stars,topic}=body;
      if(!Number.isInteger(stars)||stars<1||stars>5||!['Interface','Desempenho','Facilidade de uso','Estabilidade'].includes(topic))fail(400,'Escolha uma nota e uma categoria.');
      await throttle('rate:'+user.uid,8);
      await change('tune/ratings',(rows=[])=>[{uid:user.uid,stars,topic},...rows.filter(x=>x.uid!==user.uid)].slice(0,100));
      return {ok:true};
    }
    if(action==='save')return save(user,(req.headers.authorization||'').replace(/^Bearer /,''));
    const shelf=(await db.read('shelves/'+user.uid))?.value||[];
    if(action==='library'){
      const offset=Number.isSafeInteger(body.offset)&&body.offset>=0?body.offset:0;
      const orders=await Promise.all(shelf.slice(offset,offset+6).map(async({token,id,pack,date})=>{
        let status='unavailable';
        try{status=(await service.recheck(token)).status;}catch{}
        return {id,pack,date,status};
      }));
      return {orders,more:shelf.length>offset+6};
    }
    if(action==='access'){
      const item=shelf.find(x=>x.id===body.id);
      if(!item)fail(404,'Pedido não encontrado na sua conta.');
      const result=await service.recheck(item.token);
      if(result.status!=='approved')fail(403,'O pagamento ainda não está aprovado.');
      return {pack:item.pack,accessToken:result.accessToken};
    }
    fail(400,'Opção indisponível.');
  }
  return {handle,session,save};
}
module.exports={members};
