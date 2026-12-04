import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useMotionValueEvent, useScroll } from 'framer-motion';
import TypeWriter from './TypeWriter';

function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}

function padTwo(n) {
  return String(n).padStart(2, '0');
}

function useSkillsMode() {
  const [mode, setMode] = useState(() => {
    if (typeof window === 'undefined') return 'desktop';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'reduced';
    if (window.matchMedia('(max-width: 768px)').matches) return 'mobile';
    return 'desktop';
  });

  useEffect(() => {
    const reducedMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mobileMQ = window.matchMedia('(max-width: 768px)');

    const update = () => {
      if (reducedMQ.matches) setMode('reduced');
      else if (mobileMQ.matches) setMode('mobile');
      else setMode('desktop');
    };

    update();
    reducedMQ.addEventListener('change', update);
    mobileMQ.addEventListener('change', update);
    return () => {
      reducedMQ.removeEventListener('change', update);
      mobileMQ.removeEventListener('change', update);
    };
  }, []);

  return mode;
}

function DesktopSkillsCarousel({ skills, content, loaderDone }) {
  const runwayRef = useRef(null);
  const [scrollIndex, setScrollIndex] = useState(0);
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );

  const count = skills.length;
  const isSingle = count <= 1;

  useEffect(() => {
    setScrollIndex((curr) => Math.min(curr, Math.max(0, count - 1)));
    setHoveredIndex(null);
  }, [count]);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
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

  const displayIndex = hoveredIndex !== null ? hoveredIndex : scrollIndex;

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

  // Horizontal spacing scales smoothly with viewport width
  const arcSpacing = viewportWidth < 1040 ? 155 : 215;
  const runwayStyle = isSingle ? undefined : { height: `${Math.max(150, count * 58)}vh` };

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
              <span className="skills-hud-hint mono">Scroll · Hover · Click</span>
            )}
          </div>
        </div>

        <div
          className="skills-arc-stage"
          role="region"
          aria-label="Interactive skills stack"
        >
          {skills.map((skill, i) => {
            const diff = i - scrollIndex;
            const absDiff = Math.abs(diff);
            const isVisibleInArc = absDiff <= 3;
            const isHovered = hoveredIndex === i;
            const isDisplayActive = displayIndex === i;
            const badgeTag = skill.tag || skill.level;

            const targetX = diff * arcSpacing;
            const targetY = isHovered ? -18 : absDiff * absDiff * 14;
            const targetScale = isHovered
              ? 1.05
              : diff === 0
                ? 1
                : Math.max(0.74, 1 - absDiff * 0.11);
            const targetRotate = isHovered || diff === 0 ? 0 : diff * 4.5;
            const targetOpacity = !isVisibleInArc
              ? 0
              : isHovered || diff === 0
                ? 1
                : Math.max(0.32, 1 - absDiff * 0.25);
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
                  if (isVisibleInArc) setHoveredIndex(i);
                }}
                onMouseLeave={() => {
                  setHoveredIndex((curr) => (curr === i ? null : curr));
                }}
                onClick={() => scrollToSkill(i)}
                onKeyDown={(e) => handleKeyDown(e, i)}
              >
                <div className="skill-arc-top">
                  <span className="skill-arc-num">{padTwo(i + 1)}</span>
                  {badgeTag && <span className="skill-arc-tag">{badgeTag}</span>}
                </div>

                <div className="skill-arc-body">
                  {skill.icon && <span className="skill-arc-icon">{skill.icon}</span>}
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
                  <span>{isDisplayActive ? 'Active' : 'Click to focus'}</span>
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

function MobileSkillsStack({ skills, content, loaderDone }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const cardRefs = useRef([]);

  useEffect(() => {
    setActiveIndex((curr) => Math.min(curr, Math.max(0, skills.length - 1)));
  }, [skills.length]);

  useEffect(() => {
    if (skills.length <= 1 || typeof IntersectionObserver === 'undefined') return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = Number(entry.target.getAttribute('data-skill-idx'));
            if (!Number.isNaN(idx)) {
              setActiveIndex(idx);
            }
          }
        });
      },
      {
        rootMargin: '-34% 0px -40% 0px',
        threshold: 0.1,
      }
    );

    cardRefs.current.forEach((node) => {
      if (node) observer.observe(node);
    });

    return () => observer.disconnect();
  }, [skills]);

  const jumpToMobileCard = (idx) => {
    setActiveIndex(idx);
    const target = cardRefs.current[idx];
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <section className="section skills-section" id="skills">
      <div className="section-grid">
        <div className="section-rail">
          {content.skillsLabel && <span className="section-label">{content.skillsLabel}</span>}
        </div>
        <div className="section-body">
          <div className="skills-mobile-top">
            <div>
              <h2 className="skills-mobile-heading">
                {content.skillsHeading}
                {content.skillsHeadingAccent && (
                  <span className="heading-accent"> {content.skillsHeadingAccent}</span>
                )}
              </h2>
              {content.skillsSubtext && <p className="skills-subtext">{content.skillsSubtext}</p>}
            </div>
            <div className="skills-big-counter skills-big-counter-sm" aria-live="polite">
              <span className="skills-counter-active">{padTwo(activeIndex + 1)}</span>
              <span className="skills-counter-total"> of {padTwo(skills.length)}</span>
            </div>
          </div>

          <div className="skills-mobile-stack">
            {skills.map((skill, i) => {
              const isActive = i === activeIndex;
              const badgeTag = skill.tag || skill.level;
              return (
                <button
                  key={skill.id || `${skill.name}-${i}`}
                  type="button"
                  ref={(el) => {
                    cardRefs.current[i] = el;
                  }}
                  data-skill-idx={i}
                  aria-pressed={isActive}
                  className={cx('skill-mobile-card', isActive && 'is-active')}
                  onClick={() => setActiveIndex(i)}
                >
                  <div className="skill-arc-top">
                    <span className="skill-arc-num">{padTwo(i + 1)}</span>
                    {badgeTag && <span className="skill-arc-tag">{badgeTag}</span>}
                  </div>
                  <div className="skill-mobile-main">
                    {skill.icon && <span className="skill-arc-icon">{skill.icon}</span>}
                    <TypeWriter
                      as="h3"
                      text={skill.name}
                      speed={36}
                      delay={20}
                      cursor
                      hideCursorOnComplete={false}
                      showStaticWhenInactive
                      active={loaderDone && isActive}
                    />
                  </div>
                  {skill.description && <p className="skill-mobile-desc">{skill.description}</p>}
                </button>
              );
            })}
          </div>

          {skills.length > 1 && (
            <div className="skills-stage-footer">
              <div className="skills-dots" role="tablist" aria-label="Skills indicator">
                {skills.map((skill, i) => (
                  <button
                    key={skill.id || `${skill.name}-mob-dot-${i}`}
                    type="button"
                    role="tab"
                    aria-selected={activeIndex === i}
                    aria-label={`Jump to ${skill.name}`}
                    className={cx('skills-dot', activeIndex === i && 'active')}
                    onClick={() => jumpToMobileCard(i)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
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
                    {skill.icon ? `${skill.icon} ` : ''}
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
  const mode = useSkillsMode();

  if (!Array.isArray(skills) || skills.length === 0) {
    return null;
  }

  if (mode === 'reduced') {
    return <ReducedSkillsGrid skills={skills} content={content} />;
  }

  if (mode === 'mobile') {
    return <MobileSkillsStack skills={skills} content={content} loaderDone={loaderDone} />;
  }

  return <DesktopSkillsCarousel skills={skills} content={content} loaderDone={loaderDone} />;
}
