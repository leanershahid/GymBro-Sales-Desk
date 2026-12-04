import { useEffect, useState } from 'react';
import { getSession, onSessionChange, resume } from './lib/api.js';
import Login from './components/Login.jsx';
import Desk from './components/Desk.jsx';
import { Spinner } from './components/ui.jsx';

export default function App() {
  const [session, setSession] = useState(getSession());
  const [ready, setReady] = useState(!getSession());

  useEffect(() => onSessionChange(setSession), []);
  useEffect(() => {
    if (!getSession()) return;
    resume().finally(() => setReady(true));
  }, []);

  if (!ready) return <div className="grid min-h-dvh place-items-center"><Spinner label="Signing you in" /></div>;
  return session ? <Desk session={session} /> : <Login />;
}
