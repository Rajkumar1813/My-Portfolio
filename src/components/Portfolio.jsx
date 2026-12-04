import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useScroll } from 'framer-motion';
import {
  ArrowDown,
  ArrowUpRight,
  Github,
  Globe,
  Instagram,
  Linkedin,
  Mail,
  Menu,
  X,
  Code2,
  Sparkles,
  Twitter,
  Youtube,
} from 'lucide-react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db, firebaseReady } from '../lib/firebase';
import PortraitFallback from './PortraitFallback';
import ProjectsGallery from './ProjectsGallery';
import { normalizeExternalUrl, useSiteContent } from '../hooks/useSiteContent';

const HeroScene3D = lazy(() => import('./HeroScene3D'));

function canUseWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

function useShouldUseStaticFallback() {
  const [useFallback, setUseFallback] = useState(true);

  useEffect(() => {
    const reducedMotionMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mobileMQ = window.matchMedia('(max-width: 640px)');

    const evaluate = () => {
      const reducedMotion = reducedMotionMQ.matches;
      const isMobileViewport = mobileMQ.matches;
      const cores = navigator.hardwareConcurrency || 4;
      const memory = navigator.deviceMemory || 4;
      const saveData = Boolean(navigator.connection?.saveData);
      const isLowEnd = cores <= 2 || memory <= 2 || saveData;
      const hasWebGL = canUseWebGL();

      setUseFallback(reducedMotion || isMobileViewport || isLowEnd || !hasWebGL);
    };

    evaluate();
    reducedMotionMQ.addEventListener('change', evaluate);
    mobileMQ.addEventListener('change', evaluate);
    return () => {
      reducedMotionMQ.removeEventListener('change', evaluate);
      mobileMQ.removeEventListener('change', evaluate);
    };
  }, []);

  return useFallback;
}

function SectionHeading({ heading, accent, subtext }) {
  return (
    <div className="section-heading">
      <h2>
        {heading}
        {accent && <span className="heading-accent"> {accent}</span>}
      </h2>
      {subtext && <p>{subtext}</p>}
    </div>
  );
}

