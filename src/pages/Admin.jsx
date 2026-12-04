import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { signInWithEmailAndPassword, onAuthStateChanged, signOut } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Briefcase,
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  FolderKanban,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mail,
  MailOpen,
  Monitor,
  Palette,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { auth, db, storage, firebaseReady } from '../lib/firebase';
import { isAssetUrl, uploadFile } from '../lib/uploadFile';
import BrandMark from '../components/BrandMark';
import {
  applyThemeVariables,
  broadcastContentUpdate,
  DEFAULT_BRANDING,
  DEFAULT_CONTENT,
  DEFAULT_PROFILE,
  DEFAULT_RESUME,
  DEFAULT_THEME,
  normalizeExternalUrl,
  useSiteContent,
} from '../hooks/useSiteContent';

const EMPTY_PROJECT = {
  id: '',
  title: '',
  description: '',
  imageUrl: '',
  liveUrl: '',
  githubUrl: '',
  technologiesText: '',
  visible: true,
};

const EMPTY_EXPERIENCE = {
  id: '',
  role: '',
  company: '',
  period: '',
  location: '',
  summary: '',
};

const EMPTY_SERVICE = {
  id: '',
  title: '',
  tag: '',
  description: '',
};

const RESUME_STORAGE_PATH = 'portfolio/resume/resume.pdf';

function safeUploadName(file) {
  return (file?.name || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
}

function mapFirebaseError(err, fallback = 'Something went wrong. Please try again.') {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact the project owner.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/too-many-requests':
      return 'Too many failed sign-in attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Firebase. Check your internet connection.';
    case 'permission-denied':
    case 'firestore/permission-denied':
      return 'Permission denied by Firestore rules. Ensure firestore.rules is deployed and your account is active in the admins collection.';
    case 'unavailable':
    case 'firestore/unavailable':
      return 'Firebase is temporarily unreachable. Check your connection and retry.';
    case 'storage/unauthorized':
      return 'Upload blocked by Firebase Storage rules. Deploy storage.rules and confirm you are signed in as an active admin.';
    case 'storage/bucket-not-found':
      return 'Firebase Storage bucket not found. Enable Storage in Firebase Console and verify VITE_FIREBASE_STORAGE_BUCKET.';
    case 'storage/canceled':
      return 'Upload was canceled.';
    case 'storage/retry-limit-exceeded':
      return 'Upload timed out or bucket/CORS failed. Check Storage is enabled and your network connection.';
    default:
      return err?.message && !err.message.includes('Firebase:') ? err.message : fallback;
  }
}

function makeCodedError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function reportAdminError(context, err, fallback = 'Operation failed.') {
  const code = err?.code || err?.name || 'unknown-error';
  const rawMessage = err?.message || fallback;
  console.error(`[Admin:${context}] ${code}:`, rawMessage, err);
  const hint = mapFirebaseError(err, '');
  const base = `[${code}] ${rawMessage}`;
  return hint && hint !== rawMessage && !rawMessage.includes(hint) ? `${base} — ${hint}` : base;
}

