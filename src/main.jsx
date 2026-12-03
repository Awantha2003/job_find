import React, {useEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createClient} from '@supabase/supabase-js';
import { Search, BriefcaseBusiness, Bookmark, LayoutGrid, SlidersHorizontal, MapPin, ExternalLink, ArrowUpRight, X, LogOut, ChevronDown, RefreshCw, Check, Sparkles, Menu, Clock3, Mail, LockKeyhole } from 'lucide-react';
import {CareerChoices, blankChoices} from './CareerChoices.jsx';
import {categories, levels} from '../supabase/functions/_shared/careers.js';
import PhoneAlerts, {disablePush} from './PhoneAlerts.jsx';
import MyCV from './MyCV.jsx';
import ApplicationDraft from './ApplicationDraft.jsx';
import './style.css';
const URL=import.meta.env.VITE_SUPABASE_URL || 'https://mgxawilhnlewsckefqdl.supabase.co';
const KEY=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_d6sNyhgDVuU6pKce_SLXdw_HTDlJaya';
const db=createClient(URL,KEY);
const states=[['not_applied','Not applied'],['saved','Saved'],['applied','Applied'],['interview','Interview'],['rejected','Rejected'],['offer','Offer']];
const tabLabels = {
 discover: 'Discover jobs',
 saved: 'Saved jobs',
 applied: 'Applications',
};
const tabFromHash = () => {
 const value = window.location.hash.slice(1);
 return Object.hasOwn(tabLabels, value) ? value : 'discover';
};
const emptyMarks = {};
const applicationStatuses = new Set(['applied', 'interview', 'rejected', 'offer']);
const jobLocation = job => job.location?.trim() || 'Location unspecified';
const age=(d)=>{if(!d)return 'Not checked yet';const n=Math.max(0,Math.floor((Date.now()-new Date(d).getTime())/60000));return n<1?'Just now':n<60?`${n}m ago`:n<1440?`${Math.floor(n/60)}h ago`:`${Math.floor(n/1440)}d ago`};
const initials=(s)=>s?.replace(/[^a-z0-9 ]/gi,'').split(' ').filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'J';
function App(){
 const [jobs,setJobs]=useState([]),[sources,setSources]=useState([]),[tracker,setTracker]=useState(null),[user,setUser]=useState(null),[auth,setAuth]=useState(''),[query,setQuery]=useState(''),[level,setLevel]=useState('All levels'),[category,setCategory]=useState('All roles'),[tab,setTab]=useState(tabFromHash),[selected,setSelected]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[authError,setAuthError]=useState(''),[notice,setNotice]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[menu,setMenu]=useState(false);
 const [authReady,setAuthReady] = useState(false);
 const [signupChoices,setSignupChoices] = useState(blankChoices);
 const [editing,setEditing] = useState(null);
 const [prefError,setPrefError] = useState('');
 const prefs = user?.user_metadata?.job_preferences;
 const hasPrefs = Array.isArray(prefs?.categories) && prefs.categories.length > 0 && Array.isArray(prefs?.levels) && prefs.levels.length > 0;
 const [cvOwner, setCvOwner] = useState(null);
 const [location, setLocation] = useState('');
 const [applicationStatus, setApplicationStatus] = useState('');
 const [trackerError, setTrackerError] = useState('');
 const [trackerRetry, setTrackerRetry] = useState(0);
 const [pendingJobs, setPendingJobs] = useState(new Set());
 const writes = useRef(new Set());
 const userId = user?.id;
 useEffect(() => setCvOwner(null), [userId]);
 const currentTracker = tracker?.userId === userId ? tracker : null;
 const marks = currentTracker?.marks || emptyMarks;
 useEffect(() => {
  const {data:{subscription}} = db.auth.onAuthStateChange((_event, session) => {
   setUser(session?.user || null);
   setAuthReady(true);
  });
  return () => subscription.unsubscribe();
 }, []);
 const loadingFeed = useRef(false);
 async function load() {
  if (loadingFeed.current) return;
  loadingFeed.current = true;
  setLoading(true);
  setError('');
  try {
   const jobs = [];
   const pageSize = 500;
   const sourceRequest = db.from('jf_sources').select('id,name,last_success,state').order('name').then(result => result);
   for (let start = 0; ; start += pageSize) {
    const {data, error} = await db.from('jf_jobs').select('*').eq('status', 'active')
     .order('feed_date', {ascending: false}).order('id')
     .range(start, start + pageSize - 1);
    if (error) throw error;
    jobs.push(...data);
    if (data.length < pageSize) break;
   }
   setJobs([...new Map(jobs.map(job => [job.id, job])).values()]);
   const sourceResult = await sourceRequest;
   if (sourceResult.data) setSources(sourceResult.data);
  } catch {
   setError('Could not load jobs. Please try again later.');
  } finally {
   loadingFeed.current = false;
   setLoading(false);
  }
 }
 useEffect(()=>{load();const id=setInterval(load,300000);return()=>clearInterval(id)},[]);
 useEffect(() => {
  if (!userId) {
   setTracker(null);
   setTrackerError('');
   return;
  }
  let cancelled = false;
  setTrackerError('');
  async function loadTracker() {
   const items = [];
   for (let start=0; ; start+=500) {
    const {data,error} = await db.from('jf_applications').select('job_id,status,hidden_from_explore,job:jf_jobs(*)')
     .eq('user_id',userId).order('job_id').range(start,start+499);
    if (cancelled) return;
    if (error) {setTrackerError('Could not load your application tracker.'); return;}
    items.push(...data);
    if (data.length < 500) break;
   }
   setTracker({userId,marks:Object.fromEntries(items.map(item => [item.job_id,item]))});
  }
  loadTracker();
  return () => { cancelled = true; };
 }, [userId, trackerRetry]);

 const trackedJobs = useMemo(() => Object.values(marks)
  .filter(item => item.job && item.status !== 'not_applied')
  .map(item => item.job)
  .sort((a, b) => Date.parse(b.first_seen) - Date.parse(a.first_seen)), [marks]);
 const currentJobs = useMemo(() => {
  if (tab === 'discover') {
   if (!authReady || userId && (!hasPrefs || !currentTracker)) return [];
   return jobs.filter(job => !marks[job.id]?.hidden_from_explore && !applicationStatuses.has(marks[job.id]?.status)
    && (!userId || (prefs.categories.includes(job.category || 'Other') && prefs.levels.includes(job.level || 'Unspecified'))));
  }
  return trackedJobs.filter(job => tab === 'saved'
   ? marks[job.id].status === 'saved'
   : applicationStatuses.has(marks[job.id].status));
 }, [jobs, marks, tab, trackedJobs, userId, currentTracker, hasPrefs, prefs, authReady]);

 const locations = useMemo(() => [...new Set(currentJobs.map(jobLocation))]
  .sort((a, b) => a.localeCompare(b)), [currentJobs]);
 const searchTerms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 const hasFilters = Boolean(searchTerms.length || location || applicationStatus
  || level !== 'All levels' || category !== 'All roles');
 const visible = currentJobs.filter(job => {
  const text = [job.title, job.company, job.location, job.description, job.category, job.level]
   .join(' ').toLowerCase();
  return searchTerms.every(term => text.includes(term))
   && (level === 'All levels' || (job.level || 'Unspecified') === level)
   && (category === 'All roles' || (job.category || 'Other IT') === category)
   && (!location || jobLocation(job) === location)
   && (!applicationStatus || marks[job.id]?.status === applicationStatus);
 });

 function clearFilters() {
  setQuery('');
  setCategory('All roles');
  setLevel('All levels');
  setLocation('');
  setApplicationStatus('');
 }

 useEffect(() => {
  function syncTab() {
   setTab(tabFromHash());
   clearFilters();
   setMenu(false);
  }
  window.addEventListener('hashchange', syncTab);
  return () => window.removeEventListener('hashchange', syncTab);
 }, []);

 function openTab(nextTab) {
  if (nextTab !== tab) {
   clearFilters();
   setTab(nextTab);
   window.location.hash = nextTab === 'discover' ? '' : nextTab;
   window.scrollTo({top: 0});
  }
  setMenu(false);
 }

 async function setStatus(job, status, hide = false) {
  if (!userId) {
   setAuth('signin');
   return;
  }
  if (!currentTracker || (!hide && marks[job.id]?.status === status)) return;
  const writeKey = `${userId}:${job.id}`;
  if (writes.current.has(writeKey)) return;
  writes.current.add(writeKey);
  setPendingJobs(new Set(writes.current));
  const item = {user_id: userId, job_id: job.id, ...(hide ? {hidden_from_explore:true} : {status}), updated_at: new Date().toISOString()};
  try {
   const {error} = await db.from('jf_applications').upsert(item, {onConflict: 'user_id,job_id', defaultToNull:false});
   if (error) throw error;
   setTracker(previous => previous?.userId === userId ? {
    userId,
    marks: {...previous.marks, [job.id]: {status:'not_applied', ...previous.marks[job.id], ...item, job}},
   } : previous);
   setNotice(hide ? 'Removed from your Explore feed.' : status === 'not_applied' ? 'Application status cleared.'
    : `Marked as ${states.find(([value]) => value === status)[1]}.`);
  } catch {
   setNotice('Could not save. Please try again.');
  } finally {
   writes.current.delete(writeKey);
   setPendingJobs(new Set(writes.current));
  }
 }

 useEffect(() => {
  if (!notice) return;
  const timer = setTimeout(() => setNotice(''), 3000);
  return () => clearTimeout(timer);
 }, [notice]);

 function statusPending(job) {
  return Boolean(userId && (!currentTracker || pendingJobs.has(`${userId}:${job.id}`)));
 }

 async function signOut() {
  try {await disablePush(db);} catch {setNotice('Could not disconnect phone alerts. Try again.'); return;}
  await db.auth.signOut();
 }
 function startPreferences() {
  setPrefError('');
  setEditing({userId,value:hasPrefs ? prefs : blankChoices});
 }
 async function savePreferences() {
  setBusy(true);
  const {error} = await db.auth.updateUser({data:{job_preferences:editing.value}});
  setBusy(false);
  if (error) {setPrefError(error.message); return;}
  clearFilters();
  setEditing(null);
 }
 async function submit(e){e.preventDefault();setBusy(true);setAuthError('');const {data,error}=auth==='signup'?await db.auth.signUp({email,password,options:{data:{job_preferences:signupChoices},emailRedirectTo:window.location.origin}}):await db.auth.signInWithPassword({email,password});setBusy(false);if(error){setAuthError(error.message);return}if(auth==='signup'&&!data.session){setAuthError('Account created! Check your email for a confirmation link, then sign in.');return}setAuth('');setPassword('')}
 const saved=Object.values(marks).filter(x=>x.status==='saved').length,applied=Object.values(marks).filter(x=>applicationStatuses.has(x.status)).length;
 const sourceTime = sources.reduce((latest, source) => source.last_success > latest ? source.last_success : latest, '');
 const sourceNames = Object.fromEntries(sources.map(source => [source.id, source.name]));
 useEffect(() => {
  if (!menu) return;
  const closeOnEscape = event => {if (event.key === 'Escape') setMenu(false);};
  window.addEventListener('keydown',closeOnEscape);
  return () => window.removeEventListener('keydown',closeOnEscape);
 }, [menu]);
 return <div className="app">{menu && <button className="nav-backdrop" aria-label="Close navigation" onClick={()=>setMenu(false)}/>}<aside id="workspace-nav" className={'sidebar '+(menu?'show':'')}><div className="brand"><span className="brandmark"><span>✳</span></span><span>firststep<small>YOUR CAREER, IN MOTION</small></span></div><div className="navcaption">WORKSPACE</div><nav><button className={tab==='discover'?'active':''} onClick={()=>openTab('discover')}><LayoutGrid size={18}/> Discover jobs </button><button className={tab==='saved'?'active':''} onClick={()=>openTab('saved')}><Bookmark size={18}/> Saved jobs <b>{saved}</b></button><button className={tab==='applied'?'active':''} onClick={()=>openTab('applied')}><BriefcaseBusiness size={18}/> Applications <b>{applied}</b></button></nav><div className="sidebar-card"><div className="spark"><Sparkles size={17}/></div><strong>Small steps.<br/>Big beginnings.</strong><p>Your next opportunity is closer than you think.</p><span>Made for your first move ✨</span></div><div className="sidebottom"><div className="avatar">{user?initials(user.email):'✳'}</div><div><strong>{user?user.email.split('@')[0]:'Your workspace'}</strong><small>{user?user.email:'Sign in to save progress'}</small></div>{user?<button aria-label="Sign out" onClick={signOut}><LogOut size={17}/></button>:null}</div></aside><main className="main"><header><button className="mobile-menu icon" aria-label="Open menu" aria-controls="workspace-nav" aria-expanded={menu} onClick={()=>setMenu(!menu)}><Menu/></button><div className="breadcrumb">Workspace <span>/</span> <strong>{tabLabels[tab]}</strong></div><div className="header-right">{user && <button className="account" onClick={()=>setCvOwner(user.id)}>My CV</button>}<span className="live"><i/> {sourceTime?'Sources connected':'Getting started'}</span>{user?<button className="account" onClick={signOut}>Sign out <LogOut size={15}/></button>:<button className="account" onClick={()=>setAuth('signin')}>Sign in <ArrowUpRight size={16}/></button>}</div></header><div className="content"><div className="intro"><div><div className="eyebrow"><span/> THE NEXT CHAPTER STARTS HERE</div><h1>Find your next <em>opportunity.</em></h1><p>Discover opportunities across Sri Lanka. Less searching,<br className="desktop"/> more taking the next step.</p><div className="intro-actions"><button className="primary" onClick={()=>document.getElementById('jobs').scrollIntoView({behavior:'smooth'})}>Explore opportunities <ArrowUpRight size={17}/></button><span><span className="tinyavatars"><i>A</i><i>S</i><i>K</i></span> Built for Sri Lanka’s next generation</span></div></div><div className="hero-art" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-star">✳</div><div className="float-card"><span>✦</span><div><strong>Your next move</strong><small>is out there</small></div></div><div className="float-pill">✧ &nbsp; YOU’VE GOT THIS</div></div></div><div className="stats"><div><span className="stat-icon violet"><BriefcaseBusiness size={18}/></span><div><strong>{(tab==='discover' ? currentJobs.length : jobs.length).toString().padStart(2,'0')}</strong><small>Open opportunities</small></div></div><div><span className="stat-icon mint"><Bookmark size={18}/></span><div><strong>{saved.toString().padStart(2,'0')}</strong><small>Saved for later</small></div></div><div><span className="stat-icon yellow"><Check size={19}/></span><div><strong>{applied.toString().padStart(2,'0')}</strong><small>Applications tracked</small></div></div><div className="refresh-stat"><span className="stat-icon pale"><RefreshCw size={18}/></span><div><strong>{sourceTime?age(sourceTime):'—'}</strong><small>Last source update</small></div></div></div><section className="jobs-section" id="jobs"><div className="section-title"><div><div className="eyebrow muted">CURATED FOR YOUR NEXT MOVE</div><h2>{tab==='discover'?'Explore opportunities':tab==='saved'?'Saved opportunities':'Your applications'} <span>✳</span></h2><p>{tab==='discover'?'Opportunities across Sri Lanka, newest first.':'Keep track of the roles that matter to you.'}</p></div>{user && tab === 'discover' && <PhoneAlerts key={userId} db={db} hasPrefs={hasPrefs}/>}{user && tab === 'discover' && <button className="account" onClick={startPreferences}>Job preferences</button>}<div className="results-pill" aria-live="polite">{visible.length} {visible.length===1?'opportunity':'opportunities'}</div></div><div className="filters"><label className="search"><Search size={19}/><input aria-label="Search jobs" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search by role, company, or keyword..."/></label><label className="select-wrap"><SlidersHorizontal size={16}/><select aria-label="Role category" value={category} onChange={e=>setCategory(e.target.value)}><option>All roles</option>{(tab==='discover' && hasPrefs ? prefs.categories : categories).map(x=><option key={x}>{x}</option>)}</select><ChevronDown size={15}/></label><label className="select-wrap"><select aria-label="Experience level" value={level} onChange={e=>setLevel(e.target.value)}>{['All levels',...(tab==='discover' && hasPrefs ? prefs.levels : levels)].map(x=><option key={x}>{x}</option>)}</select><ChevronDown size={15}/></label>
  <label className="select-wrap"><MapPin size={16}/><select aria-label="Location" value={location} onChange={e=>setLocation(e.target.value)}>
   <option value="">All locations</option>
   {location && !locations.includes(location) && <option>{location}</option>}
   {locations.map(value => <option key={value}>{value}</option>)}
  </select><ChevronDown size={15}/></label>
  {tab === 'applied' && <label className="select-wrap"><select aria-label="Filter by application status" value={applicationStatus} onChange={e=>setApplicationStatus(e.target.value)}>
   <option value="">All statuses</option>
   {states.filter(([value]) => applicationStatuses.has(value)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
  </select><ChevronDown size={15}/></label>}
  {hasFilters && <button className="clear-filters" onClick={clearFilters}>Clear filters</button>}
 </div><div className="list-head"><span>OPPORTUNITY</span><span>LOCATION</span><span>POSTED / FOUND</span><span></span></div>{trackerError && userId && <div className="notice error" role="alert">{trackerError} <button onClick={()=>setTrackerRetry(value=>value+1)}>Retry</button></div>}
 {tab === 'discover' && error && <div className="notice error" role="alert">{error} <button onClick={load}>Retry</button></div>}
 {(tab === 'discover' ? (!authReady || loading && !jobs.length || userId && !currentTracker && !trackerError) : userId && !currentTracker && !trackerError)
  ? <div className="empty" role="status"><RefreshCw className="spin"/><h3>Loading opportunities…</h3></div>
  : visible.length === 0
  ? <div className="empty">
   <div className="empty-icon"><Search size={25}/></div>
   {tab !== 'discover' && !userId ? <>
    <h3>Sign in to view {tab === 'saved' ? 'saved jobs' : 'applications'}</h3>
    <button onClick={()=>setAuth('signin')}>Sign in</button>
   </> : userId && tab==='discover' && !hasPrefs ? <>
    <h3>Which jobs would you like to see?</h3><button onClick={startPreferences}>Choose your fields and levels</button>
   </> : hasFilters ? <>
    <h3>No matching opportunities</h3><p>Try a different keyword or clear your filters.</p>
   </> : tab !== 'discover' ? <>
    <h3>{tab === 'saved' ? 'No saved jobs yet' : 'No applications tracked yet'}</h3>
    <p>{tab === 'saved' ? 'Bookmark jobs to come back to them.' : 'Open a job and update its application status to track it here.'}</p>
    <button onClick={()=>openTab('discover')}>Discover jobs</button>
   </> : <h3>{error ? 'Job feed unavailable' : userId ? 'No new opportunities match your preferences yet' : 'No opportunities in the feed yet'}</h3>}
  </div>:<div className="job-list">{visible.map((j,i)=><div className="job-row" key={j.id}><button className="job-main" onClick={()=>setSelected(j)}><span className={'company-icon color'+i%5}>{initials(j.company)}</span><span><strong>{j.title}</strong><small>{j.company} <span>·</span> {j.level||'Unspecified'}
  {tab === 'applied' && <> <span>·</span> {states.find(([value]) => value === marks[j.id]?.status)?.[1]}</>}
  {tab === 'discover' && sourceNames[j.source] && <> <span>·</span> {sourceNames[j.source]}</>}
  {j.status === 'closed' && <> <span>·</span> Closed</>}
 </small></span></button><div className="job-location"><MapPin size={15}/>{jobLocation(j)}</div><div className="job-time"><Clock3 size={15}/>{age(j.posted_at || j.first_seen)}</div><div className="row-actions">{tab==='discover' && <button aria-label="Remove from Explore" title="Remove from Explore" disabled={statusPending(j)} onClick={()=>setStatus(j,undefined,true)}><X size={17}/><span>Remove</span></button>}{!applicationStatuses.has(marks[j.id]?.status) && <button aria-label={marks[j.id]?.status==='saved'?'Remove saved job':'Save job'} aria-pressed={marks[j.id]?.status==='saved'} disabled={statusPending(j)} className={marks[j.id]?.status==='saved'?'saved':''} onClick={()=>setStatus(j,marks[j.id]?.status==='saved'?'not_applied':'saved')}><Bookmark size={18}/><span>{marks[j.id]?.status==='saved'?'Saved':'Save'}</span></button>}<button aria-label="View job details" onClick={()=>setSelected(j)}><ArrowUpRight size={19}/><span>Details</span></button></div></div>)}</div>}<div className="footnote"><span><i/> {sourceTime?`Last successful update ${age(sourceTime)}`:'Awaiting first successful update'}</span><span>Jobs link back to their original source <ArrowUpRight size={14}/></span></div></section><footer><span>© {new Date().getFullYear()} firststep. Made for what’s next.</span><span>Built with purpose, for Sri Lanka ♡</span></footer></div></main>{user && cvOwner === user.id && <MyCV key={user.id} userId={user.id} db={db} close={()=>setCvOwner(null)}/>}
 {userId && editing?.userId === userId && <div className="overlay"><section className="modal" role="dialog" aria-modal="true" aria-label="Job preferences">
  <button className="close" aria-label="Close" onClick={()=>setEditing(null)}><X/></button>
  <h2>Job preferences</h2><p>Choose at least one career field and one experience level.</p>
  <CareerChoices value={editing.value} onChange={value=>setEditing({...editing,value})}/>
  {prefError && <p role="alert">{prefError}</p>}
  <button className="primary" disabled={busy || !editing.value.categories.length || !editing.value.levels.length} onClick={savePreferences}>Save preferences</button>
 </section></div>}
 {notice&&<div className="toast" role="status">{notice}</div>}{selected && cvOwner !== userId && <div className="overlay" onClick={()=>setSelected(null)}><div className="drawer" onClick={e=>e.stopPropagation()} role="dialog" aria-modal="true"><button className="close" onClick={()=>setSelected(null)} aria-label="Close"><X/></button><span className="company-icon color0 large">{initials(selected.company)}</span><div className="eyebrow muted">{selected.company}</div><h2>{selected.title}</h2><div className="detail-meta"><span><MapPin size={15}/>{selected.location||'Not specified'}</span><span><Clock3 size={15}/>Found {age(selected.first_seen)}</span></div><div className="badges"><span>{selected.level||'Unspecified'}</span><span>{selected.category||'Other IT'}</span><span>{selected.status}</span></div><hr/><h3>About this opportunity</h3><p className="description">{selected.description||'The full job description is available on the original job page.'}</p><p className="detail-source">Source: {sourceNames[selected.source] || selected.company} · Last seen {age(selected.last_seen)}</p><label className="status-label">Your application status<select disabled={statusPending(selected)} value={marks[selected.id]?.status||'not_applied'} onChange={e=>setStatus(selected,e.target.value)}>{states.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><a className="primary apply" href={selected.apply_url||selected.job_url} target="_blank" rel="noopener noreferrer">Apply on original job page <ExternalLink size={17}/></a><small className="apply-help">After submitting, set your application status to Applied.</small>
 {user ? <ApplicationDraft key={`${user.id}:${selected.id}`} job={selected} userId={user.id} openCV={()=>setCvOwner(user.id)}
  getCV={async () => {const {data,error}=await db.from('jf_account_cvs').select('pdf,filename').eq('user_id',user.id).maybeSingle(); if(error) throw new Error('Could not load your CV. Try again.'); return data;}}
  getAccessToken={async () => (await db.auth.getSession()).data.session?.access_token}/>
  : <button className="draft-sign-in" onClick={()=>setAuth('signin')}>Sign in to draft an application email</button>}</div></div>}{auth&&<div className="overlay" onClick={()=>{setAuth('');setAuthError('')}}><div className="modal" onClick={e=>e.stopPropagation()} role="dialog" aria-modal="true"><button className="close" onClick={()=>{setAuth('');setAuthError('')}} aria-label="Close"><X/></button><div className="brandmark modal-logo">✳</div><h2>{auth==='signup'?'Start your journey.':'Welcome back.'}</h2><p>{auth==='signup'?'Create an account to save jobs and track your applications.':'Sign in to pick up where you left off.'}</p><form onSubmit={submit}><label>Email address<div><Mail size={17}/><input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></div></label><label>Password<div><LockKeyhole size={17}/><input required minLength={6} type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 6 characters"/></div></label>{auth==='signup' && <CareerChoices value={signupChoices} onChange={setSignupChoices}/>}
 {authError&&<p className="form-message">{authError}</p>}<button className="primary" disabled={busy || auth==='signup' && (!signupChoices.categories.length || !signupChoices.levels.length)}>{busy?'Please wait…':auth==='signup'?'Create account':'Sign in'} <ArrowUpRight size={17}/></button></form><p className="authswitch">{auth==='signup'?'Already have an account?':'New here?'} <button onClick={()=>{setAuth(auth==='signup'?'signin':'signup');setAuthError('')}}>{auth==='signup'?'Sign in':'Create account'}</button></p></div></div>}</div>
}
createRoot(document.getElementById('root')).render(<App/>);
