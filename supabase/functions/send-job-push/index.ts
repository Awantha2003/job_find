import { createClient } from 'npm:@supabase/supabase-js@2.95.3';
import webpush from 'npm:web-push@3.6.7';
import {publicKey} from '../_shared/push-key.js';

Deno.serve(async request => {
  const secret = request.headers.get('x-collector-secret');
  if (request.method !== 'POST' || !secret) return new Response(null,{status:401});
  const db = createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const {data:authorized} = await db.rpc('jf_authorize_collector',{candidate:secret});
  if (authorized !== true) return new Response(null,{status:401});
  const {data:privateKey} = await db.rpc('jf_push_vapid_key');
  if (!privateKey) return new Response('Push configuration missing',{status:503});
  const {data:rows,error} = await db.rpc('jf_claim_job_push');
  if (error) return new Response('Queue unavailable',{status:503});
  async function deliver(row) {
    const payload = JSON.stringify({title:row.title.slice(0,120),body:row.company.slice(0,120),id:row.job,url:row.url.slice(0,1000)});
    let code = 0;
    try {
      const options = webpush.generateRequestDetails({endpoint:row.endpoint,keys:{p256dh:row.p256dh,auth:row.auth_key}},payload,{
        TTL:3600,vapidDetails:{subject:'https://firststep-job-finder.vercel.app',publicKey,privateKey},
      });
      const response = await fetch(row.endpoint,{method:'POST',headers:options.headers,body:options.body,redirect:'error',signal:AbortSignal.timeout(5000)});
      code=response.status;
      await response.body?.cancel();
    } catch {return false;}
    const {error} = await db.rpc('jf_finish_job_push',{device_id:row.device,job_id:row.job,attempt:row.attempt,code});
    return !error && code>=200 && code<300;
  }
  let sent=0;
  for(let i=0;i<rows.length;i+=8) sent+=(await Promise.all(rows.slice(i,i+8).map(deliver))).filter(Boolean).length;
  return Response.json({claimed:rows.length,sent});
});
