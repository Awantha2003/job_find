import React, {useEffect, useState} from 'react';

const emailPattern = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/i;
export default function ApplicationDraft({job, getAccessToken, openCV, getCV}) {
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
      const cv = await getCV();
      if (!cv) {setNeedsCV(true); return;}
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in again to create a draft.');
      const response = await fetch('/api/application-draft', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`},
        body: JSON.stringify({jobId: job.id, cv}),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) throw new Error(result?.error || 'Could not create a draft.');
      setSubject(result.subject);
      setBody(result.body);
    } catch (failure) {
      setError(failure.message || 'Could not create a draft.');
    } finally {
      setBusy(false);
    }
  }

  const gmail = new URL('https://mail.google.com/mail/');
  gmail.search = new URLSearchParams({view: 'cm', fs: '1', to: recipient.trim(), su: subject, body});
  return <details className="application-draft" onToggle={e => {if (e.currentTarget.open) setOpened(true)}}>
    <summary>Draft an application email</summary>
    <form onSubmit={generate}>
      {found === null ? <p>Looking for the application email…</p> : found
        ? <p>Send application to <strong>{found}</strong></p>
        : <label>Application email not found. Enter the address manually.
            <input type="email" required value={recipient} onChange={event => setRecipient(event.target.value)}/>
          </label>}
      <p>Generate a draft with your saved CV and this vacancy using Gemini.</p>
      {needsCV && <button type="button" onClick={openCV}>Upload a CV in My CV</button>}
      <button type="submit" className="primary" disabled={found === null || busy || needsCV}>
        {busy ? 'Generating…' : 'Generate with Gemini'}
      </button>
      {error && <p role="alert" className="form-message">{error}</p>}
      {(subject || body) && <div className="draft-preview">
        <label>Subject<input value={subject} onChange={event => setSubject(event.target.value)}/></label>
        <label>Email body<textarea rows={8} value={body} onChange={event => setBody(event.target.value)}/></label>
        {emailPattern.test(recipient.trim()) && subject.trim() && body.trim() &&
          <a className="primary" href={gmail.href} target="_blank" rel="noopener noreferrer">Open Gmail compose</a>}
        <p>Review your draft and attach the CV PDF in Gmail before sending.</p>
      </div>}
    </form>
  </details>;
}
