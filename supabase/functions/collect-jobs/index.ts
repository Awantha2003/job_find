import { classify } from '../_shared/careers.js';
import { createClient } from 'npm:@supabase/supabase-js@2.95.3';
import * as cheerio from 'npm:cheerio@1.0.0';

const base = 'https://lanka.dev';
const source = 'lanka_dev';
const ua = 'FirstStepJobFinder/1.0 (+https://github.com/Awantha2003/job_find; job discovery)';
function allowRobots(txt:string,path:string){let active=false;for(const raw of txt.split('\n')){const [key,...rest]=raw.split(':'); const val=rest.join(':').split('#')[0].trim();if(key.trim().toLowerCase()==='user-agent')active=val==='*';if(active&&key.trim().toLowerCase()==='disallow'&&val&&path.startsWith(val))return false}return true}
Deno.serve(async req=>{
 if(req.method!=='POST'||!req.headers.get('x-collector-secret'))return new Response('Unauthorized',{status:401});
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
 const {data:authorized}=await db.rpc('jf_authorize_collector',{candidate:req.headers.get('x-collector-secret')});
 if(authorized!==true)return new Response('Unauthorized',{status:401});
 const stamp=new Date().toISOString();
 try{
  const robot=await fetch(base+'/robots.txt',{headers:{'user-agent':ua}});if(!robot.ok)throw new Error(`robots.txt returned ${robot.status}`);const rules=await robot.text();if(!allowRobots(rules,'/jobs'))throw new Error('Source robots.txt disallows listing');
  const page=await fetch(base+'/jobs',{headers:{'user-agent':ua}});if(!page.ok)throw new Error(`Listing returned ${page.status}`);const $=cheerio.load(await page.text());const cards=$('article.job-row');if(!cards.length)throw new Error('Source layout changed or no listing rows found');
  const jobs=[];for(const el of cards.toArray()){
   const title=$(el).find('h2.job-title a').text().trim(), href=$(el).find('h2.job-title a').attr('href');const company=$(el).find('.job-company').text().trim();if(!title||!href||!company||!allowRobots(rules,href))continue;
   const link=new URL(href,base).href;let description='';let apply:string|null=null;
   try{const r=await fetch(link,{headers:{'user-agent':ua}});if(!r.ok)continue;const d=cheerio.load(await r.text());const main=d('main');description=main.text().replace(/\s+/g,' ').trim().slice(0,10000);main.find('a[href]').each((_i,a)=>{const label=d(a).text();const u=new URL(d(a).attr('href')!,link);if(!apply&&/apply|view.*job|original/i.test(label)&&u.hostname!=='lanka.dev'&&u.hostname!=='www.lanka.dev')apply=u.href});}catch{continue}
   const {level,category}=classify(title,description);
   const spans=$(el).find('.job-meta span');const location=spans.length>1?spans.last().text().trim():'Sri Lanka';jobs.push({source,source_id:link,title,company,location,description,job_url:link,apply_url:apply,level,category,last_seen:stamp,status:'active'});
  }
  if(jobs.length){const {error}=await db.from('jf_jobs').upsert(jobs,{onConflict:'source,source_id',ignoreDuplicates:false});if(error)throw error}
  const {error:staleError}=await db.from('jf_jobs').update({status:'unknown'}).eq('source',source).eq('status','active').lt('last_seen',new Date(Date.now()-86400000).toISOString());if(staleError)throw staleError;
  const {error:sourceError}=await db.from('jf_sources').upsert({id:source,name:'Lanka.dev',url:base+'/jobs',last_checked:stamp,last_success:stamp,state:'ok',error:null,count:jobs.length});if(sourceError)throw sourceError;
  return Response.json({ok:true,count:jobs.length});
 }catch(e){await db.from('jf_sources').upsert({id:source,name:'Lanka.dev',url:base+'/jobs',last_checked:stamp,state:'error',error:String(e).slice(0,300)});return Response.json({ok:false,error:String(e)},{status:500})}
});
