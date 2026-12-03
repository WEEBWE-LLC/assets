(function () {
  const GOWID_EMBED_URL = 'https://gowid.weebwe.com/embed.html';
  const GOWID_ORIGIN = 'https://gowid.weebwe.com';
  const SESSION_KEY = 'weebwe_sso_session';

  let activeBackdrop = null;
  let activeResolver = null;
  let activeCallback = null;

  function readSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeSession(session) {
    try {
      if (session) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch {}
  }

  function closeModal(resultSession = null) {
    if (activeBackdrop && activeBackdrop.parentNode) {
      activeBackdrop.parentNode.removeChild(activeBackdrop);
    }
    activeBackdrop = null;

    if (typeof activeCallback === 'function') {
      const cb = activeCallback;
      activeCallback = null;
      cb(resultSession);
    }

    if (typeof activeResolver === 'function') {
      const resolve = activeResolver;
      activeResolver = null;
      resolve(resultSession);
    }
  }

  function handleMessage(event) {
    if (event.origin !== GOWID_ORIGIN) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === 'WEEBWE_GOWID_CLOSE') {
      closeModal(null);
      return;
    }

    if (data.type === 'WEEBWE_GOWID_AUTH' && data.session) {
      writeSession(data.session);
      window.dispatchEvent(
        new CustomEvent('weebwe-auth-change', { detail: { session: data.session } })
      );
      closeModal(data.session);
    }
  }

  window.addEventListener('message', handleMessage);

  function signIn(project = 'weebwe', callback = null) {
    if (activeBackdrop) {
      closeModal(null);
    }

    activeCallback = typeof callback === 'function' ? callback : null;

    const backdrop = document.createElement('div');
    backdrop.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:2147483646',
      'background:rgba(15,23,42,0.48)',
      'backdrop-filter:blur(6px)',
      '-webkit-backdrop-filter:blur(6px)',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:16px'
    ].join(';');

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal(null);
    });

    const frame = document.createElement('iframe');
    const lang = (document.documentElement.lang || 'uk').toLowerCase();
    const url = `${GOWID_EMBED_URL}?project=${encodeURIComponent(project)}&lang=${encodeURIComponent(lang)}`;

    frame.src = url;
    frame.title = 'WEEBWE Go ID';
    frame.allow = 'publickey-credentials-get *; publickey-credentials-create *';
    frame.style.cssText = [
      'width:100%',
      'max-width:416px',
      'height:460px',
      'max-height:92dvh',
      'border:0',
      'border-radius:24px',
      'background:transparent',
      'overflow:hidden'
    ].join(';');

    backdrop.appendChild(frame);
    document.body.appendChild(backdrop);
    activeBackdrop = backdrop;

    return new Promise((resolve) => {
      activeResolver = resolve;
    });
  }

  function signOut() {
    writeSession(null);
    window.dispatchEvent(
      new CustomEvent('weebwe-auth-change', { detail: { session: null } })
    );
  }

  window.WeebweAuth = {
    getSession: readSession,
    signIn,
    signOut
  };
})();
