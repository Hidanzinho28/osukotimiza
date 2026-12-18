'use strict';
const assert=require('node:assert/strict');
const {members}=require('../osuk-server/members.cjs');
const {createService}=require('../osuk-server/torviko-commerce.cjs');
const crypto=require('node:crypto');
let now=Date.now(),payment;
const db=new Map();
const service=createService({env:{TORVIKO_API_KEY:'tvk_live_TEST'},clock:()=>now,fetcher:async(url,opt)=>{
  if(opt.method==='POST'){
    const {metadata,amount_cents}=JSON.parse(opt.body);
    payment={metadata,amount_cents,object:'payment',id:'txn_test1',kind:'charge',method:'PIX',currency:'BRL',livemode:true,status:'PENDING_PAYMENT',refunded_cents:0,expires_at:new Date(now+1800000).toISOString(),pix:{copy_paste:'000201540535.905802BR5904OSUK6009SAO PAULO6304ABCD'}};
  }
  return {ok:true,status:200,json:async()=>payment};
}});
const accounts=members({read:async k=>db.get(k),write:async(k,value,etag)=>{
  if(db.get(k)?.etag!==etag)return false;
  db.set(k,{value,etag:crypto.randomUUID()});return true;
},remove:async k=>db.delete(k)},service);
const req={headers:{}},res={setHeader:(key,value)=>req.headers.cookie=value.split(';')[0]};
const email='teste@example.com',password='somente-para-testes';
const call=(action,data={})=>accounts.handle(req,res,{action,...data});
(async()=>{
  await assert.rejects(call('library'));
  await call('register',{email,password});
  assert.equal((await call('me')).email,email);
  await assert.rejects(call('register',{email,password}));
  const created=await service.createOrder({pack:'ultra',email,buyerName:'Teste Local',paymentMethod:'pix'},crypto.randomUUID());
  req.headers.authorization='Bearer '+created.accessToken;
  await call('save');await call('save');
  const {orders}=await call('library');
  assert.equal(orders.length,1);
  const {id}=orders[0];
  await assert.rejects(call('access',{id}));
  payment.status='CONFIRMED';payment.confirmed_at=new Date(now).toISOString();
  const cookie=req.headers.cookie;
  await call('logout');req.headers.cookie=cookie;
  await assert.rejects(call('access',{id}));
  await call('register',{email:'outra@example.com',password});
  await assert.rejects(call('save'));await assert.rejects(call('access',{id}));
  await call('logout');
  await assert.rejects(call('login',{email,password:password+'x'}));
  await call('login',{email,password});
  now+=32*86400000;
  await assert.rejects(service.current(created.accessToken));
  const access=await call('access',{id});
  assert.equal((await service.current(access.accessToken)).files.length,1);
  payment.status='REFUNDED';payment.refunded_cents=3590;
  await assert.rejects(call('access',{id}));
  await call('rate',{stars:5,topic:'Interface'});await call('rate',{stars:3,topic:'Interface'});
  assert.deepEqual((await call('reviews')).reviews,[{stars:3,topic:'Interface'}]);
  console.log('OK cadastro, sessão, isolamento, nota, aprovação, reabertura após 32 dias e reembolso');
})().catch(e=>{console.error(e);process.exitCode=1});
