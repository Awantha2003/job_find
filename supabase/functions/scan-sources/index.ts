import { createClient } from 'npm:@supabase/supabase-js@2.95.3';
import * as cheerio from 'npm:cheerio@1.0.0/slim';
import robotsParserModule from 'npm:robots-parser@3.0.1';
import { parseITPro, parseInternLK, parseInternRSS, parseRekiya, parseXpressJobs, type BoardJob } from './boards.ts';
// The platform injects this server-only key into Edge Functions at runtime.
const robotsParser = robotsParserModule as unknown as (url:string,rules:string) => {
 isAllowed(url:string,agent:string):boolean|undefined;
 getCrawlDelay(agent:string):number|undefined;
};
const SERVICE_KEY=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const UA='FirstStepJobFinder/1.0 (+https://github.com/Awantha2003/job_find; contact via GitHub)';
const role=/\b(software|developer|programmer|devops|quality assurance|QA engineer|QA analyst|data analyst|data engineer|business analyst|IT support|information technology|cyber security|cloud engineer|technical support|systems administrator|web develop(?:er|ment)|network engineer|network administrator|IT intern|IT trainee|\bIT\b|UI[ /&-]*UX|information security|systems engineer|data scien(?:ce|tist)|machine learning|artificial intelligence|test automation|test engineer|game development|embedded systems|platform engineer|application support|ERP)\b/i;
const senior=/\b(senior|sr\.?|lead|principal|architect|manager|head of|director)\b/i;
const junior=/\b(intern(?:ship)?|trainee|associate|junior|graduate|entry.level|fresh|0\s*[-–]\s*[12]\s*years|[01]\+?\s*years)\b/i;
const tooExperienced=/\b(?:minimum|min\.?|at least|over|more than|requires?)\s*(?:of\s*)?[3-9]\+?\s*(?:years|yrs)\b|\b[3-9]\+\s*(?:years|yrs)\b/i;
type Source={id:string,name:string,url:string,scan_method:string,scan_batch:number};
type Job={source:string,source_id:string,title:string,company:string,location:string|null,description:string,job_url:string,apply_url:string,category:string,level:string,last_seen:string,status:string,posted_at?:string};
function classify(title:string, description:string, earlyCareerBoard=false) {
 if (!role.test(title) || senior.test(title) || tooExperienced.test(title+' '+description)
    || /^(?:digital marketing|sales|recruitment|human resources|finance|accounting)\b/i.test(title)) return null;
 const level = /\b(intern(?:ship)?|trainee)\b/i.test(title) ? 'Internship'
   : /\bassociate\b/i.test(title) ? 'Associate'
   : junior.test(title+' '+description) || earlyCareerBoard ? 'Entry level' : null;
 if (!level) return null;
 const category = /\bqa\b|quality assurance|test engineer/i.test(title) ? 'Quality Assurance'
  : /data|machine learning|artificial intelligence/i.test(title) ? 'Data & Analytics'
  : /business analyst/i.test(title) ? 'Business Analysis'
  : /it support|technical support|systems administrator|network/i.test(title) ? 'IT Support'
  : /software|developer|programmer|web development/i.test(title) ? 'Software Engineering'
  : 'Other IT';
 return {level,category};
}
function postedAt(value:unknown) {
 const date = Date.parse(String(value || ''));
 return Number.isFinite(date) && date <= Date.now() + 86400000 ? new Date(date).toISOString() : undefined;
}
function fromBoard(j:BoardJob,s:Source,stamp:string):Job|null {
 const c=classify(j.title,j.description||'',j.earlyCareerBoard);
 if(!c||!j.title||!j.company) return null;
 const url=new URL(j.url);
 if(url.protocol!=='https:' || url.username || url.password) return null;
 const key=s.id==='itpro' ? url.pathname.split('/')[2] : url.origin+url.pathname.replace(/\/$/,'');
 return {source:s.id,source_id:key,title:j.title,company:j.company,location:j.location||'Sri Lanka',
  description:'',job_url:url.href,apply_url:url.href,...c,last_seen:stamp,status:'active',
  posted_at:postedAt(j.date)};
}
function structured($:cheerio.CheerioAPI):any[]{const out:any[]=[];function visit(x:any){if(!x||typeof x!=='object')return;if(Array.isArray(x)){x.forEach(visit);return}if(x['@type']==='JobPosting'||Array.isArray(x['@type'])&&x['@type'].includes('JobPosting'))out.push(x);if(x['@graph'])visit(x['@graph']);if(x.itemListElement)visit(x.itemListElement);if(x.item)visit(x.item)}$('script[type="application/ld+json"]').each((_i,el)=>{try{visit(JSON.parse($(el).html()||''))}catch{}});return out}
function text(value:unknown){
 const input=String(value||'').slice(0,24000);
 return (input.includes('<')?cheerio.load(input,null,false).text():input).replace(/\s+/g,' ').trim().slice(0,8000);
}
function locationOf(j:any){let x=j.jobLocation||j.applicantLocationRequirements;if(Array.isArray(x))x=x[0];let a=x?.address||x;return typeof a==='string'?a:[a?.addressLocality,a?.addressRegion,a?.addressCountry?.name||a?.addressCountry].filter(Boolean).join(', ')||null}
function parseJob(j:any,s:Source,base:string,stamp:string):Job|null {
 const title=text(j.title||j.name);
 const desc=text(j.description);
 const c=classify(title,desc);
 if(!c || (j.validThrough && Date.parse(j.validThrough) < Date.now())) return null;
 const loc=locationOf(j);
 if(loc && !/(sri lanka|\blk\b|colombo|kandy|jaffna|galle|remote|battaramulla|malabe|nawala|kotte|negombo|kurunegala|moratuwa|western province|sri jayawardenepura|katunayake|raja?giriya|gampaha|kelaniya|dehiwala|nugegoda|panadura|matara|ratmalana)/i.test(loc))return null;
 let target:URL;
 try { target=new URL(j.url||j.mainEntityOfPage?.['@id']||base,base); } catch { return null; }
 target.hash='';
 if(target.protocol!=='https:' || target.username || target.password || target.href===s.url) return null;
 const company=text(j.hiringOrganization?.name||s.name);
 return {source:s.id,source_id:target.href,title,company,location:loc,description:desc,job_url:target.href,
  apply_url:target.href,...c,last_seen:stamp,status:'active',posted_at:postedAt(j.datePosted)};
}
async function get(url:string, allowed:(url:string)=>boolean, redirects=0):Promise<{r:Response,txt:string}>{
 const r=await fetch(url,{headers:{'User-Agent':UA,'Accept':'text/html,application/json;q=0.9,*/*;q=0.5'},redirect:'manual',signal:AbortSignal.timeout(9000)});
 if([301,302,303,307,308].includes(r.status)&&r.headers.has('location')&&redirects<2){
  const next=new URL(r.headers.get('location')!,url);
  await r.body?.cancel();
  if(!allowed(next.href))throw new Error('Redirect outside the allowed source');
  return get(next.href,allowed,redirects+1);
 }
 if(!r.ok){await r.body?.cancel();throw new Error(`HTTP ${r.status}`)}const reader=r.body?.getReader();
 if(!reader)throw new Error('Empty response');
 const decoder=new TextDecoder();
 let bytes=0,txt='';
 while(true){
  const {done,value}=await reader.read();
  if(done)break;
  bytes+=value.byteLength;
  if(bytes>1800000){await reader.cancel();throw new Error('Response too large')}
  txt+=decoder.decode(value,{stream:true});
 }
 return {r,txt:txt+decoder.decode()}}
