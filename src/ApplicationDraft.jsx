import React, {useRef, useState} from 'react';

const emailPattern = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/i;
const maxCvBytes = 2 * 1024 * 1024;

function applicationEmail(job) {
  const mailto = /^mailto:([^?]+)/i.exec(job.apply_url || '')?.[1];
  if (mailto && emailPattern.test(mailto)) return mailto;
  const address = (job.description || '').match(
    /(?:apply|send|submit|email)\s+(?:(?:your|the)\s+)?(?:(?:cv|r[eé]sum[eé]|application)\s+)?(?:to|at)\s*:?\s*([\w.!#$%&'*+/=?^\x60{|}~-]+@[\w.-]+\.[a-z]{2,})/i,
  )?.[1];
  return address || '';
}

function encodeFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Could not read your CV.'));
    reader.readAsDataURL(file);
  });
}

export default function ApplicationDraft({job, getAccessToken, cv, setCv}) {
  const [recipient, setRecipient] = useState(() => applicationEmail(job));
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const picker = useRef(null);

  function chooseFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) || !file.size || file.size > maxCvBytes) {
      setError('Choose a CV PDF up to 2 MB.');
      event.target.value = '';
      return;
    }
    setCv(file);
    setSubject('');
    setBody('');
    setError('');
  }

  function removeFile() {
    setCv(null);
    setSubject('');
    setBody('');
    setError('');
    if (picker.current) picker.current.value = '';
  }

  async function generate(event) {
    event.preventDefault();
    if (!cv || busy) return;
    setError('');
    setBusy(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in again to create a draft.');
      const response = await fetch('/api/application-draft', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`},
        body: JSON.stringify({jobId: job.id, cv: await encodeFile(cv)}),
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
  return <details className="application-draft">
    <summary>Draft an application email</summary>
    <form onSubmit={generate}>
      <label>CV PDF (up to 2 MB)
        <input ref={picker} type="file" accept=".pdf,application/pdf" disabled={busy} onChange={chooseFile}/>
      </label>
      {cv && <div className="draft-file"><span>{cv.name}</span>
        <button type="button" disabled={busy} onClick={removeFile}>Remove CV</button></div>}
      <label>Application email
        <input type="email" value={recipient} placeholder="Enter the address from the vacancy"
          onChange={event => setRecipient(event.target.value)}/>
      </label>
      <p>Generating a draft shares your CV and the vacancy details with Gemini. Firststep keeps the selected PDF in this tab until you sign out or reload.</p>
      <button type="submit" className="primary" disabled={!cv || busy}>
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
