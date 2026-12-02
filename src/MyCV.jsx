import React, {useEffect, useState} from 'react';

export default function MyCV({db, userId, close}) {
  const [filename, setFilename] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    db.from('jf_account_cvs').select('filename').eq('user_id', userId).maybeSingle().then(({data, error}) => {
      if (!active) return;
      setFilename(data?.filename || '');
      if (error) setError('Could not load your saved CV.');
      setBusy(false);
    });
    return () => {active = false};
  }, [db, userId]);

  async function save(file) {
    setError('');
    setBusy(true);
    try {
      if (file) {
        if (!/\.pdf$/i.test(file.name) || file.size > 2097152 || await file.slice(0,5).text() !== '%PDF-') {
          throw new Error('Choose a PDF up to 2 MB.');
        }
        const pdf = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.onerror = () => reject(new Error('Could not read this file.'));
          reader.readAsDataURL(file);
        });
        const {error} = await db.from('jf_account_cvs').upsert({user_id: userId, filename: file.name, pdf});
        if (error) throw error;
      } else {
        const {error} = await db.from('jf_account_cvs').delete().eq('user_id', userId);
        if (error) throw error;
      }
      setFilename(file?.name || '');
    } catch (e) {setError(e.message || 'Could not update your CV.')}
    finally {setBusy(false);}
  }

  return <div className="overlay"><section className="modal" role="dialog" aria-modal="true" aria-label="My CV">
    <button className="close" onClick={close} aria-label="Close">×</button>
    <h2>My CV</h2>
    <p aria-live="polite">{busy ? 'Updating…' : filename || 'Upload a PDF once to use it for your applications.'}</p>
    <label>{filename ? 'Replace CV' : 'Upload CV'} (PDF, up to 2 MB)
      <input type="file" accept=".pdf,application/pdf" disabled={busy} onChange={event => {
        const file = event.target.files[0];
        event.target.value = '';
        if (file) save(file);
      }}/>
    </label>
    {filename && <button className="draft-sign-in" disabled={busy} onClick={() => save(null)}>Remove CV</button>}
    {error && <p role="alert">{error}</p>}
  </section></div>;
}
