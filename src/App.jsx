import { useEffect, useState } from 'react';
import { configured, getSession, onAuthChange, signOut, whoami } from './lib/api.js';
import SignIn from './components/SignIn.jsx';
import Desk from './components/Desk.jsx';
import { Button, Spinner } from './components/ui.jsx';

function Centered({ children }) {
  return <main className="grid min-h-dvh place-items-center px-4"><div className="w-full max-w-md rounded-3xl border border-line bg-panel p-7 text-center">{children}</div></main>;
}

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = still checking
  const [member, setMember] = useState(undefined);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!configured) return undefined;
    getSession().then(setSession).catch((e) => { setError(e.message); setSession(null); });
    return onAuthChange(setSession);
  }, []);

  // Signed in: is this email on the team?
  const userId = session?.user?.id;
  useEffect(() => {
    if (!userId) { setMember(undefined); return; }
    let live = true;
    setMember(undefined);
    whoami().then((m) => { if (live) setMember(m); }).catch((e) => { if (live) { setError(e.message); setMember(null); } });
    return () => { live = false; };
  }, [userId]);

  if (!configured) {
    return (
      <Centered>
        <h1 className="mb-2 text-xl font-bold">Database not connected</h1>
        <p className="text-sm text-sub">Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (Vercel → Settings → Environment Variables) and redeploy.</p>
      </Centered>
    );
  }
  if (session === undefined || (session && member === undefined && !error)) {
    return <div className="grid min-h-dvh place-items-center"><Spinner label="Opening the desk" /></div>;
  }
  if (!session) return <SignIn />;
  if (!member) {
    return (
      <Centered>
        <h1 className="mb-2 text-xl font-bold">Not on the team yet</h1>
        <p className="mb-5 text-sm text-sub">
          {error || <><b className="text-white">{session.user.email}</b> isn't on the Sales Desk team. Ask an admin to add this email on the Team page, then reload.</>}
        </p>
        <div className="flex justify-center gap-2">
          <Button onClick={() => window.location.reload()}>Reload</Button>
          <Button variant="plain" onClick={signOut}>Use another email</Button>
        </div>
      </Centered>
    );
  }
  return <Desk me={member} />;
}
