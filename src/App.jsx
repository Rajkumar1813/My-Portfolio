import { Component, lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Routes, Route } from 'react-router-dom';
import Loader from './components/Loader';
import Portfolio from './components/Portfolio';
import { useSiteContent } from './hooks/useSiteContent';

const Admin = lazy(() => import('./pages/Admin'));
const INTRO_SEEN_KEY = 'portfolio-intro-seen';

class AdminErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="admin-screen">
          <div className="admin-login">
            <span className="admin-kicker">RAJKUMAR / CONTROL ROOM</span>
            <h1>Admin failed to load</h1>
            <p>{this.state.error.message || 'An unexpected error occurred.'}</p>
            <button
              type="button"
              className="button button-light"
              onClick={() => window.location.reload()}
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function readIntroSeen() {
  try {
    return Boolean(sessionStorage.getItem(INTRO_SEEN_KEY));
  } catch {
    return false;
  }
}

function writeIntroSeen() {
  try {
    sessionStorage.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    // Ignore storage restrictions in private browsing
  }
}

function Home() {
  const siteData = useSiteContent();
  const [introSeen] = useState(readIntroSeen);
  const [animDone, setAnimDone] = useState(introSeen);
  const [timedOut, setTimedOut] = useState(false);

  const handleAnimComplete = useCallback(() => {
    setAnimDone(true);
    writeIntroSeen();
  }, []);

  useEffect(() => {
    if (introSeen && siteData.ready) return;
    const safety = setTimeout(() => {
      setAnimDone(true);
      setTimedOut(true);
      writeIntroSeen();
    }, 5000);
    return () => clearTimeout(safety);
  }, [introSeen, siteData.ready]);

  const dataReady = siteData.ready || timedOut;
  const showLoader = !introSeen ? !(animDone && dataReady) : !dataReady;

  return (
    <>
      <Portfolio loaderDone={!showLoader} siteData={siteData} />
      <AnimatePresence>
        {showLoader && (
          <Loader
            onAnimComplete={handleAnimComplete}
            caption={siteData.content.loaderCaption}
            waitingForData={animDone && !dataReady}
          />
        )}
      </AnimatePresence>
    </>
  );
}

export default function App() {
  return (
    <Routes>
      <Route
        path="/admin"
        element={
          <AdminErrorBoundary>
            <Suspense fallback={<div className="admin-screen">Loading control room…</div>}>
              <Admin />
            </Suspense>
          </AdminErrorBoundary>
        }
      />
      <Route path="*" element={<Home />} />
    </Routes>
  );
}
