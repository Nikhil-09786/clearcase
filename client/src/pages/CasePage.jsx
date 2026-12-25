import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { readPassport } from '../readPassport.js';
import { COUNTRIES, daysLeft, ErrorText, showDate, showTime, Stage, STAGES, useAction } from '../ui.jsx';

const PATH = ['draft', 'checking', 'ready', 'submitted', 'completed'];
const ACTIONS = { ready: 'Approve documents', submitted: 'Mark as submitted', completed: 'Mark as completed' };
const RESULT = { pass: 'Pass', warning: 'Check', fail: 'Fix' };

function Progress({ status }) {
  const at = PATH.indexOf(status === 'needs_fix' ? 'checking' : status);
  return (
    <ol className="progress" aria-label="Progress">
      {PATH.map((stage, i) => (
        <li key={stage} className={i < at ? 'done' : i === at ? `now ${status}` : ''} aria-current={i === at ? 'step' : undefined}>
          {i === at ? STAGES[status] : STAGES[stage]}
        </li>
      ))}
    </ol>
  );
}

function UploadForm({ caseId, rule, applicant, onDone }) {
  const { run, busy, error } = useAction(async (form) => {
    const body = new FormData(form);
    body.set('doc_type', rule.doc_type);
    await api(`/cases/${caseId}/documents`, { method: 'POST', body });
    onDone();
  });
  const form = useRef(null);
  const [photo, setPhoto] = useState(null);
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState('');
  const fill = async () => {
    setReading(true);
    setMessage('Reading the passport…');
    const found = await readPassport(photo).catch(() => null);
    if (!form.current) return;
    if (found) {
      form.current.elements.name_on_doc.value = found.name;
      form.current.elements.expiry_date.value = found.expiry;
    }
    setMessage(found ? 'Name and expiry date filled in. Compare them with your passport.'
      : "Couldn't read this photo. Try a flat, sharp one showing the two lines at the bottom, or type the details.");
    setReading(false);
  };
  return (
    <form ref={form} className="upload" onSubmit={(e) => { e.preventDefault(); run(e.currentTarget); }}>
      <label className="wide">File<input type="file" name="file" accept=".pdf,.jpg,.jpeg,.png" required disabled={reading}
        onChange={(e) => { const f = e.target.files[0]; setPhoto(f?.type.startsWith('image/') ? f : null); setMessage(''); }} /><small>PDF, JPG or PNG, up to 5 MB</small></label>
      {rule.doc_type === 'passport' && photo && (
        <div className="wide reader">
          <button type="button" onClick={fill} disabled={reading}>Fill in from photo</button>
          <p role="status">{message || 'Reads the name and expiry date on your device.'}</p>
        </div>
      )}
      <label className="wide">Name exactly as shown on it<input name="name_on_doc" required minLength={2} maxLength={120} placeholder={applicant} /></label>
      <label>Issue date{rule.max_age_days == null && ' (optional)'}<input type="date" name="issue_date" required={rule.max_age_days != null} /></label>
      {rule.needs_expiry && <label>Expiry date<input type="date" name="expiry_date" required /></label>}
      <ErrorText>{error}</ErrorText>
      <button className="primary" disabled={busy || reading}>{busy ? 'Uploading…' : 'Upload and check'}</button>
    </form>
  );
}

