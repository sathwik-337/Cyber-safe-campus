
import { useState } from 'react';
import Admin from './Admin';
import Login from './Login';
import './App.css'

function App() {
  const [authed, setAuthed] = useState(() => {
    try {
      const raw = localStorage.getItem('csgc_auth');
      return !!raw;
    } catch {
      return false;
    }
  });

  return (
    <div>
      {authed ? <Admin/> : <Login onLogin={() => setAuthed(true)} />}
    </div>
  )
}

export default App
