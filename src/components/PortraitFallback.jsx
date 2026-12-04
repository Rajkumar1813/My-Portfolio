import { useEffect, useRef, useState } from 'react';

const DEFAULT_PORTRAIT = '/rajkumar-portrait.png';

export default function PortraitFallback({ photo, name = 'Rajkumar' }) {
  const [src, setSrc] = useState(photo || DEFAULT_PORTRAIT);
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  const imgRef = useRef(null);

  useEffect(() => {
    setSrc(photo || DEFAULT_PORTRAIT);
    setLoaded(false);
    setBroken(false);
  }, [photo]);

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete) {
      if (img.naturalWidth > 0) {
        setLoaded(true);
      } else if (src !== DEFAULT_PORTRAIT) {
        setSrc(DEFAULT_PORTRAIT);
      } else {
        setBroken(true);
        setLoaded(true);
      }
    }
  }, [src]);

  const handleError = () => {
    if (src !== DEFAULT_PORTRAIT) {
      setSrc(DEFAULT_PORTRAIT);
      return;
    }
    setBroken(true);
    setLoaded(true);
  };

  return (
    <div className="portrait-fallback" aria-hidden="true">
      {!loaded && !broken && <div className="portrait-loading-shimmer" />}
      {broken ? (
        <svg
          className="portrait-silhouette"
          viewBox="0 0 240 320"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label={`${name} silhouette`}
        >
          <circle cx="120" cy="96" r="44" fill="currentColor" opacity="0.22" />
          <path
            d="M36 296C36 226 73 182 120 182C167 182 204 226 204 296"
            fill="currentColor"
            opacity="0.22"
          />
        </svg>
      ) : (
        <img
          ref={imgRef}
          src={src}
          alt={`${name} portrait`}
          loading="eager"
          className={`portrait-cutout-img ${loaded ? 'is-loaded' : ''}`}
          onLoad={() => setLoaded(true)}
          onError={handleError}
        />
      )}
    </div>
  );
}