export default function Portfolio({ loaderDone = true, siteData: externalSiteData }) {
  const internalSiteData = useSiteContent({ enabled: !externalSiteData });
  const { profile, theme, content, projects, skills, experience, services, ready } =
    externalSiteData || internalSiteData;

  const [mobileOpen, setMobileOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');
  const [heroInView, setHeroInView] = useState(true);

  const heroRef = useRef(null);
  const useStaticFallback = useShouldUseStaticFallback();

  const { scrollYProgress: heroScrollProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });

  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => setHeroInView(entry.isIntersecting),
      { threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const showAbout = Boolean(
    profile.about || content.aboutHeading || content.aboutHeadingAccent || content.aboutSubtext
  );
  const showSkills = skills.length > 0;
  const showExperience = experience.length > 0;
  const showServices = services.length > 0;
  const showProjects = projects.length > 0 || Boolean(content.showProjectsWhenEmpty);
  const showContact = Boolean(
    content.contactEmail || content.contactHeading || content.contactHeadingAccent || content.contactBlurb
  );

  const navItems = useMemo(() => {
    const items = [];
    if (showAbout && content.navAbout) items.push({ id: 'about', label: content.navAbout });
    if (showSkills && content.navSkills) items.push({ id: 'skills', label: content.navSkills });
    if (showExperience && content.navExperience) {
      items.push({ id: 'experience', label: content.navExperience });
    }
    if (showServices && content.navServices) items.push({ id: 'services', label: content.navServices });
    if (showProjects && content.navProjects) items.push({ id: 'projects', label: content.navProjects });
    if (showContact && content.navContact) items.push({ id: 'contact', label: content.navContact });
    return items;
  }, [
    showAbout,
    showSkills,
    showExperience,
    showServices,
    showProjects,
    showContact,
    content.navAbout,
    content.navSkills,
    content.navExperience,
    content.navServices,
    content.navProjects,
    content.navContact,
  ]);

  const socialLinks = useMemo(() => {
    const iconMap = {
      github: Github,
      linkedin: Linkedin,
      instagram: Instagram,
      x: Twitter,
      twitter: Twitter,
      youtube: Youtube,
      website: Globe,
    };
    return (content.socialLinks || [])
      .map((item) => {
        const href = normalizeExternalUrl(item.url);
        if (!href) return null;
        const Icon = iconMap[(item.platform || 'website').toLowerCase()] || Globe;
        return { id: item.id || href, href, label: item.label || item.platform || 'Link', Icon };
      })
      .filter(Boolean);
  }, [content.socialLinks]);

  const sendMessage = async (e) => {
    e.preventDefault();
    if (sending) return;

    const cleanName = form.name.trim();
    const cleanEmail = form.email.trim();
    const cleanSubject = form.subject.trim().slice(0, 200);
    const cleanMessage = form.message.trim();

    if (!cleanName || !cleanEmail || !cleanMessage) {
      setStatus(content.contactFormErrorText);
      return;
    }

    setSending(true);
    setStatus(content.contactFormSendingText);

    const base = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
    let apiHandled = false;

    if (base) {
      try {
        const res = await fetch(`${base}/api/contact`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: cleanName,
            email: cleanEmail,
            subject: cleanSubject,
            message: cleanMessage,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          apiHandled = true;
        } else if (res.status !== 503 && res.status !== 404) {
          setStatus(data.error || content.contactFormErrorText);
          setSending(false);
          return;
        }
      } catch {
        // Network / offline API falls through to Firestore direct submission below
      }
    }

    if (!apiHandled) {
      if (!firebaseReady || !db) {
        setStatus(
          content.contactEmail
            ? `${content.contactFormErrorText} (${content.contactEmail})`
            : content.contactFormErrorText
        );
        setSending(false);
        return;
      }

      try {
        await addDoc(collection(db, 'contactSubmissions'), {
          name: cleanName.slice(0, 100),
          email: cleanEmail.slice(0, 200),
          subject: cleanSubject,
          message: cleanMessage.slice(0, 5000),
          createdAt: serverTimestamp(),
          status: 'new',
          read: false,
        });
      } catch {
        setStatus(
          content.contactEmail
            ? `${content.contactFormErrorText} (${content.contactEmail})`
            : content.contactFormErrorText
        );
        setSending(false);
        return;
      }
    }

    setStatus(content.contactFormSuccessText);
    setForm({ name: '', email: '', subject: '', message: '' });
    setSending(false);
  };

  const fallbackNode = <PortraitFallback photo={profile.photoUrl} name={profile.name} />;

  if (!ready) {
    return (
      <main className="site-shell portfolio-skeleton" aria-busy="true" aria-label="Loading portfolio">
        <div className="hero-rails" aria-hidden="true" />
      </main>
    );
  }

  return (
    <main className="site-shell" id="main-content">
      <a className="skip-link" href="#about">
        Skip to content
      </a>
      <header className="site-header">
        <a className="wordmark" href="#home">
          {content.brandMark}<span>.</span>
        </a>
        <nav className={mobileOpen ? 'nav-open' : ''}>
          {navItems.map((item) => (
            <a key={item.id} href={`#${item.id}`} onClick={() => setMobileOpen(false)}>
              {item.label}
            </a>
          ))}
          {showContact && content.navCtaText && (
            <a className="nav-cta" href="#contact" onClick={() => setMobileOpen(false)}>
              {content.navCtaText} <ArrowUpRight size={14} />
            </a>
          )}
        </nav>
        <button
          className="menu-toggle"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X /> : <Menu />}
        </button>
      </header>

      <section className="hero" id="home" ref={heroRef}>
        <div className="hero-rails" aria-hidden="true" />
        {content.availabilityEnabled && content.availabilityText && (
          <div className="hero-kicker">
            <span className="status-square" /> {content.availabilityText}
          </div>
        )}

        <div className="hero-name-wrap">
          <motion.h1
            initial={{ opacity: 0, y: 24 }}
            animate={loaderDone ? { opacity: 1, y: 0 } : { opacity: 0, y: 24 }}
            transition={{ duration: 0.7, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          >
            {profile.name.toUpperCase()}
          </motion.h1>
          {content.outlineWord && <span className="name-outline">{content.outlineWord}</span>}
        </div>

        {useStaticFallback ? (
          fallbackNode
        ) : (
          <Suspense fallback={fallbackNode}>
            <HeroScene3D
              photoUrl={profile.photoUrl}
              accentColor={theme.accent}
              scrollProgress={heroScrollProgress}
              loaderDone={loaderDone}
              isInView={heroInView}
              fallback={fallbackNode}
            />
          </Suspense>
        )}

        {(content.floatTagTop || content.floatTagBottom) && (
          <div className="hero-tags-layer" aria-hidden="true">
            {content.floatTagTop && (
              <div className="float-tag tag-top">
                <Code2 size={13} /> {content.floatTagTop}
              </div>
            )}
            {content.floatTagBottom && (
              <div className="float-tag tag-bottom">
                <Sparkles size={13} /> {content.floatTagBottom}
              </div>
            )}
          </div>
        )}

        <motion.div
          className="hero-copy"
          initial={{ opacity: 0, y: 18 }}
          animate={loaderDone ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
          transition={{ delay: 0.18, duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        >
          {content.heroEyebrowPrefix && <p className="eyebrow">{content.heroEyebrowPrefix}</p>}
          <h2>{profile.role}</h2>
          <p>{profile.intro}</p>
          <div className="hero-actions">
            {showProjects && content.heroPrimaryCta && (
              <a className="button button-light" href="#projects">
                {content.heroPrimaryCta} <ArrowUpRight size={15} />
              </a>
            )}
            {showContact && content.heroSecondaryCta && (
              <a className="text-link" href="#contact">
                {content.heroSecondaryCta} <ArrowUpRight size={14} />
              </a>
            )}
          </div>
        </motion.div>

        {content.scrollCueText && (
          <a className="scroll-cue" href={navItems[0] ? `#${navItems[0].id}` : '#contact'}>
            <span>{content.scrollCueText}</span>
            <ArrowDown size={14} />
          </a>
        )}
      </section>

      {showAbout && (
        <section className="section about-section" id="about">
          <div className="section-grid">
            <div className="section-rail">
              {content.aboutLabel && <span className="section-label">{content.aboutLabel}</span>}
            </div>
            <div className="section-body about-layout">
              <h2>
                {content.aboutHeading}
                {content.aboutHeadingAccent && (
                  <span className="heading-accent"> {content.aboutHeadingAccent}</span>
                )}
              </h2>
              <div className="about-copy">
                {profile.about && <p>{profile.about}</p>}
                {content.aboutSubtext && <p className="muted">{content.aboutSubtext}</p>}
                {showContact && content.aboutLinkText && (
                  <a className="under-link" href="#contact">
                    {content.aboutLinkText} <ArrowUpRight size={15} />
                  </a>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {showSkills && (
        <section className="section skills-section" id="skills">
          <div className="section-grid">
            <div className="section-rail">
              {content.skillsLabel && <span className="section-label">{content.skillsLabel}</span>}
            </div>
            <div className="section-body">
              <SectionHeading
                heading={content.skillsHeading}
                accent={content.skillsHeadingAccent}
                subtext={content.skillsSubtext}
              />
              <div className="skills-grid">
                {skills.map((s, i) => (
                  <div className="skill-card" key={s.id || s.name}>
                    <span>{String(i + 1).padStart(2, '0')}</span>
                    <strong>
                      {s.icon ? `${s.icon} ` : ''}{s.name}
                      {s.level ? <small className="skill-level-pill">{s.level}</small> : null}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {showExperience && (
        <section className="section experience-section" id="experience">
          <div className="section-grid">
            <div className="section-rail">
              {content.experienceLabel && (
                <span className="section-label">{content.experienceLabel}</span>
              )}
            </div>
            <div className="section-body">
              <SectionHeading
                heading={content.experienceHeading}
                accent={content.experienceHeadingAccent}
                subtext={content.experienceSubtext}
              />
              <div className="experience-list">
                {experience.map((item, i) => (
                  <article className="experience-row" key={item.id || i}>
                    <div className="experience-period">
                      <span>{item.period}</span>
                      {item.location && <small>{item.location}</small>}
                    </div>
                    <div className="experience-body">
                      <h3>
                        {item.role}
                        {item.company && <span> · {item.company}</span>}
                      </h3>
                      {item.summary && <p>{item.summary}</p>}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {showServices && (
        <section className="section services-section" id="services">
          <div className="section-grid">
            <div className="section-rail">
              {content.servicesLabel && (
                <span className="section-label">{content.servicesLabel}</span>
              )}
            </div>
            <div className="section-body">
              <SectionHeading
                heading={content.servicesHeading}
                accent={content.servicesHeadingAccent}
                subtext={content.servicesSubtext}
              />
              <div className="services-grid">
                {services.map((srv, i) => (
                  <article className="service-card" key={srv.id || i}>
                    <div className="service-head">
                      <span>{String(i + 1).padStart(2, '0')}</span>
                      {srv.tag && <small>{srv.tag}</small>}
                    </div>
                    <h3>{srv.title}</h3>
                    {srv.description && <p>{srv.description}</p>}
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {showProjects && <ProjectsGallery projects={projects} content={content} />}

      {showContact && (
        <section className="section contact-section" id="contact">
          <div className="section-grid">
            <div className="section-rail">
              {content.contactLabel && <span className="section-label">{content.contactLabel}</span>}
            </div>
            <div className="section-body contact-layout">
              <div className="contact-info">
                <h2>
                  {content.contactHeading}
                  {content.contactHeadingAccent && (
                    <span className="heading-accent"> {content.contactHeadingAccent}</span>
                  )}
                </h2>
                {content.contactBlurb && <p>{content.contactBlurb}</p>}
                {content.contactEmail && (
                  <a className="email-link" href={`mailto:${content.contactEmail}`}>
                    <Mail size={16} /> {content.contactEmail} <ArrowUpRight size={15} />
                  </a>
                )}
                {socialLinks.length > 0 && (
                  <div className="socials">
                    {socialLinks.map(({ id, href, label, Icon }) => (
                      <a key={id} href={href} target="_blank" rel="noopener noreferrer">
                        <Icon size={15} /> {label}
                      </a>
                    ))}
                  </div>
                )}
              </div>
              <form className="contact-form" onSubmit={sendMessage}>
                <label>
                  {content.contactFormNameLabel}
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={content.contactFormNamePlaceholder}
                  />
                </label>
                <label>
                  {content.contactFormEmailLabel}
                  <input
                    required
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder={content.contactFormEmailPlaceholder}
                  />
                </label>
                <label>
                  {content.contactFormSubjectLabel}
                  <input
                    value={form.subject}
                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                    placeholder={content.contactFormSubjectPlaceholder}
                  />
                </label>
                <label>
                  {content.contactFormMessageLabel}
                  <textarea
                    required
                    rows="4"
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    placeholder={content.contactFormMessagePlaceholder}
                  />
                </label>
                <button className="button button-light" type="submit" disabled={sending}>
                  {sending ? content.contactFormSendingText : content.contactFormSubmitText}{' '}
                  <ArrowUpRight size={15} />
                </button>
                {status && <p className="form-status">{status}</p>}
              </form>
            </div>
          </div>
        </section>
      )}

      <footer className="site-footer">
        <a className="wordmark" href="#home">
          {content.brandMark}<span>.</span>
        </a>
        {content.footerText && <span>{content.footerText}</span>}
        {content.backToTopText && <a href="#home">{content.backToTopText}</a>}
        <span>© {new Date().getFullYear()}</span>
      </footer>
    </main>
  );
}
