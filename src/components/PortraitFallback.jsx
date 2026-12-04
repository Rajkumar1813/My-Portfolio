import { useEffect, useState } from 'react';

const DEFAULT_PORTRAIT = '/rajkumar-portrait.png';

export default function PortraitFallback({ photo, name = 'Rajkumar' }) {
  const [src, setSrc] = useState(photo || DEFAULT_PORTRAIT);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setSrc(photo || DEFAULT_PORTRAIT);
    setBroken(false);
  }, [photo]);

  const handleError = () => {
    if (src !== DEFAULT_PORTRAIT) {
      setSrc(DEFAULT_PORTRAIT);
      return;
    }
    setBroken(true);
  };

  const initials = (name || 'R')
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="portrait-fallback" aria-hidden="true">
      <div className="portrait-fallback-ring" />
      <div className="portrait-fallback-frame">
        {broken ? (
          <div className="portrait-monogram">{initials || 'R'}</div>
        ) : (
          <img
            src={src}
            alt={`${name} portrait`}
            loading="eager"
            onError={handleError}
          />
        )}
      </div>
    </div>
  );
}
