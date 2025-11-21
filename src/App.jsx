
import Admin from './Admin';
import Login from './Login';
import ResetPassword from './ResetPassword';
import './App.css'

function App() {
  const stored = (() => {
    try {
      const raw = sessionStorage.getItem('csgc_auth');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();
  const isAuthed = Boolean(stored && stored.user);
  const search = new URLSearchParams(window.location.search);
  const wantsReset = Boolean(search.get('reset'));

  return (
    <div>
      {wantsReset ? (
        <ResetPassword />
      ) : isAuthed ? (
        <Admin />
      ) : (
        <Login onLogin={() => window.location.reload()} />
      )}
    </div>
  )
}

export default App