function DocumentRow({ rule, doc, view, reload }) {
  const [open, setOpen] = useState(false);
  const { can_upload, can_open } = view.permissions;
  return (
    <li className="doc">
      <div className="doc-head">
        <div>
          <h3>{rule.label}</h3>
          <p className="muted">
            {[rule.max_age_days != null && `Issued within ${rule.max_age_days} days`, rule.needs_expiry && 'Must not be expired'].filter(Boolean).join('. ')}
          </p>
        </div>
        <div className="doc-actions">
          {doc && <a href={`/api/documents/${doc.id}/file`} target="_blank" rel="noreferrer">Open file</a>}
          {can_upload && <button onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Cancel' : doc ? 'Replace' : 'Add'}</button>}
        </div>
      </div>
      {!doc && !open && can_open && <p className="missing">{view.case.status === 'completed' ? 'Deleted after the case was completed' : 'Not added yet'}</p>}
      {doc && !open && (
        <ul className="checks">
          {doc.checks.map((c) => <li key={c.rule} className={c.result}><b>{RESULT[c.result]}</b>{c.message}</li>)}
        </ul>
      )}
      {open && <UploadForm caseId={view.case.id} rule={rule} applicant={view.case.applicant_name} onDone={() => { setOpen(false); reload(); }} />}
    </li>
  );
}

function StaffActions({ view, act }) {
  const [note, setNote] = useState('');
  const { next, can_claim } = view.permissions;
  if (can_claim) return <div className="actions"><p>Take this case to open its documents.</p><button className="primary" disabled={act.busy} onClick={() => act.run('claim')}>Take this case</button></div>;
  const forward = next.filter((s) => ACTIONS[s]);
  if (!next.length) return null;
  return (
    <div className="actions">
      {forward.map((s) => <button key={s} className="primary" disabled={act.busy} onClick={() => act.run('status', { status: s })}>{ACTIONS[s]}</button>)}
      {next.includes('needs_fix') && (
        <form onSubmit={(e) => { e.preventDefault(); act.run('status', { status: 'needs_fix', note }); }}>
          <label>What should the customer fix?<textarea value={note} onChange={(e) => setNote(e.target.value)} required maxLength={500} rows={2} /></label>
          <button disabled={act.busy}>Send back</button>
        </form>
      )}
    </div>
  );
}

export function CasePage({ user }) {
  const { id } = useParams();
  const [view, setView] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api(`/cases/${id}`).then((d) => { setView(d); setError(''); }).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const act = useAction(async (action, body) => { await api(`/cases/${id}/${action}`, { method: 'POST', body }); await load(); });

  if (!view) return error ? <ErrorText>{error}</ErrorText> : <p className="muted">Loading…</p>;
  const { case: c, requirements, documents, events, access, permissions } = view;
  const customer = user.role === 'customer';
  const lastNote = c.status === 'needs_fix' && events[0]?.note;
  return (
    <>
      <Link to="/">{customer ? 'Your cases' : 'Case queue'}</Link>
      <div className="heading">
        <div><h1>{c.applicant_name}</h1><p>{c.service_name} for {COUNTRIES[c.country] ?? c.country}, case #{c.id}</p></div>
        <Stage value={c.status} />
      </div>
      <Progress status={c.status} />
      {c.status !== 'completed' && (
        <p className={c.at_risk ? 'deadline at-risk' : 'deadline'}>
          <strong>{daysLeft(c.days_left)}.</strong> Deadline {showDate(c.deadline)}, estimated finish {showDate(c.expected_finish)}
          {c.submitted_on ? '.' : ' if submitted today.'}
        </p>
      )}
      {lastNote && <p className="note"><strong>To fix:</strong> {lastNote}</p>}
      <ErrorText>{error || act.error}</ErrorText>
      {!customer && <StaffActions key={c.status} view={view} act={act} />}
      <div className="columns">
        <section>
          <h2>Documents</h2>
          <ul className="docs">
            {requirements.map((r) => <DocumentRow key={r.doc_type} rule={r} doc={documents.find((d) => d.doc_type === r.doc_type)} view={view} reload={load} />)}
          </ul>
          {permissions.next.includes('checking') && (
            <button className="primary" disabled={act.busy} onClick={() => act.run('check')}>Check and send for review</button>
          )}
        </section>
        <aside>
          <h2>History</h2>
          <ol className="log">
            {events.map((e) => (
              <li key={e.id}><strong>{e.old_status ? STAGES[e.new_status] : 'Case created'}</strong><span>{e.changed_by ?? 'Automatic check'}, {showTime(e.created_at)}</span>{e.note && <p>{e.note}</p>}</li>
            ))}
          </ol>
          {permissions.can_open && (
            <>
              <h2>Who opened the files</h2>
              {access.length === 0 && <p className="muted">Nobody yet.</p>}
              <ol className="log">
                {access.map((a) => (
                  <li key={a.id}><strong>{a.user_name}{a.role !== 'customer' && ` (${a.role})`}</strong>
                    <span>{a.action === 'view' ? 'Opened' : 'Added'} {(requirements.find((r) => r.doc_type === a.doc_type)?.label ?? a.doc_type).toLowerCase()}, {showTime(a.created_at)}</span></li>
                ))}
              </ol>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
