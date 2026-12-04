import { useCallback, useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db, firebaseReady } from '../lib/firebase';

export const SYNC_CHANNEL = 'rajkumar-portfolio-sync';
const CACHE_KEY = 'rajkumar-site-cache-v1';
const CACHE_TTL_MS = 5 * 60 * 1000;

let memoryCache = null;

export const DEFAULT_PROFILE = {
  name: 'Rajkumar',
  role: '[Your role, e.g. Frontend Developer]',
  intro: '[Two lines about what you build and where you are based.]',
  about: '[A few sentences about how you work, what you focus on, and what you have shipped recently.]',
  photoUrl: '',
};

export const DEFAULT_THEME = {
  primary: '#0A0A0A',
  secondary: '#FFFFFF',
  accent: '#F3E9A8',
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
  availabilityText: '[Availability, e.g. Open for frontend roles]',
  outlineWord: '[Discipline, e.g. FRONTEND]',
  heroEyebrowPrefix: '[Location, e.g. Bengaluru]',
  heroPrimaryCta: 'See work',
  heroSecondaryCta: 'Write to me',
  scrollCueText: 'Scroll',
  floatTagTop: '',
  floatTagBottom: '',

  // About
  aboutLabel: 'About',
  aboutHeading: '[Short first-person heading, e.g. I build fast web apps from scratch.]',
  aboutHeadingAccent: '',
  aboutSubtext: '[One-line current focus, e.g. Working mostly with React, TypeScript, and WebGL.]',
  aboutLinkText: 'Get in touch',

  // Skills
  skillsLabel: 'Stack',
  skillsHeading: 'Tools I use daily',
  skillsHeadingAccent: '',
  skillsSubtext: '[Short note about your core technical stack.]',

  // Experience (renders only when entries exist)
  experienceLabel: 'Experience',
  experienceHeading: 'Work history',
  experienceHeadingAccent: '',
  experienceSubtext: '[Short note about past roles or freelance work.]',

  // Services (renders only when entries exist)
  servicesLabel: 'Services',
  servicesHeading: 'What I do',
  servicesHeadingAccent: '',
  servicesSubtext: '[Short note on the kind of work you take on.]',

  // Projects
  projectsLabel: 'Work',
  projectsHeading: 'Selected projects',
  projectsHeadingAccent: '',
  projectsSubtext: '[Short note about what these projects cover.]',
  showProjectsWhenEmpty: false,
  projectsEmptyTitle: 'Projects',
  projectsEmptyText: '[Note while adding projects, e.g. New case studies are being added.]',

  // Contact & Socials (empty URLs/email stay hidden until set in Admin)
  contactLabel: 'Contact',
  contactHeading: '[Short contact heading, e.g. Say hello.]',
  contactHeadingAccent: '',
  contactBlurb: '[Short note on what to reach out about and typical reply time.]',
  contactEmail: '',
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
  footerText: '[Footer credit, e.g. Built by Rajkumar]',
  backToTopText: 'Top',
  loaderCaption: '',
  seoTitle: '[Site title, e.g. Rajkumar — Frontend Developer]',
  seoDescription: '[Short meta description for search engines.]',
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
  includeMessages = false,
  enabled = true,
  applySeo = true,
} = {}) {
  const initialCache = !includeHidden && !includeMessages && firebaseReady ? readPublicCache() : null;

  const [profile, setProfile] = useState(() => initialCache?.profile || DEFAULT_PROFILE);
  const [theme, setTheme] = useState(() => initialCache?.theme || DEFAULT_THEME);
  const [content, setContent] = useState(() => initialCache?.content || DEFAULT_CONTENT);
  const [projects, setProjects] = useState(() => initialCache?.projects || []);
  const [skills, setSkills] = useState(() => initialCache?.skills || []);
  const [experience, setExperience] = useState(() => initialCache?.experience || []);
  const [services, setServices] = useState(() => initialCache?.services || []);
  const [messages, setMessages] = useState([]);
  const [existsFlags, setExistsFlags] = useState({
    profile: true,
    theme: true,
    content: true,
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
          loadedProjects,
          skillsSnap,
          experienceSnap,
          servicesSnap,
          messagesSnap,
        ] = await Promise.all([
          getDoc(doc(db, 'profile', 'main')),
          getDoc(doc(db, 'siteSettings', 'theme')),
          getDoc(doc(db, 'siteSettings', 'content')),
          fetchProjectsSafely(includeHidden),
          getDocs(collection(db, 'skills')),
          getDocs(collection(db, 'experience')),
          getDocs(collection(db, 'services')),
          includeMessages ? getDocs(collection(db, 'contactSubmissions')) : Promise.resolve(null),
        ]);

        const nextProfile = profileSnap.exists()
          ? { ...DEFAULT_PROFILE, ...profileSnap.data() }
          : DEFAULT_PROFILE;
        const nextTheme = themeSnap.exists()
          ? { ...DEFAULT_THEME, ...themeSnap.data() }
          : DEFAULT_THEME;
        const rawContent = contentSnap.exists() ? contentSnap.data() : {};
        const nextContent = {
          ...DEFAULT_CONTENT,
          ...rawContent,
          socialLinks: resolveSocialLinks(rawContent),
        };

        const nextSkills = sortByOrder(skillsSnap.docs).filter((s) => s.name);
        const nextExperience = sortByOrder(experienceSnap.docs);
        const nextServices = sortByOrder(servicesSnap.docs);
        const nextMessages = messagesSnap
          ? messagesSnap.docs
              .map((d) => ({ id: d.id, ...d.data() }))
              .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
          : [];

        setProfile(nextProfile);
        setTheme(nextTheme);
        setContent(nextContent);
        setProjects(loadedProjects);
        setSkills(nextSkills);
        setExperience(nextExperience);
        setServices(nextServices);
        if (includeMessages) setMessages(nextMessages);
        setExistsFlags({
          profile: profileSnap.exists(),
          theme: themeSnap.exists(),
          content: contentSnap.exists(),
        });

        if (!includeHidden && !includeMessages) {
          writePublicCache({
            profile: nextProfile,
            theme: nextTheme,
            content: nextContent,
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
          projects: loadedProjects,
          skills: nextSkills,
          experience: nextExperience,
          services: nextServices,
          messages: nextMessages,
          exists: {
            profile: profileSnap.exists(),
            theme: themeSnap.exists(),
            content: contentSnap.exists(),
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
    [enabled, includeHidden, includeMessages]
  );

  useEffect(() => {
    reload({ silent: Boolean(initialCache) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload]);

  useEffect(() => {
    applyThemeVariables(theme);
  }, [theme]);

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
    projects,
    setProjects,
    skills,
    setSkills,
    experience,
    setExperience,
    services,
    setServices,
    messages,
    setMessages,
    existsFlags,
    ready,
    loading,
    error,
    reload,
  };
}
