'use strict';
const legacy=require('./commerce-service.cjs');
const keyOnly=require('./key-only-commerce.cjs');
const promisse=require('./promissepay-commerce.cjs');
const better=require('./bettersell-commerce.cjs');
const purin=require('./purincash-commerce.cjs');
function legacyConfigured(env=process.env){return !!(env.DATABASE_URL&&env.GOATPAY_WEBHOOK_SECRET&&env.ORDER_TOKEN_SECRET?.length>=32);}
function createService(options={}){
  const env=options.env||process.env;
  const traditional=()=>legacy.createService(options),simple=()=>keyOnly.createService(options),previous=()=>promisse.createService(options),next=()=>better.createService(options);
  return{
    prepare:(...args)=>purin.createService(options).prepare(...args),
    createOrder:(body,key,ip,token)=>purin.createService(options).createOrder(body,key,ip,token),
    current:token=>purin.isPurinCashToken(token)?purin.createService(options).current(token):better.isBetterSellToken(token)?next().current(token):promisse.isPromisseToken(token)?previous().current(token):keyOnly.isKeyOnlyToken(token)?simple().current(token):traditional().current(token)
  };
}
module.exports={createService,legacyConfigured};
