'use strict';
const {sameOrigin,jsonBody,reply,wrap}=require('../osuk-server/http.cjs');
const {PaymentError}=require('../osuk-server/payment-rules.cjs');
const {members}=require('../osuk-server/members.cjs');
module.exports=wrap('POST',async(req,res)=>{
  sameOrigin(req);
  const body=await jsonBody(req,65536);
  try{reply(res,200,await members().handle(req,res,body));}
  catch(error){
    if(error instanceof PaymentError)throw error;
    console.error('Conta OSUK indisponível',error?.name);
    throw new PaymentError(503,'Não foi possível acessar a conta agora. Tente novamente em instantes.');
  }
});
