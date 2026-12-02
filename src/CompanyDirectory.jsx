import React, {useState} from 'react';
import {Building2, ChevronDown, ExternalLink, MapPin, Search} from 'lucide-react';
import companies from './companies.json';

const pageSize = 24;
const linkStatus = {
  verified: 'Link checked',
  search: 'Found via search',
  directory: 'Listed in a directory',
};
const locations = [...new Set(companies.map(company => company.location).filter(Boolean))]
  .sort((a, b) => a.localeCompare(b));

export default function CompanyDirectory() {
  const [query, setQuery] = useState('');
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = companies.filter(company => {
    const searchable = `${company.name} ${company.location} ${new URL(company.careers).hostname}`.toLowerCase();
    return terms.every(term => searchable.includes(term))
      && (!location || company.location === location)
      && (!status || company.status === status);
  });

  function reset() {
    setQuery('');
    setLocation('');
    setStatus('');
    setLimit(pageSize);
  }

  return <section className="company-directory" aria-labelledby="company-directory-title">
    <div className="company-heading">
      <Building2 size={25} aria-hidden="true"/>
      <h1 id="company-directory-title">Careers directory</h1>
      <p>Explore careers pages from {companies.length} software and IT companies in Sri Lanka or with local operations.</p>
    </div>
    <div className="filters">
      <label className="search"><Search size={19} aria-hidden="true"/>
        <input aria-label="Search companies" placeholder="Search company, location, or domain" value={query}
          onChange={event => {setQuery(event.target.value); setLimit(pageSize)}}/>
      </label>
      <label className="select-wrap"><MapPin size={16} aria-hidden="true"/>
        <select aria-label="Company location" value={location}
          onChange={event => {setLocation(event.target.value); setLimit(pageSize)}}>
          <option value="">All locations</option>
          {locations.map(value => <option key={value}>{value}</option>)}
        </select><ChevronDown size={15} aria-hidden="true"/>
      </label>
      <label className="select-wrap">
        <select aria-label="Careers link status" value={status}
          onChange={event => {setStatus(event.target.value); setLimit(pageSize)}}>
          <option value="">All link statuses</option>
          {Object.entries(linkStatus).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select><ChevronDown size={15} aria-hidden="true"/>
      </label>
      {(query || location || status) && <button className="clear-filters" onClick={reset}>Clear filters</button>}
    </div>
    <p className="company-summary" role="status">
      {filtered.length ? `Showing ${Math.min(limit, filtered.length)} of ${filtered.length} companies` : '0 companies'}
    </p>
    {filtered.length ? <ul className="company-grid">
      {filtered.slice(0, limit).map(company => <li className="company-card" key={company.careers}>
        <h2>{company.name}</h2>
        <p><MapPin size={15} aria-hidden="true"/>{company.location || 'Sri Lanka'}</p>
        <span className={`company-status ${company.status}`}>{linkStatus[company.status]}</span>
        <div className="company-links">
          <a href={company.careers} target="_blank" rel="noopener noreferrer"
            aria-label={`Careers at ${company.name} (opens in a new tab)`}>
            View careers <ExternalLink size={15} aria-hidden="true"/>
          </a>
          <a href={company.source} target="_blank" rel="noopener noreferrer"
            aria-label={`Source for ${company.name} (opens in a new tab)`}>Source</a>
        </div>
      </li>)}
    </ul> : <div className="empty"><h3>No companies match your filters</h3></div>}
    {limit < filtered.length && <button className="company-more" onClick={() => setLimit(value => value + pageSize)}>
      Show more companies
    </button>}
    <p className="company-note">Link-check status as of 2 December 2026. Current openings are listed on each employer’s careers site.</p>
  </section>;
}
