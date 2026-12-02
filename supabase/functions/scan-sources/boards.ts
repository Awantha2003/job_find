import * as cheerio from 'npm:cheerio@1.0.0/slim';

export type BoardJob = {
  title: string;
  company: string;
  location: string;
  url: string;
  date?: string;
  description?: string;
  earlyCareerBoard?: boolean;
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
