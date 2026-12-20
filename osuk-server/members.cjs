'use strict';
const crypto=require('node:crypto');
const derive=require('node:util').promisify(crypto.scrypt);
const {PaymentError}=require('./payment-rules.cjs');
const blob=require('@vercel/blob');
const catalog=require('./fulfillment-catalog.json');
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
  // Existing accounts have credentials in users/<email digest>. After the first
  // edit, one record per stable UID governs credentials and session validity.
  const emailKey=email=>'users/'+digest(email);
  const profileKey=uid=>'profiles/'+uid;
  const validEmail=email=>email.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const cleanEmail=email=>typeof email==='string'?email.trim().toLowerCase():'';
  const validPassword=p=>typeof p==='string' && p.length>=10 && p.length<=128;
  const hashPassword=(password,salt)=>derive(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
  const conflict=()=>fail(409,'Sua conta foi atualizada. Atualize a página e tente novamente.');
  const taken=()=>fail(409,'Não foi possível usar esse e-mail. Confira o endereço ou entre na conta existente.');
  async function account(email,uid){
    const key=emailKey(email);
    const record=await db.read(profileKey(uid));
    if(record)return record.value.key===key ? record : null;
    const legacy=(await db.read(key))?.value;
    if(legacy?.uid!==uid || !legacy.hash)return null;
    return {value:{...legacy,key}};
  }
  async function session(req,withProfile=false){
    const key=sessionKey(req);
    const user=key&&(await db.read(key))?.value;
    if(!user||user.until<=Date.now())return null;
    const record=await account(user.email,user.uid);
    if(!record||record.value.revision!==user.revision)return null;
    return withProfile?{...user,record}:{uid:user.uid,email:user.email};
  }
  function setCookie(res,id){
    res.setHeader('Set-Cookie',cookie+'='+id+'; Path=/; Max-Age='+(id?lifetime:0)+'; Secure; HttpOnly; SameSite=Lax');
  }
  async function signIn(res,email,uid,revision){
    const id=random();
    const info={email,uid,revision,until:Date.now()+lifetime*1000};
    if(!await db.write('sessions/'+digest(id),info))fail(503,'Tente entrar novamente.');
    setCookie(res,id);
    return {email};
  }
  async function auth(req,res,body){
    const email=cleanEmail(body.email), pass=body.password;
    if(!validEmail(email)||!validPassword(pass))fail(400,'Confira o e-mail e use uma senha de 10 a 128 caracteres.');
    const ip=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'local').split(',')[0];
    await throttle('ip:'+ip,25);
    await throttle('login:'+email,10);
    const key=emailKey(email), signup=body.action==='register';
    const entry=await db.read(key);
    const uid=entry?.value.uid;
    const current=uid&&!signup?(await account(email,uid))?.value:null;
    const salt=current?.salt||random();
    const hash=await hashPassword(pass,salt);
    if(signup){
      const newId=random();
      const initial={uid:newId,salt,hash:hash.toString('hex'),createdAt:new Date().toISOString()};
      if(uid||!await db.write(key,initial,entry?.etag))taken();
      return signIn(res,email,newId);
    }
    if(!current||!crypto.timingSafeEqual(hash,Buffer.from(current.hash,'hex')))fail(401,'E-mail ou senha incorretos.');
    return signIn(res,email,uid,current.revision);
  }
  function profile(email,data){
    return {email,name:data.name||'',photo:data.photo||'',createdAt:data.createdAt||null};
  }
  function checkPhoto(photo){
    if(photo==='')return;
    const prefix='data:image/jpeg;base64,';
    if(typeof photo==='string' && photo.length<=60000 && photo.startsWith(prefix)){
      const encoded=photo.slice(prefix.length);
      const bytes=Buffer.from(encoded,'base64');
      if(bytes.length>64 && bytes.toString('base64')===encoded &&
        bytes.readUIntBE(0,3)===0xffd8ff && bytes.readUInt16BE(bytes.length-2)===0xffd9)return;
    }
    fail(400,'Escolha outra foto. A imagem precisa estar em JPEG e caber no perfil.');
  }
  async function edit(req,res,user,body){
    const {uid,email,record}=user;
    const current=record.value;
    const next={...current};
    const {action,password}=body;
    const sensitive=['changeEmail','changePassword','deleteAccount'].includes(action);
    let address=email, reservation;
    const old=await db.read(current.key);
    if(old?.value.uid!==uid)conflict();
    if(sensitive){
      await throttle('security:'+uid,10);
      if(!validPassword(password)||!crypto.timingSafeEqual(await hashPassword(password,current.salt),Buffer.from(current.hash,'hex')))
        fail(403,'Confira a senha atual.');
      next.revision=random();
    }else await throttle('profile:'+uid,30);
    switch(action){
      case 'setName':
        if(typeof body.name!=='string'||body.name.trim().length>40||/[\x00-\x1f\x7f]/.test(body.name))
          fail(400,'Use até 40 caracteres em uma linha.');
        next.name=body.name.trim();break;
      case 'setPhoto':
        checkPhoto(body.photo);
        next.photo=body.photo;break;
      case 'changePassword':
        if(!validPassword(body.newPassword)||password===body.newPassword)
          fail(400,'Escolha uma senha diferente de 10 a 128 caracteres.');
        next.salt=random();
        next.hash=(await hashPassword(body.newPassword,next.salt)).toString('hex');
        break;
      case 'changeEmail': {
        address=cleanEmail(body.email);
        if(!validEmail(address)||address===email)fail(400,'Informe um novo e-mail válido.');
        next.key=emailKey(address);
        const dest=await db.read(next.key);
        if(dest?.value.uid&&dest.value.uid!==uid)taken();
        reservation=random();
        if(!await db.write(next.key,{uid,reservation},dest?.etag))taken();
        break;
      }
      case 'deleteAccount':
        if(body.confirm!=='EXCLUIR')fail(400,'Digite EXCLUIR para confirmar.');
        break;
      default: fail(400,'Opção indisponível.');
    }
    // A stale session must never overwrite a newer profile. An e-mail index
    // grants no access until the matching UID record has committed.
    const deleting=action==='deleteAccount';
    if(!await db.write(profileKey(uid),deleting?{deleted:true}:next,record.etag)){
      if(reservation){
        const winning=await db.read(profileKey(uid));
        const dest=await db.read(next.key);
        if(winning?.value.key!==next.key && dest?.value.reservation===reservation)
          await db.write(next.key,{vacant:true},dest.etag);
      }
      conflict();
    }
    if(deleting||address!==email||old.value.hash){
      await db.write(current.key,deleting||address!==email?{vacant:true}:{uid},old.etag);
    }
    if(deleting){
      setCookie(res,'');
      await Promise.all([db.remove(sessionKey(req)),db.remove('shelves/'+uid),db.remove('grants/'+uid),
        change('tune/ratings',rows=>rows?.some(x=>x.uid===uid)?rows.filter(x=>x.uid!==uid):rows)]);
      return {ok:true};
    }
    if(!sensitive)return profile(email,next);
    await db.remove(sessionKey(req));
    return signIn(res,address,uid,next.revision);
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
  // A private, staff-issued grant is independent of Pix. Never accept a UID,
  // grant or entitlement from the request, including during pagination.
  async function giftsFor(uid){
    const grant=(await db.read('grants/'+uid))?.value;
    if(!grant || grant.uid!==uid || !Array.isArray(grant.packs))return [];
    return Object.keys(catalog).filter(pack=>grant.packs.includes(pack)).map(pack=>{
      const {tutorialUrl,downloadUrl}=catalog[pack];
      return {pack,tutorialUrl,downloadUrl};
    });
  }
  async function handle(req,res,body){
    const action=body?.action;
    if(action==='register'||action==='login')return auth(req,res,body);
    if(action==='logout'){
      const key=sessionKey(req);setCookie(res,'');
      if(key)await db.remove(key);
      return {ok:true};
    }
    const user=await session(req,true);
    if(action==='me')return {email:user?.email||null};
    if(!user)fail(401,'Entre na sua conta para continuar.');
    if(action==='profile')return profile(user.email,user.record.value);
    if(['setName','setPhoto','changeEmail','changePassword','deleteAccount'].includes(action))return edit(req,res,user,body);
    if(action==='save')return save(user,(req.headers.authorization||'').replace(/^Bearer /,''));
    const shelf=(await db.read('shelves/'+user.uid))?.value||[];
    if(action==='library'){
      const offset=Number.isSafeInteger(body.offset)&&body.offset>=0?body.offset:0;
      const orders=await Promise.all(shelf.slice(offset,offset+6).map(async({token,id,pack,date})=>{
        let status='unavailable';
        try{status=(await service.recheck(token)).status;}catch{}
        return {id,pack,date,status};
      }));
      return {orders,more:shelf.length>offset+6,gifts:await giftsFor(user.uid)};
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