async function scan(db:any,s:Source){const stamp=new Date().toISOString();let state='unsupported',error:string|null=null,jobs:Job[]=[],partial=false;
 try{const origin=new URL(s.url).origin;let robots;try{const rr=await fetch(origin+'/robots.txt',{headers:{'User-Agent':UA},signal:AbortSignal.timeout(7000)});if(rr.status===404||rr.status===410)robots=robotsParser(origin+'/robots.txt','');else if(!rr.ok)throw new Error(`robots.txt HTTP ${rr.status}`);else {
  const rules=await rr.text();
  if(/text\/html/i.test(rr.headers.get('content-type')||'') || /<!doctype html|<html/i.test(rules.slice(0,500)))throw new Error('robots.txt returned HTML');
  robots=robotsParser(origin+'/robots.txt',rules);
 }}catch(e){throw new Error(`Cannot verify robots.txt: ${String(e)}`)}
 if(!robots.isAllowed(s.url,UA)){state='restricted';throw new Error('robots.txt disallows automated access')}
 const delay=robots.getCrawlDelay(UA);if(delay&&delay>300){state='restricted';throw new Error(`robots.txt crawl-delay is ${delay} seconds`)}
 const allowed=(url:string)=>new URL(url).origin===origin && Boolean(robots.isAllowed(url,UA));
 if(s.scan_method==='itpro') await new Promise(resolve=>setTimeout(resolve,10000));
 const {r,txt}=await get(s.url,allowed);
 if(new URL(r.url).origin!==origin)throw new Error('Unexpected source host');
 if (s.scan_method==='itpro'||s.scan_method==='intern_board'||s.scan_method==='intern_rss'||s.scan_method==='rekiya'||s.scan_method==='xpressjobs') {
  const parse=s.scan_method==='itpro'?parseITPro:s.scan_method==='intern_board'?parseInternLK:s.scan_method==='rekiya'?parseRekiya:s.scan_method==='xpressjobs'?parseXpressJobs:parseInternRSS;
  const boardRows=parse(txt,s.url);
  if(!boardRows.length)throw new Error('No recognizable job rows');
  const canonicalSource=s.scan_method.startsWith('intern_')?{...s,id:'intern_lk'}:s.scan_method==='itpro'?{...s,id:'itpro'}:s;
  jobs=boardRows.map(j=>fromBoard(j,canonicalSource,stamp)).filter((j):j is Job=>j!==null);
  await storeJobs(db,jobs);
  const {error:e}=await db.from('jf_sources').update({last_checked:stamp,last_success:stamp,state:'ok',error:null,count:jobs.length}).eq('id',s.id);
  if(e)throw e;
  return {id:s.id,state:'ok',count:jobs.length};
 }
 const $=cheerio.load(txt),structuredJobs=structured($);
 for(const j of structuredJobs){const x=parseJob(j,s,s.url,stamp);if(x)jobs.push(x)}
 const candidates:{url:string,title:string}[]=[];const dedup=new Set<string>();$('a[href]').each((_i,el)=>{const a=$(el);const href=a.attr('href')||'';if(!href||/^(javascript:|mailto:|tel:|#)/i.test(href))return;let u:URL;try{u=new URL(href,s.url)}catch{return}if(!['https:','http:'].includes(u.protocol)||u.origin!==origin||!robots.isAllowed(u.href,UA))return;const title=text(a.find('h1,h2,h3,h4,.jc-title').first().text()||a.text());if(title.length>140||!role.test(title)||senior.test(title)||!/(job|career|vacan|position|opening|recruit)/i.test(u.pathname))return;u.hash='';if(u.href===s.url||dedup.has(u.href))return;dedup.add(u.href);candidates.push({url:u.href,title})});
 if(candidates.length>3)partial=true;
 // A crawl delay applies between every request; skip detail pages rather than violate it.
 if(delay&&delay>0&&candidates.length){partial=true;error=`robots.txt specifies a ${delay}s crawl delay; detail pages require a dedicated adapter`}
 else for(const candidate of candidates.slice(0,3)){try{const d=await get(candidate.url,allowed);if(new URL(d.r.url).origin!==origin){partial=true;continue}const detail=cheerio.load(d.txt);const postings=structured(detail);for(const posting of postings){const j=parseJob(posting,s,candidate.url,stamp);if(j)jobs.push(j)}if(!postings.length){const heading=text(detail('h1').first().text());const description=text(detail('main').first().text()||detail('article').first().text());const c=classify(heading,description);if(c&&description.length>=100&&heading.toLowerCase()===candidate.title.toLowerCase())jobs.push({source:s.id,source_id:candidate.url,title:heading,company:s.name,location:null,description,job_url:candidate.url,apply_url:candidate.url,category:c.category,level:c.level,last_seen:stamp,status:'active'});else partial=true}}catch{partial=true}}
 jobs=await storeJobs(db,jobs);
 // A supported empty page must explicitly say so. Absence of matching links alone is inconclusive.
 const pageText=text($('main').text()||$('body').text());const explicitlyEmpty=/no (?:current |open |active )?(?:job )?(?:vacancies|openings|positions|jobs)|no jobs (?:found|available)|no current opportunities/i.test(pageText);
 if(partial)state='partial';else if(structuredJobs.length||candidates.length||explicitlyEmpty)state='ok';else {state='unsupported';error='No recognizable job listings; the page may need a source-specific adapter'}
 const update:any={id:s.id,name:s.name,url:s.url,last_checked:stamp,state,error,count:jobs.length};if(state==='ok'||state==='partial')update.last_success=stamp;const {error:e}=await db.from('jf_sources').upsert(update);if(e)throw e;return {id:s.id,state,count:jobs.length};
 }catch(e){const message=String(e).slice(0,300);if(state!=='restricted')state=/HTTP (401|403|429)|robots\.txt/i.test(message)?'restricted':'error';await db.from('jf_sources').upsert({id:s.id,name:s.name,url:s.url,last_checked:stamp,state,error:message});return {id:s.id,state,error:message}}
}
async function storeJobs(db:any,jobs:Job[]) {
 const unique=[...new Map(jobs.map(j=>[j.source_id,j])).values()];
 for(const hasDate of [true,false]){
  const rows=unique.filter(job=>Boolean(job.posted_at)===hasDate);
  if(!rows.length)continue;
  const {error}=await db.from('jf_jobs').upsert(rows,{onConflict:'source,source_id',defaultToNull:false});
  if(error)throw error;
 }
 return unique;
}

Deno.serve(async req=>{
 const secret=req.headers.get('x-collector-secret');
 if(req.method!=='POST'||!SERVICE_KEY||!secret||secret.length>256)return new Response('Unauthorized',{status:401});
 const db=createClient(Deno.env.get('SUPABASE_URL')!,SERVICE_KEY);
 const {data:authorized,error:authError}=await db.rpc('jf_authorize_collector',{candidate:secret});
 if(authError||authorized!==true)return new Response('Unauthorized',{status:401});
 const body=await req.json().catch(()=>({}));
 const batch=body.batch;
 if(!Number.isInteger(batch)||batch<0||batch>11)return new Response('Invalid batch',{status:400});
 const ids=body.ids;
 if(!Array.isArray(ids)||!ids.length||ids.length>16||!ids.every(id=>typeof id==='string'&&/^[a-z0-9_]+$/.test(id)))
  return new Response('Invalid source list',{status:400});
 const {data,error}=await db.from('jf_sources').select('id,name,url,scan_method,scan_batch')
  .eq('enabled',true).neq('scan_method','manual').eq('scan_batch',batch).in('id',ids);
 if(error)return Response.json({error:error.message},{status:500});
 const results=[];
 // Separate walks by origin. A provider's publisher endpoints are requested sequentially.
 const origins=new Map<string,Source[]>();
 for(const source of data||[]){
  const origin=new URL(source.url).origin;
  if(!origins.has(origin))origins.set(origin,[]);
  origins.get(origin)!.push(source);
 }
 const groups=[...origins.values()];
 for(let i=0;i<groups.length;i+=4){
  results.push(...(await Promise.all(groups.slice(i,i+4).map(async group=>{
   const completed=[];
   for(const [index,source] of group.entries()){
    if(index&&source.scan_method==='itpro')await new Promise(resolve=>setTimeout(resolve,10000));
    completed.push(await scan(db,source));
   }
   return completed;
  }))).flat());
 }
 return Response.json({ok:true,batch,results});
});
