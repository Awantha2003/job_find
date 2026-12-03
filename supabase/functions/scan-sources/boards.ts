import * as cheerio from 'npm:cheerio@1.0.0/slim';

export type BoardJob = {
  title: string;
  company: string;
  location: string;
  url: string;
  date?: string;
  description?: string;
  earlyCareerBoard?: boolean;
  seniority?: string;
};

export function parseITPro(html: string, base: string): BoardJob[] {
  const $ = cheerio.load(html);
  return $('a.jcl[href]').toArray().flatMap(element => {
    const card = $(element);
    const href = card.attr('href');
    if (!href) return [];
    const url = new URL(href, base);
    if (url.origin !== new URL(base).origin || !/^\/job\/\d+\//.test(url.pathname)) return [];
    return [{
      title: card.find('.jc-title').first().text().trim(),
      company: card.find('.jc-company').first().text().trim(),
      location: card.find('.jc-company-info .la').first().text().trim(),
      date: card.find('time[datetime]').first().attr('datetime'),
      url: url.origin + url.pathname,
    }];
  });
}

export function parseInternLK(html: string, base: string): BoardJob[] {
  const $ = cheerio.load(html);
  return $('li > a[href^="/jobs/"]').toArray().flatMap(element => {
    const link = $(element);
    const href = link.attr('href');
    if (!href || !/-[a-f0-9]{6}\/?$/.test(href)) return [];
    const metadata = link.parent().clone();
    metadata.children().remove();
    const [company, location] = metadata.text().split('·').map(value => value.trim()).filter(Boolean);
    return [{
      title: link.text().trim(),
      company,
      location,
      url: new URL(href, base).href,
      earlyCareerBoard: true,
    }];
  });
}

export function parseInternRSS(xml: string, base: string): BoardJob[] {
  const $ = cheerio.load(xml, {xmlMode: true});
  return $('channel > item').toArray().flatMap(element => {
    const item = $(element);
    const url = new URL(item.children('link').text(), base);
    const [title, ...companyParts] = item.children('title').text().split(' · ');
    if (url.origin !== new URL(base).origin || !url.pathname.startsWith('/jobs/')) return [];
    return [{
      title,
      company: companyParts.join(' · '),
      location: item.children('category').first().text(),
      date: item.children('pubDate').text(),
      description: item.children('description').text(),
      url: url.href,
      earlyCareerBoard: true,
    }];
  });
}

export function parseRekiya(markdown: string, base: string): BoardJob[] {
  const origin = new URL(base).origin;
  const sriLanka = /sri lanka|colombo|kandy|galle|jaffna|battaramulla|malabe|kotte|negombo|moratuwa|kurunegala|katunayake|ratmalana|nawala|nugegoda|dehiwala/i;
  return markdown.split(/\r?\n/).flatMap(line => {
    const match = line.match(/^- \[(.+?)\]\((https:\/\/[^ )]+)\) — (.+)$/);
    if (!match) return [];
    const [, title, target, metadata] = match;
    const url = new URL(target);
    if (url.origin !== origin || !url.pathname.startsWith('/job/')) return [];
    const [company, location, ...tags] = metadata.split(' · ');
    if (!company || !sriLanka.test(location || '')) return [];
    const date = tags.find(tag => /^posted \d{4}-\d{2}-\d{2}$/.test(tag))?.slice(7);
    return [{
      title, company, location, url: url.href, date,
      seniority: tags.find(tag => /^(senior|lead|principal|mid.level)$/i.test(tag)),
      earlyCareerBoard: tags.some(tag => /^(intern|junior|entry level|graduate|trainee)$/i.test(tag)),
    }];
  });
}

export function parseXpressJobs(json: string, base: string): BoardJob[] {
  const records: unknown = JSON.parse(json);
  if (!Array.isArray(records)) throw new Error('Unexpected XpressJobs response');
  return records.flatMap(item => {
    if (!item || !Number.isSafeInteger(item.jobId) || typeof item.jobTitle !== 'string'
        || typeof item.organizationName !== 'string' || item.archived === true
        || Date.parse(item.expiryDateOnWebsite) < Date.now()) return [];
    const url = new URL(`/jobs/view/${item.jobId}`, base);
    const title = item.jobTitle.trim();
    const type = typeof item.jobType === 'string' ? item.jobType : '';
    return [{
      title,
      company: item.organizationName.trim(),
      location: typeof item.locations === 'string' ? item.locations.trim() : '',
      description: typeof item.overview === 'string' ? item.overview : '',
      date: typeof item.createdDate === 'string' ? item.createdDate : undefined,
      earlyCareerBoard: /\binternship\b/i.test(type),
      url: url.href,
    }];
  });
}
