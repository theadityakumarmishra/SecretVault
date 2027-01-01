import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowDownRight, ArrowRight, ArrowUpRight, Check, CheckCircle2, ChevronDown, CircleHelp, Clock3, Copy, Eye, EyeOff, FileText, Fingerprint, Github, Globe2, KeyRound, LockKeyhole, Mail, Menu, MoreHorizontal, Phone, Plus, Shield, ShieldCheck, Sparkles, TimerReset, Trash2, X, Zap } from 'lucide-react';

import * as vault from './lib/firebaseAdapter.js';

function App() {
  const [view, setView] = useState('home');
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [secrets, setSecrets] = useState([]);
  const [secretsLoading, setSecretsLoading] = useState(false);
  const [secretsError, setSecretsError] = useState('');
  const [secretNotice, setSecretNotice] = useState('');
  const [selectedSecret, setSelectedSecret] = useState(null);
  const [selectedSecretEditing, setSelectedSecretEditing] = useState(false);
  const [secretText, setSecretText] = useState('');
  const [createError, setCreateError] = useState('');
  const [shareLink, setShareLink] = useState('');
  const [faqOpen, setFaqOpen] = useState(0);
  const [accessState, setAccessState] = useState('locked');
  const [showSecret, setShowSecret] = useState(false);
  const [authMode, setAuthMode] = useState('login');

  const loadSecrets = useCallback(async () => {
    setSecretsLoading(true);
    try {
      const payload = await vault.listSecrets();
      setSecrets(payload || []);
      setSecretsError('');
      return payload || [];
    } catch (error) {
      setSecretsError(error?.message || 'Saved secrets could not be loaded.');
      return null;
    } finally {
      setSecretsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setSecrets([]);
      return;
    }
    loadSecrets();
  }, [user, loadSecrets]);

  useEffect(() => {
    let active = true;
    vault.getCurrentUser()
      .then(currentUser => { if (active && currentUser) setUser(currentUser); })
      .catch(() => {})
      .finally(() => { if (active) setAuthChecked(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!authChecked) return;
    const syncRoute = () => {
      const currentPath = getAppPath();
      const route = routeFromPath(currentPath);
      if (route === 'auth') {
        setAuthMode(currentPath === '/signup' ? 'signup' : 'login');
        setView('auth');
      } else if (['dashboard', 'create'].includes(route) && !user) {
        setAuthMode(route === 'create' ? 'signup' : 'login');
        setView('auth');
        setAppPath(route === 'create' ? '/signup' : '/login', true);
      } else {
        setView(route);
      }
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    syncRoute();
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, [authChecked, user]);

  const navigate = (next) => {
    if (next === 'dashboard' && !user) next = 'login';
    if (next === 'create' && !user) next = 'signup';
    const path = next === 'home' ? '/' : next === 'access' ? `/s/${Math.random().toString(36).slice(2, 10)}` : `/${next}`;
    if (next === 'login' || next === 'signup') { setAuthMode(next); setView('auth'); } else setView(next);
    setAppPath(path);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const logout = async () => {
    setAccountMenuOpen(false);
    try {
      await vault.logout();
      setUser(null);
      navigate('login');
    } catch {
      setAuthMode('login');
      setView('auth');
    }
  };

  const onAuthenticated = (authenticatedUser) => {
    setUser(authenticatedUser);
    setAccountMenuOpen(false);
    setView('dashboard');
    setMobileOpen(false);
    setAppPath('/dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const createSecret = async secret => {
    setCreateError('');
    try {
      const payload = await vault.createSecret(secret);
      setSecretNotice('Secret saved securely.');
      await loadSecrets();
      return payload;
    } catch (error) {
      setCreateError(error?.message || 'Secret could not be saved.');
      throw error;
    }
  };

  const createOrRefreshShareLink = async id => {
    try {
      const payload = await vault.createShareLink(id);
      await loadSecrets();
      setShareLink(payload.shareUrl);
    } catch (error) { setSecretsError(error?.message || 'Share link could not be created.'); }
  };

  const revokeShareLink = async id => {
    await vault.revokeShareLink(id);
    setSecretNotice('Share link revoked.');
    await loadSecrets();
  };

  const revealSecret = async id => {
    return vault.revealSecret(id);
  };

  const openSecretDetails = async (secret, editing = false) => {
    setSelectedSecret(secret);
    setSelectedSecretEditing(editing);
  };

  const updateSecret = async (id, changes) => {
    try {
      const payload = await vault.updateSecret(id, changes);
      setSecretNotice('Secret details updated.');
      setSelectedSecretEditing(false);
      await loadSecrets();
      if (payload.secret) setSelectedSecret(payload.secret);
    } catch (error) {
      throw error;
    }
  };

  const deleteSecret = async id => {
    if (!window.confirm('Delete this secret permanently?')) return;
    try {
      await vault.deleteSecret(id);
      setSelectedSecret(null);
      setSecretNotice('Secret deleted.');
      await loadSecrets();
    } catch (error) {
      setSecretsError(error?.message || 'Secret could not be deleted.');
    }
  };

  const Header = () => <header className="topbar"><div className="nav-wrap"><Brand onClick={() => navigate('home')} /><nav className={`nav-links ${mobileOpen ? 'nav-open' : ''}`}><button onClick={() => navigate('how')}>How it works</button><button onClick={() => navigate('security')}>Security</button><button onClick={() => navigate('use-cases')}>Use cases</button><button onClick={() => navigate('faq')}>FAQ</button><button onClick={() => navigate('contact')}>Contact us</button>{user && <button className="nav-text" onClick={() => navigate('dashboard')}>Dashboard</button>}</nav><div className="nav-actions">{user ? <div className="account-menu"><button className="account-trigger" aria-haspopup="menu" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen(open => !open)}><span>{user.name || user.email || user.loginIdentifier || user.phone}</span><ChevronDown size={16}/></button>{accountMenuOpen && <div className="account-menu-panel" role="menu"><small>Signed in as</small><strong>{user.name || 'SecretVault user'}</strong>{user.email && <small>{user.email}</small>}<button role="menuitem" onClick={logout}>Log out</button></div>}</div> : <><button className="nav-signin" onClick={() => navigate('login')}>Login</button><Button onClick={() => navigate('signup')}>Sign up <ArrowRight size={15}/></Button></>}</div><button className="mobile-toggle" aria-label="Toggle menu" onClick={() => setMobileOpen(!mobileOpen)}>{mobileOpen ? <X/> : <Menu/>}</button></div></header>;

  return <>{view !== 'access' && <Header />}
    {view === 'home' && <>
      <main>
        <section className="hero" id="home"><div className="hero-grid"/><div className="hero-content"><div className="eyebrow"><span className="pulse-dot"/> PRIVATE SHARING, REIMAGINED</div><h1>Share privately.<br/><span>Expire automatically.</span></h1><p className="hero-copy">Sensitive information deserves better than a permanent message. Create a secure link you can revoke or set to expire it’s been seen.</p><div className="hero-actions"><Button onClick={() => navigate('signup')}>Create your first secret <ArrowRight size={16}/></Button><a href="#how" className="text-link">See how it works <ArrowDown size={15}/></a></div><div className="hero-proof"><div className="avatar-stack"><span>J</span><span>M</span><span>A</span><span>+</span></div><div><strong>Made for moments that matter</strong><small>Trusted by thoughtful teams everywhere</small></div><div className="proof-divider"/><div className="proof-rating"><span>★★★★★</span><small>Privacy, by default</small></div></div></div>
          <div className="hero-visual"><div className="visual-glow"/><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="vault-card"><div className="vault-top"><span className="tiny-label"><span className="pulse-dot"/> NEW SECRET</span><MoreHorizontal size={19}/></div><div className="secret-icon"><LockKeyhole size={19}/></div><h3>Project access details</h3><p>Your secret is ready to share with expiry controls.</p><div className="secure-link"><span><Globe2 size={14}/> secretvault.app/s/••••••••</span><span className="link-copy"><Copy size={14}/></span></div><div className="vault-meta"><span><Clock3 size={13}/> Expires in 24 hours</span><span><Eye size={13}/> Password optional</span></div><div className="card-rule"/><div className="vault-encryption"><span className="mini-shield"><ShieldCheck size={14}/></span><span><strong>Expiry controlled</strong><small>Access closes on expiry or revocation</small></span><span className="secure-check"><Check size={14}/></span></div></div><div className="float-chip chip-top"><span className="chip-icon"><Fingerprint size={16}/></span><span><strong>Private by design</strong><small>No account needed</small></span></div><div className="float-chip chip-bottom"><span className="chip-icon green"><TimerReset size={16}/></span><span><strong>Self-destructing</strong><small>Expires or revoke anytime</small></span></div><span className="spark spark-a">✳</span><span className="spark spark-b">✧</span></div>
        </section>

        <section className="trust-strip"><span>BUILT FOR THE WAY YOU WORK</span><div className="trust-logos"><span><Zap size={16}/> indie teams</span><span><Github size={18}/> developers</span><span><Shield size={17}/> security folks</span><span><Sparkles size={16}/> the privacy curious</span></div></section>

        <section className="section how-section" id="how"><div className="section-heading"><div><span className="section-kicker">NO LOOSE ENDS</span><h2>Three steps. <span>Then it’s gone.</span></h2></div><p>No accounts for your recipient. No awkward follow-ups. Just a private link that does exactly what you tell it to.</p></div><div className="steps"><article className="step-card"><div className="step-num">01 <span><FileText size={17}/></span></div><h3>Write your secret</h3><p>Paste a note, password, or sensitive snippet. Add a file when you need to share more.</p><div className="step-art write-art"><div className="art-line short"/><div className="art-line"/><div className="art-line medium"/><div className="art-lock"><LockKeyhole size={18}/></div></div></article><article className="step-card"><div className="step-num">02 <span><SlidersIcon/></span></div><h3>Set the ground rules</h3><p>Choose when it expires, how many times it can be opened, and add a password if you like.</p><div className="step-art rules-art"><div className="rule-pill"><Clock3 size={14}/> 24 hours <Check size={14}/></div><div className="rule-pill"><Eye size={14}/> Password optional <Check size={14}/></div><div className="rule-pill muted"><KeyRound size={14}/> Add a password</div></div></article><article className="step-card"><div className="step-num">03 <span><ArrowUpRight size={17}/></span></div><h3>Send it. Move on.</h3><p>Share the link wherever you need. Once it’s opened, it’s gone for good.</p><div className="step-art send-art"><div className="send-link"><span>secretvault.app/s/8xk29m</span><span><Copy size={13}/></span></div><div className="send-status"><CheckCircle2 size={15}/> Secret securely shared</div><div className="send-arrow"><ArrowDownRight size={20}/></div></div></article></div></section>

        <section className="section security-section" id="security"><div className="security-copy"><span className="section-kicker">YOUR SECRET STAYS YOURS</span><h2>Thoughtful security.<br/><span>Without the fuss.</span></h2><p>Security shouldn’t require a handbook. SecretVault keeps the important things protected, while keeping the experience wonderfully simple.</p><button className="learn-link" onClick={() => setFaqOpen(3)}>Explore our approach <ArrowRight size={15}/></button><div className="security-points"><div><span><LockKeyhole size={16}/></span><strong>Encrypted at rest</strong><small>Your content is protected while stored.</small></div><div><span><TimerReset size={16}/></span><strong>Gone means gone</strong><small>Expired secrets are removed from access.</small></div></div></div><div className="security-art"><div className="security-ring ring-large"/><div className="security-ring ring-small"/><div className="security-lock"><div className="lock-halo"><ShieldCheck size={39}/></div><span>YOUR SECRET<br/>IS IN SAFE HANDS</span></div><div className="security-badge badge-encrypted"><span><LockKeyhole size={15}/></span> Encrypted</div><div className="security-badge badge-private"><span><EyeOff size={15}/></span> Private link</div><div className="security-badge badge-expiry"><span><Clock3 size={15}/></span> Auto expires</div></div></section>

        <section className="section usecases-section"><div className="center-heading"><span className="section-kicker">A BETTER WAY TO PASS IT ON</span><h2>For the things you <span>shouldn’t leave lying around.</span></h2><p>Whether it’s a one-off handoff or part of your everyday workflow, make the sensitive stuff temporary.</p></div><div className="usecase-grid"><article><span className="use-icon blue"><KeyRound size={18}/></span><h3>Passwords & credentials</h3><p>Share the login, then let the link expire before it ends up in a chat history.</p><span className="use-tag">FOR IT TEAMS</span></article><article><span className="use-icon purple"><FileText size={18}/></span><h3>Private notes</h3><p>Pass along a personal note or detail that doesn’t need a permanent home.</p><span className="use-tag">FOR EVERYDAY MOMENTS</span></article><article><span className="use-icon green"><Zap size={18}/></span><h3>Developer handoffs</h3><p>Send API keys, config values, or a quick snippet without the long-lived trail.</p><span className="use-tag">FOR BUILDERS</span></article></div></section>

        <section className="cta-band"><div className="cta-orb"/><div><span className="section-kicker">A LITTLE MORE PEACE OF MIND</span><h2>Make the next share a safer one.</h2><p>It takes seconds to create a secret. And one less thing to worry about.</p></div><Button onClick={() => navigate('signup')}>Create a secret <ArrowRight size={16}/></Button></section>

        <section className="section faq-section" id="faq"><div className="faq-intro"><span className="section-kicker">GOOD QUESTIONS</span><h2>A few things<br/><span>you might wonder.</span></h2><p>Still curious? We’re happy to help make privacy a little less mysterious.</p><a href="mailto:hello@secretvault.app" className="learn-link">Talk to us <ArrowRight size={14}/></a></div><div className="faq-list">{[
          ['What happens after someone opens my secret?', 'The link stays usable until the secret expires or you revoke it from your Dashboard. Anyone who has the link can open it again.'],
          ['Does the recipient need to create an account?', 'No. Anyone with the link can open it, and password protection can add another layer when you need it.'],
          ['Can I revoke a link before it expires?', 'Yes. From your dashboard, you can revoke an active link at any time. Once revoked, it can no longer be opened.'],
          ['Is SecretVault end-to-end encrypted?', 'The project is designed to encrypt secret content in storage and limit access by expiry and view count. End-to-end encryption is a planned enhancement; don’t use this demo for highly sensitive production data.'],
          ['Can I share files too?', 'Yes. Files up to 5 MB are encrypted before storage and recipients can download them from the share link.'],
        ].map(([q, a], i) => <article className={`faq-item ${faqOpen === i ? 'faq-active' : ''}`} key={q}><button onClick={() => setFaqOpen(faqOpen === i ? -1 : i)}><span>{q}</span><span className="faq-plus">{faqOpen === i ? '−' : '+'}</span></button>{faqOpen === i && <p>{a}</p>}</article>)}</div></section>
      </main><Footer navigate={navigate} authenticated={Boolean(user)}/>
    </>}

    {['how','security','use-cases','faq','contact'].includes(view) && <InfoPage view={view} navigate={navigate} faqOpen={faqOpen} setFaqOpen={setFaqOpen} authenticated={Boolean(user)}/>}

    {view === 'create' && authChecked && user && <CreateSecretPage onSubmit={createSecret} createError={createError} navigate={navigate} />}

    {view === 'auth' && <AuthPage mode={authMode} setMode={mode => navigate(mode)} navigate={navigate} onAuthenticated={onAuthenticated}/ >}



    {view === 'dashboard' && authChecked && user && <DashboardPage user={user} secrets={secrets} loading={secretsLoading} error={secretsError} notice={secretNotice} onCreate={() => navigate('create')} onView={secret => openSecretDetails(secret)} onEdit={secret => openSecretDetails(secret, true)} onDelete={deleteSecret} onShare={createOrRefreshShareLink} onRevoke={revokeShareLink} />}

    {view === 'access' && <SharedSecretPage token={decodeURIComponent(getAppPath().split('/')[2] || '')} />}
    {selectedSecret && <SecretDetailsModal key={selectedSecret.id} secret={selectedSecret} editing={selectedSecretEditing} onClose={() => setSelectedSecret(null)} onReveal={revealSecret} onSave={updateSecret} onDelete={deleteSecret}/>}
    {shareLink && <ShareLinkModal url={shareLink} onClose={() => setShareLink('')} />}
    <Toast />
  </>;
}

function getAppPath() {
  return window.location.protocol === 'file:'
    ? decodeURIComponent(window.location.hash.slice(1) || '/')
    : window.location.pathname;
}
function toLocalDateTimeInput(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}
function authErrorMessage(error, fallback) {
  if (error?.code === 'auth/email-already-in-use') {
    return 'An account already exists for this email. If it is not verified yet, use “Resend verification link”; otherwise log in.';
  }
  if (error?.code === 'auth/email-not-verified') {
    return 'Please verify your email using the link sent after signup. You can request a fresh link below.';
  }
  if (error?.code === 'auth/unauthorized-domain') {
    return window.location.protocol === 'file:'
      ? 'Firebase login does not work from a file. Start SecretVault with Start-SecretVault.cmd and use http://localhost:5173/.'
      : `Firebase does not allow this domain (${window.location.hostname}). Add it under Firebase Authentication → Settings → Authorized domains.`;
  }
  if (error?.code === 'auth/api-key-not-valid.-please-pass-a-valid-api-key.') {
    return 'Firebase rejected the API key. Check frontend/.env.local and restart the local frontend.';
  }
  if (error?.code === 'auth/operation-not-allowed') {
    return 'Enable this sign-in method under Firebase Authentication → Sign-in method.';
  }
  return error?.message || fallback;
}
function setAppPath(path, replace = false) {
  const nextUrl = window.location.protocol === 'file:'
    ? `${window.location.pathname}${window.location.search}${path === '/' ? '' : `#${path}`}`
    : path;
  window.history[replace ? 'replaceState' : 'pushState']({}, '', nextUrl);
}
function routeFromPath(path) { if (path.startsWith('/s/')) return 'access'; const route = path.replace(/^\/+|\/+$/g, ''); return ['create','dashboard','how','security','use-cases','faq','contact'].includes(route) ? route : ['login','signup'].includes(route) ? 'auth' : 'home'; }
function DashboardPage({ user, secrets, loading, error, notice, onCreate, onView, onEdit, onDelete, onShare, onRevoke }) {
  const activeCount = secrets.filter(secret => secret.status === 'Active').length;
  const expiredCount = secrets.length - activeCount;
  const dateLabel = value => value ? new Date(value).toLocaleDateString() : '—';
  const expiryLabel = value => value ? new Date(value).toLocaleString() : 'Never';

  return <main className="dashboard-page"><div className="dashboard-top"><div><span className="section-kicker">YOUR WORKSPACE</span><h1>Good to see you, <span>{user.name}.</span></h1><p>Here’s what’s happening with your saved secrets.</p></div><Button onClick={onCreate}><Plus size={16}/> Create Secret</Button></div>{notice && <p className="secret-notice" role="status">{notice}</p>}<div className="stats-grid"><div className="stat-card"><span className="stat-icon blue"><LockKeyhole size={17}/></span><span className="stat-label">TOTAL SECRETS</span><strong>{secrets.length}</strong><small>Across your workspace</small></div><div className="stat-card"><span className="stat-icon green"><Eye size={17}/></span><span className="stat-label">ACTIVE SECRETS</span><strong>{activeCount}</strong><small>Available to reveal</small></div><div className="stat-card"><span className="stat-icon purple"><CheckCircle2 size={17}/></span><span className="stat-label">EXPIRED SECRETS</span><strong>{expiredCount}</strong><small>Reveal is disabled</small></div></div><div className="table-card"><div className="table-heading"><div><h2>Your secrets</h2><p>Secret values stay masked until you reveal them.</p></div></div>{loading ? <div className="secret-list-state">Loading your saved secrets…</div> : error ? <div className="secret-list-state secret-list-error" role="alert">{error}</div> : secrets.length === 0 ? <div className="secret-list-state">No secrets saved yet. Select “Create Secret” to add one.</div> : <div className="table-scroll"><table><thead><tr><th>SECRET</th><th>DESCRIPTION</th><th>CREATED</th><th>EXPIRES</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{secrets.map(secret => <tr key={secret.id}><td><div className="secret-name"><span className={`table-icon ${secret.status === 'Active' ? 'blue' : 'amber'}`}>{secret.type === 'Password' ? <KeyRound size={15}/> : secret.type === 'File' ? <FileText size={15}/> : <LockKeyhole size={15}/>}</span><span><strong>{secret.title}</strong><small>{secret.type}</small><small className="secret-mask">••••••••••••••••</small>{secret.fileName && <small>{secret.fileName}</small>}</span></div></td><td>{secret.description || '—'}</td><td>{dateLabel(secret.createdAt)}</td><td>{expiryLabel(secret.expiresAt)}</td><td><span className={`status-pill ${secret.status.toLowerCase()}`}><i/>{secret.status}</span><small className="share-state">{secret.hasShareLink ? 'Share link active' : 'No active share link'}</small></td><td><div className="secret-actions"><button onClick={() => onView(secret)}>View Details</button><button onClick={() => onEdit(secret)}>Edit</button><button disabled={secret.status === 'Expired'} onClick={() => onShare(secret.id)}>{secret.hasShareLink ? 'Refresh link' : 'Create link'}</button>{secret.hasShareLink && <button onClick={() => onRevoke(secret.id)}>Revoke link</button>}<button onClick={() => onDelete(secret.id)}>Delete</button></div></td></tr>)}</tbody></table></div>}</div><div className="dashboard-note"><span><CircleHelp size={16}/></span><p><strong>Keep your private data protected.</strong> Anyone with an active share link can open that secret. Use the optional password and revoke links you no longer want to work.</p></div></main>;
}

function CreateSecretPage({ onSubmit, createError, navigate }) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState('API Key');
  const [value, setValue] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [description, setDescription] = useState('');
  const [sharePassword, setSharePassword] = useState('');
  const [showSharePassword, setShowSharePassword] = useState(false);
  const [passwordProtection, setPasswordProtection] = useState(false);
  const [expiryChoice, setExpiryChoice] = useState('never');
  const [expiryDuration, setExpiryDuration] = useState({ days: '', hours: '', minutes: '', seconds: '' });
  const [showValue, setShowValue] = useState(false);
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const submit = async event => {
    event.preventDefault();
    if (!title.trim()) return setFormError('Secret title is required.');
    if (type === 'File' && !selectedFile) return setFormError('Choose a file to save.');
    if (type !== 'File' && !value.trim()) return setFormError('Secret value is required.');
    if (type === 'Private URL / Link') {
      try { const url = new URL(value.trim()); if (!['http:', 'https:'].includes(url.protocol)) throw new Error(); }
      catch { return setFormError('Enter a valid http or https link.'); }
    }
    if (passwordProtection && sharePassword.length < 8) return setFormError('Share password must have at least 8 characters.');
    let expiresAt = null;
    if (expiryChoice === 'duration') {
      const units = Object.fromEntries(Object.entries(expiryDuration).map(([key, value]) => [key, value.trim() === '' ? 0 : Number(value)]));
      const limits = { days: 3650, hours: 23, minutes: 59, seconds: 59 };
      if (!Object.values(expiryDuration).some(value => value.trim() !== '')) return setFormError('Enter an expiry duration in at least one field.');
      if (Object.entries(units).some(([key, number]) => !Number.isInteger(number) || number < 0 || number > limits[key])) return setFormError('Use whole numbers: up to 3,650 days, 23 hours, 59 minutes, and 59 seconds.');
      const durationMs = units.days * 86400000 + units.hours * 3600000 + units.minutes * 60000 + units.seconds * 1000;
      if (durationMs < 1000) return setFormError('Expiry duration must be at least 1 second.');
      expiresAt = new Date(Date.now() + durationMs).toISOString();
    }

    setFormError('');
    setLoading(true);
    try {
      const result = await onSubmit({ title: title.trim(), type, secretValue: type === 'File' ? undefined : value, file: selectedFile, description: description.trim(), expiresAt, sharePassword: passwordProtection ? sharePassword : undefined });
      setShareUrl(result.shareUrl);
    } catch (error) {
      setFormError(error?.message || 'Secret could not be saved. Please try again.');
    } finally { setLoading(false); }
  };

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(shareUrl); setCopied(true); }
    catch { setFormError('Clipboard access is unavailable. Select and copy the link shown below.'); }
  };

  return <main className="app-page"><div className="app-heading"><button className="back-link" onClick={() => navigate('dashboard')}>← Back to dashboard</button><span className="section-kicker">CREATE A SECRET</span><h1>Protect a secret.<br/><span>Keep it yours.</span></h1><p>Save your secret to the Dashboard and create a link to share it.</p></div><div className="create-layout"><form className="create-form" onSubmit={submit} noValidate><div className="form-section">
    <label className="input-label" htmlFor="secret-title">Secret title</label><input id="secret-title" className="text-input" value={title} onChange={event => setTitle(event.target.value)} maxLength={120} required placeholder="e.g. My GitHub API Key" autoComplete="off"/>
    <label className="input-label" htmlFor="secret-type">Secret type</label><div className="select-wrap"><select id="secret-type" value={type} onChange={event => { setType(event.target.value); setFormError(''); if (event.target.value !== 'File') setSelectedFile(null); }}>{['API Key', 'Password', 'Private URL / Link', 'Database Credentials', 'Other', 'File'].map(option => <option key={option}>{option}</option>)}</select><ChevronDown size={14}/></div>
    {type === 'File' ? <><label className="input-label" htmlFor="secret-file">Choose file <span>Encrypted before storage · Max 5 MB</span></label><input id="secret-file" className="text-input secret-file-input" type="file" onChange={event => { const file = event.target.files?.[0] || null; if (file && file.size > 5 * 1024 * 1024) { setSelectedFile(null); setFormError('File size must be 5 MB or less.'); event.target.value = ''; return; } setSelectedFile(file); setFormError(''); }} required/><p className="secret-file-help">{selectedFile ? `${selectedFile.name} · ${(selectedFile.size / 1024).toFixed(1)} KB` : 'Any file up to 5 MB can be stored encrypted.'}</p></> : <><label className="input-label" htmlFor="secret-value">{type === 'Private URL / Link' ? 'Private URL / Link' : 'Secret value'}</label><div className="secret-value-wrap"><input id="secret-value" className="text-input" type={showValue ? (type === 'Private URL / Link' ? 'url' : 'text') : 'password'} value={value} onChange={event => setValue(event.target.value)} required maxLength={10000} autoComplete="new-password" placeholder={type === 'Private URL / Link' ? 'https://example.com/private-resource' : 'Enter the secret value'}/><button type="button" className="secret-visibility" onClick={() => setShowValue(current => !current)} aria-label={showValue ? 'Hide secret value' : 'Show secret value'}>{showValue ? <EyeOff size={16}/> : <Eye size={16}/>}<span>{showValue ? 'Hide' : 'Show'}</span></button></div>{type === 'Private URL / Link' && <p className="secret-file-help">This is the content being shared through your new SecretVault link. SecretVault does not fetch the URL.</p>}</>}
    <label className="input-label" htmlFor="secret-description">Description <span>Optional</span></label><textarea id="secret-description" className="secret-textarea" rows="3" value={description} onChange={event => setDescription(event.target.value)} maxLength={1000} placeholder="What is this secret used for?"/>
    <label className="share-password-toggle"><input type="checkbox" checked={passwordProtection} onChange={event => { setPasswordProtection(event.target.checked); setSharePassword(''); setShowSharePassword(false); setFormError(''); }}/><span><strong>Require a password to open this link</strong><small>Add an extra layer of protection. Share the password separately.</small></span></label>{passwordProtection && <><label className="input-label" htmlFor="share-password">Share password</label><div className="secret-value-wrap"><input id="share-password" className="text-input" type={showSharePassword ? 'text' : 'password'} value={sharePassword} onChange={event => setSharePassword(event.target.value)} minLength={8} maxLength={72} autoComplete="new-password" required placeholder="Enter a password (8 characters minimum)"/><button type="button" className="secret-visibility" onClick={() => setShowSharePassword(current => !current)} aria-label={showSharePassword ? 'Hide share password' : 'Show share password'}>{showSharePassword ? <EyeOff size={16}/> : <Eye size={16}/>}<span>{showSharePassword ? 'Hide' : 'Show'}</span></button></div><p className="secret-file-help">Recipients will need this password to view or download the secret.</p></>}
    <label className="input-label" htmlFor="secret-expiry">Link expiry</label><div className="select-wrap"><select id="secret-expiry" value={expiryChoice} onChange={event => { setExpiryChoice(event.target.value); setFormError(''); }}><option value="never">Never expires</option><option value="duration">Set a duration</option></select><ChevronDown size={14}/></div>{expiryChoice === 'duration' && <fieldset className="expiry-duration"><legend>Link expires after</legend><div className="expiry-duration-grid">{[["days","Days",3650],["hours","Hours",23],["minutes","Minutes",59],["seconds","Seconds",59]].map(([unit,label,max]) => <label key={unit}>{label}<input className="text-input" type="number" inputMode="numeric" min="0" max={max} step="1" value={expiryDuration[unit]} onChange={event => setExpiryDuration(current => ({ ...current, [unit]: event.target.value }))} placeholder="0"/></label>)}</div><p>Enter a value in at least one field. Zero is allowed for the other units.</p></fieldset>}
    </div><button type="submit" className="button button-primary create-submit" disabled={loading || Boolean(shareUrl)}>{loading ? 'Creating link…' : shareUrl ? 'Link created' : 'Create Link'} <ArrowRight size={16}/></button>{(formError || createError) && <p className="create-error" role="alert">{formError || createError}</p>}{shareUrl && <section className="share-created" aria-live="polite"><h3>Your secret is saved and ready to share.</h3><p>Anyone with this link can open the secret{passwordProtection ? ' with the separate password' : ''}.</p><input className="text-input share-url-input" aria-label="Generated share link" readOnly value={shareUrl}/><div className="share-created-actions"><Button type="button" onClick={copyLink}><Copy size={15}/>{copied ? 'Copied' : 'Copy link'}</Button><Button type="button" variant="secondary" onClick={() => navigate('dashboard')}>Go to Dashboard</Button></div></section>}<p className="form-disclaimer"><ShieldCheck size={13}/> Secret values and file contents are encrypted before storage.</p></form><aside className="create-aside"><div className="aside-card"><span className="aside-icon"><ShieldCheck size={19}/></span><h3>Your secrets stay private.</h3><p>The link opens only this secret. Revoke it from your Dashboard whenever needed.</p><div className="aside-check"><Check size={14}/> Encrypted storage</div><div className="aside-check"><Check size={14}/> Optional share password</div><div className="aside-check"><Check size={14}/> Expiry controls</div></div></aside></div></main>;
}

function SharedSecretPage({ token }) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [secretValue, setSecretValue] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileMimeType, setFileMimeType] = useState('');
  const [filePreviewUrl, setFilePreviewUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [opened, setOpened] = useState(false);
  const [copied, setCopied] = useState(false);

  const openLink = async enteredPassword => {
    setLoading(true);
    setError('');
    try {
      const payload = await vault.openShareLink(token, enteredPassword);
      if (payload.passwordRequired) {
        setNeedsPassword(true);
        return;
      }
      if (payload.fileBase64) {
        const bytes = Uint8Array.from(atob(payload.fileBase64), character => character.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: payload.file?.mimeType || 'application/octet-stream' }));
        setFilePreviewUrl(url);
        setFileName(payload.file?.name || 'Your file');
        setFileMimeType(payload.file?.mimeType || 'application/octet-stream');
      } else setSecretValue(payload.secretValue || '');
      setOpened(true);
    } catch (failure) { setError(failure?.message || 'Connect Firebase to enable shared links.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { if (!token) setError('This share link is invalid.'); }, [token]);
  useEffect(() => () => { if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl); }, [filePreviewUrl]);

  const copySecret = async () => {
    try { await navigator.clipboard.writeText(secretValue); setCopied(true); setError(''); }
    catch { setError('Clipboard access is unavailable. Select the secret text and copy it.'); }
  };

  const downloadFile = () => {
    if (!filePreviewUrl) return;
    const anchor = document.createElement('a'); anchor.href = filePreviewUrl; anchor.download = fileName || 'shared-secret-file'; document.body.appendChild(anchor); anchor.click(); anchor.remove();
  };

  return <main className="access-page"><section className="access-card"><Brand onClick={() => setAppPath('/')}/>{opened ? <><span className="access-art"><Check size={25}/></span><span className="section-kicker">SHARED SECRET</span><h1>Your secret is<br/><span>ready to view.</span></h1>{filePreviewUrl ? <><p className="shared-file-name">{fileName}</p>{fileMimeType.startsWith('image/') ? <img className="shared-file-image" src={filePreviewUrl} alt={fileName}/> : fileMimeType === 'application/pdf' ? <iframe className="shared-file-frame" src={filePreviewUrl} title={`Preview of ${fileName}`}/> : fileMimeType.startsWith('text/') ? <iframe className="shared-file-frame" src={filePreviewUrl} title={`Preview of ${fileName}`}/> : <p className="secret-file-help">Preview is not available for this file type. You can still download it.</p>}<Button type="button" onClick={downloadFile}><ArrowDown size={15}/> Download file</Button></> : <><pre className="shared-secret-value">{secretValue}</pre><Button type="button" variant="secondary" onClick={copySecret}><Copy size={15}/>{copied ? 'Copied' : 'Copy secret'}</Button></>}<p>Anyone with this share link can access it until the secret expires or the owner revokes the link.</p></> : <><span className="access-art"><LockKeyhole size={25}/></span><span className="section-kicker">PRIVATE LINK</span><h1>Someone shared<br/><span>a secret with you.</span></h1><p>{needsPassword ? 'Enter the separate share password to open this secret.' : 'Open the link to view the shared secret.'}</p>{needsPassword ? <form className="share-open-form" onSubmit={event => { event.preventDefault(); openLink(password); }}><label className="input-label" htmlFor="shared-password">Share password</label><div className="secret-value-wrap"><input id="shared-password" className="text-input" type={showPassword ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} required autoComplete="current-password" placeholder="Enter the password shared with you"/><button type="button" className="secret-visibility" onClick={() => setShowPassword(current => !current)} aria-label={showPassword ? 'Hide share password' : 'Show share password'}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}<span>{showPassword ? 'Hide' : 'Show'}</span></button></div><Button type="submit" disabled={loading}>{loading ? 'Opening…' : 'Open secret'} <Eye size={15}/></Button></form> : <Button type="button" disabled={loading || Boolean(error)} onClick={() => openLink('')}>{loading ? 'Opening…' : 'Open secret'} <Eye size={15}/></Button>}</>}{error && <p className="create-error" role="alert">{error}</p>}</section></main>;
}

