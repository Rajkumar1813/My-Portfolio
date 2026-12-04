import { useEffect, useState } from 'react';

export default function BrandMark({ logoUrl, brandMark = 'R', alt = 'Brand logo' }) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [logoUrl]);

  if (logoUrl && !broken) {
    return (
      <img
        src={logoUrl}
        alt={alt}
        className="brand-logo-img"
        onError={() => setBroken(true)}
      />
    );
  }

  return (
    <>
      {brandMark || 'R'}
      <span>.</span>
    </>
  );
}
