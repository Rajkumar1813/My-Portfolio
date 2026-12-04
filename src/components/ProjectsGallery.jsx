import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ArrowUpRight, Github, Layers3 } from 'lucide-react';
import { normalizeExternalUrl } from '../hooks/useSiteContent';

function ProjectCardContent({ project, index, imageStyle, liveLabel = 'Live Demo', githubLabel = 'GitHub' }) {
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [project.imageUrl]);

  const liveHref = normalizeExternalUrl(project.liveUrl);
  const githubHref = normalizeExternalUrl(project.githubUrl);
  const techs = Array.isArray(project.technologies) ? project.technologies.filter(Boolean) : [];

  return (
    <>
      <div className="project-image">
        {project.imageUrl && !imgBroken ? (
          <motion.img
            src={project.imageUrl}
            alt={project.title || `Project ${index + 1}`}
            style={imageStyle}
            loading="lazy"
            onError={() => setImgBroken(true)}
          />
        ) : (
          <div className="project-placeholder">
            <Layers3 size={30} />
            <span>{String(index + 1).padStart(2, '0')}</span>
          </div>
        )}
      </div>

      <div className="project-meta">
        <div className="project-meta-head">
          <h3>{project.title}</h3>
          <span className="project-num">{String(index + 1).padStart(2, '0')}</span>
        </div>

        {project.description && <p className="project-desc">{project.description}</p>}

        {techs.length > 0 && (
          <div className="project-tech-list">
            {techs.map((tech, idx) => (
              <span key={`${tech}-${idx}`} className="project-tech-pill">
                {tech}
              </span>
            ))}
          </div>
        )}

        {(liveHref || githubHref) && (
          <div className="project-links">
            {liveHref && (
              <a
                className="project-link-btn project-link-primary"
                href={liveHref}
                target="_blank"
                rel="noopener noreferrer"
              >
                {liveLabel} <ArrowUpRight size={14} />
              </a>
            )}
            {githubHref && (
              <a
                className="project-link-btn"
                href={githubHref}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Github size={14} /> {githubLabel}
              </a>
            )}
          </div>
        )}
      </div>
    </>
  );
}

function HorizontalProjectCard({ project, index, total, scrollYProgress, onSelect, liveLabel, githubLabel }) {
  const isSingle = total <= 1;
  const center = isSingle ? 0 : index / (total - 1);
  const step = isSingle ? 1 : 1 / (total - 1);

  const scale = useTransform(
    scrollYProgress,
    [center - step, center, center + step],
    isSingle ? [1, 1, 1] : [0.91, 1.02, 0.91]
  );
  const opacity = useTransform(
    scrollYProgress,
    [center - step, center, center + step],
    isSingle ? [1, 1, 1] : [0.5, 1, 0.5]
  );
  const imageX = useTransform(
    scrollYProgress,
    [center - step, center, center + step],
    isSingle ? ['0%', '0%', '0%'] : ['5%', '0%', '-5%']
  );

  return (
    <motion.article
      className="project-card project-card-horizontal"
      style={{ scale, opacity }}
      onClick={(e) => {
        if (e.target.closest('a, button')) return;
        onSelect?.(index);
      }}
    >
      <ProjectCardContent
        project={project}
        index={index}
        imageStyle={{ x: imageX, scale: 1.1 }}
        liveLabel={liveLabel}
        githubLabel={githubLabel}
      />
    </motion.article>
  );
}

