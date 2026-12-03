const fields = [
  ['Sales & Marketing', /sales|market(?:ing|er)|brand|business development|social media|copywriter/i],
  ['Finance & Accounting', /accountant|accounting|finance|financial|audit|banking|bookkeep|payroll|accounts (?:executive|assistant|officer)/i],
  ['Human Resources', /human resources?|recruit|talent acquisition|\bHR\b/i],
  ['Business Analysis', /business analy/i],
  ['Quality Assurance', /quality assurance|\bQA\b|test engineer/i],
  ['Data & Analytics', /\bdata\b|machine learning|artificial intelligence/i],
  ['IT Support', /IT support|technical support|systems administrator|network/i],
  ['Software Engineering', /software|developer|programmer|web development|devops/i],
  ['Other IT', /\bIT\b|cyber|cloud engineer|information technology|UI.?UX|information security|platform engineer|ERP/i],
  ['Management', /manag|director|operations|administrat|project coordinator|business executive/i],
  ['Design & Creative', /design|creative|video editor|photograph/i],
  ['Customer Service', /customer|call cent[er]+|client service/i],
  ['Engineering', /engineer|technician|mechanic/i],
  ['Logistics & Supply Chain', /logistic|supply chain|procurement|warehouse/i],
  ['Healthcare', /nurs|medical|pharma|healthcare/i],
  ['Education', /teach|lecturer|instructor|educat/i],
  ['Hospitality', /hotel|chef|hospitality|waiter|restaurant/i],
];
export const categories = [...fields.map(([field]) => field), 'Other'];
export const levels = ['Internship','Entry level','Associate','Mid level','Senior','Lead / Manager','Director / Executive','Unspecified'];
export function classify(title, description = '', earlyCareerBoard = false) {
  const category = fields.find(([, pattern]) => pattern.test(title))?.[0] || 'Other';
  let level = 'Unspecified';
  if (/\bintern(?:ship)?\b|\btrainee\b/i.test(title)) level = 'Internship';
  else if (/\bdirector\b|\bchief\b|\bhead of\b|\bCEO\b|\bCTO\b/i.test(title)) level = 'Director / Executive';
  else if (/\bmanager\b|\blead\b|\bsupervisor\b/i.test(title)) level = 'Lead / Manager';
  else if (/\bsenior\b|\bsr\b|principal|architect/i.test(title)) level = 'Senior';
  else if (/\bassociate\b/i.test(title)) level = 'Associate';
  else if (/junior|entry.level|graduate|assistant/i.test(title) || earlyCareerBoard) level = 'Entry level';
  else if (/mid.level|intermediate/i.test(title) || /\b[2-4]\+? years (?:of )?experience/i.test(description)) level = 'Mid level';
  else if (/entry.level|fresh graduates?|no experience required/i.test(description)) level = 'Entry level';
  return {category,level};
}
