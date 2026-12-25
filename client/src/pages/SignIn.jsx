import { useState } from 'react';
import { api } from '../api.js';
import { ErrorText, useAction } from '../ui.jsx';

export function SignIn({ onUser }) {
  const [creating, setCreating] = useState(false);
  const { run, busy, error } = useAction(async (form) => {
    const data = await api(creating ? '/auth/signup' : '/auth/login', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
    onUser(data.user);
  });
  const [forgot, setForgot] = useState(false);
  if (forgot) return <Forgot onBack={() => setForgot(false)} />;
  return (
    <main className="signin">
      <div className="intro">
        <p className="brand">ClearCase</p>
        <h1>Find the mistake before the agency does.</h1>
        <p>Check your documents for expired dates, missing details and name mismatches, then follow your application to the end.</p>
      </div>
      <form className="panel" key={String(creating)} onSubmit={(e) => { e.preventDefault(); run(e.currentTarget); }}>
        <h2>{creating ? 'Create an account' : 'Sign in'}</h2>
        {creating && <label>Name<input name="name" required minLength={2} maxLength={120} autoComplete="name" /></label>}
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Password
          <input name="password" type="password" required minLength={creating ? 10 : undefined} autoComplete={creating ? 'new-password' : 'current-password'} />
          {creating && <small>At least 10 characters</small>}
        </label>
        <ErrorText>{error}</ErrorText>
        <button className="primary" disabled={busy}>{creating ? 'Create account' : 'Sign in'}</button>
        <button type="button" className="link" onClick={() => setCreating(!creating)}>
          {creating ? 'I already have an account' : 'Create an account'}
        </button>
        {!creating && <button type="button" className="link" onClick={() => setForgot(true)}>Forgot password?</button>}
      </form>
    </main>
  );
}

function Forgot({ onBack }) {
  const [sent, setSent] = useState(false);
  const { run, busy, error } = useAction(async (form) => {
    await api('/auth/forgot', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
    setSent(true);
  });
  return (
    <main className="signin single">
      <form className="panel" onSubmit={(e) => { e.preventDefault(); run(e.currentTarget); }}>
        <h1>Reset your password</h1>
        {sent ? <p role="status">If that email has an account, a reset link is on its way. It works for 30 minutes.</p> : (
          <>
            <label>Email<input name="email" type="email" required autoComplete="email" /></label>
            <ErrorText>{error}</ErrorText>
            <button className="primary" disabled={busy}>Email me a link</button>
          </>
        )}
        <button type="button" className="link" onClick={onBack}>Back to sign in</button>
      </form>
    </main>
  );
}
