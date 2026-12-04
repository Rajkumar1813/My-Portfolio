import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from 'framer-motion';
import TypeWriter from './TypeWriter';
import { isAssetUrl } from '../lib/uploadFile';

function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}

function padTwo(n) {
  return String(n).padStart(2, '0');
}

function useCanHover() {
  const [canHover, setCanHover] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(hover: hover) and (pointer: fine)').matches
      : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const update = () => setCanHover(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  return canHover;
}

function ScrollSkillsCarousel({ skills, content, loaderDone }) {
  const runwayRef = useRef(null);
  const stageRef = useRef(null);
  const touchStartRef = useRef(null);

  const [scrollIndex, setScrollIndex] = useState(0);
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const [stageWidth, setStageWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );

  const canHover = useCanHover();
  const count = skills.length;
  const isSingle = count <= 1;

  useEffect(() => {
    setScrollIndex((curr) => Math.min(curr, Math.max(0, count - 1)));
    setHoveredIndex(null);
  }, [count]);

  useEffect(() => {
    if (!canHover) setHoveredIndex(null);
  }, [canHover]);

  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return undefined;

    const measure = () => {
      const width = stageEl.clientWidth || window.innerWidth;
      setStageWidth(width);
    };

    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(stageEl);
    window.addEventListener('resize', measure, { passive: true });
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const { scrollYProgress } = useScroll({
    target: runwayRef,
    offset: ['start start', 'end end'],
  });

  useMotionValueEvent(scrollYProgress, 'change', (latest) => {
    if (isSingle) {
      setScrollIndex(0);
      return;
    }
    const clamped = Math.min(1, Math.max(0, latest));
    const next = Math.min(count - 1, Math.max(0, Math.round(clamped * (count - 1))));
    setScrollIndex((prev) => (prev === next ? prev : next));
  });

  const displayIndex = canHover && hoveredIndex !== null ? hoveredIndex : scrollIndex;

  const scrollToSkill = useCallback(
    (targetIdx) => {
      const clampedIdx = Math.min(count - 1, Math.max(0, targetIdx));
      setHoveredIndex(null);

      if (isSingle || !runwayRef.current) {
        setScrollIndex(clampedIdx);
        return;
      }

      const el = runwayRef.current;
      const rect = el.getBoundingClientRect();
      const runwayTop = rect.top + window.scrollY;
      const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      const targetProgress = clampedIdx / (count - 1);
      const destinationY = runwayTop + targetProgress * scrollable;

      window.scrollTo({
        top: Math.max(0, destinationY),
        behavior: 'smooth',
      });
    },
    [count, isSingle]
  );

  const handleKeyDown = (e, cardIdx) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      scrollToSkill(cardIdx);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      scrollToSkill(Math.min(count - 1, displayIndex + 1));
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      scrollToSkill(Math.max(0, displayIndex - 1));
    }
  };

  const handleTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchEnd = (e) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || isSingle || !e.changedTouches?.length) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      scrollToSkill(displayIndex + (dx < 0 ? 1 : -1));
    }
  };

  // Scale horizontal spacing & circular arc curve dynamically from container width
  const isNarrow = stageWidth < 680;
  const arcSpacing = Math.max(68, Math.min(220, Math.round(stageWidth * (isNarrow ? 0.21 : 0.23))));
  const arcYDrop = isNarrow ? 9 : 14;
  const arcRotate = isNarrow ? 3 : 4.5;
  const runwayStyle = isSingle ? undefined : { height: `${Math.max(150, count * 52)}svh` };

  return (
    <section
      className={cx('skills-section', isSingle ? 'section' : 'skills-desktop-section')}
      id="skills"
      ref={runwayRef}
      style={runwayStyle}
    >
      <div className={cx(isSingle ? 'skills-single-wrap' : 'skills-sticky-stage')}>
        <div className="skills-stage-head">
          <div className="skills-head-left">
            {content.skillsLabel && <span className="section-label">{content.skillsLabel}</span>}
            <h2>
              {content.skillsHeading}
              {content.skillsHeadingAccent && (
                <span className="heading-accent"> {content.skillsHeadingAccent}</span>
              )}
            </h2>
            {content.skillsSubtext && <p className="skills-subtext">{content.skillsSubtext}</p>}
          </div>

          <div className="skills-hud" aria-live="polite">
            <div className="skills-big-counter">
              <span className="skills-counter-active">{padTwo(displayIndex + 1)}</span>
              <span className="skills-counter-total"> of {padTwo(count)}</span>
            </div>
            {!isSingle && (
              <span className="skills-hud-hint mono">
                {canHover ? 'Scroll · Hover · Click' : 'Scroll · Swipe · Tap'}
              </span>
            )}
          </div>
        </div>

        <div
          className="skills-arc-stage"
          ref={stageRef}
          role="region"
          aria-label="Interactive skills stack"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {skills.map((skill, i) => {
            const diff = i - scrollIndex;
            const absDiff = Math.abs(diff);
            const maxVisibleOffset = isNarrow ? 2 : 3;
            const isVisibleInArc = absDiff <= maxVisibleOffset;
            const isHovered = canHover && hoveredIndex === i;
            const isDisplayActive = displayIndex === i;
            const badgeTag = skill.tag || skill.level;

            const targetX = diff * arcSpacing;
            const targetY = isHovered ? -16 : absDiff * absDiff * arcYDrop;
            const targetScale = isHovered
              ? 1.05
              : diff === 0
                ? 1
                : Math.max(0.74, 1 - absDiff * (isNarrow ? 0.13 : 0.11));
            const targetRotate = isHovered || diff === 0 ? 0 : diff * arcRotate;
            const targetOpacity = !isVisibleInArc
              ? 0
              : isHovered || diff === 0
                ? 1
                : Math.max(0.28, 1 - absDiff * (isNarrow ? 0.3 : 0.25));
            const zIndex = isHovered ? 40 : Math.max(1, 30 - absDiff * 6);

            return (
              <motion.div
                key={skill.id || `${skill.name}-${i}`}
                role="button"
                tabIndex={isVisibleInArc ? 0 : -1}
                aria-pressed={isDisplayActive}
                aria-label={`${skill.name}${badgeTag ? `, ${badgeTag}` : ''}${
                  skill.description ? `. ${skill.description}` : ''
                }`}
                className={cx(
                  'skill-arc-card',
                  isDisplayActive && 'is-active',
                  isHovered && 'is-hovered'
                )}
                style={{ zIndex, pointerEvents: isVisibleInArc ? 'auto' : 'none' }}
                initial={false}
                animate={{
                  x: targetX,
                  y: targetY,
                  scale: targetScale,
                  rotate: targetRotate,
                  opacity: targetOpacity,
                }}
                transition={{
                  type: 'spring',
                  stiffness: 260,
                  damping: 27,
                  mass: 0.85,
                }}
                onMouseEnter={() => {
                  if (canHover && isVisibleInArc) setHoveredIndex(i);
                }}
                onMouseLeave={() => {
                  if (canHover) setHoveredIndex((curr) => (curr === i ? null : curr));
                }}
                onClick={() => scrollToSkill(i)}
                onKeyDown={(e) => handleKeyDown(e, i)}
              >
                <div className="skill-arc-top">
                  <span className="skill-arc-num">{padTwo(i + 1)}</span>
                  {badgeTag && <span className="skill-arc-tag">{badgeTag}</span>}
                </div>

                <div className="skill-arc-body">
                  {skill.icon &&
                    (isAssetUrl(skill.icon) ? (
                      <img src={skill.icon} alt="" className="skill-icon-img" loading="lazy" />
                    ) : (
                      <span className="skill-arc-icon">{skill.icon}</span>
                    ))}
                  <TypeWriter
                    as="h3"
                    text={skill.name}
                    speed={36}
                    delay={30}
                    cursor
                    hideCursorOnComplete={false}
                    showStaticWhenInactive
                    active={loaderDone && isDisplayActive}
                  />
                  {skill.description ? (
                    <p
                      className={cx(
                        'skill-arc-desc',
                        isDisplayActive ? 'is-visible' : 'is-dimmed'
                      )}
                    >
                      {skill.description}
                    </p>
                  ) : null}
                </div>

                <div className="skill-arc-foot mono">
                  <span>{isDisplayActive ? 'Active' : canHover ? 'Click to focus' : 'Tap to focus'}</span>
                </div>
              </motion.div>
            );
          })}
        </div>

        {!isSingle && (
          <div className="skills-stage-footer">
            <div className="skills-dots" role="tablist" aria-label="Select skill card">
              {skills.map((skill, i) => (
                <button
                  key={skill.id || `${skill.name}-dot-${i}`}
                  type="button"
                  role="tab"
                  aria-selected={displayIndex === i}
                  aria-label={`View ${skill.name}`}
                  className={cx('skills-dot', displayIndex === i && 'active')}
                  onClick={() => scrollToSkill(i)}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function ReducedSkillsGrid({ skills, content }) {
  return (
    <section className="section skills-section" id="skills">
      <div className="section-grid">
        <div className="section-rail">
          {content.skillsLabel && <span className="section-label">{content.skillsLabel}</span>}
        </div>
        <div className="section-body">
          <div className="section-heading">
            <h2>
              {content.skillsHeading}
              {content.skillsHeadingAccent && (
                <span className="heading-accent"> {content.skillsHeadingAccent}</span>
              )}
            </h2>
            {content.skillsSubtext && <p>{content.skillsSubtext}</p>}
          </div>
          <div className="skills-reduced-grid">
            {skills.map((skill, i) => {
              const badgeTag = skill.tag || skill.level;
              return (
                <article className="skill-reduced-card" key={skill.id || `${skill.name}-${i}`}>
                  <div className="skill-arc-top">
                    <span className="skill-arc-num">{padTwo(i + 1)}</span>
                    {badgeTag && <span className="skill-arc-tag">{badgeTag}</span>}
                  </div>
                  <h3>
                    {skill.icon &&
                      (isAssetUrl(skill.icon) ? (
                        <img src={skill.icon} alt="" className="skill-icon-img skill-icon-inline" loading="lazy" />
                      ) : (
                        `${skill.icon} `
                      ))}
                    {skill.name}
                  </h3>
                  {skill.description && <p>{skill.description}</p>}
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function SkillsCarousel({ skills, content, loaderDone = true }) {
  const prefersReducedMotion = useReducedMotion();

  if (!Array.isArray(skills) || skills.length === 0) {
    return null;
  }

  if (prefersReducedMotion) {
    return <ReducedSkillsGrid skills={skills} content={content} />;
  }

  return <ScrollSkillsCarousel skills={skills} content={content} loaderDone={loaderDone} />;
}
