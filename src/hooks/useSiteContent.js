import { useCallback, useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db, firebaseReady } from '../lib/firebase';

export const SYNC_CHANNEL = 'rajkumar-portfolio-sync';
const CACHE_KEY = 'rajkumar-site-cache-v1';
const CACHE_TTL_MS = 5 * 60 * 1000;

let memoryCache = null;

export const DEFAULT_PROFILE = {
  name: 'Rajkumar',
  role: '',
  roles: [],
  intro: '',
  about: '',
  photoUrl: '',
};

export const DEFAULT_THEME = {
  primary: '#0A0A0A',
  secondary: '#FFFFFF',
  accent: '#F3E9A8',
};

export const DEFAULT_BRANDING = {
  logoUrl: '',
  faviconUrl: '',
};

export const DEFAULT_RESUME = {
  resumeUrl: '',
  resumeName: '',
  updatedAt: null,
};

export const DEFAULT_CONTENT = {
  // Brand & Navigation
  brandMark: 'R',
  navAbout: 'About',
  navSkills: 'Stack',
  navExperience: 'Experience',
  navServices: 'Services',
  navProjects: 'Work',
  navContact: 'Contact',
  navCtaText: 'Contact',

  // Hero
  availabilityEnabled: false,
  availabilityText: '',
  outlineWord: '',
  heroEyebrowPrefix: '',
  heroPrimaryCta: 'See work',
  heroSecondaryCta: 'Write to me',
  scrollCueText: 'Scroll',
  floatTagTop: '',
  floatTagBottom: '',

  // About
  aboutLabel: 'About',
  aboutHeading: '',
  aboutHeadingAccent: '',
  aboutSubtext: '',
  aboutLinkText: 'Get in touch',

  // Skills
  skillsLabel: 'Stack',
  skillsHeading: 'Tools I use daily',
  skillsHeadingAccent: '',
  skillsSubtext: '',

  // Experience (renders only when entries exist)
  experienceLabel: 'Experience',
  experienceHeading: 'Work history',
  experienceHeadingAccent: '',
  experienceSubtext: '',

  // Services (renders only when entries exist)
  servicesLabel: 'Services',
  servicesHeading: 'What I do',
  servicesHeadingAccent: '',
  servicesSubtext: '',

  // Projects
  projectsLabel: 'Work',
  projectsHeading: 'Selected projects',
  projectsHeadingAccent: '',
  projectsSubtext: '',
  showProjectsWhenEmpty: false,
  projectsEmptyTitle: 'Projects',
  projectsEmptyText: '',

  // Contact & Socials (email lives in siteSettings/contact; empty URLs stay hidden until set in Admin)
  contactLabel: 'Contact',
  contactHeading: 'Contact',
  contactHeadingAccent: '',
  contactBlurb: '',
  socialLinks: [],
  contactFormNameLabel: 'Name',
  contactFormNamePlaceholder: 'Your name',
  contactFormEmailLabel: 'Email',
  contactFormEmailPlaceholder: 'you@example.com',
  contactFormSubjectLabel: 'Subject',
  contactFormSubjectPlaceholder: 'Project or role',
  contactFormMessageLabel: 'Message',
  contactFormMessagePlaceholder: 'Write your message...',
  contactFormSubmitText: 'Send',
  contactFormSendingText: 'Sending...',
  contactFormSuccessText: 'Sent. I will reply soon.',
  contactFormErrorText: 'Could not send right now. Try again shortly.',

  // Footer, Loader & SEO
  footerText: '',
  backToTopText: 'Top',
  loaderCaption: '',
  seoTitle: 'Rajkumar',
  seoDescription: 'Rajkumar portfolio',
};

function readPublicCache() {
  if (memoryCache && Date.now() - memoryCache.cachedAt < CACHE_TTL_MS) {
    return memoryCache;
  }
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || Date.now() - (parsed.cachedAt || 0) >= CACHE_TTL_MS) {
      sessionStorage.removeItem(CACHE_KEY);
      return null;
    }
    memoryCache = parsed;
    return parsed;
  } catch {
    return null;
  }
}

function writePublicCache(data) {
  const payload = { ...data, cachedAt: Date.now() };
  memoryCache = payload;
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

export function clearSiteCache() {
  memoryCache = null;
  try {
    sessionStorage.removeItem(CACHE_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

export function applyThemeVariables(theme = DEFAULT_THEME) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const primary = theme?.primary || DEFAULT_THEME.primary;
  const secondary = theme?.secondary || DEFAULT_THEME.secondary;
  const accent = theme?.accent || DEFAULT_THEME.accent;

  root.style.setProperty('--ink', primary);
  root.style.setProperty('--paper', secondary);
  root.style.setProperty('--accent', accent);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', primary);
}

export function applySeoMetadata(content = DEFAULT_CONTENT) {
  if (typeof document === 'undefined') return;
  if (content?.seoTitle) {
    document.title = content.seoTitle;
  }
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc && content?.seoDescription) {
    metaDesc.setAttribute('content', content.seoDescription);
  }
}

export function applyBrandingMetadata(branding = DEFAULT_BRANDING) {
  if (typeof document === 'undefined') return;
  const iconHref = (branding?.faviconUrl || branding?.logoUrl || '').trim();

  // Preload logo image early to avoid visual flash
  if (branding?.logoUrl?.trim()) {
    const img = new Image();
    img.src = branding.logoUrl.trim();
  }

  let link = document.querySelector('link[rel="icon"]');
  if (iconHref) {
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', 'icon');
      document.head.appendChild(link);
    }
    link.setAttribute('href', iconHref);
  } else if (link) {
    link.remove();
  }
}

export function broadcastContentUpdate() {
  clearSiteCache();
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(SYNC_CHANNEL);
      ch.postMessage({ type: 'updated', at: Date.now() });
      ch.close();
    }
    localStorage.setItem(SYNC_CHANNEL, String(Date.now()));
  } catch {
    // Ignore storage/channel restrictions
  }
}