function isValidOptionalUrl(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

function formatDate(timestamp) {
  if (!timestamp) return 'Just now';
  const date = typeof timestamp.toDate === 'function' ? timestamp.toDate() : new Date(timestamp);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function appendCacheBuster(url, stamp) {
  if (!url) return '';
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}v=${stamp}`;
}

function UploadSlotFeedback({ slot, label, onCancel, onRetry, onDismissError }) {
  if (!slot) return null;
  if (slot.pct !== null && slot.pct !== undefined) {
    return (
      <div className="upload-progress">
        <div className="upload-progress-bar" style={{ width: `${slot.pct}%` }} />
        <div className="upload-progress-row">
          <span>
            {label} {slot.pct}%
          </span>
          <button type="button" className="upload-inline-btn" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    );
  }
  if (slot.error) {
    return (
      <div className="upload-error-banner" role="alert">
        <span>{slot.error}</span>
        <div className="upload-error-actions">
          {slot.canRetry && (
            <button type="button" className="upload-inline-btn retry" onClick={onRetry}>
              Retry
            </button>
          )}
          <button type="button" className="upload-inline-btn" onClick={onDismissError}>
            Dismiss
          </button>
        </div>
      </div>
    );
  }
  return null;
}

function SaveBadge({ state }) {
  if (!state || state === 'idle') return null;
  if (state === 'saving') {
    return (
      <span className="save-status saving">
        <Loader2 size={14} className="spin" /> Saving…
      </span>
    );
  }
  if (state === 'saved') {
    return (
      <span className="save-status saved">
        <CheckCircle2 size={14} /> Saved
      </span>
    );
  }
  return (
    <span className="save-status failed">
      <AlertTriangle size={14} /> Save failed
    </span>
  );
}

function ToastStack({ toasts, onDismiss }) {
  if (!toasts.length) return null;
  return (
    <div className="toast-stack" role="region" aria-label="Notifications">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.type}`} role="status">
          {toast.type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{toast.message}</span>
          <button type="button" onClick={() => onDismiss(toast.id)} aria-label="Dismiss notification">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

function ConfirmModal({ modal, onCancel }) {
  useEffect(() => {
    if (!modal) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !modal.busy) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, onCancel]);

  if (!modal) return null;
  return (
    <div className="admin-modal-backdrop" role="presentation" onClick={onCancel}>
      <div
        className="admin-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="admin-modal-header">
          <AlertTriangle size={18} className="modal-icon" />
          <h3 id="confirm-modal-title">{modal.title}</h3>
        </div>
        <p>{modal.message}</p>
        <div className="admin-modal-actions">
          <button type="button" className="button button-ghost" onClick={onCancel} disabled={modal.busy}>
            Cancel
          </button>
          <button
            type="button"
            className={`button ${modal.danger ? 'button-danger' : 'button-light'}`}
            onClick={modal.onConfirm}
            disabled={modal.busy}
          >
            {modal.busy ? 'Working…' : modal.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Admin() {
  const [user, setUser] = useState(null);
  const [allowed, setAllowed] = useState(false);
  const [notListed, setNotListed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [authError, setAuthError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tab, setTab] = useState('hero');

  const [savedProfile, setSavedProfile] = useState(DEFAULT_PROFILE);
  const [savedTheme, setSavedTheme] = useState(DEFAULT_THEME);
  const [savedContent, setSavedContent] = useState(DEFAULT_CONTENT);
  const [savedBranding, setSavedBranding] = useState(DEFAULT_BRANDING);
  const [savedContactEmail, setSavedContactEmail] = useState('');
  const [messages, setMessages] = useState([]);

  const [projectDraft, setProjectDraft] = useState(EMPTY_PROJECT);
  const [projectErrors, setProjectErrors] = useState({});
  const [dragProjectId, setDragProjectId] = useState(null);

  const [newSkill, setNewSkill] = useState({ name: '', tag: '', icon: '', level: '', description: '' });
  const [editingSkillId, setEditingSkillId] = useState('');
  const [editingSkillDraft, setEditingSkillDraft] = useState({
    name: '',
    tag: '',
    icon: '',
    level: '',
    description: '',
  });
  const [dragSkillId, setDragSkillId] = useState(null);

  const [expDraft, setExpDraft] = useState(EMPTY_EXPERIENCE);
  const [srvDraft, setSrvDraft] = useState(EMPTY_SERVICE);

  const [newSocial, setNewSocial] = useState({ platform: 'github', label: 'GitHub', url: '' });
  const [editingSocialId, setEditingSocialId] = useState('');
  const [editingSocialDraft, setEditingSocialDraft] = useState({
    platform: 'github',
    label: '',
    url: '',
  });

  const [messageFilter, setMessageFilter] = useState('all');
  const [photoPreviewError, setPhotoPreviewError] = useState(false);
  const [extraRoleDraft, setExtraRoleDraft] = useState('');
  const [uploadSlots, setUploadSlots] = useState({});
  const uploadTasksRef = useRef({});
  const uploadRetryRef = useRef({});

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewVersion, setPreviewVersion] = useState(() => Date.now());
  const [systemChecks, setSystemChecks] = useState([]);
  const [runningChecks, setRunningChecks] = useState(false);

  const [saveStates, setSaveStates] = useState({
    hero: 'idle',
    about: 'idle',
    skills: 'idle',
    experience: 'idle',
    services: 'idle',
    projects: 'idle',
    contact: 'idle',
    branding: 'idle',
    resume: 'idle',
    seo: 'idle',
    theme: 'idle',
  });
  const [busyAction, setBusyAction] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [confirmModal, setConfirmModal] = useState(null);

  const toastTimersRef = useRef(new Map());
  const initializedRef = useRef(false);

  const {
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
    loading: loadingData,
    error: loadErrorRaw,
    reload,
  } = useSiteContent({
    includeHidden: true,
    enabled: allowed,
    applySeo: false,
  });

  const pushToast = useCallback((type, message) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    const timer = setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      toastTimersRef.current.delete(id);
    }, 4500);
    toastTimersRef.current.set(id, timer);
  }, []);

  const dismissToast = useCallback((id) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  // Apply theme even on the login gate before admin auth completes
  useEffect(() => {
    if (!firebaseReady) return;
    getDoc(doc(db, 'siteSettings', 'theme'))
      .then((snap) => {
        if (snap.exists()) applyThemeVariables({ ...DEFAULT_THEME, ...snap.data() });
      })
      .catch(() => {});
  }, []);

  // Sync saved snapshots once initial load finishes, and auto-create missing fixed docs
  useEffect(() => {
    if (!allowed || loadingData || loadErrorRaw) return;
    setSavedProfile(profile);
    setSavedTheme(theme);
    setSavedContent(content);
    setSavedBranding(branding);
    setSavedContactEmail(contactEmail);

    if (!initializedRef.current) {
      initializedRef.current = true;
      const writes = [];
      if (!existsFlags.profile) writes.push(setDoc(doc(db, 'profile', 'main'), profile, { merge: true }));
      if (!existsFlags.theme) writes.push(setDoc(doc(db, 'siteSettings', 'theme'), theme, { merge: true }));
      if (!existsFlags.content) writes.push(setDoc(doc(db, 'siteSettings', 'content'), content, { merge: true }));
      if (!existsFlags.branding) writes.push(setDoc(doc(db, 'siteSettings', 'branding'), branding, { merge: true }));
      if (!existsFlags.resume) writes.push(setDoc(doc(db, 'siteSettings', 'resume'), resume, { merge: true }));
      if (!existsFlags.contact) writes.push(setDoc(doc(db, 'siteSettings', 'contact'), { email: contactEmail || '' }, { merge: true }));
      if (writes.length) {
        Promise.all(writes).catch(() => {});
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, loadingData, loadErrorRaw]);

  // Realtime subscription for contactSubmissions in Admin Messages tab
  useEffect(() => {
    if (!allowed || !firebaseReady || !db) {
      setMessages([]);
      return undefined;
    }

    const unsubscribe = onSnapshot(
      collection(db, 'contactSubmissions'),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => {
            const ta = a.createdAt?.toMillis?.() ?? Date.now();
            const tb = b.createdAt?.toMillis?.() ?? Date.now();
            return tb - ta;
          });
        setMessages(list);
      },
      (err) => {
        pushToast('error', mapFirebaseError(err, 'Could not listen for new messages.'));
      }
    );

    return () => unsubscribe();
  }, [allowed, pushToast]);

  useEffect(() => {
    if (!firebaseReady) {
      setChecking(false);
      return;
    }
    return onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthError('');
      setNotListed(false);
      initializedRef.current = false;
      if (u) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', u.uid));
          const isAllowed = adminSnap.exists() && adminSnap.data()?.active !== false;
          setAllowed(isAllowed);
          setNotListed(!isAllowed);
        } catch (err) {
          setAllowed(false);
          setAuthError(mapFirebaseError(err, 'Could not verify admin permissions.'));
        }
      } else {
        setAllowed(false);
      }
      setChecking(false);
    });
  }, []);

  const markSaveState = useCallback((section, state) => {
    setSaveStates((prev) => ({ ...prev, [section]: state }));
    if (state === 'saved') {
      broadcastContentUpdate();
      setPreviewVersion(Date.now());
      setTimeout(() => {
        setSaveStates((prev) => (prev[section] === 'saved' ? { ...prev, [section]: 'idle' } : prev));
      }, 2800);
    }
  }, []);

  const isProfileDirty = useMemo(
    () => JSON.stringify(profile) !== JSON.stringify(savedProfile),
    [profile, savedProfile]
  );
  const isThemeDirty = useMemo(
    () => JSON.stringify(theme) !== JSON.stringify(savedTheme),
    [theme, savedTheme]
  );
  const isContentDirty = useMemo(
    () => JSON.stringify(content) !== JSON.stringify(savedContent),
    [content, savedContent]
  );
  const isBrandingDirty = useMemo(
    () => JSON.stringify(branding) !== JSON.stringify(savedBranding),
    [branding, savedBranding]
  );
  const isContactEmailDirty = contactEmail !== savedContactEmail;
  const isProjectDraftDirty = useMemo(
    () =>
      Boolean(
        projectDraft.id ||
          projectDraft.title ||
          projectDraft.description ||
          projectDraft.imageUrl ||
          projectDraft.liveUrl ||
          projectDraft.githubUrl ||
          projectDraft.technologiesText
      ),
    [projectDraft]
  );
  const isExpDraftDirty = useMemo(
    () =>
      Boolean(
        expDraft.id || expDraft.role || expDraft.company || expDraft.period || expDraft.location || expDraft.summary
      ),
    [expDraft]
  );
  const isSrvDraftDirty = useMemo(
    () => Boolean(srvDraft.id || srvDraft.title || srvDraft.tag || srvDraft.description),
    [srvDraft]
  );

  const hasUnsavedChanges =
    isProfileDirty ||
    isThemeDirty ||
    isContentDirty ||
    isBrandingDirty ||
    isContactEmailDirty ||
    isProjectDraftDirty ||
    isExpDraftDirty ||
    isSrvDraftDirty;

  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (!hasUnsavedChanges) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedChanges]);

  async function handleRefresh() {
    const data = await reload();
    if (data) {
      setSavedProfile(data.profile);
      setSavedTheme(data.theme);
      setSavedContent(data.content);
      setSavedBranding(data.branding);
      setSavedContactEmail(data.contactEmail);
      pushToast('success', 'Refreshed from Firestore.');
    } else if (loadErrorRaw) {
      pushToast('error', mapFirebaseError(loadErrorRaw, 'Could not refresh data.'));
    }
  }

  async function handleLogin(e) {
    e.preventDefault();
    setAuthError('');
    if (!email.trim() || !password) {
      setAuthError('Please enter both your email and password.');
      return;
    }
    setLoggingIn(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setAuthError(mapFirebaseError(err, 'Sign-in failed. Please try again.'));
    } finally {
      setLoggingIn(false);
    }
  }

  async function performLogout() {
    setLoggingOut(true);
    try {
      await signOut(auth);
      setProjectDraft(EMPTY_PROJECT);
      setExpDraft(EMPTY_EXPERIENCE);
      setSrvDraft(EMPTY_SERVICE);
    } catch (err) {
      pushToast('error', mapFirebaseError(err, 'Could not sign out.'));
    } finally {
      setLoggingOut(false);
    }
  }

  function isCurrentTabDirty(activeTab) {
    if (activeTab === 'hero') return isProfileDirty || isContentDirty;
    if (activeTab === 'about') return isProfileDirty || isContentDirty;
    if (activeTab === 'contact') return isContentDirty || isContactEmailDirty;
    if (activeTab === 'branding') return isBrandingDirty;
    if (activeTab === 'skills' || activeTab === 'seo') return isContentDirty;
    if (activeTab === 'theme') return isThemeDirty;
    if (activeTab === 'projects') return isProjectDraftDirty || isContentDirty;
    if (activeTab === 'experience') return isExpDraftDirty || isContentDirty;
    if (activeTab === 'services') return isSrvDraftDirty || isContentDirty;
    return false;
  }

  function discardCurrentTabChanges(activeTab) {
    if (activeTab === 'hero' || activeTab === 'about') {
      setProfile(savedProfile);
      setContent(savedContent);
    } else if (activeTab === 'contact') {
      setContent(savedContent);
      setContactEmail(savedContactEmail);
    } else if (activeTab === 'branding') {
      setBranding(savedBranding);
    } else if (activeTab === 'skills' || activeTab === 'seo') {
      setContent(savedContent);
    } else if (activeTab === 'theme') {
      setTheme(savedTheme);
    } else if (activeTab === 'projects') {
      setProjectDraft(EMPTY_PROJECT);
      setProjectErrors({});
      setContent(savedContent);
    } else if (activeTab === 'experience') {
      setExpDraft(EMPTY_EXPERIENCE);
      setContent(savedContent);
    } else if (activeTab === 'services') {
      setSrvDraft(EMPTY_SERVICE);
      setContent(savedContent);
    }
  }

  function requestTabChange(nextTab) {
    if (nextTab === tab) return;
    if (!isCurrentTabDirty(tab)) {
      setTab(nextTab);
      return;
    }
    setConfirmModal({
      title: 'Unsaved changes',
      message: 'You have unsaved edits on this tab. Discard them and switch tabs?',
      confirmLabel: 'Discard & switch',
      danger: true,
      onConfirm: () => {
        discardCurrentTabChanges(tab);
        setConfirmModal(null);
        setTab(nextTab);
      },
    });
  }

  function requestLogout() {
    if (!hasUnsavedChanges) {
      performLogout();
      return;
    }
    setConfirmModal({
      title: 'Unsaved changes',
      message: 'You have unsaved edits that will be lost if you sign out now.',
      confirmLabel: 'Sign out anyway',
      danger: true,
      onConfirm: async () => {
        setConfirmModal(null);
        await performLogout();
      },
    });
  }

  async function saveProfileAndContent(sectionKey, nextProfileOverride, nextContentOverride) {
    setBusyAction(true);
    markSaveState(sectionKey, 'saving');
    try {
      const targetProfile = nextProfileOverride || profile;
      const targetContent = nextContentOverride || content;

      const writes = [];
      if (nextProfileOverride || isProfileDirty) {
        writes.push(setDoc(doc(db, 'profile', 'main'), targetProfile, { merge: true }));
      }
      if (nextContentOverride || isContentDirty || writes.length === 0) {
        writes.push(setDoc(doc(db, 'siteSettings', 'content'), targetContent, { merge: true }));
      }
      await Promise.all(writes);

      setProfile(targetProfile);
      setSavedProfile(targetProfile);
      setContent(targetContent);
      setSavedContent(targetContent);
      broadcastContentUpdate();
      markSaveState(sectionKey, 'saved');
      pushToast('success', 'Changes saved and published.');
    } catch (err) {
      markSaveState(sectionKey, 'error');
      pushToast('error', reportAdminError(`firestore-save:${sectionKey}`, err, 'Could not save changes.'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSaveHero(e) {
    e.preventDefault();
    if (!profile.name.trim() || !profile.role.trim()) {
      pushToast('error', 'Display name and professional role are required.');
      return;
    }
    if (!isValidOptionalUrl(profile.photoUrl)) {
      pushToast('error', 'Portrait URL must be a valid http(s) URL or local path.');
      return;
    }
    const cleanRoles = (Array.isArray(profile.roles) ? profile.roles : [])
      .map((r) => String(r || '').trim())
      .filter(Boolean);
    const cleanProfile = {
      ...profile,
      name: profile.name.trim(),
      role: profile.role.trim(),
      roles: cleanRoles,
      location: (profile.location || '').trim(),
      intro: profile.intro.trim(),
      photoUrl: profile.photoUrl.trim(),
    };
    const cleanContent = {
      ...content,
      availabilityText: content.availabilityText.trim(),
      outlineWord: content.outlineWord.trim(),
      heroEyebrowPrefix: content.heroEyebrowPrefix.trim(),
      heroPrimaryCta: content.heroPrimaryCta.trim(),
      heroSecondaryCta: content.heroSecondaryCta.trim(),
      heroTypingSpeed: Math.min(300, Math.max(15, Number(content.heroTypingSpeed) || 65)),
      heroDeleteSpeed: Math.min(200, Math.max(10, Number(content.heroDeleteSpeed) || 35)),
      heroTypingPause: Math.min(8000, Math.max(300, Number(content.heroTypingPause) || 1500)),
      scrollCueText: content.scrollCueText.trim(),
      floatTagTop: content.floatTagTop.trim(),
      floatTagBottom: content.floatTagBottom.trim(),
    };
    await saveProfileAndContent('hero', cleanProfile, cleanContent);
  }

  async function executeUploadSlot(slotKey, buildPath, file, onSuccess, options = {}, sectionKey = null) {
    if (!file) return;
    uploadRetryRef.current[slotKey] = { buildPath, file, onSuccess, options, sectionKey };
    setUploadSlots((prev) => ({
      ...prev,
      [slotKey]: { pct: 0, error: '', canRetry: false },
    }));
    if (sectionKey) markSaveState(sectionKey, 'saving');

    const path = typeof buildPath === 'function' ? buildPath(file) : buildPath;
    const taskPromise = uploadFile(
      path,
      file,
      (pct) => {
        setUploadSlots((prev) => ({
          ...prev,
          [slotKey]: { ...(prev[slotKey] || {}), pct, error: '' },
        }));
      },
      options
    );
    uploadTasksRef.current[slotKey] = taskPromise;

    try {
      const url = await taskPromise;
      await onSuccess(url, file);
      broadcastContentUpdate();
      setUploadSlots((prev) => {
        const next = { ...prev };
        delete next[slotKey];
        return next;
      });
      if (sectionKey) markSaveState(sectionKey, 'saved');
    } catch (err) {
      const detail = reportAdminError(`upload:${slotKey}`, err, 'Upload failed.');
      setUploadSlots((prev) => ({
        ...prev,
        [slotKey]: { pct: null, error: detail, canRetry: Boolean(uploadRetryRef.current[slotKey]) },
      }));
      if (sectionKey) markSaveState(sectionKey, 'error');
      pushToast('error', detail);
    } finally {
      if (uploadTasksRef.current[slotKey] === taskPromise) {
        delete uploadTasksRef.current[slotKey];
      }
    }
  }

  function cancelUploadSlot(slotKey) {
    uploadTasksRef.current[slotKey]?.cancel?.();
  }

  function retryUploadSlot(slotKey) {
    const saved = uploadRetryRef.current[slotKey];
    if (!saved) return;
    executeUploadSlot(slotKey, saved.buildPath, saved.file, saved.onSuccess, saved.options, saved.sectionKey);
  }

  function dismissUploadError(slotKey) {
    setUploadSlots((prev) => {
      const next = { ...prev };
      delete next[slotKey];
      return next;
    });
  }

  async function handleProfilePhotoUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoPreviewError(false);
    await executeUploadSlot(
      'portrait',
      (f) => `portfolio/profile/portrait-${Date.now()}-${safeUploadName(f)}`,
      file,
      async (url) => {
        await setDoc(doc(db, 'profile', 'main'), { photoUrl: url }, { merge: true });
        setProfile((prev) => ({ ...prev, photoUrl: url }));
        setSavedProfile((prev) => ({ ...prev, photoUrl: url }));
        pushToast('success', 'Portrait uploaded and published.');
      },
      {},
      'hero'
    );
  }

  async function handleSaveAbout(e) {
    e.preventDefault();
    const cleanProfile = { ...profile, about: profile.about.trim() };
    const cleanContent = {
      ...content,
      aboutLabel: content.aboutLabel.trim(),
      aboutHeading: content.aboutHeading.trim(),
      aboutHeadingAccent: content.aboutHeadingAccent.trim(),
      aboutSubtext: content.aboutSubtext.trim(),
      aboutLinkText: content.aboutLinkText.trim(),
    };
    await saveProfileAndContent('about', cleanProfile, cleanContent);
  }

  async function handleSaveSectionMeta(sectionKey, e) {
    e.preventDefault();
    if (sectionKey === 'contact') {
      const cleanEmail = contactEmail.trim();
      if (cleanEmail && !isValidEmail(cleanEmail)) {
        pushToast('error', 'Please enter a valid contact email address.');
        return;
      }
      setBusyAction(true);
      markSaveState('contact', 'saving');
      try {
        await Promise.all([
          setDoc(doc(db, 'siteSettings', 'contact'), { email: cleanEmail }, { merge: true }),
          setDoc(doc(db, 'siteSettings', 'content'), content, { merge: true }),
        ]);
        setContactEmail(cleanEmail);
        setSavedContactEmail(cleanEmail);
        setSavedContent(content);
        markSaveState('contact', 'saved');
        pushToast('success', 'Contact settings saved.');
      } catch (err) {
        markSaveState('contact', 'error');
        pushToast('error', reportAdminError('save-contact', err, 'Could not save contact settings.'));
      } finally {
        setBusyAction(false);
      }
      return;
    }
    await saveProfileAndContent(sectionKey, null, content);
  }

  async function saveSocialLinks(nextLinks, toastMsg) {
    setBusyAction(true);
    markSaveState('contact', 'saving');
    try {
      const nextContent = { ...content, socialLinks: nextLinks };
      await setDoc(doc(db, 'siteSettings', 'content'), { socialLinks: nextLinks }, { merge: true });
      setContent(nextContent);
      setSavedContent((prev) => ({ ...prev, socialLinks: nextLinks }));
      markSaveState('contact', 'saved');
      if (toastMsg) pushToast('success', toastMsg);
    } catch (err) {
      markSaveState('contact', 'error');
      pushToast('error', reportAdminError('save-socials', err, 'Could not update social links.'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleAddSocial(e) {
    e.preventDefault();
    const label = newSocial.label.trim();
    const normalized = normalizeExternalUrl(newSocial.url);
    if (!label || !normalized) {
      pushToast('error', 'Please enter both a label and a valid social URL.');
      return;
    }
    const item = {
      id: `soc-${Date.now()}`,
      platform: newSocial.platform || 'website',
      label,
      url: normalized,
    };
    const nextLinks = [...(content.socialLinks || []), item];
    await saveSocialLinks(nextLinks, 'Social link added.');
    setNewSocial({ platform: 'github', label: 'GitHub', url: '' });
  }

  async function handleSaveEditedSocial(socialId) {
    const label = editingSocialDraft.label.trim();
    const normalized = normalizeExternalUrl(editingSocialDraft.url);
    if (!label || !normalized) {
      pushToast('error', 'Please enter both a label and a valid social URL.');
      return;
    }
    const nextLinks = (content.socialLinks || []).map((item) =>
      item.id === socialId
        ? { ...item, platform: editingSocialDraft.platform || 'website', label, url: normalized }
        : item
    );
    await saveSocialLinks(nextLinks, 'Social link updated.');
    setEditingSocialId('');
  }

  async function handleMoveSocial(index, direction) {
    const list = [...(content.socialLinks || [])];
    const target = index + direction;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    await saveSocialLinks(list);
  }

  function requestDeleteSocial(social) {
    setConfirmModal({
      title: 'Remove social link',
      message: `Remove "${social.label}" from your contact section?`,
      confirmLabel: 'Remove',
      danger: true,
      onConfirm: async () => {
        setConfirmModal((m) => (m ? { ...m, busy: true } : null));
        try {
          const nextLinks = (content.socialLinks || []).filter((item) => item.id !== social.id);
          await saveSocialLinks(nextLinks, `"${social.label}" removed.`);
        } finally {
          setConfirmModal(null);
        }
      },
    });
  }

  async function saveTheme(e) {
    e.preventDefault();
    setBusyAction(true);
    markSaveState('theme', 'saving');
    try {
      await setDoc(doc(db, 'siteSettings', 'theme'), theme, { merge: true });
      setSavedTheme(theme);
      markSaveState('theme', 'saved');
      pushToast('success', 'Theme colors applied everywhere.');
    } catch (err) {
      markSaveState('theme', 'error');
      pushToast('error', reportAdminError('save-theme', err, 'Failed to save theme.'));
    } finally {
      setBusyAction(false);
    }
  }

  async function saveBrandingDoc(nextBranding, toastMsg) {
    setBusyAction(true);
    markSaveState('branding', 'saving');
    try {
      const payload = {
        logoUrl: (nextBranding.logoUrl || '').trim(),
        faviconUrl: (nextBranding.faviconUrl || '').trim(),
      };
      await setDoc(doc(db, 'siteSettings', 'branding'), payload, { merge: true });
      setBranding(payload);
      setSavedBranding(payload);
      markSaveState('branding', 'saved');
      if (toastMsg) pushToast('success', toastMsg);
    } catch (err) {
      markSaveState('branding', 'error');
      pushToast('error', reportAdminError('save-branding', err, 'Failed to save branding settings.'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleBrandingUpload(kind, e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    await executeUploadSlot(
      kind,
      (f) => `portfolio/branding/${kind}-${Date.now()}-${safeUploadName(f)}`,
      file,
      async (url) => {
        const nextBranding =
          kind === 'favicon' ? { ...branding, faviconUrl: url } : { ...branding, logoUrl: url };
        await saveBrandingDoc(
          nextBranding,
          kind === 'favicon' ? 'Favicon uploaded and saved.' : 'Logo uploaded and saved.'
        );
      },
      {},
      'branding'
    );
  }

  async function handleResumeUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    await executeUploadSlot(
      'resume',
      RESUME_STORAGE_PATH,
      file,
      async (rawUrl, uploadedFile) => {
        const now = Date.now();
        const payload = {
          resumeUrl: appendCacheBuster(rawUrl, now),
          resumeName: uploadedFile.name,
          updatedAt: now,
        };
        await setDoc(doc(db, 'siteSettings', 'resume'), payload, { merge: true });
        setResume(payload);
        pushToast('success', 'Resume PDF uploaded and published.');
      },
      {
        contentType: 'application/pdf',
        contentDisposition: `inline; filename="${safeUploadName(file)}"`,
      },
      'resume'
    );
  }

  function requestDeleteResume() {
    setConfirmModal({
      title: 'Delete resume',
      message: 'Remove the uploaded resume PDF from Storage and hide the Resume buttons on the site?',
      confirmLabel: 'Delete resume',
      danger: true,
      onConfirm: async () => {
        setConfirmModal((m) => (m ? { ...m, busy: true } : null));
        try {
          if (storage) {
            try {
              await deleteObject(ref(storage, RESUME_STORAGE_PATH));
            } catch (storageErr) {
              if (storageErr?.code !== 'storage/object-not-found') throw storageErr;
            }
          }
          await setDoc(doc(db, 'siteSettings', 'resume'), DEFAULT_RESUME, { merge: true });
          setResume(DEFAULT_RESUME);
          markSaveState('resume', 'saved');
          pushToast('success', 'Resume deleted.');
        } catch (err) {
          markSaveState('resume', 'error');
          pushToast('error', reportAdminError('delete-resume', err, 'Could not delete resume.'));
        } finally {
          setConfirmModal(null);
        }
      },
    });
  }

  async function persistOrder(collectionName, reordered, setter, previous, sectionKey) {
    const normalized = reordered.map((item, idx) => ({ ...item, order: idx }));
    setter(normalized);
    setBusyAction(true);
    markSaveState(sectionKey, 'saving');
    try {
      const batch = writeBatch(db);
      normalized.forEach((item) => {
        batch.update(doc(db, collectionName, item.id), { order: item.order });
      });
      await batch.commit();
      broadcastContentUpdate();
      markSaveState(sectionKey, 'saved');
    } catch (err) {
      setter(previous);
      markSaveState(sectionKey, 'error');
      pushToast('error', reportAdminError(`reorder:${collectionName}`, err, 'Could not save order.'));
    } finally {
      setBusyAction(false);
    }
  }

  // Projects CRUD
  function validateProject(draft) {
    const errs = {};
    if (!draft.title.trim()) errs.title = 'Project title is required.';
    if (draft.description.trim().length > 600) errs.description = 'Keep description under 600 characters.';
    if (!isValidOptionalUrl(draft.imageUrl)) errs.imageUrl = 'Enter a valid image URL (https://...) or path.';
    if (!isValidOptionalUrl(draft.liveUrl)) errs.liveUrl = 'Enter a valid live URL (https://...).';
    if (!isValidOptionalUrl(draft.githubUrl)) errs.githubUrl = 'Enter a valid GitHub URL (https://...).';
    return errs;
  }

  async function handleProjectUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await executeUploadSlot(
      'project',
      (f) => `portfolio/projects/project-${Date.now()}-${safeUploadName(f)}`,
      file,
      async (url) => {
        setProjectDraft((prev) => ({ ...prev, imageUrl: url }));
        setProjectErrors((prev) => ({ ...prev, imageUrl: undefined }));
        if (projectDraft.id) {
          await updateDoc(doc(db, 'projects', projectDraft.id), { imageUrl: url });
          setProjects((prev) =>
            prev.map((item) => (item.id === projectDraft.id ? { ...item, imageUrl: url } : item))
          );
          pushToast('success', 'Project cover uploaded and saved.');
        } else {
          pushToast('success', 'Cover image uploaded. Click "Add project" to publish.');
        }
      },
      {},
      'projects'
    );
  }

  async function handleSkillIconUpload(mode, e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const slotKey = mode === 'edit' ? 'skillEdit' : 'skillAdd';
    await executeUploadSlot(
      slotKey,
      (f) => `portfolio/skills/skill-${Date.now()}-${safeUploadName(f)}`,
      file,
      async (url) => {
        if (mode === 'edit' && editingSkillId) {
          await updateDoc(doc(db, 'skills', editingSkillId), { icon: url });
          setEditingSkillDraft((prev) => ({ ...prev, icon: url }));
          setSkills((prev) =>
            prev.map((item) => (item.id === editingSkillId ? { ...item, icon: url } : item))
          );
          pushToast('success', 'Skill icon uploaded and saved.');
        } else {
          setNewSkill((prev) => ({ ...prev, icon: url }));
          pushToast('success', 'Skill icon uploaded. Click "Add" to publish skill.');
        }
      },
      {},
      'skills'
    );
  }

  async function saveProject(e) {
    e.preventDefault();
    const errs = validateProject(projectDraft);
    setProjectErrors(errs);
    if (Object.keys(errs).length) {
      pushToast('error', 'Please fix the highlighted project fields.');
      return;
    }
    setBusyAction(true);
    markSaveState('projects', 'saving');
    try {
      const technologies = projectDraft.technologiesText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const payload = {
        title: projectDraft.title.trim(),
        description: projectDraft.description.trim(),
        imageUrl: projectDraft.imageUrl.trim(),
        liveUrl: projectDraft.liveUrl.trim(),
        githubUrl: projectDraft.githubUrl.trim(),
        technologies,
        visible: projectDraft.visible !== false,
      };
      if (projectDraft.id) {
        await updateDoc(doc(db, 'projects', projectDraft.id), payload);
        setProjects((prev) =>
          prev.map((item) => (item.id === projectDraft.id ? { ...item, ...payload } : item))
        );
        pushToast('success', 'Project updated.');
      } else {
        const order = projects.length;
        const created = await addDoc(collection(db, 'projects'), { ...payload, order });
        setProjects((prev) => [...prev, { id: created.id, ...payload, order }]);
        pushToast('success', 'Project added.');
      }
      setProjectDraft(EMPTY_PROJECT);
      setProjectErrors({});
      markSaveState('projects', 'saved');
    } catch (err) {
      markSaveState('projects', 'error');
      pushToast('error', reportAdminError('save-project', err, 'Could not save project.'));
    } finally {
      setBusyAction(false);
    }
  }

  async function toggleProjectVisibility(project) {
    const nextVisible = project.visible === false;
    setBusyAction(true);
    markSaveState('projects', 'saving');
    try {
      await updateDoc(doc(db, 'projects', project.id), { visible: nextVisible });
      setProjects((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, visible: nextVisible } : p))
      );
      markSaveState('projects', 'saved');
      pushToast('success', nextVisible ? 'Project is now visible.' : 'Project hidden from portfolio.');
    } catch (err) {
      markSaveState('projects', 'error');
      pushToast('error', reportAdminError('toggle-project', err, 'Could not update project visibility.'));
    } finally {
      setBusyAction(false);
    }
  }

  function requestDeleteDoc(collectionName, id, label, setter, sectionKey, itemType, onAfter) {
    setConfirmModal({
      title: `Delete ${itemType}`,
      message: `Are you sure you want to permanently delete "${label}"?`,
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: async () => {
        setConfirmModal((m) => (m ? { ...m, busy: true } : null));
        try {
          await deleteDoc(doc(db, collectionName, id));
          setter((prev) => prev.filter((item) => item.id !== id));
          if (sectionKey !== 'messages') {
            broadcastContentUpdate();
          }
          if (onAfter) onAfter();
          if (sectionKey !== 'messages') {
            markSaveState(sectionKey, 'saved');
          }
          pushToast('success', `"${label}" deleted.`);
        } catch (err) {
          pushToast('error', reportAdminError(`delete:${collectionName}`, err, 'Could not delete item.'));
        } finally {
          setConfirmModal(null);
        }
      },
    });
  }

  // Skills CRUD
  async function handleAddSkill(e) {
    e.preventDefault();
    const name = newSkill.name.trim();
    if (!name) {
      pushToast('error', 'Please enter a skill name.');
      return;
    }
    setBusyAction(true);
    markSaveState('skills', 'saving');
    try {
      const payload = {
        name,
        tag: newSkill.tag.trim(),
        icon: newSkill.icon.trim(),
        level: newSkill.level.trim(),
        description: newSkill.description.trim(),
        order: skills.length,
      };
      const created = await addDoc(collection(db, 'skills'), payload);
      setSkills((prev) => [...prev, { id: created.id, ...payload }]);
      setNewSkill({ name: '', tag: '', icon: '', level: '', description: '' });
      broadcastContentUpdate();
      markSaveState('skills', 'saved');
      pushToast('success', 'Skill added.');
    } catch (err) {
      markSaveState('skills', 'error');
      pushToast('error', reportAdminError('add-skill', err, 'Could not add skill.'));
    } finally {
      setBusyAction(false);
    }
  }

  async function saveEditedSkill(skillId) {
    const name = editingSkillDraft.name.trim();
    if (!name) {
      pushToast('error', 'Skill name cannot be empty.');
      return;
    }
    setBusyAction(true);
    markSaveState('skills', 'saving');
    try {
      const payload = {
        name,
        tag: editingSkillDraft.tag.trim(),
        icon: editingSkillDraft.icon.trim(),
        level: editingSkillDraft.level.trim(),
        description: editingSkillDraft.description.trim(),
      };
      await updateDoc(doc(db, 'skills', skillId), payload);
      setSkills((prev) => prev.map((s) => (s.id === skillId ? { ...s, ...payload } : s)));
      setEditingSkillId('');
      broadcastContentUpdate();
      markSaveState('skills', 'saved');
      pushToast('success', 'Skill updated.');
    } catch (err) {
      markSaveState('skills', 'error');
      pushToast('error', reportAdminError('update-skill', err, 'Could not update skill.'));
    } finally {
      setBusyAction(false);
    }
  }

  // Experience CRUD
  async function saveExperience(e) {
    e.preventDefault();
    if (!expDraft.role.trim() || !expDraft.company.trim()) {
      pushToast('error', 'Role and company are required.');
      return;
    }
    setBusyAction(true);
    markSaveState('experience', 'saving');
    try {
      const payload = {
        role: expDraft.role.trim(),
        company: expDraft.company.trim(),
        period: expDraft.period.trim(),
        location: expDraft.location.trim(),
        summary: expDraft.summary.trim(),
      };
      if (expDraft.id) {
        await updateDoc(doc(db, 'experience', expDraft.id), payload);
        setExperience((prev) => prev.map((x) => (x.id === expDraft.id ? { ...x, ...payload } : x)));
        pushToast('success', 'Experience entry updated.');
      } else {
        const order = experience.length;
        const created = await addDoc(collection(db, 'experience'), { ...payload, order });
        setExperience((prev) => [...prev, { id: created.id, ...payload, order }]);
        pushToast('success', 'Experience entry added.');
      }
      setExpDraft(EMPTY_EXPERIENCE);
      markSaveState('experience', 'saved');
    } catch (err) {
      markSaveState('experience', 'error');
      pushToast('error', reportAdminError('save-experience', err, 'Could not save experience entry.'));
    } finally {
      setBusyAction(false);
    }
  }

  // Services CRUD
  async function saveService(e) {
    e.preventDefault();
    if (!srvDraft.title.trim()) {
      pushToast('error', 'Service title is required.');
      return;
    }
    setBusyAction(true);
    markSaveState('services', 'saving');
    try {
      const payload = {
        title: srvDraft.title.trim(),
        tag: srvDraft.tag.trim(),
        description: srvDraft.description.trim(),
      };
      if (srvDraft.id) {
        await updateDoc(doc(db, 'services', srvDraft.id), payload);
        setServices((prev) => prev.map((x) => (x.id === srvDraft.id ? { ...x, ...payload } : x)));
        pushToast('success', 'Service updated.');
      } else {
        const order = services.length;
        const created = await addDoc(collection(db, 'services'), { ...payload, order });
        setServices((prev) => [...prev, { id: created.id, ...payload, order }]);
        pushToast('success', 'Service added.');
      }
      setSrvDraft(EMPTY_SERVICE);
      markSaveState('services', 'saved');
    } catch (err) {
      markSaveState('services', 'error');
      pushToast('error', reportAdminError('save-service', err, 'Could not save service.'));
    } finally {
      setBusyAction(false);
    }
  }

  // Messages actions
  async function toggleMessageRead(msg) {
    const nextRead = !(msg.read === true || msg.status === 'read');
    setBusyAction(true);
    try {
      await updateDoc(doc(db, 'contactSubmissions', msg.id), {
        read: nextRead,
        status: nextRead ? 'read' : 'new',
      });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id ? { ...m, read: nextRead, status: nextRead ? 'read' : 'new' } : m
        )
      );
      pushToast('success', nextRead ? 'Marked as read.' : 'Marked as unread.');
    } catch (err) {
      pushToast('error', reportAdminError('toggle-message', err, 'Could not update message status.'));
    } finally {
      setBusyAction(false);
    }
  }

  const runSystemChecks = useCallback(async () => {
    setRunningChecks(true);
    const results = [];
    const record = (key, label, ok, detail) => {
      results.push({ key, label, status: ok ? 'pass' : 'fail', detail });
      setSystemChecks([...results]);
    };

    // 1. Firebase env vars loaded
    const envVars = {
      VITE_FIREBASE_API_KEY: (import.meta.env.VITE_FIREBASE_API_KEY || '').trim(),
      VITE_FIREBASE_AUTH_DOMAIN: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim(),
      VITE_FIREBASE_PROJECT_ID: (import.meta.env.VITE_FIREBASE_PROJECT_ID || '').trim(),
      VITE_FIREBASE_STORAGE_BUCKET: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '').trim(),
      VITE_FIREBASE_MESSAGING_SENDER_ID: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim(),
      VITE_FIREBASE_APP_ID: (import.meta.env.VITE_FIREBASE_APP_ID || '').trim(),
    };
    const missingEnv = Object.entries(envVars)
      .filter(([, val]) => !val)
      .map(([name]) => name);
    const validBucketFormat = /\.(firebasestorage\.app|appspot\.com)$/i.test(
      envVars.VITE_FIREBASE_STORAGE_BUCKET
    );
    if (missingEnv.length === 0 && validBucketFormat && firebaseReady) {
      record(
        'env',
        'Firebase env vars loaded',
        true,
        `Project: ${envVars.VITE_FIREBASE_PROJECT_ID} · Bucket: ${envVars.VITE_FIREBASE_STORAGE_BUCKET}`
      );
    } else {
      const reasons = [];
      if (missingEnv.length) reasons.push(`Missing: ${missingEnv.join(', ')}`);
      if (!validBucketFormat) {
        reasons.push(
          `Invalid VITE_FIREBASE_STORAGE_BUCKET "${envVars.VITE_FIREBASE_STORAGE_BUCKET || '(empty)'}" (must end with .firebasestorage.app or .appspot.com)`
        );
      }
      record('env', 'Firebase env vars loaded', false, reasons.join(' · '));
    }

    // 2. Signed-in UID
    const currentUser = auth?.currentUser || null;
    if (currentUser?.uid) {
      record(
        'uid',
        'Signed-in UID',
        true,
        `${currentUser.uid}${currentUser.email ? ` (${currentUser.email})` : ''}`
      );
    } else {
      record('uid', 'Signed-in UID', false, 'No authenticated Firebase user found.');
    }

    // 3. admins/{uid} exists & active
    if (!db || !currentUser?.uid) {
      record('admin-doc', 'admins/{uid} document exists & active', false, 'Skipped (no Firestore or UID).');
    } else {
      try {
        const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid));
        if (!adminSnap.exists()) {
          record(
            'admin-doc',
            'admins/{uid} document exists & active',
            false,
            `Document admins/${currentUser.uid} does not exist.`
          );
        } else if (adminSnap.data()?.active === false) {
          record(
            'admin-doc',
            'admins/{uid} document exists & active',
            false,
            `Document admins/${currentUser.uid} has active: false.`
          );
        } else {
          record(
            'admin-doc',
            'admins/{uid} document exists & active',
            true,
            `admins/${currentUser.uid} exists (active !== false)`
          );
        }
      } catch (err) {
        console.error('[SystemCheck:admins]', err?.code, err?.message, err);
        record(
          'admin-doc',
          'admins/{uid} document exists & active',
          false,
          `[${err?.code || 'error'}] ${err?.message || 'Read failed'}`
        );
      }
    }

    // 4. Firestore read
    if (!db) {
      record('fs-read', 'Firestore read', false, 'Firestore client is not initialized.');
    } else {
      try {
        const snap = await getDoc(doc(db, 'siteSettings', 'content'));
        record(
          'fs-read',
          'Firestore read',
          true,
          `Read siteSettings/content (${snap.exists() ? 'exists' : 'not yet created'})`
        );
      } catch (err) {
        console.error('[SystemCheck:fs-read]', err?.code, err?.message, err);
        record('fs-read', 'Firestore read', false, `[${err?.code || 'error'}] ${err?.message || 'Read failed'}`);
      }
    }

    // 5. Firestore test write & delete
    if (!db || !currentUser?.uid) {
      record('fs-write', 'Firestore test write & delete', false, 'Skipped (no Firestore or UID).');
    } else {
      const probeRef = doc(db, 'siteSettings', '_healthcheck');
      try {
        await setDoc(probeRef, { checkedAt: Date.now(), uid: currentUser.uid }, { merge: true });
        await deleteDoc(probeRef);
        record('fs-write', 'Firestore test write & delete', true, 'Wrote and deleted siteSettings/_healthcheck.');
      } catch (err) {
        console.error('[SystemCheck:fs-write]', err?.code, err?.message, err);
        record(
          'fs-write',
          'Firestore test write & delete',
          false,
          `[${err?.code || 'error'}] ${err?.message || 'Write/delete rejected'}`
        );
      }
    }

    // 6. Storage test upload & delete in portfolio/_healthcheck/
    if (!storage || !currentUser?.uid) {
      record('storage-rw', 'Storage upload & delete (portfolio/_healthcheck/)', false, 'Skipped (Storage or UID missing).');
    } else {
      const probePath = `portfolio/_healthcheck/probe-${Date.now()}.png`;
      try {
        const pngBytes = Uint8Array.from(
          atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='),
          (c) => c.charCodeAt(0)
        );
        const blob = new Blob([pngBytes], { type: 'image/png' });
        await uploadFile(probePath, blob, undefined, { contentType: 'image/png' });
        await deleteObject(ref(storage, probePath));
        record(
          'storage-rw',
          'Storage upload & delete (portfolio/_healthcheck/)',
          true,
          `Uploaded & deleted ${probePath}`
        );
      } catch (err) {
        console.error('[SystemCheck:storage]', err?.code, err?.message, err);
        record(
          'storage-rw',
          'Storage upload & delete (portfolio/_healthcheck/)',
          false,
          `[${err?.code || 'error'}] ${err?.message || 'Storage test failed'}`
        );
      }
    }

    setRunningChecks(false);
  }, []);

  const unreadCount = useMemo(
    () => messages.filter((m) => m.read !== true && m.status !== 'read').length,
    [messages]
  );

  const visibleMessages = useMemo(() => {
    if (messageFilter === 'unread') {
      return messages.filter((m) => m.read !== true && m.status !== 'read');
    }
    return messages;
  }, [messages, messageFilter]);

  if (checking) {
    return (
      <div className="admin-screen">
        <div className="admin-loading-box">
          <Loader2 size={22} className="spin" />
          <span>Checking admin session…</span>
        </div>
      </div>
    );
  }

  if (!firebaseReady) {
    return (
      <div className="admin-screen">
        <div className="admin-login">
          <Link to="/" className="admin-back">
            <ArrowLeft size={15} /> Portfolio
          </Link>
          <span className="admin-kicker">RAJKUMAR / CONTROL ROOM</span>
          <h1>Firebase setup required</h1>
          <p>
            Add your Firebase web configuration and ImageKit.io credentials to <code>.env</code>,
            enable Email/Password Authentication, and configure Firestore. See README.md.
          </p>
        </div>
      </div>
    );
  }

  if (!user || !allowed) {
    return (
      <div className="admin-screen">
        <form className="admin-login" onSubmit={handleLogin} noValidate>
          <Link to="/" className="admin-back">
            <ArrowLeft size={15} /> Portfolio
          </Link>
          <span className="admin-kicker">RAJKUMAR / CONTROL ROOM</span>
          <h1>
            Admin <em>access.</em>
          </h1>
          <p>Sign in with your authorized Firebase admin account.</p>

          <label>
            Email
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={loggingIn}
            />
          </label>
          <label>
            Password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loggingIn}
            />
          </label>

          <button className="button button-light" type="submit" disabled={loggingIn}>
            {loggingIn ? (
              <>
                <Loader2 size={16} className="spin" /> Signing in…
              </>
            ) : (
              <>
                Sign in <ArrowLeft className="rotate-icon" size={16} />
              </>
            )}
          </button>

          {authError && <p className="admin-error">{authError}</p>}
          {user && notListed && !authError && (
            <div className="admin-error-box">
              <p className="admin-error">
                Signed in as <strong>{user.email}</strong>, but this account is not active in the{' '}
                <code>admins</code> collection.
              </p>
              <button
                type="button"
                className="button button-ghost"
                onClick={performLogout}
                disabled={loggingOut}
              >
                <LogOut size={14} /> Switch account
              </button>
            </div>
          )}
        </form>
      </div>
    );
  }

  const navTabs = [
    { id: 'hero', Icon: Sparkles, label: 'Hero', dirty: tab === 'hero' && (isProfileDirty || isContentDirty) },
    { id: 'about', Icon: UserRound, label: 'About', dirty: tab === 'about' && (isProfileDirty || isContentDirty) },
    { id: 'skills', Icon: LayoutDashboard, label: 'Skills', dirty: tab === 'skills' && isContentDirty },
    { id: 'experience', Icon: Briefcase, label: 'Experience', dirty: isExpDraftDirty },
    { id: 'services', Icon: Wrench, label: 'Services', dirty: isSrvDraftDirty },
    { id: 'projects', Icon: FolderKanban, label: 'Projects', dirty: isProjectDraftDirty },
    { id: 'contact', Icon: Phone, label: 'Contact & Socials', dirty: tab === 'contact' && (isContentDirty || isContactEmailDirty) },
    { id: 'branding', Icon: ImageIcon, label: 'Branding', dirty: isBrandingDirty },
    { id: 'resume', Icon: FileText, label: 'Resume', dirty: false },
    { id: 'seo', Icon: Globe, label: 'Footer & SEO', dirty: tab === 'seo' && isContentDirty },
    { id: 'theme', Icon: Palette, label: 'Theme', dirty: isThemeDirty },
    { id: 'messages', Icon: Mail, label: 'Messages', badge: unreadCount },
    { id: 'diagnostics', Icon: ShieldCheck, label: 'System check', dirty: false },
  ];

  const activeTabMeta = navTabs.find((t) => t.id === tab);
  const loadErrorMsg = loadErrorRaw
    ? mapFirebaseError(loadErrorRaw, 'Could not load dashboard data.')
    : '';

  return (
    <div className={`admin-layout ${previewOpen ? 'with-preview' : ''}`}>
      <aside className="admin-sidebar">
        <Link className="wordmark" to="/">
          <BrandMark logoUrl={branding.logoUrl} brandMark={content.brandMark} alt={profile.name} />
        </Link>
        <span className="admin-kicker">CONTROL ROOM</span>

        <nav className="admin-nav" aria-label="Admin sections">
          {navTabs.map(({ id, Icon, label, dirty, badge }) => (
            <button
              type="button"
              key={id}
              className={tab === id ? 'active' : ''}
              onClick={() => requestTabChange(id)}
            >
              <Icon size={16} />
              <span className="nav-item-label">{label}</span>
              {dirty && <span className="dirty-dot" title="Unsaved changes" />}
              {badge > 0 && <span className="nav-badge">{badge}</span>}
            </button>
          ))}
        </nav>

        <button
          type="button"
          className="admin-logout"
          onClick={requestLogout}
          disabled={loggingOut}
        >
          <LogOut size={16} /> {loggingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </aside>

      <section className="admin-content">
        <div className="admin-top">
          <div>
            <span className="admin-kicker">WEBSITE MANAGEMENT</span>
            <h1>{activeTabMeta?.label || 'Dashboard'}</h1>
          </div>
          <div className="admin-top-actions">
            {hasUnsavedChanges && (
              <span className="unsaved-pill">
                <AlertTriangle size={13} /> Unsaved changes
              </span>
            )}
            <button
              type="button"
              className={`button ${previewOpen ? 'button-light' : 'button-ghost'}`}
              onClick={() => setPreviewOpen((v) => !v)}
            >
              <Monitor size={14} /> {previewOpen ? 'Close preview' : 'Live preview'}
            </button>
            <button
              type="button"
              className="button button-ghost"
              onClick={handleRefresh}
              disabled={loadingData || busyAction}
            >
              <RefreshCw size={14} className={loadingData ? 'spin' : ''} /> Refresh
            </button>
            <Link to={`/?v=${previewVersion}`} target="_blank" rel="noreferrer" className="view-site-link">
              View live site ↗
            </Link>
          </div>
        </div>

        {loadingData ? (
          <div className="admin-panel admin-skeleton">
            <Loader2 size={22} className="spin" />
            <p>Loading your portfolio data…</p>
          </div>
        ) : loadErrorMsg ? (
          <div className="admin-panel admin-empty-state">
            <AlertTriangle size={24} />
            <h2>Could not load data</h2>
            <p>{loadErrorMsg}</p>
            <button type="button" className="button button-light" onClick={handleRefresh}>
              <RefreshCw size={15} /> Retry
            </button>
          </div>
        ) : (
          <>
            {tab === 'hero' && (
              <form className="admin-panel admin-panel-wide" onSubmit={handleSaveHero}>
                <div className="panel-head">
                  <div>
                    <h2>Hero section & portrait</h2>
                    <p>Edits <code>profile/main</code> and hero copy in <code>siteSettings/content</code>.</p>
                  </div>
                  <SaveBadge state={saveStates.hero} />
                </div>

                <label className="toggle-row">
                  <span>Show availability badge in hero</span>
                  <input
                    type="checkbox"
                    checked={Boolean(content.availabilityEnabled)}
                    onChange={(e) =>
                      setContent({ ...content, availabilityEnabled: e.target.checked })
                    }
                    disabled={busyAction}
                  />
                </label>

                <div className="form-grid-2">
                  <label>
                    Availability badge text
                    <input
                      value={content.availabilityText}
                      onChange={(e) => setContent({ ...content, availabilityText: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Hero top kicker when toggled on</small>
                  </label>
                  <label>
                    Location (optional)
                    <input
                      value={profile.location || ''}
                      placeholder="e.g. Bengaluru, India"
                      onChange={(e) => setProfile({ ...profile, location: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Hero top kicker (hidden when empty)</small>
                  </label>
                  <label>
                    Background outline word
                    <input
                      value={content.outlineWord}
                      onChange={(e) => setContent({ ...content, outlineWord: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Hero background behind portrait</small>
                  </label>
                  <label>
                    Display name *
                    <input
                      required
                      value={profile.name}
                      onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Large Hero heading behind portrait</small>
                  </label>
                  <label>
                    Professional role *
                    <input
                      required
                      value={profile.role}
                      onChange={(e) => setProfile({ ...profile, role: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Hero typing headline (first item)</small>
                  </label>
                  <label>
                    Eyebrow text (above role)
                    <input
                      value={content.heroEyebrowPrefix}
                      onChange={(e) => setContent({ ...content, heroEyebrowPrefix: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Hero eyebrow above typed role</small>
                  </label>
                  <label>
                    Scroll cue text
                    <input
                      value={content.scrollCueText}
                      onChange={(e) => setContent({ ...content, scrollCueText: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Hero bottom-right scroll link (desktop)</small>
                  </label>
                  <label>
                    Floating tag (top right)
                    <input
                      value={content.floatTagTop}
                      onChange={(e) => setContent({ ...content, floatTagTop: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Hero floating badge top-right</small>
                  </label>
                  <label>
                    Floating tag (bottom right)
                    <input
                      value={content.floatTagBottom}
                      onChange={(e) => setContent({ ...content, floatTagBottom: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Hero floating badge bottom-right</small>
                  </label>
                  <label>
                    Primary CTA label
                    <input
                      value={content.heroPrimaryCta}
                      onChange={(e) => setContent({ ...content, heroPrimaryCta: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Hero primary yellow button (#projects)</small>
                  </label>
                  <label>
                    Secondary CTA label
                    <input
                      value={content.heroSecondaryCta}
                      onChange={(e) => setContent({ ...content, heroSecondaryCta: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Hero secondary link (#contact)</small>
                  </label>
                </div>

                <div className="sub-card">
                  <label>
                    Extra typing roles (optional — cycles after primary role)
                    <div className="inline-add-row">
                      <input
                        value={extraRoleDraft}
                        placeholder="e.g. Creative Web Engineer"
                        onChange={(e) => setExtraRoleDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const clean = extraRoleDraft.trim();
                            if (!clean) return;
                            const nextRoles = [...(Array.isArray(profile.roles) ? profile.roles : []), clean];
                            setProfile({ ...profile, roles: nextRoles });
                            setExtraRoleDraft('');
                          }
                        }}
                        disabled={busyAction}
                      />
                      <button
                        type="button"
                        className="button button-ghost"
                        onClick={() => {
                          const clean = extraRoleDraft.trim();
                          if (!clean) return;
                          const nextRoles = [...(Array.isArray(profile.roles) ? profile.roles : []), clean];
                          setProfile({ ...profile, roles: nextRoles });
                          setExtraRoleDraft('');
                        }}
                        disabled={busyAction || !extraRoleDraft.trim()}
                      >
                        <Plus size={14} /> Add role
                      </button>
                    </div>
                  </label>

                  {Array.isArray(profile.roles) && profile.roles.length > 0 && (
                    <div className="roles-chip-list">
                      {profile.roles.map((item, idx) => (
                        <div className="role-edit-row" key={`${idx}-${item}`}>
                          <input
                            value={item}
                            aria-label={`Extra role ${idx + 1}`}
                            onChange={(e) => {
                              const next = [...profile.roles];
                              next[idx] = e.target.value;
                              setProfile({ ...profile, roles: next });
                            }}
                            disabled={busyAction}
                          />
                          <button
                            type="button"
                            className="icon-btn danger-text"
                            title="Remove role"
                            aria-label={`Remove role ${item}`}
                            onClick={() => {
                              const next = profile.roles.filter((_, i) => i !== idx);
                              setProfile({ ...profile, roles: next });
                            }}
                            disabled={busyAction}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="sub-card form-grid-3">
                  <label>
                    Typing speed (ms / char)
                    <input
                      type="number"
                      min="15"
                      max="300"
                      value={content.heroTypingSpeed ?? 65}
                      onChange={(e) =>
                        setContent({ ...content, heroTypingSpeed: e.target.value })
                      }
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Delete speed (ms / char)
                    <input
                      type="number"
                      min="10"
                      max="200"
                      value={content.heroDeleteSpeed ?? 35}
                      onChange={(e) =>
                        setContent({ ...content, heroDeleteSpeed: e.target.value })
                      }
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Pause between items (ms)
                    <input
                      type="number"
                      min="300"
                      max="8000"
                      value={content.heroTypingPause ?? 1500}
                      onChange={(e) =>
                        setContent({ ...content, heroTypingPause: e.target.value })
                      }
                      disabled={busyAction}
                    />
                  </label>
                </div>

                <label>
                  Hero introduction
                  <textarea
                    rows="3"
                    value={profile.intro}
                    onChange={(e) => setProfile({ ...profile, intro: e.target.value })}
                    disabled={busyAction}
                  />
                </label>

                <div className="upload-row">
                  <label>
                    Portrait image URL (optional — defaults to built-in portrait if empty)
                    <input
                      value={profile.photoUrl}
                      placeholder="https://... or leave blank for default"
                      onChange={(e) => {
                        setPhotoPreviewError(false);
                        setProfile({ ...profile, photoUrl: e.target.value });
                      }}
                      disabled={busyAction || uploadSlots.portrait?.pct != null}
                    />
                  </label>

                  <label className="file-upload-label">
                    <span>
                      <Upload size={15} /> Upload new portrait
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleProfilePhotoUpload}
                      disabled={busyAction || uploadSlots.portrait?.pct != null}
                    />
                  </label>

                  <UploadSlotFeedback
                    slot={uploadSlots.portrait}
                    label="Uploading portrait…"
                    onCancel={() => cancelUploadSlot('portrait')}
                    onRetry={() => retryUploadSlot('portrait')}
                    onDismissError={() => dismissUploadError('portrait')}
                  />

                  <div className="preview-row">
                    <img
                      className="admin-preview"
                      src={!photoPreviewError && profile.photoUrl ? profile.photoUrl : '/rajkumar-portrait.png'}
                      alt="Profile preview"
                      onError={() => setPhotoPreviewError(true)}
                    />
                    <div className="preview-meta">
                      <span>{profile.photoUrl ? 'Custom portrait URL' : 'Using default portrait'}</span>
                      {photoPreviewError && (
                        <small className="field-error">
                          Image URL failed to load; showing default fallback preview.
                        </small>
                      )}
                      {profile.photoUrl && (
                        <button
                          type="button"
                          className="button button-ghost"
                          onClick={() => {
                            setPhotoPreviewError(false);
                            setProfile({ ...profile, photoUrl: '' });
                          }}
                          disabled={busyAction}
                        >
                          Clear custom photo
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="panel-actions">
                  <button
                    className="button button-light"
                    type="submit"
                    disabled={busyAction || uploadSlots.portrait?.pct != null}
                  >
                    <Save size={16} /> {busyAction ? 'Saving…' : 'Save hero'}
                  </button>
                  {(isProfileDirty || isContentDirty) && (
                    <button
                      type="button"
                      className="button button-ghost"
                      onClick={() => {
                        setProfile(savedProfile);
                        setContent(savedContent);
                      }}
                      disabled={busyAction}
                    >
                      <RotateCcw size={15} /> Revert
                    </button>
                  )}
                </div>
              </form>
            )}

            {tab === 'about' && (
              <form className="admin-panel admin-panel-wide" onSubmit={handleSaveAbout}>
                <div className="panel-head">
                  <div>
                    <h2>About section</h2>
                    <p>Customize the section label, headline, bio paragraph, and call-to-action.</p>
                  </div>
                  <SaveBadge state={saveStates.about} />
                </div>

                <div className="form-grid-2">
                  <label>
                    Section label
                    <input
                      value={content.aboutLabel}
                      onChange={(e) => setContent({ ...content, aboutLabel: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: About left rail</small>
                  </label>
                  <label>
                    Link text
                    <input
                      value={content.aboutLinkText}
                      onChange={(e) => setContent({ ...content, aboutLinkText: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: About bottom link (#contact)</small>
                  </label>
                  <label>
                    Heading (plain part)
                    <input
                      value={content.aboutHeading}
                      onChange={(e) => setContent({ ...content, aboutHeading: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: About main heading</small>
                  </label>
                  <label>
                    Heading highlight (optional)
                    <input
                      value={content.aboutHeadingAccent}
                      onChange={(e) => setContent({ ...content, aboutHeadingAccent: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: About accented heading suffix</small>
                  </label>
                </div>

                <label>
                  Main about paragraph
                  <textarea
                    rows="5"
                    value={profile.about}
                    onChange={(e) => setProfile({ ...profile, about: e.target.value })}
                    disabled={busyAction}
                  />
                </label>

                <label>
                  Secondary muted line
                  <input
                    value={content.aboutSubtext}
                    onChange={(e) => setContent({ ...content, aboutSubtext: e.target.value })}
                    disabled={busyAction}
                  />
                </label>

                <div className="panel-actions">
                  <button className="button button-light" type="submit" disabled={busyAction}>
                    <Save size={16} /> Save about
                  </button>
                </div>
              </form>
            )}

            {tab === 'skills' && (
              <div className="admin-panel admin-panel-wide">
                <div className="panel-head">
                  <div>
                    <h2>Skills section & items</h2>
                    <p>Section hides automatically on the live site when there are no skills.</p>
                  </div>
                  <SaveBadge state={saveStates.skills} />
                </div>

                <form
                  className="sub-card form-grid-2"
                  onSubmit={(e) => handleSaveSectionMeta('skills', e)}
                >
                  <label>
                    Section label
                    <input
                      value={content.skillsLabel}
                      onChange={(e) => setContent({ ...content, skillsLabel: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Sub-text
                    <input
                      value={content.skillsSubtext}
                      onChange={(e) => setContent({ ...content, skillsSubtext: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Heading (line 1)
                    <input
                      value={content.skillsHeading}
                      onChange={(e) => setContent({ ...content, skillsHeading: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Heading highlight (optional)
                    <input
                      value={content.skillsHeadingAccent}
                      onChange={(e) => setContent({ ...content, skillsHeadingAccent: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <div className="span-2">
                    <button type="submit" className="button button-ghost" disabled={busyAction}>
                      <Save size={14} /> Save section heading
                    </button>
                  </div>
                </form>

                <form className="sub-card skill-add-form" onSubmit={handleAddSkill}>
                  <div className="skill-add-grid">
                    <input
                      placeholder="Skill name (e.g. React.js) *"
                      value={newSkill.name}
                      onChange={(e) => setNewSkill({ ...newSkill, name: e.target.value })}
                      disabled={busyAction}
                    />
                    <input
                      placeholder="Category / tag (e.g. Frontend, 3D)"
                      value={newSkill.tag}
                      onChange={(e) => setNewSkill({ ...newSkill, tag: e.target.value })}
                      disabled={busyAction}
                    />
                    <div className="skill-icon-field">
                      <input
                        placeholder="Icon emoji or URL"
                        value={newSkill.icon}
                        onChange={(e) => setNewSkill({ ...newSkill, icon: e.target.value })}
                        disabled={busyAction || uploadSlots.skillAdd?.pct != null}
                      />
                      <label className="file-upload-label file-upload-compact" title="Upload skill icon">
                        <span>
                          <Upload size={14} /> Icon
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleSkillIconUpload('add', e)}
                          disabled={busyAction || uploadSlots.skillAdd?.pct != null}
                        />
                      </label>
                    </div>
                    <button className="button button-light" type="submit" disabled={busyAction}>
                      <Plus size={16} /> Add
                    </button>
                  </div>
                  <UploadSlotFeedback
                    slot={uploadSlots.skillAdd}
                    label="Uploading skill icon…"
                    onCancel={() => cancelUploadSlot('skillAdd')}
                    onRetry={() => retryUploadSlot('skillAdd')}
                    onDismissError={() => dismissUploadError('skillAdd')}
                  />
                  {isAssetUrl(newSkill.icon) && (
                    <div className="skill-icon-preview">
                      <img src={newSkill.icon} alt="Skill icon preview" className="skill-icon-img" />
                      <small>Uploaded icon ready</small>
                    </div>
                  )}
                  <textarea
                    rows="2"
                    placeholder="Short description shown when this skill card is active or hovered"
                    value={newSkill.description}
                    onChange={(e) => setNewSkill({ ...newSkill, description: e.target.value })}
                    disabled={busyAction}
                  />
                </form>

                {skills.length === 0 ? (
                  <div className="admin-empty-state">
                    <LayoutDashboard size={24} />
                    <p>No skills yet — this section is currently hidden on the live portfolio.</p>
                  </div>
                ) : (
                  <div className="admin-list">
                    {skills.map((s, idx) => (
                      <div
                        key={s.id}
                        className={`admin-list-row ${dragSkillId === s.id ? 'dragging' : ''}`}
                        draggable={!busyAction && editingSkillId !== s.id}
                        onDragStart={() => setDragSkillId(s.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (!dragSkillId || dragSkillId === s.id) return setDragSkillId(null);
                          const from = skills.findIndex((x) => x.id === dragSkillId);
                          const to = skills.findIndex((x) => x.id === s.id);
                          setDragSkillId(null);
                          if (from === -1 || to === -1) return;
                          const copy = [...skills];
                          const [moved] = copy.splice(from, 1);
                          copy.splice(to, 0, moved);
                          persistOrder('skills', copy, setSkills, skills, 'skills');
                        }}
                        onDragEnd={() => setDragSkillId(null)}
                      >
                        {editingSkillId === s.id ? (
                          <div className="skill-edit-card">
                            <div className="skill-edit-row">
                              <input
                                value={editingSkillDraft.name}
                                onChange={(e) =>
                                  setEditingSkillDraft({ ...editingSkillDraft, name: e.target.value })
                                }
                                placeholder="Skill name *"
                                disabled={busyAction}
                              />
                              <input
                                value={editingSkillDraft.tag}
                                onChange={(e) =>
                                  setEditingSkillDraft({ ...editingSkillDraft, tag: e.target.value })
                                }
                                placeholder="Category / tag"
                                disabled={busyAction}
                              />
                              <div className="skill-icon-field">
                                <input
                                  value={editingSkillDraft.icon}
                                  onChange={(e) =>
                                    setEditingSkillDraft({ ...editingSkillDraft, icon: e.target.value })
                                  }
                                  placeholder="Icon emoji or URL"
                                  disabled={busyAction || uploadSlots.skillEdit?.pct != null}
                                />
                                <label className="file-upload-label file-upload-compact" title="Upload skill icon">
                                  <span>
                                    <Upload size={14} /> Icon
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => handleSkillIconUpload('edit', e)}
                                    disabled={busyAction || uploadSlots.skillEdit?.pct != null}
                                  />
                                </label>
                              </div>
                              <div className="row-actions">
                                <button type="button" onClick={() => saveEditedSkill(s.id)} disabled={busyAction}>
                                  <Check size={15} />
                                </button>
                                <button type="button" onClick={() => setEditingSkillId('')} disabled={busyAction}>
                                  <X size={15} />
                                </button>
                              </div>
                            </div>
                            <UploadSlotFeedback
                              slot={uploadSlots.skillEdit}
                              label="Uploading skill icon…"
                              onCancel={() => cancelUploadSlot('skillEdit')}
                              onRetry={() => retryUploadSlot('skillEdit')}
                              onDismissError={() => dismissUploadError('skillEdit')}
                            />
                            <textarea
                              rows="2"
                              value={editingSkillDraft.description}
                              onChange={(e) =>
                                setEditingSkillDraft({
                                  ...editingSkillDraft,
                                  description: e.target.value,
                                })
                              }
                              placeholder="Skill description"
                              disabled={busyAction}
                            />
                          </div>
                        ) : (
                          <>
                            <div className="row-main">
                              <span className="skill-order-num">{String(idx + 1).padStart(2, '0')}</span>
                              <div>
                                <b>
                                  {s.icon &&
                                    (isAssetUrl(s.icon) ? (
                                      <img src={s.icon} alt="" className="skill-icon-img skill-icon-inline" />
                                    ) : (
                                      `${s.icon} `
                                    ))}
                                  {s.name}
                                </b>
                                {(s.tag || s.level || s.description) && (
                                  <small>
                                    {s.tag || s.level ? `Tag: ${s.tag || s.level}` : ''}
                                    {(s.tag || s.level) && s.description ? ' · ' : ''}
                                    {s.description || ''}
                                  </small>
                                )}
                              </div>
                            </div>
                            <div className="row-actions">
                              <button
                                type="button"
                                onClick={() => {
                                  if (idx === 0) return;
                                  const copy = [...skills];
                                  [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                                  persistOrder('skills', copy, setSkills, skills, 'skills');
                                }}
                                disabled={busyAction || idx === 0}
                                aria-label="Move skill up"
                              >
                                <ArrowUp size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (idx === skills.length - 1) return;
                                  const copy = [...skills];
                                  [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                                  persistOrder('skills', copy, setSkills, skills, 'skills');
                                }}
                                disabled={busyAction || idx === skills.length - 1}
                                aria-label="Move skill down"
                              >
                                <ArrowDown size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSkillId(s.id);
                                  setEditingSkillDraft({
                                    name: s.name || '',
                                    tag: s.tag || s.level || '',
                                    icon: s.icon || '',
                                    level: s.level || '',
                                    description: s.description || '',
                                  });
                                }}
                                disabled={busyAction}
                                aria-label="Edit skill"
                              >
                                <Edit3 size={15} />
                              </button>
                              <button
                                type="button"
                                className="danger-btn"
                                onClick={() => requestDeleteDoc('skills', s.id, s.name, setSkills, 'skills', 'skill')}
                                disabled={busyAction}
                                aria-label="Delete skill"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'experience' && (
              <div className="admin-panel admin-panel-wide">
                <div className="panel-head">
                  <div>
                    <h2>Experience (optional)</h2>
                    <p>This section renders on the portfolio only when you add at least one role.</p>
                  </div>
                  <SaveBadge state={saveStates.experience} />
                </div>

                <form
                  className="sub-card form-grid-2"
                  onSubmit={(e) => handleSaveSectionMeta('experience', e)}
                >
                  <label>
                    Section label
                    <input
                      value={content.experienceLabel}
                      onChange={(e) => setContent({ ...content, experienceLabel: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Sub-text
                    <input
                      value={content.experienceSubtext}
                      onChange={(e) => setContent({ ...content, experienceSubtext: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Heading (line 1)
                    <input
                      value={content.experienceHeading}
                      onChange={(e) => setContent({ ...content, experienceHeading: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Heading highlight (optional)
                    <input
                      value={content.experienceHeadingAccent}
                      onChange={(e) =>
                        setContent({ ...content, experienceHeadingAccent: e.target.value })
                      }
                      disabled={busyAction}
                    />
                  </label>
                  <div className="span-2">
                    <button type="submit" className="button button-ghost" disabled={busyAction}>
                      <Save size={14} /> Save section heading
                    </button>
                  </div>
                </form>

                <form className="project-editor" onSubmit={saveExperience}>
                  <label>
                    Role / Title *
                    <input
                      required
                      value={expDraft.role}
                      onChange={(e) => setExpDraft({ ...expDraft, role: e.target.value })}
                      placeholder="Frontend Developer"
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Company / Client *
                    <input
                      required
                      value={expDraft.company}
                      onChange={(e) => setExpDraft({ ...expDraft, company: e.target.value })}
                      placeholder="Studio / Company"
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Period
                    <input
                      value={expDraft.period}
                      onChange={(e) => setExpDraft({ ...expDraft, period: e.target.value })}
                      placeholder="2024 — Present"
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Location
                    <input
                      value={expDraft.location}
                      onChange={(e) => setExpDraft({ ...expDraft, location: e.target.value })}
                      placeholder="Remote / India"
                      disabled={busyAction}
                    />
                  </label>
                  <label className="span-2">
                    Summary
                    <textarea
                      rows="3"
                      value={expDraft.summary}
                      onChange={(e) => setExpDraft({ ...expDraft, summary: e.target.value })}
                      placeholder="Key responsibilities and outcomes..."
                      disabled={busyAction}
                    />
                  </label>
                  <div className="panel-actions span-2">
                    <button type="submit" className="button button-light" disabled={busyAction}>
                      {expDraft.id ? <Save size={15} /> : <Plus size={15} />}
                      {expDraft.id ? 'Update role' : 'Add role'}
                    </button>
                    {isExpDraftDirty && (
                      <button
                        type="button"
                        className="button button-ghost"
                        onClick={() => setExpDraft(EMPTY_EXPERIENCE)}
                        disabled={busyAction}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </form>

                {experience.length === 0 ? (
                  <div className="admin-empty-state">
                    <Briefcase size={24} />
                    <p>No experience entries yet — this section stays hidden on the public site.</p>
                  </div>
                ) : (
                  <div className="admin-list">
                    {experience.map((item, idx) => (
                      <div key={item.id} className="admin-list-row">
                        <div className="row-main">
                          <div>
                            <b>
                              {item.role} — {item.company}
                            </b>
                            <small>
                              {[item.period, item.location].filter(Boolean).join(' · ') || 'No dates'}
                            </small>
                            {item.summary && <small>{item.summary}</small>}
                          </div>
                        </div>
                        <div className="row-actions">
                          <button
                            type="button"
                            onClick={() => {
                              if (idx === 0) return;
                              const copy = [...experience];
                              [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                              persistOrder('experience', copy, setExperience, experience, 'experience');
                            }}
                            disabled={busyAction || idx === 0}
                            aria-label="Move experience up"
                          >
                            <ArrowUp size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (idx === experience.length - 1) return;
                              const copy = [...experience];
                              [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                              persistOrder('experience', copy, setExperience, experience, 'experience');
                            }}
                            disabled={busyAction || idx === experience.length - 1}
                            aria-label="Move experience down"
                          >
                            <ArrowDown size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpDraft({ ...EMPTY_EXPERIENCE, ...item })}
                            disabled={busyAction}
                            aria-label="Edit experience"
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            className="danger-btn"
                            onClick={() =>
                              requestDeleteDoc(
                                'experience',
                                item.id,
                                `${item.role} @ ${item.company}`,
                                setExperience,
                                'experience',
                                'experience entry',
                                () => expDraft.id === item.id && setExpDraft(EMPTY_EXPERIENCE)
                              )
                            }
                            disabled={busyAction}
                            aria-label="Delete experience"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'services' && (
              <div className="admin-panel admin-panel-wide">
                <div className="panel-head">
                  <div>
                    <h2>Services (optional)</h2>
                    <p>This section renders on the portfolio only when you add at least one service.</p>
                  </div>
                  <SaveBadge state={saveStates.services} />
                </div>

                <form
                  className="sub-card form-grid-2"
                  onSubmit={(e) => handleSaveSectionMeta('services', e)}
                >
                  <label>
                    Section label
                    <input
                      value={content.servicesLabel}
                      onChange={(e) => setContent({ ...content, servicesLabel: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Sub-text
                    <input
                      value={content.servicesSubtext}
                      onChange={(e) => setContent({ ...content, servicesSubtext: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Heading (line 1)
                    <input
                      value={content.servicesHeading}
                      onChange={(e) => setContent({ ...content, servicesHeading: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Heading highlight (optional)
                    <input
                      value={content.servicesHeadingAccent}
                      onChange={(e) =>
                        setContent({ ...content, servicesHeadingAccent: e.target.value })
                      }
                      disabled={busyAction}
                    />
                  </label>
                  <div className="span-2">
                    <button type="submit" className="button button-ghost" disabled={busyAction}>
                      <Save size={14} /> Save section heading
                    </button>
                  </div>
                </form>

                <form className="project-editor" onSubmit={saveService}>
                  <label>
                    Service title *
                    <input
                      required
                      value={srvDraft.title}
                      onChange={(e) => setSrvDraft({ ...srvDraft, title: e.target.value })}
                      placeholder="Interactive Web Apps"
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Tag (optional)
                    <input
                      value={srvDraft.tag}
                      onChange={(e) => setSrvDraft({ ...srvDraft, tag: e.target.value })}
                      placeholder="REACT / WEBGL"
                      disabled={busyAction}
                    />
                  </label>
                  <label className="span-2">
                    Description
                    <textarea
                      rows="3"
                      value={srvDraft.description}
                      onChange={(e) => setSrvDraft({ ...srvDraft, description: e.target.value })}
                      placeholder="What you deliver..."
                      disabled={busyAction}
                    />
                  </label>
                  <div className="panel-actions span-2">
                    <button type="submit" className="button button-light" disabled={busyAction}>
                      {srvDraft.id ? <Save size={15} /> : <Plus size={15} />}
                      {srvDraft.id ? 'Update service' : 'Add service'}
                    </button>
                    {isSrvDraftDirty && (
                      <button
                        type="button"
                        className="button button-ghost"
                        onClick={() => setSrvDraft(EMPTY_SERVICE)}
                        disabled={busyAction}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </form>

                {services.length === 0 ? (
                  <div className="admin-empty-state">
                    <Wrench size={24} />
                    <p>No services yet — this section stays hidden on the public site.</p>
                  </div>
                ) : (
                  <div className="admin-list">
                    {services.map((srv, idx) => (
                      <div key={srv.id} className="admin-list-row">
                        <div className="row-main">
                          <div>
                            <b>{srv.title}</b>
                            {srv.tag && <small className="tech-line">{srv.tag}</small>}
                            {srv.description && <small>{srv.description}</small>}
                          </div>
                        </div>
                        <div className="row-actions">
                          <button
                            type="button"
                            onClick={() => {
                              if (idx === 0) return;
                              const copy = [...services];
                              [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                              persistOrder('services', copy, setServices, services, 'services');
                            }}
                            disabled={busyAction || idx === 0}
                            aria-label="Move service up"
                          >
                            <ArrowUp size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (idx === services.length - 1) return;
                              const copy = [...services];
                              [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                              persistOrder('services', copy, setServices, services, 'services');
                            }}
                            disabled={busyAction || idx === services.length - 1}
                            aria-label="Move service down"
                          >
                            <ArrowDown size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSrvDraft({ ...EMPTY_SERVICE, ...srv })}
                            disabled={busyAction}
                            aria-label="Edit service"
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            className="danger-btn"
                            onClick={() =>
                              requestDeleteDoc(
                                'services',
                                srv.id,
                                srv.title,
                                setServices,
                                'services',
                                'service',
                                () => srvDraft.id === srv.id && setSrvDraft(EMPTY_SERVICE)
                              )
                            }
                            disabled={busyAction}
                            aria-label="Delete service"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'projects' && (
              <div className="admin-panel admin-panel-wide">
                <div className="panel-head">
                  <div>
                    <h2>{projectDraft.id ? 'Edit project' : 'Projects section & cards'}</h2>
                    <p>Configure headings, empty-state behavior, and project cards.</p>
                  </div>
                  <SaveBadge state={saveStates.projects} />
                </div>

                <form
                  className="sub-card form-grid-2"
                  onSubmit={(e) => handleSaveSectionMeta('projects', e)}
                >
                  <label>
                    Section label
                    <input
                      value={content.projectsLabel}
                      onChange={(e) => setContent({ ...content, projectsLabel: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Sub-text
                    <input
                      value={content.projectsSubtext}
                      onChange={(e) => setContent({ ...content, projectsSubtext: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Heading (line 1)
                    <input
                      value={content.projectsHeading}
                      onChange={(e) => setContent({ ...content, projectsHeading: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Heading highlight (optional)
                    <input
                      value={content.projectsHeadingAccent}
                      onChange={(e) =>
                        setContent({ ...content, projectsHeadingAccent: e.target.value })
                      }
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Projects header</small>
                  </label>
                  <label>
                    Live button label
                    <input
                      value={content.projectLiveLabel ?? 'Live Demo'}
                      onChange={(e) =>
                        setContent({ ...content, projectLiveLabel: e.target.value })
                      }
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Project card Live URL button</small>
                  </label>
                  <label>
                    GitHub button label
                    <input
                      value={content.projectGithubLabel ?? 'GitHub'}
                      onChange={(e) =>
                        setContent({ ...content, projectGithubLabel: e.target.value })
                      }
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Project card GitHub button</small>
                  </label>
                  <label className="toggle-row span-2">
                    <span>Show Projects section with empty-state message when 0 projects are visible</span>
                    <input
                      type="checkbox"
                      checked={Boolean(content.showProjectsWhenEmpty)}
                      onChange={(e) =>
                        setContent({ ...content, showProjectsWhenEmpty: e.target.checked })
                      }
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Empty-state title
                    <input
                      value={content.projectsEmptyTitle}
                      onChange={(e) =>
                        setContent({ ...content, projectsEmptyTitle: e.target.value })
                      }
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Empty-state message
                    <input
                      value={content.projectsEmptyText}
                      onChange={(e) =>
                        setContent({ ...content, projectsEmptyText: e.target.value })
                      }
                      disabled={busyAction}
                    />
                  </label>
                  <div className="span-2">
                    <button type="submit" className="button button-ghost" disabled={busyAction}>
                      <Save size={14} /> Save section settings
                    </button>
                  </div>
                </form>

                <form className="project-editor" onSubmit={saveProject} noValidate>
                  <label>
                    Project title *
                    <input
                      value={projectDraft.title}
                      onChange={(e) => {
                        setProjectDraft({ ...projectDraft, title: e.target.value });
                        setProjectErrors((prev) => ({ ...prev, title: undefined }));
                      }}
                      disabled={busyAction}
                      placeholder="e.g. Interactive 3D Portfolio"
                    />
                    {projectErrors.title && <small className="field-error">{projectErrors.title}</small>}
                  </label>

                  <label>
                    Technologies (comma separated)
                    <input
                      value={projectDraft.technologiesText}
                      onChange={(e) =>
                        setProjectDraft({ ...projectDraft, technologiesText: e.target.value })
                      }
                      disabled={busyAction}
                      placeholder="React, Three.js, Firebase"
                    />
                  </label>

                  <label className="span-2">
                    Description
                    <textarea
                      rows="3"
                      value={projectDraft.description}
                      onChange={(e) => {
                        setProjectDraft({ ...projectDraft, description: e.target.value });
                        setProjectErrors((prev) => ({ ...prev, description: undefined }));
                      }}
                      disabled={busyAction}
                      placeholder="Short summary of what it does and what you built."
                    />
                    {projectErrors.description && (
                      <small className="field-error">{projectErrors.description}</small>
                    )}
                  </label>

                  <label>
                    Cover image URL
                    <input
                      value={projectDraft.imageUrl}
                      onChange={(e) => {
                        setProjectDraft({ ...projectDraft, imageUrl: e.target.value });
                        setProjectErrors((prev) => ({ ...prev, imageUrl: undefined }));
                      }}
                      disabled={busyAction || uploadSlots.project?.pct != null}
                      placeholder="https://..."
                    />
                    {projectErrors.imageUrl && (
                      <small className="field-error">{projectErrors.imageUrl}</small>
                    )}
                  </label>

                  <label className="file-upload-label">
                    <span>
                      <Upload size={15} /> Or upload cover image
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleProjectUpload}
                      disabled={busyAction || uploadSlots.project?.pct != null}
                    />
                  </label>

                  <div className="span-2">
                    <UploadSlotFeedback
                      slot={uploadSlots.project}
                      label="Uploading cover image…"
                      onCancel={() => cancelUploadSlot('project')}
                      onRetry={() => retryUploadSlot('project')}
                      onDismissError={() => dismissUploadError('project')}
                    />
                  </div>

                  {projectDraft.imageUrl && (
                    <div className="project-preview-wrap span-2">
                      <img src={projectDraft.imageUrl} alt="Project cover preview" />
                    </div>
                  )}

                  <label>
                    Live URL
                    <input
                      value={projectDraft.liveUrl}
                      onChange={(e) => {
                        setProjectDraft({ ...projectDraft, liveUrl: e.target.value });
                        setProjectErrors((prev) => ({ ...prev, liveUrl: undefined }));
                      }}
                      disabled={busyAction}
                      placeholder="https://..."
                    />
                    {projectErrors.liveUrl && (
                      <small className="field-error">{projectErrors.liveUrl}</small>
                    )}
                  </label>

                  <label>
                    GitHub URL
                    <input
                      value={projectDraft.githubUrl}
                      onChange={(e) => {
                        setProjectDraft({ ...projectDraft, githubUrl: e.target.value });
                        setProjectErrors((prev) => ({ ...prev, githubUrl: undefined }));
                      }}
                      disabled={busyAction}
                      placeholder="https://github.com/..."
                    />
                    {projectErrors.githubUrl && (
                      <small className="field-error">{projectErrors.githubUrl}</small>
                    )}
                  </label>

                  <div className="panel-actions span-2">
                    <button
                      type="submit"
                      className="button button-light"
                      disabled={busyAction || uploadSlots.project?.pct != null}
                    >
                      {projectDraft.id ? <Save size={16} /> : <Plus size={16} />}
                      {projectDraft.id ? 'Update project' : 'Add project'}
                    </button>
                    {isProjectDraftDirty && (
                      <button
                        type="button"
                        className="button button-ghost"
                        onClick={() => {
                          setProjectDraft(EMPTY_PROJECT);
                          setProjectErrors({});
                        }}
                        disabled={busyAction}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </form>

                {projects.length === 0 ? (
                  <div className="admin-empty-state">
                    <FolderKanban size={24} />
                    <p>No projects added yet. Add a project above to display this section.</p>
                  </div>
                ) : (
                  <div className="admin-list project-admin-list">
                    {projects.map((p, idx) => (
                      <div
                        key={p.id}
                        className={`admin-list-row ${dragProjectId === p.id ? 'dragging' : ''}`}
                        draggable={!busyAction}
                        onDragStart={() => setDragProjectId(p.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (!dragProjectId || dragProjectId === p.id) return setDragProjectId(null);
                          const from = projects.findIndex((x) => x.id === dragProjectId);
                          const to = projects.findIndex((x) => x.id === p.id);
                          setDragProjectId(null);
                          if (from === -1 || to === -1) return;
                          const copy = [...projects];
                          const [moved] = copy.splice(from, 1);
                          copy.splice(to, 0, moved);
                          persistOrder('projects', copy, setProjects, projects, 'projects');
                        }}
                        onDragEnd={() => setDragProjectId(null)}
                      >
                        <div className="row-main">
                          {p.imageUrl && <img className="row-thumb" src={p.imageUrl} alt="" />}
                          <div>
                            <div className="row-title-line">
                              <b>{p.title}</b>
                              <span className={`status-pill ${p.visible === false ? 'hidden' : 'visible'}`}>
                                {p.visible === false ? 'Hidden' : 'Visible'}
                              </span>
                            </div>
                            <small>{p.description || 'No description'}</small>
                            {Array.isArray(p.technologies) && p.technologies.length > 0 && (
                              <small className="tech-line">{p.technologies.join(' · ')}</small>
                            )}
                          </div>
                        </div>

                        <div className="row-actions">
                          <button
                            type="button"
                            onClick={() => {
                              if (idx === 0) return;
                              const copy = [...projects];
                              [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                              persistOrder('projects', copy, setProjects, projects, 'projects');
                            }}
                            disabled={busyAction || idx === 0}
                            aria-label="Move project up"
                          >
                            <ArrowUp size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (idx === projects.length - 1) return;
                              const copy = [...projects];
                              [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                              persistOrder('projects', copy, setProjects, projects, 'projects');
                            }}
                            disabled={busyAction || idx === projects.length - 1}
                            aria-label="Move project down"
                          >
                            <ArrowDown size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleProjectVisibility(p)}
                            disabled={busyAction}
                            aria-label={p.visible === false ? 'Show project' : 'Hide project'}
                          >
                            {p.visible === false ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setProjectErrors({});
                              setProjectDraft({
                                id: p.id,
                                title: p.title || '',
                                description: p.description || '',
                                imageUrl: p.imageUrl || '',
                                liveUrl: p.liveUrl || '',
                                githubUrl: p.githubUrl || '',
                                technologiesText: Array.isArray(p.technologies)
                                  ? p.technologies.join(', ')
                                  : '',
                                visible: p.visible !== false,
                              });
                            }}
                            disabled={busyAction}
                            aria-label="Edit project"
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            className="danger-btn"
                            onClick={() =>
                              requestDeleteDoc(
                                'projects',
                                p.id,
                                p.title || 'this project',
                                setProjects,
                                'projects',
                                'project',
                                () => projectDraft.id === p.id && setProjectDraft(EMPTY_PROJECT)
                              )
                            }
                            disabled={busyAction}
                            aria-label="Delete project"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'contact' && (
              <div className="admin-panel admin-panel-wide">
                <div className="panel-head">
                  <div>
                    <h2>Contact & socials</h2>
                    <p>Customize contact details, form labels, and add, update, or remove social handles.</p>
                  </div>
                  <SaveBadge state={saveStates.contact} />
                </div>

                <form className="sub-card" onSubmit={(e) => handleSaveSectionMeta('contact', e)}>
                  <div className="form-grid-2">
                    <label>
                      Section label
                      <input
                        value={content.contactLabel}
                        onChange={(e) => setContent({ ...content, contactLabel: e.target.value })}
                        disabled={busyAction}
                      />
                    </label>
                    <label>
                      Contact email (stored in siteSettings/contact)
                      <input
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="you@domain.com"
                        disabled={busyAction}
                      />
                    </label>
                    <label>
                      Heading (plain part)
                      <input
                        value={content.contactHeading}
                        onChange={(e) => setContent({ ...content, contactHeading: e.target.value })}
                        disabled={busyAction}
                      />
                    </label>
                    <label>
                      Heading highlight (optional)
                      <input
                        value={content.contactHeadingAccent}
                        onChange={(e) =>
                          setContent({ ...content, contactHeadingAccent: e.target.value })
                        }
                        disabled={busyAction}
                      />
                    </label>
                    <label className="span-2">
                      Contact intro copy
                      <textarea
                        rows="2"
                        value={content.contactBlurb}
                        onChange={(e) => setContent({ ...content, contactBlurb: e.target.value })}
                        disabled={busyAction}
                      />
                      <small className="field-hint">Shown in: Contact section left column</small>
                    </label>
                    <label>
                      Email button label
                      <input
                        value={content.contactEmailBtnText ?? 'Email me'}
                        onChange={(e) =>
                          setContent({ ...content, contactEmailBtnText: e.target.value })
                        }
                        disabled={busyAction}
                      />
                      <small className="field-hint">Shown in: Contact section Email button</small>
                    </label>
                    <label>
                      Copy email button label
                      <input
                        value={content.contactCopyBtnText ?? 'Copy email'}
                        onChange={(e) =>
                          setContent({ ...content, contactCopyBtnText: e.target.value })
                        }
                        disabled={busyAction}
                      />
                      <small className="field-hint">Shown in: Contact section Copy button</small>
                    </label>
                    <label>
                      Name field label
                      <input
                        value={content.contactFormNameLabel}
                        onChange={(e) =>
                          setContent({ ...content, contactFormNameLabel: e.target.value })
                        }
                        disabled={busyAction}
                      />
                    </label>
                    <label>
                      Name placeholder
                      <input
                        value={content.contactFormNamePlaceholder}
                        onChange={(e) =>
                          setContent({ ...content, contactFormNamePlaceholder: e.target.value })
                        }
                        disabled={busyAction}
                      />
                    </label>
                    <label>
                      Email field label
                      <input
                        value={content.contactFormEmailLabel}
                        onChange={(e) =>
                          setContent({ ...content, contactFormEmailLabel: e.target.value })
                        }
                        disabled={busyAction}
                      />
                    </label>
                    <label>
                      Email placeholder
                      <input
                        value={content.contactFormEmailPlaceholder}
                        onChange={(e) =>
                          setContent({ ...content, contactFormEmailPlaceholder: e.target.value })
                        }
                        disabled={busyAction}
                      />
                    </label>
                    <label>
                      Subject field label
                      <input
                        value={content.contactFormSubjectLabel}
                        onChange={(e) =>
                          setContent({ ...content, contactFormSubjectLabel: e.target.value })
                        }
                        disabled={busyAction}
                      />
                    </label>
                    <label>
                      Subject placeholder
                      <input
                        value={content.contactFormSubjectPlaceholder}
                        onChange={(e) =>
                          setContent({ ...content, contactFormSubjectPlaceholder: e.target.value })
                        }
                        disabled={busyAction}
                      />
                    </label>
                    <label>
                      Message field label
                      <input
                        value={content.contactFormMessageLabel}
                        onChange={(e) =>
                          setContent({ ...content, contactFormMessageLabel: e.target.value })
                        }
                        disabled={busyAction}
                      />
                    </label>
                    <label>
                      Message placeholder
                      <input
                        value={content.contactFormMessagePlaceholder}
                        onChange={(e) =>
                          setContent({ ...content, contactFormMessagePlaceholder: e.target.value })
                        }
                        disabled={busyAction}
                      />
                    </label>
                    <label>
                      Submit button text
                      <input
                        value={content.contactFormSubmitText}
                        onChange={(e) =>
                          setContent({ ...content, contactFormSubmitText: e.target.value })
                        }
                        disabled={busyAction}
                      />
                    </label>
                    <label>
                      Sending status text
                      <input
                        value={content.contactFormSendingText}
                        onChange={(e) =>
                          setContent({ ...content, contactFormSendingText: e.target.value })
                        }
                        disabled={busyAction}
                      />
                    </label>
                    <label>
                      Success status message
                      <input
                        value={content.contactFormSuccessText}
                        onChange={(e) =>
                          setContent({ ...content, contactFormSuccessText: e.target.value })
                        }
                        disabled={busyAction}
                      />
                    </label>
                    <label>
                      Error status message
                      <input
                        value={content.contactFormErrorText}
                        onChange={(e) =>
                          setContent({ ...content, contactFormErrorText: e.target.value })
                        }
                        disabled={busyAction}
                      />
                    </label>
                    <div className="span-2">
                      <button className="button button-light" type="submit" disabled={busyAction}>
                        <Save size={16} /> Save contact settings
                      </button>
                    </div>
                  </div>
                </form>

                <div className="panel-head">
                  <div>
                    <h2>Social handles</h2>
                    <p>Add, edit, reorder, or remove social links shown in the contact section.</p>
                  </div>
                </div>

                <form className="social-add-grid" onSubmit={handleAddSocial}>
                  <select
                    value={newSocial.platform}
                    onChange={(e) => {
                      const platform = e.target.value;
                      const labels = {
                        github: 'GitHub',
                        linkedin: 'LinkedIn',
                        instagram: 'Instagram',
                        x: 'X',
                        youtube: 'YouTube',
                        website: 'Website',
                      };
                      setNewSocial({
                        ...newSocial,
                        platform,
                        label: labels[platform] || newSocial.label,
                      });
                    }}
                    disabled={busyAction}
                  >
                    <option value="github">GitHub</option>
                    <option value="linkedin">LinkedIn</option>
                    <option value="instagram">Instagram</option>
                    <option value="x">X / Twitter</option>
                    <option value="youtube">YouTube</option>
                    <option value="website">Website / Other</option>
                  </select>
                  <input
                    placeholder="Display label *"
                    value={newSocial.label}
                    onChange={(e) => setNewSocial({ ...newSocial, label: e.target.value })}
                    disabled={busyAction}
                  />
                  <input
                    placeholder="Profile URL (https://...) *"
                    value={newSocial.url}
                    onChange={(e) => setNewSocial({ ...newSocial, url: e.target.value })}
                    disabled={busyAction}
                  />
                  <button className="button button-light" type="submit" disabled={busyAction}>
                    <Plus size={16} /> Add
                  </button>
                </form>

                {(content.socialLinks || []).length === 0 ? (
                  <div className="admin-empty-state">
                    <Globe size={24} />
                    <p>No social handles added yet. Add your profiles above.</p>
                  </div>
                ) : (
                  <div className="admin-list">
                    {(content.socialLinks || []).map((item, idx) => (
                      <div key={item.id} className="admin-list-row">
                        {editingSocialId === item.id ? (
                          <div className="social-edit-row">
                            <select
                              value={editingSocialDraft.platform}
                              onChange={(e) =>
                                setEditingSocialDraft({
                                  ...editingSocialDraft,
                                  platform: e.target.value,
                                })
                              }
                              disabled={busyAction}
                            >
                              <option value="github">GitHub</option>
                              <option value="linkedin">LinkedIn</option>
                              <option value="instagram">Instagram</option>
                              <option value="x">X / Twitter</option>
                              <option value="youtube">YouTube</option>
                              <option value="website">Website / Other</option>
                            </select>
                            <input
                              value={editingSocialDraft.label}
                              onChange={(e) =>
                                setEditingSocialDraft({
                                  ...editingSocialDraft,
                                  label: e.target.value,
                                })
                              }
                              placeholder="Label"
                              disabled={busyAction}
                            />
                            <input
                              value={editingSocialDraft.url}
                              onChange={(e) =>
                                setEditingSocialDraft({
                                  ...editingSocialDraft,
                                  url: e.target.value,
                                })
                              }
                              placeholder="https://..."
                              disabled={busyAction}
                            />
                            <div className="row-actions">
                              <button
                                type="button"
                                onClick={() => handleSaveEditedSocial(item.id)}
                                disabled={busyAction}
                                aria-label="Save social link"
                              >
                                <Check size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSocialId('')}
                                disabled={busyAction}
                                aria-label="Cancel edit"
                              >
                                <X size={15} />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="row-main">
                              <span className="skill-order-num">{String(idx + 1).padStart(2, '0')}</span>
                              <div>
                                <b>{item.label}</b>
                                <small>{item.url}</small>
                              </div>
                            </div>
                            <div className="row-actions">
                              <button
                                type="button"
                                onClick={() => handleMoveSocial(idx, -1)}
                                disabled={busyAction || idx === 0}
                                aria-label="Move social up"
                              >
                                <ArrowUp size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveSocial(idx, 1)}
                                disabled={busyAction || idx === content.socialLinks.length - 1}
                                aria-label="Move social down"
                              >
                                <ArrowDown size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSocialId(item.id);
                                  setEditingSocialDraft({
                                    platform: item.platform || 'website',
                                    label: item.label || '',
                                    url: item.url || '',
                                  });
                                }}
                                disabled={busyAction}
                                aria-label="Edit social link"
                              >
                                <Edit3 size={15} />
                              </button>
                              <button
                                type="button"
                                className="danger-btn"
                                onClick={() => requestDeleteSocial(item)}
                                disabled={busyAction}
                                aria-label="Delete social link"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'branding' && (
              <form
                className="admin-panel admin-panel-wide"
                onSubmit={(e) => {
                  e.preventDefault();
                  saveBrandingDoc(branding, 'Branding saved.');
                }}
              >
                <div className="panel-head">
                  <div>
                    <h2>Logo & Favicon</h2>
                    <p>
                      Uploaded to Firebase Storage under <code>portfolio/branding/</code> and stored in{' '}
                      <code>siteSettings/branding</code>.
                    </p>
                  </div>
                  <SaveBadge state={saveStates.branding} />
                </div>

                <div className="upload-row">
                  <div className="branding-row-head">
                    <div>
                      <strong>Site Logo</strong>
                      <small>PNG, SVG, or WebP (max 2 MB). Replaces the text wordmark everywhere.</small>
                    </div>
                    {branding.logoUrl && (
                      <button
                        type="button"
                        className="button button-ghost danger-text"
                        onClick={() => saveBrandingDoc({ ...branding, logoUrl: '' }, 'Logo removed.')}
                        disabled={busyAction || uploadSlots.logo?.pct != null}
                      >
                        <Trash2 size={14} /> Remove logo
                      </button>
                    )}
                  </div>

                  <label className="file-upload-label">
                    <span>
                      <Upload size={15} /> {branding.logoUrl ? 'Replace logo' : 'Upload logo'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/svg+xml,image/webp"
                      onChange={(e) => handleBrandingUpload('logo', e)}
                      disabled={busyAction || uploadSlots.logo?.pct != null}
                    />
                  </label>

                  <UploadSlotFeedback
                    slot={uploadSlots.logo}
                    label="Uploading logo…"
                    onCancel={() => cancelUploadSlot('logo')}
                    onRetry={() => retryUploadSlot('logo')}
                    onDismissError={() => dismissUploadError('logo')}
                  />

                  <div className="branding-preview-box">
                    <div className="branding-preview-stage">
                      <BrandMark
                        logoUrl={branding.logoUrl}
                        brandMark={content.brandMark}
                        alt={profile.name}
                      />
                    </div>
                    <small>
                      {branding.logoUrl
                        ? 'Active logo preview (used in header, footer, loader, and sidebar).'
                        : 'No logo uploaded — showing fallback text wordmark.'}
                    </small>
                  </div>
                </div>

                <div className="upload-row">
                  <div className="branding-row-head">
                    <div>
                      <strong>Browser Favicon (optional)</strong>
                      <small>
                        PNG, SVG, WebP, or ICO (max 2 MB). Uses your site logo automatically if left empty.
                      </small>
                    </div>
                    {branding.faviconUrl && (
                      <button
                        type="button"
                        className="button button-ghost danger-text"
                        onClick={() =>
                          saveBrandingDoc({ ...branding, faviconUrl: '' }, 'Custom favicon removed.')
                        }
                        disabled={busyAction || uploadSlots.favicon?.pct != null}
                      >
                        <Trash2 size={14} /> Remove favicon
                      </button>
                    )}
                  </div>

                  <label className="file-upload-label">
                    <span>
                      <Upload size={15} /> {branding.faviconUrl ? 'Replace favicon' : 'Upload favicon'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/svg+xml,image/webp,image/x-icon,.ico"
                      onChange={(e) => handleBrandingUpload('favicon', e)}
                      disabled={busyAction || uploadSlots.favicon?.pct != null}
                    />
                  </label>

                  <UploadSlotFeedback
                    slot={uploadSlots.favicon}
                    label="Uploading favicon…"
                    onCancel={() => cancelUploadSlot('favicon')}
                    onRetry={() => retryUploadSlot('favicon')}
                    onDismissError={() => dismissUploadError('favicon')}
                  />

                  {(branding.faviconUrl || branding.logoUrl) && (
                    <div className="branding-preview-box">
                      <div className="branding-preview-stage favicon-stage">
                        <img
                          src={branding.faviconUrl || branding.logoUrl}
                          alt="Browser favicon preview"
                        />
                      </div>
                      <small>
                        {branding.faviconUrl
                          ? 'Custom favicon active in browser tab.'
                          : 'Using site logo as browser tab favicon.'}
                      </small>
                    </div>
                  )}
                </div>

                <div className="panel-actions">
                  <button
                    className="button button-light"
                    type="submit"
                    disabled={busyAction || uploadSlots.logo?.pct != null || uploadSlots.favicon?.pct != null}
                  >
                    <Save size={16} /> Save branding
                  </button>
                  {isBrandingDirty && (
                    <button
                      type="button"
                      className="button button-ghost"
                      onClick={() => setBranding(savedBranding)}
                      disabled={busyAction}
                    >
                      <RotateCcw size={15} /> Revert
                    </button>
                  )}
                </div>
              </form>
            )}

            {tab === 'resume' && (
              <div className="admin-panel admin-panel-wide">
                <div className="panel-head">
                  <div>
                    <h2>Resume (PDF)</h2>
                    <p>
                      Uploaded to Firebase Storage at <code>portfolio/resume/resume.pdf</code> and saved in{' '}
                      <code>siteSettings/resume</code>.
                    </p>
                  </div>
                  <SaveBadge state={saveStates.resume} />
                </div>

                <div className="upload-row">
                  <div className="branding-row-head">
                    <div>
                      <strong>{resume.resumeUrl ? 'Replace Resume PDF' : 'Upload Resume PDF'}</strong>
                      <small>PDF only, max 5 MB. Public Resume buttons stay hidden until uploaded.</small>
                    </div>
                    {resume.resumeUrl && (
                      <button
                        type="button"
                        className="button button-ghost danger-text"
                        onClick={requestDeleteResume}
                        disabled={busyAction || uploadSlots.resume?.pct != null}
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    )}
                  </div>

                  <label className="file-upload-label">
                    <span>
                      <Upload size={15} /> {resume.resumeUrl ? 'Replace PDF' : 'Choose PDF'}
                    </span>
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={handleResumeUpload}
                      disabled={busyAction || uploadSlots.resume?.pct != null}
                    />
                  </label>

                  <UploadSlotFeedback
                    slot={uploadSlots.resume}
                    label="Uploading resume…"
                    onCancel={() => cancelUploadSlot('resume')}
                    onRetry={() => retryUploadSlot('resume')}
                    onDismissError={() => dismissUploadError('resume')}
                  />
                </div>

                {resume.resumeUrl ? (
                  <div className="resume-status-card">
                    <div className="row-main">
                      <FileText size={20} className="modal-icon" />
                      <div>
                        <b>{resume.resumeName || 'resume.pdf'}</b>
                        <small>Uploaded: {formatDate(resume.updatedAt)}</small>
                      </div>
                    </div>
                    <div className="panel-actions">
                      <a
                        href={resume.resumeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="button button-light"
                      >
                        <Eye size={15} /> Preview PDF
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="admin-empty-state">
                    <FileText size={24} />
                    <p>No resume uploaded yet. The Resume button is hidden on the public site.</p>
                  </div>
                )}
              </div>
            )}

            {tab === 'seo' && (
              <form
                className="admin-panel admin-panel-wide"
                onSubmit={(e) => handleSaveSectionMeta('seo', e)}
              >
                <div className="panel-head">
                  <div>
                    <h2>Navigation, Footer, Loader & SEO</h2>
                    <p>Manage header nav labels, footer credit, loader caption, and page metadata.</p>
                  </div>
                  <SaveBadge state={saveStates.seo} />
                </div>

                <div className="form-grid-2">
                  <label>
                    Brand wordmark
                    <input
                      value={content.brandMark}
                      onChange={(e) => setContent({ ...content, brandMark: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Header & Footer when no logo image uploaded</small>
                  </label>
                  <label>
                    Resume button label
                    <input
                      value={content.resumeButtonText ?? 'Resume'}
                      onChange={(e) =>
                        setContent({ ...content, resumeButtonText: e.target.value })
                      }
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Header nav & Hero (when PDF uploaded)</small>
                  </label>
                  <label>
                    Header CTA button
                    <input
                      value={content.navCtaText}
                      onChange={(e) => setContent({ ...content, navCtaText: e.target.value })}
                      disabled={busyAction}
                    />
                    <small className="field-hint">Shown in: Header top-right button (#contact)</small>
                  </label>
                  <label>
                    Nav: About
                    <input
                      value={content.navAbout}
                      onChange={(e) => setContent({ ...content, navAbout: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Nav: Skills
                    <input
                      value={content.navSkills}
                      onChange={(e) => setContent({ ...content, navSkills: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Nav: Experience
                    <input
                      value={content.navExperience}
                      onChange={(e) => setContent({ ...content, navExperience: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Nav: Services
                    <input
                      value={content.navServices}
                      onChange={(e) => setContent({ ...content, navServices: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Nav: Projects
                    <input
                      value={content.navProjects}
                      onChange={(e) => setContent({ ...content, navProjects: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Nav: Contact
                    <input
                      value={content.navContact}
                      onChange={(e) => setContent({ ...content, navContact: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Footer credit text
                    <input
                      value={content.footerText}
                      onChange={(e) => setContent({ ...content, footerText: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Back to top link text
                    <input
                      value={content.backToTopText}
                      onChange={(e) => setContent({ ...content, backToTopText: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    Loader caption
                    <input
                      value={content.loaderCaption}
                      onChange={(e) => setContent({ ...content, loaderCaption: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                  <label>
                    SEO page title
                    <input
                      value={content.seoTitle}
                      onChange={(e) => setContent({ ...content, seoTitle: e.target.value })}
                      disabled={busyAction}
                    />
                  </label>
                </div>

                <label>
                  SEO meta description
                  <textarea
                    rows="2"
                    value={content.seoDescription}
                    onChange={(e) => setContent({ ...content, seoDescription: e.target.value })}
                    disabled={busyAction}
                  />
                </label>

                <div className="panel-actions">
                  <button className="button button-light" type="submit" disabled={busyAction}>
                    <Save size={16} /> Save footer & SEO
                  </button>
                </div>
              </form>
            )}

            {tab === 'theme' && (
              <form className="admin-panel" onSubmit={saveTheme}>
                <div className="panel-head">
                  <div>
                    <h2>Color system</h2>
                    <p>Applied across the public portfolio, loader, and this admin dashboard.</p>
                  </div>
                  <SaveBadge state={saveStates.theme} />
                </div>

                {[
                  ['primary', 'Primary / background'],
                  ['secondary', 'Secondary / text'],
                  ['accent', 'Accent / highlight'],
                ].map(([k, label]) => (
                  <label className="color-row" key={k}>
                    {label}
                    <span>
                      <input
                        type="color"
                        value={theme[k]}
                        onChange={(e) => {
                          const next = { ...theme, [k]: e.target.value };
                          setTheme(next);
                        }}
                        disabled={busyAction}
                      />
                      <code>{theme[k]}</code>
                    </span>
                  </label>
                ))}

                <div className="panel-actions">
                  <button className="button button-light" type="submit" disabled={busyAction}>
                    <Save size={16} /> Save theme
                  </button>
                  <button
                    type="button"
                    className="button button-ghost"
                    onClick={() => setTheme(DEFAULT_THEME)}
                    disabled={busyAction}
                  >
                    <RotateCcw size={15} /> Reset defaults
                  </button>
                </div>
              </form>
            )}

            {tab === 'messages' && (
              <div className="admin-panel admin-panel-wide">
                <div className="panel-head">
                  <div>
                    <h2>Messages</h2>
                    <p>
                      Submissions from the contact form ({unreadCount} unread of {messages.length} total).
                    </p>
                  </div>
                  <div className="filter-pills">
                    <button
                      type="button"
                      className={messageFilter === 'all' ? 'active' : ''}
                      onClick={() => setMessageFilter('all')}
                    >
                      All ({messages.length})
                    </button>
                    <button
                      type="button"
                      className={messageFilter === 'unread' ? 'active' : ''}
                      onClick={() => setMessageFilter('unread')}
                    >
                      Unread ({unreadCount})
                    </button>
                  </div>
                </div>

                {visibleMessages.length === 0 ? (
                  <div className="admin-empty-state">
                    <Mail size={24} />
                    <p>
                      {messageFilter === 'unread'
                        ? 'No unread messages right now.'
                        : 'No contact submissions yet.'}
                    </p>
                  </div>
                ) : (
                  <div className="messages-list">
                    {visibleMessages.map((m) => {
                      const isRead = m.read === true || m.status === 'read';
                      return (
                        <article
                          key={m.id}
                          className={`message-card ${isRead ? 'is-read' : 'is-unread'}`}
                        >
                          <div className="message-card-head">
                            <div>
                              <div className="row-title-line">
                                <strong>{m.name || 'Anonymous'}</strong>
                                {!isRead && <span className="status-pill visible">Unread</span>}
                              </div>
                              <a
                                href={`mailto:${m.email}?subject=${encodeURIComponent(
                                  m.subject ? `Re: ${m.subject}` : 'Reply'
                                )}`}
                                className="message-email"
                              >
                                {m.email}
                              </a>
                            </div>
                            <span className="message-date">{formatDate(m.createdAt)}</span>
                          </div>

                          {m.subject && <p className="message-subject">{m.subject}</p>}
                          <p className="message-body">{m.message}</p>

                          <div className="message-actions">
                            <button
                              type="button"
                              className="button button-ghost"
                              onClick={() => toggleMessageRead(m)}
                              disabled={busyAction}
                            >
                              {isRead ? <Mail size={14} /> : <MailOpen size={14} />}
                              {isRead ? 'Mark as unread' : 'Mark as read'}
                            </button>
                            <button
                              type="button"
                              className="button button-ghost danger-text"
                              onClick={() =>
                                requestDeleteDoc(
                                  'contactSubmissions',
                                  m.id,
                                  m.name || m.email || 'this message',
                                  setMessages,
                                  'messages',
                                  'message'
                                )
                              }
                              disabled={busyAction}
                            >
                              <Trash2 size={14} /> Delete
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === 'diagnostics' && (
              <div className="admin-panel admin-panel-wide">
                <div className="panel-head">
                  <div>
                    <h2>System check</h2>
                    <p>
                      Verifies Firebase env vars, auth UID, <code>admins/{'{uid}'}</code>, Firestore
                      read/write/delete, and Storage upload/delete (<code>portfolio/_healthcheck/</code>).
                    </p>
                  </div>
                  <button
                    type="button"
                    className="button button-light"
                    onClick={runSystemChecks}
                    disabled={runningChecks}
                  >
                    {runningChecks ? (
                      <>
                        <Loader2 size={15} className="spin" /> Running checks…
                      </>
                    ) : (
                      <>
                        <RefreshCw size={15} /> Run system check
                      </>
                    )}
                  </button>
                </div>

                {systemChecks.length === 0 && !runningChecks ? (
                  <div className="admin-empty-state">
                    <ShieldCheck size={24} />
                    <p>Click "Run system check" to diagnose live Firestore, Storage, and env connectivity.</p>
                  </div>
                ) : (
                  <div className="system-check-list">
                    {systemChecks.map((item) => (
                      <div
                        key={item.key}
                        className={`system-check-row ${item.status === 'pass' ? 'is-pass' : 'is-fail'}`}
                      >
                        <div className="system-check-main">
                          <span className={`check-badge ${item.status}`}>
                            {item.status === 'pass' ? (
                              <>
                                <CheckCircle2 size={14} /> PASS
                              </>
                            ) : (
                              <>
                                <XCircle size={14} /> FAIL
                              </>
                            )}
                          </span>
                          <strong>{item.label}</strong>
                        </div>
                        <code className="system-check-detail">{item.detail}</code>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {previewOpen && (
        <aside className="admin-preview-pane" aria-label="Live site preview">
          <div className="preview-pane-head">
            <span>LIVE SITE PREVIEW</span>
            <div>
              <button
                type="button"
                className="button button-ghost"
                onClick={() => setPreviewVersion(Date.now())}
                title="Reload preview"
              >
                <RefreshCw size={13} /> Reload
              </button>
              <button
                type="button"
                className="button button-ghost"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close live preview"
              >
                <X size={14} />
              </button>
            </div>
          </div>
          <iframe
            key={previewVersion}
            src={`/?v=${previewVersion}`}
            title="Portfolio live preview"
            className="preview-iframe"
          />
        </aside>
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
      <ConfirmModal modal={confirmModal} onCancel={() => setConfirmModal(null)} />
    </div>
  );
}
