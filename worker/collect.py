"""Collect public, accessible job listings. Run periodically with DATABASE_URL set."""
import os, re, sys, time, hashlib
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser
import httpx
import psycopg
from bs4 import BeautifulSoup

BASE='https://lanka.dev'
SOURCE='lanka_dev'
HEADERS={'User-Agent':'FirstStepJobFinder/1.0 (+https://github.com/Awantha2003/job_find; job discovery)'}
ROLE=re.compile(r'\b(software|developer|engineer|programmer|devops|quality assurance|\bqa\b|data|business analyst|it support|information technology|cyber|cloud|technical support|systems administrator|web development)\b',re.I)
SENIOR=re.compile(r'\b(senior|sr\.?|lead|principal|architect|manager|head of|director|[3-9]\+?\s*(?:-|to)?\s*[0-9]*\s*years)\b',re.I)
JUNIOR=re.compile(r'\b(intern|trainee|associate|junior|graduate|entry.level|fresh|0\s*[-–]\s*[12]\s*years|[01]\+?\s*years)\b',re.I)
def classify(title, text):
    if not ROLE.search(title) or SENIOR.search(title): return None
    if SENIOR.search(text) and not JUNIOR.search(text): return None
    low=title.lower()
    level='Internship' if re.search(r'intern|trainee',low) else 'Associate' if 'associate' in low else 'Entry level' if JUNIOR.search(title+' '+text) else 'Unspecified'
    category='Quality Assurance' if re.search(r'\bqa\b|quality assurance|test engineer',low) else 'Data & Analytics' if 'data' in low else 'Business Analysis' if 'business analyst' in low else 'IT Support' if re.search(r'it support|technical support|systems administrator',low) else 'Software Engineering' if re.search(r'software|developer|programmer|web development',low) else 'Other IT'
    return level,category

def collect():
    with httpx.Client(headers=HEADERS,follow_redirects=True,timeout=25) as c:
        robot=c.get(BASE+'/robots.txt'); robot.raise_for_status()
        rp=RobotFileParser();rp.parse(robot.text.splitlines())
        if not rp.can_fetch(HEADERS['User-Agent'],BASE+'/jobs'): raise RuntimeError('robots.txt disallows listing')
        resp=c.get(BASE+'/jobs');resp.raise_for_status(); soup=BeautifulSoup(resp.text,'html.parser')
        rows=soup.select('article.job-row')
        if not rows: raise RuntimeError('No job rows found; source may have changed layout')
        results=[]
        for row in rows:
            a=row.select_one('h2.job-title a'); comp=row.select_one('.job-company')
            if not a or not comp: continue
            title=a.get_text(' ',strip=True); link=urljoin(BASE,a.get('href',''))
            if not ROLE.search(title) or SENIOR.search(title): continue
            if not rp.can_fetch(HEADERS['User-Agent'],link): continue
            try:
                detail=c.get(link);detail.raise_for_status(); d=BeautifulSoup(detail.text,'html.parser')
                main=d.select_one('main') or d
                text=main.get_text('\n',strip=True)[:10000]
                match=classify(title,text)
                if not match: continue
                meta=row.select_one('.job-meta');spans=meta.select('span') if meta else []
                location=spans[-1].get_text(' ',strip=True) if len(spans)>1 and spans[-1]!=comp else 'Sri Lanka'
                links=[a.get('href') for a in main.find_all('a',href=True) if re.search(r'apply|view.*job|original',a.get_text(' ',strip=True),re.I)]
                ext=next((urljoin(link,u) for u in links if urlparse(urljoin(link,u)).hostname not in ('lanka.dev','www.lanka.dev')),None)
                results.append((SOURCE,link,title,comp.get_text(' ',strip=True),location,text,link,ext,match[1],match[0]))
            except httpx.HTTPError as e: print('Detail unavailable:',link,str(e),file=sys.stderr)
            time.sleep(.25)
        return results

def main():
    uri=os.environ.get('DATABASE_URL')
    if not uri: raise RuntimeError('DATABASE_URL is required')
    with psycopg.connect(uri) as conn:
        with conn.cursor() as cur:
            cur.execute("insert into public.jf_sources(id,name,url,state) values (%s,%s,%s,'pending') on conflict(id) do nothing",(SOURCE,'Lanka.dev',BASE+'/jobs'))
            conn.commit()
            try:
                jobs=collect()
                for job in jobs:
                    cur.execute('''insert into public.jf_jobs(source,source_id,title,company,location,description,job_url,apply_url,category,level,last_seen,status)
                    values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,now(),'active') on conflict(source,source_id) do update set title=excluded.title,company=excluded.company,location=excluded.location,description=excluded.description,job_url=excluded.job_url,apply_url=excluded.apply_url,category=excluded.category,level=excluded.level,last_seen=now(),status='active' ''',job)
                # Absence from an upstream listing does not prove closure.
                cur.execute("update public.jf_jobs set status='unknown' where source=%s and last_seen < now()-interval '24 hours' and status='active'",(SOURCE,))
                cur.execute("update public.jf_sources set last_checked=now(),last_success=now(),state='ok',error=null,count=%s where id=%s",(len(jobs),SOURCE))
                conn.commit();print(f'{len(jobs)} matching jobs collected')
            except Exception as e:
                conn.rollback();cur.execute("update public.jf_sources set last_checked=now(),state='error',error=%s where id=%s",(str(e)[:300],SOURCE));conn.commit();raise
if __name__=='__main__': main()
