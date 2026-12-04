import { useEffect, useMemo, useRef, useState } from 'react';
import { useInView, useReducedMotion } from 'framer-motion';

export default function TypeWriter({
  text = '',
  texts,
  speed = 55,
  deleteSpeed = 30,
  delay = 0,
  pauseAfter = 1800,
  cursor = true,
  hideCursorOnComplete = false,
  loop = false,
  startWhenInView = false,
  active = true,
  showStaticWhenInactive = false,
  resetKey = 0,
  onComplete,
  as: ComponentTag = 'span',
  className = '',
  ariaLabel,
}) {
  const containerRef = useRef(null);
  const inView = useInView(containerRef, { once: false, amount: 0.2 });
  const prefersReducedMotion = useReducedMotion();

  const [pageVisible, setPageVisible] = useState(() =>
    typeof document === 'undefined' ? true : !document.hidden
  );

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onVisibility = () => setPageVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const items = useMemo(() => {
    const source =
      Array.isArray(texts) && texts.length > 0
        ? texts
        : Array.isArray(text)
          ? text
          : [text];
    return source.map((entry) => String(entry ?? '')).filter(Boolean);
  }, [text, texts]);

  const itemsKey = useMemo(() => items.join('\u0000'), [items]);
  const primaryText = items[0] || '';
  const resolvedAriaLabel = ariaLabel ?? primaryText;
  const shouldRun = Boolean(active) && (!startWhenInView || inView);

  const [itemIndex, setItemIndex] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [phase, setPhase] = useState('idle'); // 'idle' | 'typing' | 'deleting' | 'done'

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const completedSignalRef = useRef(false);

  // Reset only when source list, active gate, or resetKey changes (NOT when tab visibility toggles)
  useEffect(() => {
    completedSignalRef.current = false;

    if (prefersReducedMotion) {
      setItemIndex(0);
      setCharCount(primaryText.length);
      setPhase(shouldRun ? 'done' : 'idle');
      if (shouldRun && primaryText && !completedSignalRef.current) {
        completedSignalRef.current = true;
        onCompleteRef.current?.();
      }
      return undefined;
    }

    if (!shouldRun || items.length === 0) {
      setItemIndex(0);
      setCharCount(0);
      setPhase('idle');
      return undefined;
    }

    setItemIndex(0);
    setCharCount(0);
    setPhase('idle');
    return undefined;
  }, [shouldRun, prefersReducedMotion, itemsKey, primaryText, items.length, resetKey]);

  // Wait initial delay while tab is visible before starting typing
  useEffect(() => {
    if (prefersReducedMotion || !shouldRun || !pageVisible || items.length === 0) {
      return undefined;
    }
    if (phase !== 'idle') return undefined;

    const timer = setTimeout(() => {
      setPhase('typing');
    }, Math.max(0, delay));
    return () => clearTimeout(timer);
  }, [prefersReducedMotion, shouldRun, pageVisible, items.length, phase, delay]);

  // Step characters forward/backward; pauses seamlessly when tab is hidden and cleans up timers
  useEffect(() => {
    if (prefersReducedMotion || !shouldRun || !pageVisible || items.length === 0) {
      return undefined;
    }
    if (phase === 'idle' || phase === 'done') return undefined;

    const safeIndex = Math.min(itemIndex, items.length - 1);
    const currentTarget = items[safeIndex] || '';
    const hasMoreItems = safeIndex < items.length - 1;
    const shouldCycleNext = hasMoreItems || (loop && items.length > 1) || (loop && items.length === 1);

    if (phase === 'typing') {
      if (charCount < currentTarget.length) {
        const timer = setTimeout(() => {
          setCharCount((c) => c + 1);
        }, Math.max(12, speed));
        return () => clearTimeout(timer);
      }

      if (shouldCycleNext) {
        const timer = setTimeout(() => {
          setPhase('deleting');
        }, Math.max(200, pauseAfter));
        return () => clearTimeout(timer);
      }

      setPhase('done');
      if (!completedSignalRef.current) {
        completedSignalRef.current = true;
        onCompleteRef.current?.();
      }
      return undefined;
    }

    if (phase === 'deleting') {
      if (charCount > 0) {
        const timer = setTimeout(() => {
          setCharCount((c) => Math.max(0, c - 1));
        }, Math.max(10, deleteSpeed));
        return () => clearTimeout(timer);
      }

      const nextIdx = (safeIndex + 1) % items.length;
      setItemIndex(nextIdx);
      setPhase('typing');
    }

    return undefined;
  }, [
    prefersReducedMotion,
    shouldRun,
    pageVisible,
    items,
    itemIndex,
    charCount,
    phase,
    speed,
    deleteSpeed,
    pauseAfter,
    loop,
  ]);

  if (items.length === 0) return null;

  const safeIndex = Math.min(itemIndex, items.length - 1);
  const currentText = items[safeIndex] || primaryText;
  const visibleText = prefersReducedMotion
    ? primaryText
    : !shouldRun && showStaticWhenInactive
      ? primaryText
      : currentText.slice(0, charCount);
  const showCursor =
    Boolean(cursor) &&
    !prefersReducedMotion &&
    shouldRun &&
    !(hideCursorOnComplete && phase === 'done');

  return (
    <ComponentTag
      ref={containerRef}
      className={`tw-root ${className}`.trim()}
      aria-label={resolvedAriaLabel || undefined}
      aria-live="off"
    >
      <span className="sr-only">{resolvedAriaLabel}</span>
      {/* Invisible overlay of all candidate strings reserves fixed height and width */}
      <span className="tw-reserve" aria-hidden="true">
        {items.map((candidate, idx) => (
          <span className="tw-reserve-item" key={`${idx}-${candidate}`}>
            {candidate}
            {cursor ? <span className="tw-cursor-spacer">|</span> : null}
          </span>
        ))}
      </span>
      <span className="tw-live" aria-hidden="true">
        {visibleText}
        {showCursor && (
          <span className={`tw-cursor ${phase === 'typing' || phase === 'deleting' ? 'is-typing' : ''}`}>
            |
          </span>
        )}
      </span>
    </ComponentTag>
  );
}
