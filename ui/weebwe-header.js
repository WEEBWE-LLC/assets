(function () {
  const ASSETS_BASE = 'https://assets.weebwe.com';
  const APP_BASE = 'https://app.weebwe.com';
  const SSO_ORIGIN = 'https://sso.weebwe.com';
  const SESSION_KEY = 'weebwe_sso_session';

  function readSession() {
    try {
      if (window.WeebweAuth && typeof window.WeebweAuth.getSession === 'function') {
        const s = window.WeebweAuth.getSession();
        if (s && (s.token || s.user || s.email || s.username)) return s;
      }
    } catch {}

    try {
      const m = document.cookie.match(/(?:^|;\s*)weebwe_sso_session=([^;]+)/);
      if (m) return JSON.parse(decodeURIComponent(m[1]));
    } catch {}

    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function logoutSession() {
    try {
      if (window.WeebweAuth && typeof window.WeebweAuth.clearSession === 'function') {
        window.WeebweAuth.clearSession();
        return;
      }
    } catch {}

    try { localStorage.removeItem(SESSION_KEY); } catch {}
    try {
      document.cookie = `${SESSION_KEY}=; Path=/; Max-Age=0; Secure; SameSite=Lax`;
      const host = window.location.hostname;
      if (host === 'weebwe.com' || host.endsWith('.weebwe.com')) {
        document.cookie = `${SESSION_KEY}=; Domain=.weebwe.com; Path=/; Max-Age=0; Secure; SameSite=Lax`;
      }
    } catch {}
  }

  function getUserLabel(session) {
    if (!session || typeof session !== 'object') return 'WEEBWE ID';
    const u = session.user || session;
    if (u.username) return `@${String(u.username).replace(/^@+/, '')}`;
    if (u.name) return String(u.name);
    if (u.email) return String(u.email);
    return 'WEEBWE ID';
  }

  function getUserInitial(session) {
    const label = getUserLabel(session).replace(/^@+/, '').trim();
    return label ? label[0].toUpperCase() : 'W';
  }

  async function fetchProjectMenu(project, isAuth) {
    if (!project) return [];
    const file = isAuth ? 'auth.json' : 'guest.json';
    const url = `${APP_BASE}/${encodeURIComponent(project)}/menu/${file}`;
    try {
      const res = await fetch(url, { credentials: 'include', cache: 'no-store' });
      if (!res.ok) return [];
      const data = await res.json();
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.items)) return data.items;
      return [];
    } catch {
      return [];
    }
  }

  class WeebweHeader extends HTMLElement {
    static get observedAttributes() {
      return ['project', 'title', 'drawer', 'langs'];
    }

    constructor() {
      super();
      this._drawerOpen = false;
      this._profileOpen = false;
      this._menuItems = [];
      this._session = readSession();
      this._onDocClick = this._handleDocClick.bind(this);
      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onStorage = this._handleStorage.bind(this);
    }

    connectedCallback() {
      this._render();
      this._loadMenu();
      document.addEventListener('click', this._onDocClick);
      document.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('storage', this._onStorage);
      window.addEventListener('focus', () => this._refreshAuth());
    }

    disconnectedCallback() {
      document.removeEventListener('click', this._onDocClick);
      document.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('storage', this._onStorage);
    }

    attributeChangedCallback() {
      if (this.isConnected) {
        this._render();
        this._loadMenu();
      }
    }

    _handleStorage(e) {
      if (!e || e.key === SESSION_KEY) {
        this._refreshAuth();
      }
    }

    _refreshAuth() {
      const prevAuth = Boolean(this._session);
      this._session = readSession();
      const nextAuth = Boolean(this._session);
      this._render();
      if (prevAuth !== nextAuth) {
        this._loadMenu();
      }
    }

    _handleDocClick(e) {
      if (!this.contains(e.target)) {
        this._profileOpen = false;
        this._drawerOpen = false;
        this._syncPanels();
      }
    }

    _handleKeyDown(e) {
      if (e.key === 'Escape' && (this._profileOpen || this._drawerOpen)) {
        this._profileOpen = false;
        this._drawerOpen = false;
        this._syncPanels();
      }
    }

    async _loadMenu() {
      const hasDrawer = this.hasAttribute('drawer');
      const project = (this.getAttribute('project') || '').trim();
      if (!hasDrawer || !project) {
        this._menuItems = [];
        this._syncDrawerButton();
        return;
      }
      this._menuItems = await fetchProjectMenu(project, Boolean(this._session));
      this._syncDrawer();
    }

    _triggerLogin() {
      const project = (this.getAttribute('project') || 'public').trim();
      if (window.WeebweAuth && typeof window.WeebweAuth.signIn === 'function') {
        window.WeebweAuth.signIn(project, (payload) => {
          this._session = payload || readSession();
          this._render();
          this._loadMenu();
          this.dispatchEvent(new CustomEvent('weebwe-auth-change', {
            bubbles: true,
            detail: { authenticated: true, session: this._session }
          }));
        });
        return;
      }
      const ret = encodeURIComponent(window.location.href);
      window.location.assign(`${SSO_ORIGIN}/auth/?client_id=${encodeURIComponent(project)}&redirect_uri=${ret}`);
    }

    _triggerLogout() {
      logoutSession();
      this._session = null;
      this._profileOpen = false;
      this._drawerOpen = false;
      this._render();
      this._loadMenu();
      this.dispatchEvent(new CustomEvent('weebwe-auth-change', {
        bubbles: true,
        detail: { authenticated: false, session: null }
      }));
    }

    _syncDrawerButton() {
      const burger = this.querySelector('[data-action="toggle-drawer"]');
      if (!burger) return;
      const show = this.hasAttribute('drawer') && this._menuItems.length > 0;
      burger.style.display = show ? 'inline-flex' : 'none';
    }

    _syncPanels() {
      const profileMenu = this.querySelector('[data-panel="profile"]');
      const drawerEl = this.querySelector('[data-panel="drawer"]');
      const backdropEl = this.querySelector('[data-panel="backdrop"]');

      if (profileMenu) profileMenu.classList.toggle('is-open', this._profileOpen);
      if (drawerEl) drawerEl.classList.toggle('is-open', this._drawerOpen);
      if (backdropEl) backdropEl.classList.toggle('is-open', this._drawerOpen);
    }

    _syncDrawer() {
      this._syncDrawerButton();
      const listEl = this.querySelector('[data-drawer-list]');
      if (!listEl) return;

      if (!this._menuItems.length) {
        listEl.innerHTML = '';
        this._drawerOpen = false;
        this._syncPanels();
        return;
      }

      listEl.innerHTML = this._menuItems.map((item) => {
        const label = String(item.label || item.title || '').replace(/</g, '&lt;');
        const href = item.href || item.url || '#';
        const target = item.external ? ' target="_blank" rel="noopener noreferrer"' : '';
        return `<a class="ww-drawer-link" href="${href}"${target}><span>${label}</span></a>`;
      }).join('');
    }

    _render() {
      const title = (this.getAttribute('title') || 'WEEBWE').replace(/</g, '&lt;');
      const hasDrawer = this.hasAttribute('drawer') && this._menuItems.length > 0;
      const langsAttr = (this.getAttribute('langs') || '').trim();
      const langs = langsAttr ? langsAttr.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) : [];
      const currentLang = (document.documentElement.lang || 'uk').toUpperCase();

      const authHtml = this._session
        ? `
          <div class="ww-profile-wrap">
            <button type="button" class="ww-avatar-btn" data-action="toggle-profile" aria-label="Профіль">
              <span>${getUserInitial(this._session)}</span>
            </button>
            <div class="ww-profile-menu${this._profileOpen ? ' is-open' : ''}" data-panel="profile">
              <div class="ww-profile-meta">${getUserLabel(this._session).replace(/</g, '&lt;')}</div>
              <a class="ww-profile-item" href="${SSO_ORIGIN}" rel="noopener">WEEBWE ID</a>
              <button type="button" class="ww-profile-item ww-profile-item--danger" data-action="logout">Вийти</button>
            </div>
          </div>
        `
        : `
          <button type="button" class="weebwe-login-btn" data-action="login" aria-label="Go WiD">
            <span class="weebwe-login-btn__mark" aria-hidden="true">
              <img src="${ASSETS_BASE}/brand/logo.svg" alt="" />
            </span>
            <span>Go WiD</span>
          </button>
        `;

      const langsHtml = langs.length > 1
        ? `
          <div class="ww-lang-switch">
            ${langs.map((code) => `
              <button type="button" class="ww-lang-btn${currentLang === code ? ' is-active' : ''}" data-lang="${code}">${code}</button>
            `).join('')}
          </div>
        `
        : '';

      this.innerHTML = `
        <style>
          weebwe-header {
            display: block;
            position: relative;
            z-index: 40;
          }
          .ww-hdr {
            height: var(--weebwe-header-h, 56px);
            padding: 0 14px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            background: var(--weebwe-surface, rgba(255, 255, 255, 0.92));
            border-bottom: 1px solid var(--weebwe-border, rgba(15, 23, 42, 0.1));
            backdrop-filter: blur(12px);
          }
          .ww-hdr-left {
            display: flex;
            align-items: center;
            gap: 10px;
            min-width: 0;
          }
          .ww-icon-btn {
            width: 36px;
            height: 36px;
            border-radius: 11px;
            border: 1px solid var(--weebwe-border, rgba(15, 23, 42, 0.1));
            background: transparent;
            color: var(--weebwe-ink, #0F172A);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            flex-shrink: 0;
          }
          .ww-icon-btn:hover {
            border-color: var(--weebwe-brand, #0094FE);
            color: var(--weebwe-brand, #0094FE);
          }
          .ww-brand-link {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            text-decoration: none;
            color: var(--weebwe-ink, #0F172A);
            font-weight: 700;
            font-size: 15px;
            letter-spacing: -0.01em;
            white-space: nowrap;
          }
          .ww-brand-logo {
            width: 28px;
            height: 28px;
            display: block;
            flex-shrink: 0;
          }
          .ww-hdr-right {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-shrink: 0;
          }
          .weebwe-login-btn__mark {
            width: 20px;
            height: 20px;
            border-radius: 999px;
            background: #FFFFFF;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            overflow: hidden;
          }
          .weebwe-login-btn__mark img {
            width: 16px;
            height: 16px;
            display: block;
          }
          .ww-lang-switch {
            display: inline-flex;
            align-items: center;
            padding: 2px;
            border-radius: 999px;
            border: 1px solid var(--weebwe-border, rgba(15, 23, 42, 0.1));
            background: rgba(15, 23, 42, 0.03);
          }
          .ww-lang-btn {
            border: none;
            background: transparent;
            color: var(--weebwe-muted, #475569);
            font-size: 11px;
            font-weight: 700;
            padding: 4px 8px;
            border-radius: 999px;
            cursor: pointer;
          }
          .ww-lang-btn.is-active {
            background: var(--weebwe-brand, #0094FE);
            color: #FFFFFF;
          }
          .ww-profile-wrap {
            position: relative;
          }
          .ww-avatar-btn {
            width: 36px;
            height: 36px;
            border-radius: 999px;
            border: 1.5px solid var(--weebwe-champagne, #F4DFB8);
            background: var(--weebwe-brand, #0094FE);
            color: #FFFFFF;
            font-weight: 700;
            font-size: 13px;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
          }
          .ww-profile-menu {
            display: none;
            position: absolute;
            top: calc(100% + 8px);
            right: 0;
            min-width: 196px;
            padding: 6px;
            border-radius: 14px;
            background: #FFFFFF;
            border: 1px solid var(--weebwe-border, rgba(15, 23, 42, 0.12));
            box-shadow: 0 14px 32px -10px rgba(15, 23, 42, 0.22);
            z-index: 60;
            flex-direction: column;
            gap: 2px;
          }
          .ww-profile-menu.is-open {
            display: flex;
          }
          .ww-profile-meta {
            padding: 8px 10px;
            font-size: 12px;
            font-weight: 600;
            color: var(--weebwe-muted, #475569);
            border-bottom: 1px solid var(--weebwe-border, rgba(15, 23, 42, 0.08));
            margin-bottom: 2px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
          .ww-profile-item {
            display: flex;
            align-items: center;
            width: 100%;
            padding: 8px 10px;
            border: none;
            border-radius: 10px;
            background: transparent;
            color: var(--weebwe-ink, #0F172A);
            font-size: 13px;
            font-weight: 600;
            text-decoration: none;
            text-align: left;
            cursor: pointer;
          }
          .ww-profile-item:hover {
            background: rgba(0, 148, 254, 0.08);
            color: var(--weebwe-brand, #0094FE);
          }
          .ww-profile-item--danger {
            color: #DC2626;
          }
          .ww-profile-item--danger:hover {
            background: rgba(220, 38, 38, 0.08);
            color: #DC2626;
          }
          .ww-backdrop {
            display: none;
            position: fixed;
            inset: 0;
            background: rgba(15, 23, 42, 0.35);
            z-index: 45;
          }
          .ww-backdrop.is-open {
            display: block;
          }
          .ww-drawer {
            position: fixed;
            top: 0;
            left: 0;
            bottom: 0;
            width: min(280px, 84vw);
            background: #FFFFFF;
            border-right: 1px solid var(--weebwe-border, rgba(15, 23, 42, 0.12));
            box-shadow: 0 20px 45px -15px rgba(15, 23, 42, 0.28);
            z-index: 50;
            transform: translateX(-100%);
            transition: transform 0.22s ease;
            display: flex;
            flex-direction: column;
          }
          .ww-drawer.is-open {
            transform: translateX(0);
          }
          .ww-drawer-head {
            height: var(--weebwe-header-h, 56px);
            padding: 0 14px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            border-bottom: 1px solid var(--weebwe-border, rgba(15, 23, 42, 0.1));
            font-weight: 700;
            font-size: 14px;
          }
          .ww-drawer-list {
            padding: 10px;
            display: flex;
            flex-direction: column;
            gap: 4px;
            overflow-y: auto;
          }
          .ww-drawer-link {
            display: flex;
            align-items: center;
            padding: 10px 12px;
            border-radius: 11px;
            text-decoration: none;
            color: var(--weebwe-ink, #0F172A);
            font-size: 14px;
            font-weight: 600;
          }
          .ww-drawer-link:hover {
            background: rgba(0, 148, 254, 0.08);
            color: var(--weebwe-brand, #0094FE);
          }
        </style>

        <header class="ww-hdr">
          <div class="ww-hdr-left">
            <button type="button" class="ww-icon-btn" data-action="toggle-drawer" aria-label="Меню" style="display:${hasDrawer ? 'inline-flex' : 'none'}">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <a class="ww-brand-link" href="/">
              <img class="ww-brand-logo" src="${ASSETS_BASE}/brand/logo.svg" alt="WEEBWE" />
              <span>${title}</span>
            </a>
          </div>

          <div class="ww-hdr-right">
            ${langsHtml}
            ${authHtml}
          </div>
        </header>

        <div class="ww-backdrop${this._drawerOpen ? ' is-open' : ''}" data-panel="backdrop" data-action="close-drawer"></div>
        <aside class="ww-drawer${this._drawerOpen ? ' is-open' : ''}" data-panel="drawer" aria-label="Меню проєкту">
          <div class="ww-drawer-head">
            <span>${title}</span>
            <button type="button" class="ww-icon-btn" data-action="close-drawer" aria-label="Закрити">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
          <nav class="ww-drawer-list" data-drawer-list></nav>
        </aside>
      `;

      this._syncDrawer();
      this._bindEvents();
    }

    _bindEvents() {
      const burger = this.querySelector('[data-action="toggle-drawer"]');
      if (burger) {
        burger.addEventListener('click', (e) => {
          e.stopPropagation();
          this._drawerOpen = !this._drawerOpen;
          this._profileOpen = false;
          this._syncPanels();
        });
      }

      this.querySelectorAll('[data-action="close-drawer"]').forEach((el) => {
        el.addEventListener('click', () => {
          this._drawerOpen = false;
          this._syncPanels();
        });
      });

      const loginBtn = this.querySelector('[data-action="login"]');
      if (loginBtn) {
        loginBtn.addEventListener('click', () => this._triggerLogin());
      }

      const avatarBtn = this.querySelector('[data-action="toggle-profile"]');
      if (avatarBtn) {
        avatarBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this._profileOpen = !this._profileOpen;
          this._syncPanels();
        });
      }

      const logoutBtn = this.querySelector('[data-action="logout"]');
      if (logoutBtn) {
        logoutBtn.addEventListener('click', () => this._triggerLogout());
      }

      this.querySelectorAll('[data-lang]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const lang = btn.getAttribute('data-lang').toLowerCase();
          document.documentElement.lang = lang;
          this.dispatchEvent(new CustomEvent('weebwe-lang-change', {
            bubbles: true,
            detail: { lang }
          }));
          this._render();
        });
      });
    }
  }

  if (!customElements.get('weebwe-header')) {
    customElements.define('weebwe-header', WeebweHeader);
  }
})();