function ShareLinkModal({ url, onClose }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setCopied(false); } };
  return <div className="modal-backdrop" onClick={onClose}><section className="result-modal secret-modal share-link-modal" role="dialog" aria-modal="true" aria-label="New share link" onClick={event => event.stopPropagation()}><button type="button" className="modal-close" onClick={onClose} aria-label="Close"><X size={18}/></button><span className="section-kicker">NEW SHARE LINK</span><h2>Share this secret.</h2><p>This new link replaces any earlier link for the same secret.</p><input className="text-input share-url-input" aria-label="Generated share link" readOnly value={url}/><div className="share-created-actions"><Button type="button" onClick={copy}><Copy size={15}/>{copied ? 'Copied' : 'Copy link'}</Button><Button type="button" variant="secondary" onClick={onClose}>Done</Button></div></section></div>;
}

function SecretDetailsModal({ secret, editing, onClose, onReveal, onSave, onDelete }) {
  const [editMode, setEditMode] = useState(editing);
  const [title, setTitle] = useState(secret.title);
  const [description, setDescription] = useState(secret.description || '');
  const [expiresAt, setExpiresAt] = useState(secret.expiresAt ? toLocalDateTimeInput(secret.expiresAt) : '');
  const [revealedValue, setRevealedValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const reveal = async () => {
    setBusy(true);
    setError('');
    try {
      const payload = await onReveal(secret.id);
      if (payload.fileBase64) {
        const bytes = Uint8Array.from(atob(payload.fileBase64), character => character.charCodeAt(0));
        const fileBlob = new Blob([bytes], { type: 'application/octet-stream' });
        const objectUrl = URL.createObjectURL(fileBlob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = payload.file?.name || 'secret-file';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        setRevealedValue('File downloaded.');
      } else {
        setRevealedValue(payload.secretValue || '');
      }
    } catch (failure) {
      setError(failure?.message || 'Secret could not be revealed.');
    } finally {
      setBusy(false);
    }
  };

  const save = async event => {
    event.preventDefault();
    if (!title.trim()) { setError('Secret title is required.'); return; }
    if (expiresAt && new Date(expiresAt) <= new Date()) { setError('Choose a future expiry date or clear it for Never Expire.'); return; }
    setBusy(true);
    setError('');
    try {
      await onSave(secret.id, { title: title.trim(), description: description.trim() || null, expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null });
      setEditMode(false);
    } catch (failure) {
      setError(failure?.message || 'Secret could not be updated.');
    } finally {
      setBusy(false);
    }
  };

  return <div className="modal-backdrop" onClick={onClose}><section className="result-modal secret-modal" role="dialog" aria-modal="true" aria-label={editMode ? 'Edit secret' : 'Secret details'} onClick={event => event.stopPropagation()}><button type="button" className="modal-close" onClick={onClose} aria-label="Close"><X size={18}/></button>{editMode ? <><span className="section-kicker">EDIT SECRET</span><h2>Update your<br/><span>secret details.</span></h2><form className="secret-edit-form" onSubmit={save}><label className="input-label" htmlFor="edit-secret-title">Secret title</label><input id="edit-secret-title" className="text-input" value={title} maxLength={120} onChange={event => setTitle(event.target.value)} required/><label className="input-label" htmlFor="edit-secret-description">Description</label><textarea id="edit-secret-description" className="secret-textarea" rows="3" value={description} maxLength={1000} onChange={event => setDescription(event.target.value)}/><label className="input-label" htmlFor="edit-secret-expiry">Expiry (clear for Never Expire)</label><input id="edit-secret-expiry" className="text-input" type="datetime-local" value={expiresAt} onChange={event => setExpiresAt(event.target.value)}/><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</Button></form></> : <><span className="section-kicker">SECRET DETAILS</span><h2>{secret.title}</h2><p className="secret-detail-type">{secret.type} · {secret.status}</p><p>{secret.description || 'No description added.'}</p><div className="secret-reveal-box"><strong>{secret.fileName || 'Secret value'}</strong><code>{revealedValue || '••••••••••••••••'}</code><Button type="button" variant="secondary" disabled={busy || secret.status === 'Expired'} onClick={() => revealedValue ? setRevealedValue('') : reveal()}>{busy ? 'Checking…' : revealedValue ? 'Hide value' : secret.type === 'File' ? 'Download file' : 'Reveal value'}</Button></div><p className="secret-detail-dates">Created {new Date(secret.createdAt).toLocaleString()} · Expires {secret.expiresAt ? new Date(secret.expiresAt).toLocaleString() : 'Never'}</p><div className="secret-detail-actions"><Button type="button" variant="secondary" onClick={() => setEditMode(true)}>Edit</Button><Button type="button" variant="secondary" onClick={() => onDelete(secret.id)}>Delete</Button></div></>}{error && <p className="create-error" role="alert">{error}</p>}</section></div>;
}

function AuthPage({ mode, setMode, navigate, onAuthenticated }) {
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('success');
  const [loading, setLoading] = useState(false);
  const [signupSucceeded, setSignupSucceeded] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const formRef = useRef(null);
  const signup = mode === 'signup';
  useEffect(() => {
    setNotice('');
    setSignupSucceeded(false);
    setResetMode(false);
    setNeedsVerification(false);
  }, [mode]);
  const submit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    setNotice('');
    setNoticeType('error');
    setNeedsVerification(false);
    setLoading(true);
    try {
      if (resetMode) {
        const identifier = form.elements.identifier.value;
        await vault.requestPasswordReset(identifier);
        setNoticeType('success');
        setNotice('If an account exists for that email, Firebase has sent a password reset link.');
        return;
      }
      const identifier = form.elements.identifier.value;
      const password = form.elements.password.value;
      if (signup) {
        if (password !== form.elements.confirmPassword.value) {
          setNotice('Passwords do not match. Please check both fields.');
          return;
        }
        await vault.signup({ name: form.elements.fullName.value, identifier, channel: 'email', password });
        setSignupSucceeded(true);
        setNoticeType('success');
        setNotice('Verification link sent. Open the email and verify this address before logging in.');
      } else {
        const authenticatedUser = await vault.login({ identifier, channel: 'email', password });
        onAuthenticated(authenticatedUser);
      }
    } catch (error) {
      setNoticeType('error');
      setNeedsVerification(error?.code === 'auth/email-not-verified' || error?.code === 'auth/email-already-in-use');
      setNotice(authErrorMessage(error, 'Firebase sign-in could not be completed.'));
    } finally {
      setLoading(false);
    }
  };
  const resendVerification = async () => {
    const form = formRef.current;
    const identifier = form?.elements.identifier?.value;
    const password = form?.elements.password?.value;
    setNotice('');
    setNoticeType('error');
    setLoading(true);
    try {
      await vault.resendVerificationEmail({ identifier, password });
      setNeedsVerification(false);
      setNoticeType('success');
      setNotice('A fresh verification link has been sent to your email.');
    } catch (error) {
      setNotice(authErrorMessage(error, 'Could not resend the verification email.'));
    } finally {
      setLoading(false);
    }
  };
  const continueWithGoogle = async () => {
    setNotice('');
    setNoticeType('error');
    setLoading(true);
    try {
      const authenticatedUser = await vault.loginWithGoogle();
      onAuthenticated(authenticatedUser);
    } catch (error) {
      setNotice(authErrorMessage(error, 'Google sign-in could not be completed.'));
    } finally {
      setLoading(false);
    }
  };
  const passwordField = (name, label, autoComplete, show, toggle) => <label>{label}<span className="auth-password-wrap"><input name={name} type={show ? 'text' : 'password'} autoComplete={autoComplete} required placeholder="Enter your password"/><button type="button" className="auth-password-toggle" onClick={() => toggle(value => !value)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={18}/> : <Eye size={18}/>}</button></span></label>;
  return <main className="auth-page">
    <section className="auth-panel">
      <button className="back-link" onClick={() => navigate('home')}>← Back to home</button>
      <div className="auth-brand"><Brand onClick={() => navigate('home')}/></div>
      <span className="section-kicker">{resetMode ? 'PASSWORD RECOVERY' : signup ? 'CREATE YOUR ACCOUNT' : 'WELCOME BACK'}</span>
      <h1>{resetMode ? 'Reset your password.' : signup ? 'Create your account.' : 'Sign in to SecretVault.'}</h1>
      <p>{resetMode ? 'Enter your account email and Firebase will send a secure password reset link.' : signup ? 'Save and manage the secrets you share.' : 'Sign in securely with your email address.'}</p>
      {window.location.protocol === 'file:' && <p className="auth-notice auth-notice-error" role="status">This page was opened as a file. Firebase sign-in needs the local website address: http://localhost:5173/</p>}
      <form className="auth-form" ref={formRef} onSubmit={submit}>
        {signup && <label>Full name<input name="fullName" autoComplete="name" required placeholder="Your name"/></label>}
        <label>{resetMode ? 'Registered email address' : 'Email address'}
          <input name="identifier" type="email" autoComplete={signup || resetMode ? 'email' : 'username'} required placeholder={resetMode ? 'Enter your registered email address' : 'you@example.com'}/>
        </label>
        {!resetMode && <>
          {passwordField('password', 'Password', signup ? 'new-password' : 'current-password', showPassword, setShowPassword)}
          {signup && passwordField('confirmPassword', 'Confirm password', 'new-password', showConfirmPassword, setShowConfirmPassword)}
        </>}
        {!signup && !resetMode && <button type="button" className="auth-forgot" onClick={() => { setResetMode(true); setResetStage('request'); setNotice(''); }}>Forgot password?</button>}
        <Button type="submit" className="auth-submit" disabled={loading || (signup && signupSucceeded)}>{loading ? 'Please wait…' : resetMode ? 'Send reset link' : signup ? 'Create account' : 'Login'} {!loading && <ArrowRight size={16}/>}</Button>
        {(needsVerification || signupSucceeded) && <button type="button" className="auth-forgot" disabled={loading} onClick={resendVerification}>Resend verification link</button>}
        {notice && <p className={`auth-notice auth-notice-${noticeType}`} role="status">{notice}</p>}
      </form>
      {!resetMode && <><div className="auth-provider-divider"><span>or</span></div><button type="button" className="auth-google-button" onClick={continueWithGoogle} disabled={loading}><GoogleMark/>Continue with Google</button></>}
      {resetMode ? <div className="auth-switch"><button onClick={() => { setResetMode(false); setNotice(''); }}>← Back to login</button></div> : <div className="auth-switch">{signup ? 'Already have an account?' : 'New to SecretVault?'} <button onClick={() => setMode(signup ? 'login' : 'signup')}>{signup ? 'Login' : 'Sign up'}</button></div>}
      <small className="auth-legal">By continuing, you agree to use SecretVault responsibly.</small>
    </section>
    <aside className="auth-aside"><div className="auth-aside-icon"><ShieldCheck size={24}/></div><span className="section-kicker">PRIVATE BY DESIGN</span><h2>Your workspace,<br/><span>kept simple.</span></h2><p>Keep track of the temporary links you create and manage access from one place.</p><div className="auth-feature"><Check size={15}/> See active and expired links</div><div className="auth-feature"><Check size={15}/> Revoke a link when needed</div><div className="auth-feature"><Check size={15}/> Keep your workspace organized</div></aside>
  </main>;
}
function InfoPage({ view, navigate, faqOpen, setFaqOpen, authenticated }) {
  const pageData = {
    how: { kicker:'HOW IT WORKS', title:<>Share something sensitive.<br/><span>Then let it disappear.</span></>, lead:'SecretVault turns a private note into a link with clear limits. No recipient account or long-lived chat history required.' },
    security: { kicker:'SECURITY', title:<>Privacy should feel simple.<br/><span>Protection should be thoughtful.</span></>, lead:'SecretVault is designed around short-lived access, clear controls, and content-free operational records.' },
    'use-cases': { kicker:'USE CASES', title:<>A safer handoff for<br/><span>the things that matter.</span></>, lead:'Use a temporary link when a message, credential, or note should not live in a conversation forever.' },
    faq: { kicker:'HELP & FAQ', title:<>Good questions.<br/><span>Clear answers.</span></>, lead:'Learn how secret links, expiry, access limits, and the current project demo work.' },
    contact: { kicker:'CONTACT', title:<>Questions or feedback?<br/><span>We’re here to help.</span></>, lead:'For project questions, feedback, or collaboration, use the contact details below.' },
  }[view];
  const faqRows = [
    ['What happens after someone opens my secret?', 'The link remains available until the secret expires or its owner revokes it. Anyone with the link can open it again.'],
    ['Does the recipient need an account?', 'No. Anyone with the link can open it, and password protection can add another layer when you need it.'],
    ['Can I revoke a link before it expires?', 'Yes. From your dashboard, you can revoke an active link at any time.'],
    ['Is this production ready?', 'This project now uses a PostgreSQL backend with encrypted secret storage and protected share links. Review deployment settings and security requirements before using it for real sensitive data.'],
  ];
  const submitContact = (event) => { event.preventDefault(); const data = new FormData(event.currentTarget); const subject = encodeURIComponent(data.get('subject') || 'SecretVault project enquiry'); const body = encodeURIComponent(`Name: ${data.get('name')}\n\n${data.get('message')}`); window.location.href = `mailto:mishraadityakumar95@gmail.com?subject=${subject}&body=${body}`; };
  return <><main className="info-page"><button className="back-link" onClick={() => navigate('home')}>← Back to home</button><header className="info-hero"><span className="section-kicker">{pageData.kicker}</span><h1>{pageData.title}</h1><p>{pageData.lead}</p></header>
    {view === 'how' && <div className="info-cards three"><InfoCard n="01" title="Write what you need to share" text="Add a secure note, password, private URL, or choose a file. Give it a helpful label for your dashboard." icon={<FileText/>}/><InfoCard n="02" title="Set expiry and password" text="Choose when the link expires and optionally protect it with a separate share password." icon={<TimerReset/>}/><InfoCard n="03" title="Send the link privately" text="Copy the generated link and share it with the intended recipient. Revoke or refresh it from your dashboard." icon={<ArrowUpRight/>}/></div>}
    {view === 'security' && <div className="info-cards two"><InfoCard title="Expiry and revocation" text="Every public open checks the secret expiry and whether its owner has revoked the share link." icon={<Clock3/>}/><InfoCard title="Private operational records" text="Secret values are omitted from Dashboard list responses and logs. Public access requires the unguessable link token." icon={<EyeOff/>}/><InfoCard title="Optional share password" text="The share password is bcrypt-hashed and checked by a rate-limited public endpoint." icon={<ShieldCheck/>}/><InfoCard title="Encrypted storage" text="Values and file bytes use AES-256-GCM at rest. The share link itself is a bearer credential, so send it carefully." icon={<CircleHelp/>}/></div>}
    {view === 'use-cases' && <div className="info-cards three"><InfoCard title="Passwords & credentials" text="Share a temporary login or access credential without leaving it in a persistent chat thread." icon={<KeyRound/>}/><InfoCard title="Private notes" text="Send a short note that should be available for a limited window or number of views." icon={<FileText/>}/><InfoCard title="Developer handoffs" text="Pass along API keys, configuration values, or deployment details with an expiry setting." icon={<Zap/>}/></div>}
    {view === 'faq' && <div className="faq-list info-faq">{faqRows.map(([q,a],i)=><article className="faq-item" key={q}><button onClick={()=>setFaqOpen(faqOpen===i?-1:i)}><span>{q}</span><span className="faq-plus">{faqOpen===i?'−':'+'}</span></button>{faqOpen===i&&<p>{a}</p>}</article>)}</div>}
    {view === 'contact' && <div className="contact-layout"><div className="contact-details"><a className="contact-card" href="tel:+916204990391"><span><Phone size={20}/></span><small>PHONE</small><strong>+91 62049 90391</strong><em>Call us <ArrowUpRight size={15}/></em></a><a className="contact-card" href="mailto:mishraadityakumar95@gmail.com"><span><Mail size={20}/></span><small>EMAIL</small><strong>mishraadityakumar95@gmail.com</strong><em>Send an email <ArrowUpRight size={15}/></em></a></div><form className="contact-form" onSubmit={submitContact}><h2>Send a message</h2><p>Your email app will open with your message ready to send.</p><label>Your name<input name="name" required placeholder="Enter your name"/></label><label>Email subject<input name="subject" required placeholder="What would you like to discuss?"/></label><label>Message<textarea name="message" required rows="5" placeholder="Write your message…"/></label><Button type="submit">Continue to email <ArrowRight size={16}/></Button></form></div>}
    <div className="info-bottom"><div><ShieldCheck size={19}/><span><strong>Share thoughtfully</strong><small>Temporary links reduce persistence; they can’t prevent copying after a secret is revealed.</small></span></div></div>
  </main><Footer navigate={navigate} authenticated={authenticated}/></>;
}
function GoogleMark() { return <svg aria-hidden="true" viewBox="0 0 48 48" width="20" height="20"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.9 6.1-15Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.3H5.8a20 20 0 0 0 0 17.8l6.8-5.3Z"/><path fill="#EA4335" d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 6.1 29.5 4 24 4A20 20 0 0 0 5.8 15.1l6.8 5.3C14.2 15.6 18.7 12 24 12Z"/></svg>; }
function InfoCard({ n, title, text, icon }) { return <article className="info-card"><div className="info-card-top">{n && <span>{n}</span>}<i>{icon}</i></div><h2>{title}</h2><p>{text}</p></article>; }
function SlidersIcon() { return <span className="tiny-sliders">☷</span>; }
function Footer({ navigate, authenticated }) { return <footer className="footer"><div className="footer-main"><div className="footer-brand"><Brand onClick={() => navigate('home')}/><p>Good things don’t always need to stick around. Share the sensitive stuff, then let it go.</p><button className="footer-contact" onClick={() => navigate('contact')}>Contact us <ArrowUpRight size={14}/></button></div><div className="footer-links"><div><span>EXPLORE</span><button onClick={() => navigate('how')}>How it works</button><button onClick={() => navigate('security')}>Security</button><button onClick={() => navigate('use-cases')}>Use cases</button><button onClick={() => navigate('faq')}>FAQ</button></div><div><span>YOUR SPACE</span>{authenticated && <button onClick={() => navigate('dashboard')}>Your dashboard</button>}<button onClick={() => navigate('contact')}>Contact us</button></div><div><span>A NOTE ON PRIVACY</span><p>We believe the best place for a secret is somewhere it won’t stay forever.</p></div></div></div><div className="footer-bottom"><span>© {new Date().getFullYear()} SecretVault. Made with care for the things you keep close.</span><div><button onClick={() => navigate('security')}>Privacy</button><button onClick={() => navigate('faq')}>Terms</button><span className="footer-status"><i/> SecretVault demo</span></div></div></footer>; }
function Button({ children, onClick, type = 'button', variant = 'primary', className = '', disabled = false, ...props }) {
  const variantClass = variant === 'secondary' ? 'button-secondary' : 'button-primary';
  return <button type={type} className={`button ${variantClass} ${className}`.trim()} onClick={onClick} disabled={disabled} {...props}>{children}</button>;
}

function Brand({ onClick }) {
  return <button type="button" className="brand" onClick={onClick} aria-label="SecretVault home"><span className="brand-mark"><LockKeyhole size={17}/></span><span>SecretVault</span></button>;
}

function Toast() { return null; }

export default App;
