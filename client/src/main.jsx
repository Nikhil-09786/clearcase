import '@fontsource-variable/public-sans';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api } from './api.js';
import { CasePage } from './pages/CasePage.jsx';
import { Dashboard } from './pages/Dashboard.jsx';
import { NewCase } from './pages/NewCase.jsx';
import { ResetPassword } from './pages/ResetPassword.jsx';
import { SignIn } from './pages/SignIn.jsx';
import './styles.css';

function App() {
  const [user, setUser] = useState(undefined); // undefined = still checking
  const [error, setError] = useState('');
  useEffect(() => {
    api('/auth/me').then((d) => setUser(d.user)).catch((err) => (err.status === 401 ? setUser(null) : setError(err.message)));
  }, []);

  const { pathname } = useLocation();
  if (pathname === '/reset') return <ResetPassword onDone={() => setUser(null)} />;
  if (error) return <main className="page"><p className="error" role="alert">{error}</p></main>;
  if (user === undefined) return <main className="page"><p className="muted">Loading…</p></main>;
  if (!user) return <SignIn onUser={setUser} />;
  const signOut = async () => { try { await api('/auth/logout', { method: 'POST' }); setUser(null); } catch (err) { setError(err.message); } };
  return (
    <>
      <header className="top">
        <Link to="/" className="brand">ClearCase</Link>
        <span className="who">{user.name}{user.role !== 'customer' && `, ${user.role}`}</span>
        <button className="link" onClick={signOut}>Sign out</button>
      </header>
      <main className="page">
        <Routes>
          <Route path="/" element={<Dashboard user={user} />} />
          <Route path="/new" element={user.role === 'customer' ? <NewCase /> : <Navigate to="/" replace />} />
          <Route path="/cases/:id" element={<CasePage user={user} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="foot">Student demo. The rules and day counts are examples, not official requirements. Don't upload real documents.</footer>
    </>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>);
