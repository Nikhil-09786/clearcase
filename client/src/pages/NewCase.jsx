import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { COUNTRIES, ErrorText, localToday, useAction } from '../ui.jsx';

export function NewCase() {
  const go = useNavigate();
  const [services, setServices] = useState([]);
  const [loadError, setLoadError] = useState('');
  useEffect(() => { api('/services').then((d) => setServices(d.services)).catch((e) => setLoadError(e.message)); }, []);
  const { run, busy, error } = useAction(async (form) => {
    const data = Object.fromEntries(new FormData(form));
    const { id } = await api('/cases', { method: 'POST', body: { ...data, service_id: Number(data.service_id) } });
    go(`/cases/${id}`);
  });
  return (
    <form className="panel narrow" onSubmit={(e) => { e.preventDefault(); run(e.currentTarget); }}>
      <h1>Start a case</h1>
      <label>What do you need?
        <select name="service_id" required defaultValue="">
          <option value="" disabled>Choose a service</option>
          {services.map((s) => <option key={s.id} value={s.id}>{s.name}, about {s.typical_days} days</option>)}
        </select>
      </label>
      <label>Full name on the passport<input name="applicant_name" required minLength={2} maxLength={120} /></label>
      <label>Country where you'll use it
        <select name="country" required defaultValue="">
          <option value="" disabled>Choose a country</option>
          {Object.entries(COUNTRIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label>Date you need it by<input name="deadline" type="date" min={localToday()} required /></label>
      <ErrorText>{loadError || error}</ErrorText>
      <button className="primary" disabled={busy}>Create case</button>
    </form>
  );
}
