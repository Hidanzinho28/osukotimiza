const {reply,wrap}=require('../osuk-server/http.cjs');
module.exports=wrap('GET',async(req,res)=>{const missing=process.env.BETTERSELL_API_KEY?.trim()?[]:['BETTERSELL_API_KEY'];reply(res,missing.length?503:200,{status:missing.length?'configuration_required':'configuration_present',missing,provider:'BetterSell',mode:'wallet_api_confirmation',paymentVerified:false});});
