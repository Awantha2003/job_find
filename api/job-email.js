import {createClient} from '@supabase/supabase-js';
import {findRecipient, mailto, readListing} from '../lib/job-email.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).end();
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return res.status(401).end();
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(req.query.id)) return res.status(400).end();
  const db = createClient(process.env.VITE_SUPABASE_URL || 'https://mgxawilhnlewsckefqdl.supabase.co',
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_d6sNyhgDVuU6pKce_SLXdw_HTDlJaya');
  const {data: {user}} = await db.auth.getUser(token);
  if (!user) return res.status(401).end();
  const {data: job, error} = await db.from('jf_jobs').select('apply_url,job_url,description,source').eq('id', req.query.id).maybeSingle();
  if (error || !job) return res.status(error ? 502 : 404).end();
  let email = mailto(job.apply_url) || findRecipient(job.description);
  if (!email) {
    const {data: source} = await db.from('jf_sources').select('url').eq('id', job.source).maybeSingle();
    if (source) {
      for (const url of new Set([job.job_url, job.apply_url].filter(Boolean))) {
        try {email = await readListing(url, source.url);} catch {continue;}
        if (email) break;
      }
    }
  }
  return res.json({email});
}
