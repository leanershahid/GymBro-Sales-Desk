import { useEffect, useState } from 'react';
import { DESK_KEY, SUPABASE_ANON_KEY, SUPABASE_URL, configured, getMeId, onMeChange, whoami } from './lib/api.js';
import Desk from './components/Desk.jsx';

function Missing() {
  const missing = [!SUPABASE_URL && 'VITE_SUPABASE_URL', !SUPABASE_ANON_KEY && 'VITE_SUPABASE_ANON_KEY', !DESK_KEY && 'VITE_DESK_KEY'].filter(Boolean);
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-md rounded-3xl border border-line bg-panel p-7 text-center">
        <h1 className="mb-2 text-xl font-bold">Database not connected</h1>
        <p className="text-sm text-sub">
          Set {missing.map((m, i) => <span key={m}>{i > 0 && (i === missing.length - 1 ? ' and ' : ', ')}<code className="text-white">{m}</code></span>)} in
          Vercel (this project → Settings → Environment Variables), then redeploy.
        </p>
        {!DESK_KEY && <p className="mt-3 text-[13px] text-faint">Get the desk key by running <code>select public.new_desk_key();</code> in the Supabase SQL Editor.</p>}
      </div>
    </main>
  );
}

// No sign-in: the desk opens straight away. Who is using it is picked once per device (top right).
export default function App() {
  const [meId, setMeIdState] = useState(getMeId());
  const [me, setMe] = useState(null);
  useEffect(() => onMeChange(setMeIdState), []);
  useEffect(() => {
    if (!configured || !meId) { setMe(null); return undefined; }
    let live = true;
    whoami().then((m) => { if (live) setMe(m); }).catch(() => { if (live) setMe(null); });
    return () => { live = false; };
  }, [meId]);

  if (!configured) return <Missing />;
  return <Desk me={me} />;
}
