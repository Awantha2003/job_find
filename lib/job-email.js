import {load} from 'cheerio';

const address = /[a-z0-9_%+.'-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const valid = /^[a-z0-9_%+.'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const hiring = /^(?:careers?|jobs?|hr|hiring|recruit(?:ment|ing)?|talent(?:acquisition)?|applications?)(?:[.+_-]|@)/i;
const instruction = /(?:send|submit|forward|email|apply|applications?|résumé|resume|curriculum vitae|\bcv\b)(?:(?![.!?]|privacy|support|enquir|questions|contact us).){0,90}$/i;

export function mailto(value = '') {
  try {
    if (!/^mailto:/i.test(value)) return '';
    const email = decodeURIComponent(value.slice(7).split('?')[0]).trim();
    return valid.test(email) ? email : '';
  } catch {return '';}
}

export function findRecipient(contents = '') {
  const $ = load(contents || '');
  $('script,style,footer,header,nav,aside').remove();
  const scope = $('article').first().length ? $('article').first() : $('main').first().length ? $('main').first() : $('body');
  scope.find('a[href]').each((_, link) => {
    const email = mailto($(link).attr('href'));
    if (email) $(link).replaceWith(' ' + $(link).text() + ' ' + email + ' ');
  });
  scope.find('br,p,div,li').append(' ');
  const text = scope.text().replace(/\s+/g, ' ');
  const candidates = new Set();
  for (const match of text.matchAll(address)) {
    if (instruction.test(text.slice(Math.max(0, match.index - 100), match.index)) || hiring.test(match[0])) {
      candidates.add(match[0].toLowerCase());
    }
  }
  return candidates.size === 1 ? [...candidates][0] : '';
}

export async function readListing(url, source) {
  const page = new URL(url);
  if (page.protocol !== 'https:' || page.origin !== new URL(source).origin || page.username || page.password) return '';
  const response = await fetch(page, {redirect: 'error', signal: AbortSignal.timeout(4500)});
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return '';
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 1500000) return '';
    chunks.push(chunk);
  }
  return findRecipient(Buffer.concat(chunks).toString());
}
