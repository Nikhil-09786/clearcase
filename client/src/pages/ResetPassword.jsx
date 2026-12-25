import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { ErrorText, useAction } from '../ui.jsx';

export function ResetPassword({ onDone }) {
  const go = useNavigate();
  const [token] = useState(() => window.location.hash.slice(1));
  const { run, busy, error } = useAction(async (form) => {
    await api('/auth/reset', { method: 'POST', body: { token, password: new FormData(form).get('password') } });
    onDone();
    go('/', { replace: true });
  });
  return (
    <main className="signin single">
      <form className="panel" onSubmit={(e) => { e.preventDefault(); run(e.currentTarget); }}>
        <h1>Choose a new password</h1>
        <label>New password<input name="password" type="password" minLength={10} required autoComplete="new-password" /><small>At least 10 characters. You'll sign in with it next.</small></label>
        <ErrorText>{error}</ErrorText>
        <button className="primary" disabled={busy || !token}>Save password</button>
        {!token && <p>This link is incomplete. Open the full link from your email.</p>}
      </form>
    </main>
  );
}
