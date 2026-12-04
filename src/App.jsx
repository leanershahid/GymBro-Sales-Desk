import { useEffect, useState } from 'react';
import { getMe, onMeChange } from './lib/api.js';
import Desk from './components/Desk.jsx';

// No sign-in: the desk opens straight away. Who is using it is picked once per device (in the header).
export default function App() {
  const [me, setMe] = useState(getMe());
  useEffect(() => onMeChange(setMe), []);
  return <Desk meId={me} />;
}
