import { useEffect, useRef, useState } from 'react';
import { motion, useMotionValueEvent, useScroll, useTransform } from 'framer-motion';
import { ArrowUpRight, Github, Layers3 } from 'lucide-react';
import { normalizeExternalUrl } from '../hooks/useSiteContent';

function useGalleryMode() {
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

function ProjectCardContent({ project, index, imageStyle }) {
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
                Live Demo <ArrowUpRight size={14} />
              </a>
            )}
            {githubHref && (
              <a
                className="project-link-btn"
                href={githubHref}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Github size={14} /> GitHub
              </a>
            )}
          </div>
        )}
      </div>
    </>
  );
}

function DesktopProjectCard({ project, index, total, scrollYProgress }) {
  const isSingle = total <= 1;
  const center = isSingle ? 0 : index / (total - 1);
  const step = isSingle ? 1 : 1 / (total - 1);

  const scale = useTransform(
    scrollYProgress,
    [center - step, center, center + step],
    isSingle ? [1, 1, 1] : [0.9, 1.03, 0.9]
  );
  const opacity = useTransform(
    scrollYProgress,
    [center - step, center, center + step],
    isSingle ? [1, 1, 1] : [0.46, 1, 0.46]
  );
  const imageX = useTransform(
    scrollYProgress,
    [center - step, center, center + step],
    isSingle ? ['0%', '0%', '0%'] : ['6%', '0%', '-6%']
  );

  return (
    <motion.article
      className="project-card project-card-horizontal"
      style={{ scale, opacity }}
    >
      <ProjectCardContent
        project={project}
        index={index}
        imageStyle={{ x: imageX, scale: 1.12 }}
      />
    </motion.article>
  );
}

function DesktopScrollGallery({ projects, content }) {
  const runwayRef = useRef(null);
  const viewportRef = useRef(null);
  const trackRef = useRef(null);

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
    window.addEventListener('resize', measure);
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
    const next = Math.min(
      projects.length - 1,
      Math.max(0, Math.round(latest * (projects.length - 1)))
    );
    setActiveIndex((prev) => (prev === next ? prev : next));
  });

  const x = useTransform(scrollYProgress, (p) => -p * maxTranslate);
  const effectiveTravel =
    maxTranslate > 0 ? maxTranslate : Math.max(0, (projects.length - 1) * 520);
  const runwayStyle =
    projects.length > 1
      ? { height: `calc(100vh + ${Math.round(effectiveTravel * 0.95)}px)` }
      : undefined;

  return (
    <section
      className="projects-section projects-desktop-section"
      id="projects"
      ref={runwayRef}
      style={runwayStyle}
    >
      <div className="projects-sticky">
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

        <div className="projects-viewport" ref={viewportRef}>
          <motion.div
            className={`projects-track ${projects.length === 1 ? 'is-single' : ''}`}
            ref={trackRef}
            style={{ x }}
          >
            {projects.map((p, i) => (
              <DesktopProjectCard
                key={p.id}
                project={p}
                index={i}
                total={projects.length}
                scrollYProgress={scrollYProgress}
              />
            ))}
          </motion.div>
        </div>
      </div>
    </section>
  );
}

function MobileSwipeGallery({ projects, content }) {
  const scrollerRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el || projects.length <= 1) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 0) return;
    const ratio = el.scrollLeft / maxScroll;
    const idx = Math.min(
      projects.length - 1,
      Math.max(0, Math.round(ratio * (projects.length - 1)))
    );
    setActiveIndex(idx);
  };

  const scrollToCard = (idx) => {
    const el = scrollerRef.current;
    if (!el) return;
    const card = el.children[idx];
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  };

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

          <div
            className={`projects-mobile-carousel ${projects.length === 1 ? 'is-single' : ''}`}
            ref={scrollerRef}
            onScroll={handleScroll}
          >
            {projects.map((p, i) => (
              <article
                className={`project-card project-card-snap ${i === activeIndex ? 'is-active' : ''}`}
                key={p.id}
              >
                <ProjectCardContent project={p} index={i} />
              </article>
            ))}
          </div>

          <div className="projects-mobile-footer">
            <span className="projects-counter">
              {String(activeIndex + 1).padStart(2, '0')} /{' '}
              {String(projects.length).padStart(2, '0')}
            </span>
            {projects.length > 1 && (
              <div className="projects-dots" role="tablist" aria-label="Projects pagination">
                {projects.map((p, i) => (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={i === activeIndex}
                    aria-label={`View project ${i + 1}`}
                    className={i === activeIndex ? 'active' : ''}
                    onClick={() => scrollToCard(i)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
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
                  <ProjectCardContent project={p} index={i} />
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
  const mode = useGalleryMode();

  if (projects.length === 0 || mode === 'reduced') {
    return <StaticProjectsGrid projects={projects} content={content} />;
  }

  if (mode === 'mobile') {
    return <MobileSwipeGallery projects={projects} content={content} />;
  }

  return <DesktopScrollGallery projects={projects} content={content} />;
}
