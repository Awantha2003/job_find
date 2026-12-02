import React, {useEffect, useState} from 'react';

import {emailFile, gmailDraft} from './emailFile.js';

const gmailClient = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const emailPattern = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/i;
export default function ApplicationDraft({job, userId, getAccessToken, openCV, getCV}) {
  const portfolioKey = 'firststep.portfolio.' + userId;
  const [portfolio, setPortfolio] = useState(() => {
    try {return localStorage.getItem(portfolioKey) || '';} catch {return '';}
  });
  const [attachment, setAttachment] = useState(null);
  const [created, setCreated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);
  const [found, setFound] = useState(null);
  const [needsCV, setNeedsCV] = useState(false);
  useEffect(() => {
    if (!opened) return;
    if (gmailClient && !document.getElementById('google-identity')) {
      const script = document.createElement('script');
      script.id = 'google-identity';
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      document.head.appendChild(script);
    }
    const controller = new AbortController();
    async function lookup() {
      try {
        const token = await getAccessToken();
        const response = await fetch('/api/job-email?id=' + encodeURIComponent(job.id), {
          headers: {Authorization: 'Bearer ' + token}, signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const {email} = await response.json();
        if (!controller.signal.aborted) {setFound(email || ''); setRecipient(email || '');}
      } catch {
        if (!controller.signal.aborted) setFound('');
      }
    }
    lookup();
    return () => controller.abort();
  }, [opened, job.id]);

  async function generate(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      if (portfolio.trim() && !/^https?:\/\/[^\s]+$/i.test(portfolio.trim())) throw new Error('Enter the full portfolio link starting with https://.');
      try {localStorage.setItem(portfolioKey, portfolio.trim());} catch { /* Optional browser preference. */ }
      const cv = await getCV();
      if (!cv) {setNeedsCV(true); return;}
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in again to create a draft.');
      const response = await fetch('/api/application-draft', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`},
        body: JSON.stringify({jobId: job.id, portfolio: portfolio.trim(), cv: cv.pdf}),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) throw new Error(result?.error || 'Could not create a draft.');
      setAttachment(cv);
      setCreated(false);
      setSubject(result.subject);
      setBody(result.body);
    } catch (failure) {
      setError(failure.message || 'Could not create a draft.');
    } finally {
      setBusy(false);
    }
  }

  async function exportDraft(toGmail) {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const raw = emailFile(recipient.trim(), subject, body, attachment);
      if (toGmail) {
        await gmailDraft(raw, gmailClient);
        setCreated(true);
      } else {
        const href = URL.createObjectURL(new Blob([raw], {type:'message/rfc822'}));
        const link = document.createElement('a');
        link.href = href;
        link.download = 'Application.eml';
        link.click();
        setTimeout(() => URL.revokeObjectURL(href), 10000);
      }
    } catch (failure) {setError(failure.message);}
    finally {setSaving(false);}
  }
  const gmail = new URL('https://mail.google.com/mail/');
  gmail.search = new URLSearchParams({view: 'cm', fs: '1', to: recipient.trim(), su: subject, body});
  return <details className="application-draft" onToggle={e => {if (e.currentTarget.open) setOpened(true)}}>
    <summary>Draft an application email</summary>
    <form onSubmit={generate}>
      {found === null ? <p>Looking for the application email…</p> : found
        ? <p>Send application to <strong>{found}</strong></p>
        : <label>Application email not found. Enter the address manually.
            <input type="email" required value={recipient} onChange={event => {setRecipient(event.target.value);setCreated(false)}}/>
          </label>}
      <label>Portfolio website (optional)<input type="url" value={portfolio} placeholder="Use the portfolio from my CV" onChange={event => setPortfolio(event.target.value)}/></label>
      <p>Generate a draft with your saved CV and this vacancy using Gemini.</p>
      {needsCV && <button type="button" onClick={openCV}>Upload a CV in My CV</button>}
      <button type="submit" className="primary" disabled={found === null || busy || needsCV}>
        {busy ? 'Generating…' : 'Generate with Gemini'}
      </button>
      {error && <p role="alert" className="form-message">{error}</p>}
      {(subject || body) && <div className="draft-preview">
        <label>Subject<input value={subject} onChange={event => {setSubject(event.target.value);setCreated(false)}}/></label>
        <label>Email body<textarea rows={14} value={body} onChange={event => {setBody(event.target.value);setCreated(false)}}/></label>
        {emailPattern.test(recipient.trim()) && subject.trim() && body.trim() &&
          <div>
            <p>Attachment · {attachment?.filename}</p>
            {gmailClient && (created
              ? <a href="https://mail.google.com/mail/#drafts" target="_blank" rel="noopener noreferrer">Open Gmail drafts</a>
              : <button className="primary" type="button" disabled={saving} onClick={() => exportDraft(true)}>Create Gmail draft with CV</button>)}
            <button type="button" disabled={saving} onClick={() => exportDraft(false)}>Download email with CV (.eml)</button>
            {!gmailClient && <p><a href={gmail.href} target="_blank" rel="noopener noreferrer">Open Gmail compose (attach PDF manually)</a></p>}
          </div>}
      </div>}
    </form>
  </details>;
}
