function base64(text) {
  const bytes = new TextEncoder().encode(text);
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
}

export function emailFile(recipient, subject, body, cv) {
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient)) throw new Error('Enter a valid application email.');
  const boundary = 'firststep-' + crypto.randomUUID();
  const fold = value => value.match(/.{1,76}/g).join('\r\n');
  const filename = cv.filename.replace(/[^\w. -]/g, '_') || 'CV.pdf';
  const subjectWords = subject.trim().match(/.{1,10}/gs).map(word => '=?UTF-8?B?' + base64(word) + '?=');
  return [
    'To: ' + recipient, 'Subject: ' + subjectWords.join('\r\n '), 'X-Unsent: 1',
    'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="' + boundary + '"', '',
    '--' + boundary, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    fold(base64(body.replace(/\r?\n/g, '\r\n'))), '--' + boundary, 'Content-Type: application/pdf',
    'Content-Disposition: attachment; filename="' + filename + '"', 'Content-Transfer-Encoding: base64',
    '', fold(cv.pdf), '--' + boundary + '--', '',
  ].join('\r\n');
}

export async function gmailDraft(raw, clientId) {
  if (!window.google?.accounts?.oauth2) throw new Error('Google sign-in has not loaded. Refresh and try again.');
  const token = await new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: 'https://www.googleapis.com/auth/gmail.compose',
      callback: result => result.access_token ? resolve(result.access_token) : reject(new Error('Gmail permission is required to create the draft.')),
      error_callback: () => reject(new Error('Google sign-in was closed or blocked.')),
    });
    client.requestAccessToken();
  });
  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST', headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'},
    body: JSON.stringify({message: {raw: btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}}),
  });
  if (!response.ok) throw new Error('Gmail could not create the draft. Check Gmail access and try again.');
}
