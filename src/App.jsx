import { Component, lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Routes, Route } from 'react-router-dom';
import Loader from './components/Loader';
import Portfolio from './components/Portfolio';
import { useSiteContent } from './hooks/useSiteContent';

const Admin = lazy(() => import('./pages/Admin'));
const FALLBACK_HERO_PORTRAIT = '/rajkumar-portrait.png';
const LOADER_SAFETY_TIMEOUT_MS = 4000;

class PageErrorBoundary extends Component {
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
            <span className="admin-kicker">{this.props.kicker || 'RAJKUMAR / PORTFOLIO'}</span>
            <h1>{this.props.heading || 'Something went wrong'}</h1>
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

function Home() {
  const siteData = useSiteContent();
  const [animDone, setAnimDone] = useState(false);
  const [heroImageReady, setHeroImageReady] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [skipped, setSkipped] = useState(false);

  const handleAnimComplete = useCallback(() => {
    setAnimDone(true);
  }, []);

  const handleSkip = useCallback(() => {
    setSkipped(true);
    setAnimDone(true);
  }, []);

  // Preload the active hero portrait once Firestore settings arrive
  useEffect(() => {
    if (!siteData.ready) return;

    let active = true;
    const primaryUrl = siteData.profile?.photoUrl?.trim() || FALLBACK_HERO_PORTRAIT;
    const img = new Image();
    if (/^https?:\/\//i.test(primaryUrl)) {
      img.crossOrigin = 'anonymous';
    }

    const markReady = () => {
      if (active) setHeroImageReady(true);
    };

    img.onload = markReady;
    img.onerror = () => {
      if (!active) return;
      if (primaryUrl !== FALLBACK_HERO_PORTRAIT) {
        const fallback = new Image();
        fallback.onload = markReady;
        fallback.onerror = markReady;
        fallback.src = FALLBACK_HERO_PORTRAIT;
      } else {
        markReady();
      }
    };
    img.src = primaryUrl;

    return () => {
      active = false;
    };
  }, [siteData.ready, siteData.profile?.photoUrl]);

  const assetsReady = (siteData.ready && heroImageReady) || timedOut;
  const showLoader = !skipped && !(animDone && assetsReady);

  // Single 4s safety timeout so slow or offline loads never trap the visitor
  useEffect(() => {
    if (!showLoader) return;
    const safety = setTimeout(() => {
      setAnimDone(true);
      setTimedOut(true);
    }, LOADER_SAFETY_TIMEOUT_MS);
    return () => clearTimeout(safety);
  }, [showLoader]);

  // Lock page scroll while the intro loader is visible
  useEffect(() => {
    if (!showLoader) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [showLoader]);

  return (
    <>
      <Portfolio loaderDone={!showLoader} siteData={siteData} />
      <AnimatePresence>
        {showLoader && (
          <Loader
            onAnimComplete={handleAnimComplete}
            onSkip={handleSkip}
            caption={siteData.content.loaderCaption}
            waitingForData={animDone && !assetsReady}
            logoUrl={siteData.branding.logoUrl}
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
          <PageErrorBoundary kicker="RAJKUMAR / CONTROL ROOM" heading="Admin failed to load">
            <Suspense fallback={<div className="admin-screen">Loading control room…</div>}>
              <Admin />
            </Suspense>
          </PageErrorBoundary>
        }
      />
      <Route
        path="*"
        element={
          <PageErrorBoundary kicker="RAJKUMAR / PORTFOLIO" heading="Failed to render page">
            <Home />
          </PageErrorBoundary>
        }
      />
    </Routes>
  );
}