export function normalizeExternalUrl(raw) {
  const value = String(raw || '').trim();
  if (!value || value === '#') return '';
  if (/^(javascript|data|vbscript):/i.test(value)) return '';
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith('/')) return '';
  return `https://${value}`;
}

function resolveSocialLinks(rawContent) {
  if (Array.isArray(rawContent?.socialLinks)) {
    return rawContent.socialLinks
      .filter((item) => item && item.url && String(item.url).trim())
      .map((item, idx) => ({
        id: item.id || `social-${idx}`,
        label: String(item.label || item.platform || 'Link').trim(),
        platform: String(item.platform || 'website').toLowerCase(),
        url: String(item.url).trim(),
      }));
  }
  const migrated = [];
  if (rawContent?.githubUrl?.trim()) {
    migrated.push({ id: 'legacy-github', label: rawContent.contactGithubLabel || 'GitHub', platform: 'github', url: rawContent.githubUrl.trim() });
  }
  if (rawContent?.linkedinUrl?.trim()) {
    migrated.push({ id: 'legacy-linkedin', label: rawContent.contactLinkedinLabel || 'LinkedIn', platform: 'linkedin', url: rawContent.linkedinUrl.trim() });
  }
  if (rawContent?.instagramUrl?.trim()) {
    migrated.push({ id: 'legacy-instagram', label: rawContent.contactInstagramLabel || 'Instagram', platform: 'instagram', url: rawContent.instagramUrl.trim() });
  }
  if (rawContent?.xUrl?.trim()) {
    migrated.push({ id: 'legacy-x', label: rawContent.contactXLabel || 'X', platform: 'x', url: rawContent.xUrl.trim() });
  }
  return migrated;
}

function sortByOrder(docs) {
  return docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}

async function fetchProjectsSafely(includeHidden) {
  try {
    const snap = await getDocs(collection(db, 'projects'));
    const items = sortByOrder(snap.docs);
    return includeHidden ? items : items.filter((p) => p.visible !== false);
  } catch (err) {
    if (err?.code === 'permission-denied' && !includeHidden) {
      console.error(
        '[useSiteContent] Permission denied reading all projects; falling back to visible == true query. Deploy updated firestore.rules.',
        err
      );
      const filteredSnap = await getDocs(
        query(collection(db, 'projects'), where('visible', '==', true))
      );
      return sortByOrder(filteredSnap.docs);
    }
    throw err;
  }
}

