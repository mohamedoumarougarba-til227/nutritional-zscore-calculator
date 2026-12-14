import { ownershipMessage } from "./message.mjs";
const origins=new Set(["https://zscore-niger-git-feat-collab-4ecca7-mohameds-projects-0af41c6a.vercel.app","https://zscore.tilniger.com","https://zscore-niger.vercel.app"]);
const uuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"";
 const headers={"content-type":"application/json","cache-control":"no-store","vary":"Origin",...(origins.has(origin)?{"access-control-allow-origin":origin,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"authorization, apikey, x-client-info, content-type"}:{})};
 const respond=(status:string,code=200)=>new Response(JSON.stringify({status}),{status:code,headers});
 if(origin&&!origins.has(origin))return respond("forbidden",403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return respond("forbidden",405);
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer \S+$/.test(authorization))return respond("forbidden",401);
 const key=Deno.env.get("BREVO_API_KEY"),url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!key||!url||!anon||!service)return respond("unavailable");
 let body;
 try{if(Number(req.headers.get("content-length")||0)>2048)return respond("forbidden",400);const raw=await req.text();if(raw.length>2048)return respond("forbidden",400);body=JSON.parse(raw);
 if(!body||Object.keys(body).length!==3||!uuid(body.offer_id)||!["offered","accepted","cancelled"].includes(body.event_name)||!["fr","en","ar"].includes(body.preferred_language))return respond("forbidden",400);
 }catch{return respond("forbidden",400);}
 const rpc=(name:string,token:string,apikey:string,payload:unknown)=>fetch(url+"/rest/v1/rpc/"+name,{method:"POST",headers:{authorization:token,apikey,"content-type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
 let claim;
 try{const r=await rpc("collab_claim_ownership_email",authorization,anon,body);if(!r.ok)return respond([401,403].includes(r.status)?"forbidden":"unknown");claim=await r.json();}catch{return respond("unknown");}
 if(claim?.status!=="claimed")return respond(["sent","unknown","rate_limited"].includes(claim?.status)?claim.status:"unknown");
 if(!Array.isArray(claim.claims)||claim.claims.length!==2||new Set(claim.claims).size!==2||!claim.claims.every(uuid))return respond("unknown");
 const send=async(id:string)=>{
  let outcome="unknown",providerId:string|null=null;
  try{
   const r=await rpc("collab_ownership_email_payload","Bearer "+service,service,{claim_id:id});
   if(!r.ok)throw Error("payload");
   const data=await r.json();
   if(!data){outcome="failed";}
   else {
    if(typeof data.recipient!=="string"||data.recipient.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.recipient)||typeof data.organization!=="string"||data.organization.length>150||!["from","to"].includes(data.audience)||data.event!==body.event_name||!Number.isFinite(Date.parse(data.expires_at)))throw Error("invalid_payload");
    const message=ownershipMessage({...data,language:body.preferred_language});
    const res=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":key,"content-type":"application/json"},body:JSON.stringify({sender:{email:"zscore@tilniger.com",name:"Z-Score Niger"},to:[{email:data.recipient}],...message}),signal:AbortSignal.timeout(15000)});
    if(res.ok){const reply=await res.json();if(typeof reply.messageId==="string"&&reply.messageId.length>0&&reply.messageId.length<=250){outcome="sent";providerId=reply.messageId;}}
    else if(res.status>=400&&res.status<500)outcome="failed";
   }
  }catch{/* Never automatically retry ambiguous email delivery. */}
  try{const r=await rpc("collab_finish_ownership_email","Bearer "+service,service,{claim_id:id,outcome,provider_id:providerId});if(!r.ok||await r.json()!==true)return "unknown";}catch{return "unknown";}
  return outcome;
 };
 const results=await Promise.all(claim.claims.map(send));
 return respond(results.every(x=>x==="sent")?"sent":results.every(x=>x==="failed")?"failed":"unknown");
});
