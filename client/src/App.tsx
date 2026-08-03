import { Route, Routes } from 'react-router-dom';
import { useApp } from './lib/store.js';
import { Toasts } from './components/Toasts.js';
import { Join } from './routes/Join.js';
import { Player } from './routes/Player.js';
import { Admin } from './routes/Admin.js';
import { Screen } from './routes/Screen.js';

function Gate() {
  const me = useApp((s) => s.me);
  if (!me) return <Join />;
  if (me.role === 'admin') return <Admin />;
  return <Player />;
}

export function App() {
  return (
    <>
      <Toasts />
      <Routes>
        <Route path="/screen" element={<Screen />} />
        <Route path="*" element={<Gate />} />
      </Routes>
    </>
  );
}