function ScrollHorizontalGallery({ projects, content }) {
  const runwayRef = useRef(null);
  const viewportRef = useRef(null);
  const trackRef = useRef(null);
  const touchStartRef = useRef(null);

  const [maxTranslate, setMaxTranslate] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);

  const { scrollYProgress } = useScroll({
    target: runwayRef,
    offset: ['start start', 'end end'],
  });

  useEffect(() => {
    const measure = () => {
      if (!viewportRef.current || !trackRef.current) return;
      const vw = viewportRef.current.clientWidth;
      const tw = trackRef.current.scrollWidth;
      setMaxTranslate(Math.max(0, tw - vw));
    };

    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) {
      if (viewportRef.current) ro.observe(viewportRef.current);
      if (trackRef.current) ro.observe(trackRef.current);
    }
    window.addEventListener('resize', measure, { passive: true });
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [projects.length]);

  useMotionValueEvent(scrollYProgress, 'change', (latest) => {
    if (projects.length <= 1) {
      setActiveIndex(0);
      return;
    }
    const clamped = Math.min(1, Math.max(0, latest));
    const next = Math.min(
      projects.length - 1,
      Math.max(0, Math.round(clamped * (projects.length - 1)))
    );
    setActiveIndex((prev) => (prev === next ? prev : next));
  });

  const scrollToProject = useCallback(
    (targetIdx) => {
      if (projects.length <= 1 || !runwayRef.current) return;
      const clampedIdx = Math.min(projects.length - 1, Math.max(0, targetIdx));
      const el = runwayRef.current;
      const rect = el.getBoundingClientRect();
      const runwayTop = rect.top + window.scrollY;
      const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      const targetProgress = clampedIdx / (projects.length - 1);
      window.scrollTo({
        top: Math.max(0, runwayTop + targetProgress * scrollable),
        behavior: 'smooth',
      });
    },
    [projects.length]
  );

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
    if (!start || projects.length <= 1 || !e.changedTouches?.length) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      scrollToProject(activeIndex + (dx < 0 ? 1 : -1));
    }
  };

  const x = useTransform(scrollYProgress, (p) => -p * maxTranslate);
  const effectiveTravel =
    maxTranslate > 0 ? maxTranslate : Math.max(0, (projects.length - 1) * 320);
  const runwayStyle =
    projects.length > 1
      ? { height: `calc(100svh + ${Math.round(effectiveTravel * 0.95)}px)` }
      : undefined;

  return (
    <section
      className={
        projects.length === 1
          ? 'section projects-section'
          : 'projects-section projects-desktop-section'
      }
      id="projects"
      ref={runwayRef}
      style={runwayStyle}
    >
      <div className={projects.length === 1 ? 'projects-single-shell' : 'projects-sticky'}>
        <div className="projects-sticky-header">
          <div className="projects-header-left">
            {content.projectsLabel && (
              <span className="section-label">{content.projectsLabel}</span>
            )}
            <h2>
              {content.projectsHeading}
              {content.projectsHeadingAccent && (
                <span className="heading-accent"> {content.projectsHeadingAccent}</span>
              )}
            </h2>
            {content.projectsSubtext && (
              <p className="projects-subtext">{content.projectsSubtext}</p>
            )}
          </div>

          <div className="projects-hud" aria-live="polite">
            <span className="projects-counter">
              {String(activeIndex + 1).padStart(2, '0')} /{' '}
              {String(projects.length).padStart(2, '0')}
            </span>
            <div className="projects-progress-track">
              <motion.div
                className="projects-progress-fill"
                style={{ scaleX: projects.length > 1 ? scrollYProgress : 1 }}
              />
            </div>
          </div>
        </div>

        <div
          className="projects-viewport"
          ref={viewportRef}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <motion.div
            className={`projects-track ${projects.length === 1 ? 'is-single' : ''}`}
            ref={trackRef}
            style={{ x: projects.length === 1 ? 0 : x }}
          >
            {projects.map((p, i) => (
              <HorizontalProjectCard
                key={p.id}
                project={p}
                index={i}
                total={projects.length}
                scrollYProgress={scrollYProgress}
                onSelect={scrollToProject}
                liveLabel={content.projectLiveLabel || 'Live Demo'}
                githubLabel={content.projectGithubLabel || 'GitHub'}
              />
            ))}
          </motion.div>
        </div>

        {projects.length > 1 && (
          <div className="projects-gallery-footer">
            <div className="projects-dots" role="tablist" aria-label="Projects pagination">
              {projects.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={i === activeIndex}
                  aria-label={`View project ${i + 1}: ${p.title || 'Project'}`}
                  className={i === activeIndex ? 'active' : ''}
                  onClick={() => scrollToProject(i)}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function StaticProjectsGrid({ projects, content }) {
  return (
    <section className="section projects-section" id="projects">
      <div className="section-grid">
        <div className="section-rail">
          {content.projectsLabel && (
            <span className="section-label">{content.projectsLabel}</span>
          )}
        </div>
        <div className="section-body">
          <div className="section-heading">
            <h2>
              {content.projectsHeading}
              {content.projectsHeadingAccent && (
                <span className="heading-accent"> {content.projectsHeadingAccent}</span>
              )}
            </h2>
            {content.projectsSubtext && <p>{content.projectsSubtext}</p>}
          </div>

          {projects.length ? (
            <div className="projects-grid">
              {projects.map((p, i) => (
                <article className="project-card" key={p.id}>
                  <ProjectCardContent
                    project={p}
                    index={i}
                    liveLabel={content.projectLiveLabel || 'Live Demo'}
                    githubLabel={content.projectGithubLabel || 'GitHub'}
                  />
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-projects">
              <span>{content.projectsEmptyTitle}</span>
              <p>{content.projectsEmptyText}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default function ProjectsGallery({ projects, content }) {
  const prefersReducedMotion = useReducedMotion();

  if (projects.length === 0 || prefersReducedMotion) {
    return <StaticProjectsGrid projects={projects} content={content} />;
  }

  return <ScrollHorizontalGallery projects={projects} content={content} />;
}
