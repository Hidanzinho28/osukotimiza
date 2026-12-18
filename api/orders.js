const {createService}=require('../osuk-server/commerce-router.cjs');
const {reply,wrap,sameOrigin,jsonBody}=require('../osuk-server/http.cjs');
module.exports=wrap('POST',async(req,res)=>{
  sameOrigin(req);
  const body=await jsonBody(req);
  const ip=String(req.headers['x-forwarded-for']||'unknown').split(',')[0].trim();
  const header=req.headers.authorization||'';
  const result=await createService().createOrder(body,req.headers['idempotency-key'],ip,header.startsWith('Bearer ')?header.slice(7):undefined);
  // A shelf outage must never turn a successful charge into a failed payment request.
  if(req.headers.cookie?.includes('__Host-osuk=')&&result.accessToken?.startsWith('osukt1_')){
    try{
      const accounts=require('../osuk-server/members.cjs').members();
      const user=await accounts.session(req);
      if(user)await accounts.save(user,result.accessToken);
    }catch{console.warn('OSUK: vínculo pendente. Use Salvar na conta.');}
  }
  reply(res,200,result);
});
