import { useEffect, useRef } from 'react';
import { motion, useAnimate, useReducedMotion } from 'framer-motion';

export default function Loader({
  onAnimComplete,
  onSkip,
  caption = '',
  waitingForData = false,
  logoUrl = '',
}) {
  const [scope, animate] = useAnimate();
  const prefersReducedMotion = useReducedMotion();
  const onCompleteRef = useRef(onAnimComplete);
  onCompleteRef.current = onAnimComplete;

  useEffect(() => {
    let cancelled = false;

    async function runSequence() {
      if (!scope.current) return;

      try {
        if (prefersReducedMotion) {
          await animate(
            '[data-loader-mark]',
            { opacity: [0, 1] },
            { duration: 0.35, ease: 'easeOut' }
          );
          if (cancelled) return;
          await new Promise((resolve) => setTimeout(resolve, 450));
          if (cancelled) return;
          onCompleteRef.current?.();
          return;
        }

        const glyphSelector = '[data-glyph]';

        // 1. All three glyphs appear together as one centered "</>" mark
        await Promise.all([
          animate(
            glyphSelector,
            { opacity: [0, 1], scale: [0.8, 1] },
            { duration: 0.42, ease: [0.22, 1, 0.36, 1] }
          ),
          animate(
            '[data-loader-progress]',
            { scaleX: [0, 0.35] },
            { duration: 0.42, ease: 'easeOut' }
          ),
        ]);
        if (cancelled) return;

        // 2. Short hold before parting
        await new Promise((resolve) => setTimeout(resolve, 260));
        if (cancelled) return;

        // 3. The exact "<" and ">" glyphs slide apart horizontally (scaled cleanly to viewport width)
        const spread =
          typeof window !== 'undefined'
            ? Math.round(Math.min(78, Math.max(38, window.innerWidth * 0.085)))
            : 68;

        await Promise.all([
          animate(
            '[data-glyph="left"]',
            { x: -spread, opacity: 0.35 },
            { duration: 0.45, ease: [0.76, 0, 0.24, 1] }
          ),
          animate(
            '[data-glyph="right"]',
            { x: spread, opacity: 0.35 },
            { duration: 0.45, ease: [0.76, 0, 0.24, 1] }
          ),
          animate(
            '[data-loader-progress]',
            { scaleX: 0.72 },
            { duration: 0.45, ease: 'easeInOut' }
          ),
        ]);
        if (cancelled) return;

        // 4. Brackets fade away while the center "/" zooms toward the camera to fill the screen
        const outSpread = Math.round(spread * 1.55);
        const finalAnimations = [
          animate(
            '[data-glyph="left"]',
            { x: -outSpread, opacity: 0 },
            { duration: 0.3, ease: 'easeIn' }
          ),
          animate(
            '[data-glyph="right"]',
            { x: outSpread, opacity: 0 },
            { duration: 0.3, ease: 'easeIn' }
          ),
          animate(
            '[data-glyph="slash"]',
            { scale: 85, opacity: [1, 1, 0.9] },
            { duration: 0.62, ease: [0.7, 0, 0.84, 0] }
          ),
          animate(
            '[data-loader-progress]',
            { scaleX: 1 },
            { duration: 0.55, ease: 'easeOut' }
          ),
        ];

        if (scope.current?.querySelector('[data-loader-caption]')) {
          finalAnimations.push(
            animate(
              '[data-loader-caption]',
              { opacity: 0 },
              { duration: 0.2, ease: 'easeOut' }
            )
          );
        }

        await Promise.all(finalAnimations);
        if (cancelled) return;

        onCompleteRef.current?.();
      } catch {
        if (!cancelled) onCompleteRef.current?.();
      }
    }

    runSequence();

    return () => {
      cancelled = true;
    };
  }, [animate, prefersReducedMotion, scope]);

  const captionText = waitingForData ? 'ALMOST READY...' : caption;

  return (
    <motion.div
      ref={scope}
      className="loader-screen"
      role="status"
      aria-live="polite"
      aria-label="Loading portfolio"
      initial={{ opacity: 1 }}
      exit={{
        opacity: 0,
        transition: { duration: prefersReducedMotion ? 0.25 : 0.38, ease: 'easeOut' },
      }}
    >
      <div
        className="loader-mark"
        data-loader-mark
        aria-hidden="true"
        style={{ opacity: prefersReducedMotion ? 0 : 1 }}
      >
        <span
          className="loader-glyph loader-bracket"
          data-glyph="left"
          style={{ opacity: prefersReducedMotion ? 1 : 0 }}
        >
          &lt;
        </span>
        <span
          className="loader-glyph loader-slash"
          data-glyph="slash"
          style={{ opacity: prefersReducedMotion ? 1 : 0 }}
        >
          /
        </span>
        <span
          className="loader-glyph loader-bracket"
          data-glyph="right"
          style={{ opacity: prefersReducedMotion ? 1 : 0 }}
        >
          &gt;
        </span>
      </div>

      {logoUrl ? (
        <img
          src={logoUrl}
          alt=""
          className="loader-brand-logo"
          aria-hidden="true"
        />
      ) : null}

      {captionText ? (
        <div className="loader-caption mono" data-loader-caption>
          {captionText}
        </div>
      ) : null}

      {prefersReducedMotion && onSkip ? (
        <button
          type="button"
          className="loader-skip mono"
          onClick={onSkip}
        >
          Skip intro
        </button>
      ) : null}

      <div
        className="loader-progress"
        data-loader-progress
        style={{ transform: prefersReducedMotion ? 'scaleX(1)' : 'scaleX(0)' }}
      />
    </motion.div>
  );
}
