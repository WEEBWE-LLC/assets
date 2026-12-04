(function () {
  const GOWID_ORIGIN = 'https://gowid.weebwe.com';
  const STYLE_ID = 'weebwe-login-btn-styles';

  const LOGO_SVG =
    '<svg viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">' +
      '<g transform="translate(256, 256) scale(0.78) translate(-500, -492.5)">' +
        '<path d="M 191.72 325 H 271.62 A 48 48 0 0 1 314.56 351.54 L 435.83 594.09 A 49 49 0 0 1 348.17 637.91 Z"/>' +
        '<polygon points="431.22,436 483.5,540.57 460.79,586 408.5,481.43"/>' +
        '<path d="M 458.17 431.91 A 49 49 0 0 1 545.83 388.09 L 648.83 594.09 A 49 49 0 0 1 561.17 637.91 Z"/>' +
        '<path d="M 808.28 325 H 728.38 A 48 48 0 0 0 685.44 351.54 L 621 480.43 L 675.79 590 Z"/>' +
      '</g>' +
    '</svg>';

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .weebwe-login-btn {
        position: relative;
        display: inline-flex;
        align-items: center;
        width: fit-content;
        height: 34px;
        padding: 0 12px;
        border-radius: 11px;
        border: 1.5px solid #FFFFFF;
        background: #0094FE;
        color: #FFFFFF;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 13.5px;
        font-weight: 800;
        letter-spacing: -0.01em;
        line-height: 1;
        cursor: pointer;
        white-space: nowrap;
        text-decoration: none;
        box-shadow: 0 0 0 1.5px #0094FE;
        transition: transform 0.14s ease, filter 0.18s ease;
      }
      .weebwe-login-btn:hover {
        filter: brightness(0.95);
      }
      .weebwe-login-btn:active {
        transform: scale(0.96);
      }
      .weebwe-login-btn__mark {
        width: 42px;
        height: 42px;
        margin: 0 1ch;
        border-radius: 999px;
        border: 2px solid #0094FE;
        background: #FFFFFF;
        color: #0094FE;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        box-shadow: 0 0 0 1.5px #FFFFFF;
      }
      .weebwe-login-btn__mark svg {
        width: 28px;
        height: 28px;
        display: block;
      }
    `;
    document.head.appendChild(style);
  }

  function createButtonElement(project, redirectUri, onSuccess) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'weebwe-login-btn';
    btn.setAttribute('aria-label', 'Go ID');
    btn.innerHTML =
      '<span>Go</span>' +
      `<span class="weebwe-login-btn__mark" aria-hidden="true">${LOGO_SVG}</span>` +
      '<span>ID</span>';

    btn.addEventListener('click', () => {
      const clientId = (project || 'weebwe').trim();
      if (window.WeebweAuth && typeof window.WeebweAuth.signIn === 'function') {
        window.WeebweAuth.signIn(clientId, (session) => {
          btn.dispatchEvent(new CustomEvent('weebwe-login-success', {
            bubbles: true,
            detail: { project: clientId, session }
          }));
          if (typeof onSuccess === 'function') onSuccess(session);
        });
        return;
      }
      const lang = (document.documentElement.lang || 'uk').toLowerCase();
      const origin = encodeURIComponent(redirectUri || window.location.origin);
      const url = `${GOWID_ORIGIN}/?project=${encodeURIComponent(clientId)}&origin=${origin}&lang=${encodeURIComponent(lang)}`;
      window.location.assign(url);
    });

    return btn;
  }

  class WeebweLoginButton extends HTMLElement {
    static get observedAttributes() {
      return ['project', 'redirect-uri'];
    }

    connectedCallback() {
      ensureStyles();
      this._render();
    }

    attributeChangedCallback() {
      if (this.isConnected) this._render();
    }

    _render() {
      const project = this.getAttribute('project') || 'weebwe';
      const redirectUri = this.getAttribute('redirect-uri') || '';
      this.innerHTML = '';
      this.appendChild(createButtonElement(project, redirectUri));
    }
  }

  function hydratePresetButtons(root = document) {
    ensureStyles();
    root.querySelectorAll('[data-weebwe-login]').forEach((el) => {
      if (el.dataset.weebweBound === '1') return;
      el.dataset.weebweBound = '1';
      const project = el.getAttribute('data-project') || el.getAttribute('data-weebwe-login') || 'weebwe';
      const redirectUri = el.getAttribute('data-redirect-uri') || '';
      const btn = createButtonElement(project, redirectUri);
      el.replaceWith(btn);
    });
  }

  if (!customElements.get('weebwe-login-btn')) {
    customElements.define('weebwe-login-btn', WeebweLoginButton);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => hydratePresetButtons());
  } else {
    hydratePresetButtons();
  }

  window.WeebweLoginButtonWidget = {
    mount(target, options = {}) {
      ensureStyles();
      const container = typeof target === 'string' ? document.querySelector(target) : target;
      if (!container) return null;
      const btn = createButtonElement(options.project, options.redirectUri, options.onSuccess);
      container.innerHTML = '';
      container.appendChild(btn);
      return btn;
    }
  };
})();
