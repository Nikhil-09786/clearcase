import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { COUNTRIES, daysLeft, ErrorText, showDate, Stage, STAGES } from '../ui.jsx';

export function Dashboard({ user }) {
  const [cases, setCases] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [mine, setMine] = useState(false);
  const staff = user.role !== 'customer';
  useEffect(() => { api('/cases').then((d) => setCases(d.cases)).catch((e) => setError(e.message)); }, []);

  const shown = (cases ?? []).filter((c) => (!status || c.status === status) && (!mine || c.staff_id === user.id));
  const risky = (cases ?? []).filter((c) => c.at_risk).length;
  return (
    <>
      <div className="heading">
        <div>
          <h1>{staff ? 'Case queue' : 'Your cases'}</h1>
          {risky > 0 && <p className="risk-text">{risky} {risky === 1 ? 'case' : 'cases'} may miss the deadline</p>}
        </div>
        {!staff && <Link className="button primary" to="/new">Start a case</Link>}
      </div>
      <ErrorText>{error}</ErrorText>
      {staff && (
        <div className="filters">
          <label>Stage
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All stages</option>
              {Object.entries(STAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          {user.role === 'staff' && <label className="tick"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />Only my cases</label>}
        </div>
      )}
      {!cases && !error && <p className="muted">Loading…</p>}
      {cases && shown.length === 0 && <p className="empty">{staff ? 'No cases match.' : 'No cases yet. Start one to get your document checklist.'}</p>}
      <ul className="cases">
        {shown.map((c) => (
          <li key={c.id} className={c.at_risk ? 'risky' : ''}>
            <Link to={`/cases/${c.id}`}>
              <span className="what"><strong>{c.applicant_name}</strong><span>{c.service_name} for {COUNTRIES[c.country] ?? c.country}</span></span>
              <span className="when">
                {c.status !== 'completed' && <strong>{daysLeft(c.days_left)}</strong>}
                <span>Deadline {showDate(c.deadline)}</span>
              </span>
              <span className="state"><Stage value={c.status} />{staff && <span>{c.staff_name ?? 'Not assigned'}</span>}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