export function useSiteContent({
  includeHidden = false,
  enabled = true,
  applySeo = true,
} = {}) {
  const initialCache = !includeHidden && firebaseReady ? readPublicCache() : null;

  const [profile, setProfile] = useState(() => initialCache?.profile || DEFAULT_PROFILE);
  const [theme, setTheme] = useState(() => initialCache?.theme || DEFAULT_THEME);
  const [content, setContent] = useState(() => initialCache?.content || DEFAULT_CONTENT);
  const [branding, setBranding] = useState(() => initialCache?.branding || DEFAULT_BRANDING);
  const [resume, setResume] = useState(() => initialCache?.resume || DEFAULT_RESUME);
  const [contactEmail, setContactEmail] = useState(() => initialCache?.contactEmail || '');
  const [projects, setProjects] = useState(() => initialCache?.projects || []);
  const [skills, setSkills] = useState(() => initialCache?.skills || []);
  const [experience, setExperience] = useState(() => initialCache?.experience || []);
  const [services, setServices] = useState(() => initialCache?.services || []);
  const [existsFlags, setExistsFlags] = useState({
    profile: true,
    theme: true,
    content: true,
    branding: true,
    resume: true,
    contact: true,
  });
  const [ready, setReady] = useState(() => Boolean(!firebaseReady || initialCache));
  const [loading, setLoading] = useState(() => Boolean(firebaseReady && enabled && !initialCache));
  const [error, setError] = useState(null);

  const reload = useCallback(
    async ({ silent = false } = {}) => {
      if (!firebaseReady || !enabled) {
        setReady(true);
        setLoading(false);
        return null;
      }

      if (!silent) setLoading(true);
      setError(null);

      try {
        const [
          profileSnap,
          themeSnap,
          contentSnap,
          brandingSnap,
          resumeSnap,
          contactSnap,
          loadedProjects,
          skillsSnap,
          experienceSnap,
          servicesSnap,
        ] = await Promise.all([
          getDoc(doc(db, 'profile', 'main')),
          getDoc(doc(db, 'siteSettings', 'theme')),
          getDoc(doc(db, 'siteSettings', 'content')),
          getDoc(doc(db, 'siteSettings', 'branding')),
          getDoc(doc(db, 'siteSettings', 'resume')),
          getDoc(doc(db, 'siteSettings', 'contact')),
          fetchProjectsSafely(includeHidden),
          getDocs(collection(db, 'skills')),
          getDocs(collection(db, 'experience')),
          getDocs(collection(db, 'services')),
        ]);

        const rawProfile = profileSnap.exists() ? profileSnap.data() : {};
        const nextProfile = {
          ...DEFAULT_PROFILE,
          ...rawProfile,
          roles: Array.isArray(rawProfile.roles)
            ? rawProfile.roles.map((r) => String(r || '').trim()).filter(Boolean)
            : [],
        };
        const nextTheme = themeSnap.exists()
          ? { ...DEFAULT_THEME, ...themeSnap.data() }
          : DEFAULT_THEME;
        const rawContent = contentSnap.exists() ? contentSnap.data() : {};
        const nextContent = {
          ...DEFAULT_CONTENT,
          ...rawContent,
          socialLinks: resolveSocialLinks(rawContent),
        };
        const nextBranding = brandingSnap.exists()
          ? { ...DEFAULT_BRANDING, ...brandingSnap.data() }
          : DEFAULT_BRANDING;
        const nextResume = resumeSnap.exists()
          ? { ...DEFAULT_RESUME, ...resumeSnap.data() }
          : DEFAULT_RESUME;
        const nextContactEmail = contactSnap.exists()
          ? String(contactSnap.data()?.email || '').trim()
          : '';

        const nextSkills = sortByOrder(skillsSnap.docs).filter((s) => s.name);
        const nextExperience = sortByOrder(experienceSnap.docs);
        const nextServices = sortByOrder(servicesSnap.docs);

        setProfile(nextProfile);
        setTheme(nextTheme);
        setContent(nextContent);
        setBranding(nextBranding);
        setResume(nextResume);
        setContactEmail(nextContactEmail);
        setProjects(loadedProjects);
        setSkills(nextSkills);
        setExperience(nextExperience);
        setServices(nextServices);
        setExistsFlags({
          profile: profileSnap.exists(),
          theme: themeSnap.exists(),
          content: contentSnap.exists(),
          branding: brandingSnap.exists(),
          resume: resumeSnap.exists(),
          contact: contactSnap.exists(),
        });

        if (!includeHidden) {
          writePublicCache({
            profile: nextProfile,
            theme: nextTheme,
            content: nextContent,
            branding: nextBranding,
            resume: nextResume,
            contactEmail: nextContactEmail,
            projects: loadedProjects,
            skills: nextSkills,
            experience: nextExperience,
            services: nextServices,
          });
        }

        setReady(true);
        return {
          profile: nextProfile,
          theme: nextTheme,
          content: nextContent,
          branding: nextBranding,
          resume: nextResume,
          contactEmail: nextContactEmail,
          projects: loadedProjects,
          skills: nextSkills,
          experience: nextExperience,
          services: nextServices,
          exists: {
            profile: profileSnap.exists(),
            theme: themeSnap.exists(),
            content: contentSnap.exists(),
            branding: brandingSnap.exists(),
            resume: resumeSnap.exists(),
            contact: contactSnap.exists(),
          },
        };
      } catch (err) {
        if (err?.code === 'permission-denied') {
          console.error('[useSiteContent] Firestore permission-denied:', err.message);
        } else {
          console.error('[useSiteContent] Failed to load Firestore content:', err);
        }
        setError(err);
        setReady(true);
        return null;
      } finally {
        setLoading(false);
      }
    },
    [enabled, includeHidden]
  );

  useEffect(() => {
    reload({ silent: Boolean(initialCache) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload]);

  useEffect(() => {
    applyThemeVariables(theme);
  }, [theme]);

  useEffect(() => {
    applyBrandingMetadata(branding);
  }, [branding]);

  useEffect(() => {
    if (applySeo && ready) applySeoMetadata(content);
  }, [content, applySeo, ready]);

  useEffect(() => {
    if (!enabled || includeHidden) return;
    let channel = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(SYNC_CHANNEL);
      channel.onmessage = () => reload({ silent: true });
    }
    const onStorage = (e) => {
      if (e.key === SYNC_CHANNEL) reload({ silent: true });
    };
    window.addEventListener('storage', onStorage);
    return () => {
      if (channel) channel.close();
      window.removeEventListener('storage', onStorage);
    };
  }, [enabled, includeHidden, reload]);

  return {
    profile,
    setProfile,
    theme,
    setTheme,
    content,
    setContent,
    branding,
    setBranding,
    resume,
    setResume,
    contactEmail,
    setContactEmail,
    projects,
    setProjects,
    skills,
    setSkills,
    experience,
    setExperience,
    services,
    setServices,
    existsFlags,
    ready,
    loading,
    error,
    reload,
  };
}
