import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion, useScroll } from 'framer-motion';
import {
  ArrowDown,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  FileText,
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
import BrandMark from './BrandMark';
import PortraitFallback from './PortraitFallback';
import ProjectsGallery from './ProjectsGallery';
import SkillsCarousel from './SkillsCarousel';
import TypeWriter from './TypeWriter';
import { normalizeExternalUrl, useSiteContent } from '../hooks/useSiteContent';

const CONTACT_THROTTLE_KEY = 'rajkumar-contact-last-sent';
const CONTACT_THROTTLE_MS = 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readLastContactTime() {
  try {
    const raw = localStorage.getItem(CONTACT_THROTTLE_KEY);
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

function writeLastContactTime(ts) {
  try {
    localStorage.setItem(CONTACT_THROTTLE_KEY, String(ts));
  } catch {
    // Ignore storage errors in private mode
  }
}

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

function realText(value) {
  const s = String(value ?? '').trim();
  if (!s) return '';
  return /^\[[\s\S]*\]$/.test(s) ? '' : s;
}

function SectionHeading({ heading, accent, subtext }) {
  const cleanHeading = realText(heading);
  const cleanAccent = realText(accent);
  const cleanSubtext = realText(subtext);
  return (
    <div className="section-heading">
      <h2>
        {cleanHeading}
        {cleanAccent && <span className="heading-accent"> {cleanAccent}</span>}
      </h2>
      {cleanSubtext && <p>{cleanSubtext}</p>}
    </div>
  );
}

export default function Portfolio({ loaderDone = true, siteData: externalSiteData }) {
  const internalSiteData = useSiteContent({ enabled: !externalSiteData });
  const {
    profile,
    theme,
    content,
    branding,
    resume,
    contactEmail,
    projects,
    skills,
    experience,
    services,
    ready,
  } = externalSiteData || internalSiteData;

  const [mobileOpen, setMobileOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '', honeypot: '' });
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');
  const [copiedToast, setCopiedToast] = useState(false);
  const [heroInView, setHeroInView] = useState(true);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const heroRef = useRef(null);
  const useStaticFallback = useShouldUseStaticFallback();
  const prefersReducedMotion = useReducedMotion();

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

  const heroAvailability = realText(content.availabilityText);
  const heroOutline = realText(content.outlineWord);
  const heroEyebrow = realText(content.heroEyebrowPrefix);
  const profileRole = realText(profile.role);
  const heroRoles = useMemo(() => {
    const seen = new Set();
    const list = [];
    const addRole = (val) => {
      const clean = realText(val);
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      list.push(clean);
    };
    addRole(profileRole);
    if (Array.isArray(profile.roles)) {
      profile.roles.forEach(addRole);
    }
    return list;
  }, [profileRole, profile.roles]);
  const profileIntro = realText(profile.intro);
  const profileAbout = realText(profile.about);
  const aboutHeading = realText(content.aboutHeading);
  const aboutHeadingAccent = realText(content.aboutHeadingAccent);
  const aboutSubtext = realText(content.aboutSubtext);
  const floatTagTop = realText(content.floatTagTop);
  const floatTagBottom = realText(content.floatTagBottom);
  const contactHeading = realText(content.contactHeading);
  const contactHeadingAccent = realText(content.contactHeadingAccent);
  const contactBlurb = realText(content.contactBlurb);
  const footerText = realText(content.footerText);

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

  const showAbout = Boolean(profileAbout || aboutHeading || aboutHeadingAccent || aboutSubtext);
  const showSkills = skills.length > 0;
  const showExperience = experience.length > 0;
  const showServices = services.length > 0;
  const showProjects = projects.length > 0 || Boolean(content.showProjectsWhenEmpty);
  const showContact = Boolean(
    contactEmail || contactHeading || contactHeadingAccent || contactBlurb || socialLinks.length > 0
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

  const handleEmailClick = () => {
    if (!contactEmail) return;
    // Note: Building mailto only on click blocks casual HTML scrapers, though a motivated
    // client still receives the email field from Firestore.
    window.location.href = `mailto:${contactEmail}`;
  };

  const handleCopyEmail = async () => {
    if (!contactEmail) return;
    // Note: Copying without rendering text only deters casual HTML scrapers, not network inspection.
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(contactEmail);
      } else {
        const tmp = document.createElement('textarea');
        tmp.value = contactEmail;
        tmp.setAttribute('readonly', '');
        tmp.style.position = 'fixed';
        tmp.style.opacity = '0';
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand('copy');
        document.body.removeChild(tmp);
      }
      setCopiedToast(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedToast(false), 2400);
    } catch {
      setStatus('Could not copy email to clipboard.');
    }
  };

  const sendMessage = async (e) => {
    e.preventDefault();
    if (sending) return;

    // Silently ignore bot submissions that fill the hidden honeypot field
    if (form.honeypot.trim()) {
      setStatus(content.contactFormSuccessText);
      setForm({ name: '', email: '', subject: '', message: '', honeypot: '' });
      return;
    }

    const cleanName = form.name.trim();
    const cleanEmail = form.email.trim();
    const cleanSubject = form.subject.trim();
    const cleanMessage = form.message.trim();

    if (!cleanName || cleanName.length > 100) {
      setStatus('Please enter your name (1–100 characters).');
      return;
    }
    if (!cleanEmail || cleanEmail.length < 3 || cleanEmail.length > 200 || !EMAIL_RE.test(cleanEmail)) {
      setStatus('Please enter a valid email address.');
      return;
    }
    if (cleanSubject.length > 200) {
      setStatus('Subject must be 200 characters or fewer.');
      return;
    }
    if (!cleanMessage || cleanMessage.length > 5000) {
      setStatus('Please enter a message (1–5000 characters).');
      return;
    }

    const lastSent = readLastContactTime();
    const elapsed = Date.now() - lastSent;
    if (lastSent > 0 && elapsed < CONTACT_THROTTLE_MS) {
      const waitSec = Math.ceil((CONTACT_THROTTLE_MS - elapsed) / 1000);
      setStatus(`Please wait ${waitSec}s before sending another message.`);
      return;
    }

    if (!firebaseReady || !db) {
      setStatus(content.contactFormErrorText);
      return;
    }

    setSending(true);
    setStatus(content.contactFormSendingText);

    try {
      await addDoc(collection(db, 'contactSubmissions'), {
        name: cleanName,
        email: cleanEmail,
        subject: cleanSubject,
        message: cleanMessage,
        status: 'new',
        createdAt: serverTimestamp(),
      });

      writeLastContactTime(Date.now());
      setStatus(content.contactFormSuccessText);
      setForm({ name: '', email: '', subject: '', message: '', honeypot: '' });
    } catch (err) {
      console.error('[Contact] Failed to submit message:', err);
      setStatus(content.contactFormErrorText);
    } finally {
      setSending(false);
    }
  };

  const hasResume = Boolean(resume?.resumeUrl);

  const handleDownloadResume = async () => {
    if (!resume?.resumeUrl) return;
    try {
      const res = await fetch(resume.resumeUrl);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = resume.resumeName || 'resume.pdf';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch {
      window.open(resume.resumeUrl, '_blank', 'noopener,noreferrer');
    }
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
          <BrandMark logoUrl={branding.logoUrl} brandMark={content.brandMark} alt={profile.name} />
        </a>
        <nav className={mobileOpen ? 'nav-open' : ''}>
          {navItems.map((item) => (
            <a key={item.id} href={`#${item.id}`} onClick={() => setMobileOpen(false)}>
              {item.label}
            </a>
          ))}
          {hasResume && (
            <a
              href={resume.resumeUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileOpen(false)}
            >
              Resume
            </a>
          )}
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
        {content.availabilityEnabled && heroAvailability && (
          <div className="hero-kicker">
            <span className="status-square" /> {heroAvailability}
          </div>
        )}

        <div className="hero-name-wrap">
          <motion.h1
            initial={prefersReducedMotion ? false : { opacity: 0, y: 24 }}
            animate={loaderDone || prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 24 }}
            transition={{ duration: 0.7, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          >
            {profile.name.toUpperCase()}
          </motion.h1>
          {heroOutline && <span className="name-outline">{heroOutline}</span>}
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

        {(floatTagTop || floatTagBottom) && (
          <div className="hero-tags-layer" aria-hidden="true">
            {floatTagTop && (
              <div className="float-tag tag-top">
                <Code2 size={13} /> {floatTagTop}
              </div>
            )}
            {floatTagBottom && (
              <div className="float-tag tag-bottom">
                <Sparkles size={13} /> {floatTagBottom}
              </div>
            )}
          </div>
        )}

        <motion.div
          className="hero-copy"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
          animate={loaderDone || prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
          transition={{ delay: 0.18, duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        >
          {heroEyebrow && <p className="eyebrow">{heroEyebrow}</p>}
          {heroRoles.length > 0 && (
            <TypeWriter
              as="h2"
              texts={heroRoles}
              speed={55}
              deleteSpeed={32}
              delay={220}
              pauseAfter={2200}
              cursor
              loop={heroRoles.length > 1}
              active={loaderDone}
              hideCursorOnComplete={false}
            />
          )}
          {profileIntro && <p>{profileIntro}</p>}
          <div className="hero-actions">
            {showProjects && content.heroPrimaryCta && (
              <a className="button button-light" href="#projects">
                {content.heroPrimaryCta} <ArrowUpRight size={15} />
              </a>
            )}
            {hasResume && (
              <div className="hero-resume-group">
                <a
                  className="button button-ghost"
                  href={resume.resumeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <FileText size={15} /> Resume
                </a>
                <button
                  type="button"
                  className="button button-ghost"
                  onClick={handleDownloadResume}
                  aria-label="Download resume PDF"
                  title="Download PDF"
                >
                  <Download size={15} />
                </button>
              </div>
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
              {realText(content.aboutLabel) && (
                <span className="section-label">{realText(content.aboutLabel)}</span>
              )}
            </div>
            <div className="section-body about-layout">
              {(aboutHeading || aboutHeadingAccent) && (
                <h2>
                  {aboutHeading}
                  {aboutHeadingAccent && (
                    <span className="heading-accent"> {aboutHeadingAccent}</span>
                  )}
                </h2>
              )}
              <div className="about-copy">
                {profileAbout && <p>{profileAbout}</p>}
                {aboutSubtext && <p className="muted">{aboutSubtext}</p>}
                {showContact && realText(content.aboutLinkText) && (
                  <a className="under-link" href="#contact">
                    {realText(content.aboutLinkText)} <ArrowUpRight size={15} />
                  </a>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {showSkills && (
        <SkillsCarousel skills={skills} content={content} loaderDone={loaderDone} />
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
                {(contactHeading || contactHeadingAccent) && (
                  <h2>
                    {contactHeading}
                    {contactHeadingAccent && (
                      <span className="heading-accent"> {contactHeadingAccent}</span>
                    )}
                  </h2>
                )}
                {contactBlurb && <p>{contactBlurb}</p>}
                {contactEmail && (
                  <div className="contact-email-actions">
                    <button
                      type="button"
                      className="button button-ghost"
                      onClick={handleEmailClick}
                    >
                      <Mail size={15} /> Email me
                    </button>
                    <button
                      type="button"
                      className="button button-ghost"
                      onClick={handleCopyEmail}
                    >
                      {copiedToast ? <Check size={15} /> : <Copy size={15} />}
                      {copiedToast ? 'Copied' : 'Copy email'}
                    </button>
                  </div>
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
                <div className="honeypot-field" aria-hidden="true">
                  <label>
                    Company
                    <input
                      type="text"
                      name="company"
                      tabIndex={-1}
                      autoComplete="off"
                      value={form.honeypot}
                      onChange={(e) => setForm({ ...form, honeypot: e.target.value })}
                    />
                  </label>
                </div>
                <label>
                  {content.contactFormNameLabel}
                  <input
                    required
                    maxLength={100}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={content.contactFormNamePlaceholder}
                    disabled={sending}
                  />
                </label>
                <label>
                  {content.contactFormEmailLabel}
                  <input
                    required
                    type="email"
                    maxLength={200}
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder={content.contactFormEmailPlaceholder}
                    disabled={sending}
                  />
                </label>
                <label>
                  {content.contactFormSubjectLabel}
                  <input
                    maxLength={200}
                    value={form.subject}
                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                    placeholder={content.contactFormSubjectPlaceholder}
                    disabled={sending}
                  />
                </label>
                <label>
                  {content.contactFormMessageLabel}
                  <textarea
                    required
                    rows="4"
                    maxLength={5000}
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    placeholder={content.contactFormMessagePlaceholder}
                    disabled={sending}
                  />
                </label>
                <button className="button button-light" type="submit" disabled={sending}>
                  {sending ? content.contactFormSendingText : content.contactFormSubmitText}{' '}
                  <ArrowUpRight size={15} />
                </button>
                {status && (
                  <p className="form-status" role="status" aria-live="polite">
                    {status}
                  </p>
                )}
              </form>
            </div>
          </div>
        </section>
      )}

      {copiedToast && (
        <div className="public-toast" role="status" aria-live="polite">
          <Check size={15} /> Copied
        </div>
      )}

      <footer className="site-footer">
        <a className="wordmark" href="#home">
          <BrandMark logoUrl={branding.logoUrl} brandMark={content.brandMark} alt={profile.name} />
        </a>
        {footerText && <span>{footerText}</span>}
        {realText(content.backToTopText) && <a href="#home">{realText(content.backToTopText)}</a>}
        <span>© {new Date().getFullYear()}</span>
      </footer>
    </main>
  );
}
