(function () {
  const APP_BASE = 'https://app.weebwe.com';

  function sanitizeSvg(svgText) {
    if (!svgText || typeof svgText !== 'string') return '';
    const trimmed = svgText.trim();
    if (!trimmed.startsWith('<svg')) return '';
    return trimmed
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+="[^"]*"/gi, '');
  }

  async function fetchDockConfig(project) {
    if (!project) return [];
    const url = `${APP_BASE}/${encodeURIComponent(project)}/menu/dock.json`;
    try {
      const res = await fetch(url, { credentials: 'include', cache: 'no-store' });
      if (!res.ok) return [];
      const data = await res.json();
      if (Array.isArray(data)) return data.slice(0, 5);
      if (data && Array.isArray(data.items)) return data.items.slice(0, 5);
      return [];
    } catch {
      return [];
    }
  }

  class WeebweDock extends HTMLElement {
    static get observedAttributes() {
      return ['project', 'active'];
    }

    constructor() {
      super();
      this._items = [];
      this._activeId = this.getAttribute('active') || '';
    }

    connectedCallback() {
      this._load();
    }

    attributeChangedCallback(name, oldVal, newVal) {
      if (!this.isConnected || oldVal === newVal) return;
      if (name === 'active') {
        this._activeId = newVal || '';
        this._render();
      } else if (name === 'project') {
        this._load();
      }
    }

    async _load() {
      const project = (this.getAttribute('project') || '').trim();
      this._items = await fetchDockConfig(project);
      this._render();
    }

    _iconHtml(item) {
      if (item.svg) {
        const safe = sanitizeSvg(item.svg);
        if (safe) return safe;
      }
      if (item.icon) {
        const src = String(item.icon).replace(/"/g, '&quot;');
        return `<img src="${src}" alt="" aria-hidden="true" />`;
      }
      return `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
        </svg>
      `;
    }

    _render() {
      if (!this._items.length) {
        this.innerHTML = '';
        return;
      }

      const items = this._items;
      const centerIndex = items.length === 5 ? 2 : Math.floor(items.length / 2);

      const buttonsHtml = items.map((item, idx) => {
        const id = String(item.id || item.key || idx);
        const isCenter = items.length >= 3 && idx === centerIndex;
        const isActive = this._activeId
          ? this._activeId === id
          : Boolean(item.active);
        const href = item.href || item.url || '';
        const ariaLabel = String(item.label || item.title || `Item ${idx + 1}`).replace(/"/g, '&quot;');
        const cls = [
          'ww-dock-btn',
          isCenter ? 'ww-dock-btn--center' : '',
          isActive ? 'is-active' : ''
        ].filter(Boolean).join(' ');

        if (href) {
          const target = item.external ? ' target="_blank" rel="noopener noreferrer"' : '';
          return `<a class="${cls}" href="${href}"${target} data-dock-id="${id}" aria-label="${ariaLabel}">${this._iconHtml(item)}</a>`;
        }
        return `<button type="button" class="${cls}" data-dock-id="${id}" aria-label="${ariaLabel}">${this._iconHtml(item)}</button>`;
      }).join('');

      this.innerHTML = `
        <style>
          weebwe-dock {
            display: block;
            position: fixed;
            left: 0;
            right: 0;
            bottom: 0;
            z-index: 35;
            pointer-events: none;
          }
          .ww-dock-wrap {
            position: relative;
            height: var(--weebwe-dock-h, 68px);
            padding: 0 12px env(safe-area-inset-bottom, 0px);
            display: flex;
            align-items: center;
            justify-content: space-around;
            background: var(--weebwe-surface, rgba(255, 255, 255, 0.94));
            border-top: 1px solid var(--weebwe-border, rgba(15, 23, 42, 0.1));
            backdrop-filter: blur(14px);
            pointer-events: auto;
          }
          .ww-dock-btn {
            position: relative;
            width: 44px;
            height: 44px;
            border-radius: 14px;
            border: 1px solid transparent;
            background: transparent;
            color: var(--weebwe-muted, #475569);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            text-decoration: none;
            cursor: pointer;
            transition: transform 0.15s ease, color 0.18s ease, background-color 0.18s ease, border-color 0.18s ease;
          }
          .ww-dock-btn:hover {
            color: var(--weebwe-brand, #0094FE);
            background: rgba(0, 148, 254, 0.08);
          }
          .ww-dock-btn.is-active {
            color: var(--weebwe-brand, #0094FE);
            background: rgba(0, 148, 254, 0.12);
          }
          .ww-dock-btn--center {
            width: 54px;
            height: 54px;
            margin-top: -22px;
            border-radius: 18px;
            background: var(--weebwe-brand, #0094FE);
            color: #FFFFFF;
            border: 2px solid var(--weebwe-champagne, #F4DFB8);
            box-shadow: 0 10px 24px -6px rgba(0, 148, 254, 0.65);
          }
          .ww-dock-btn--center:hover,
          .ww-dock-btn--center.is-active {
            background: var(--weebwe-brand-deep, #0066CC);
            color: #FFFFFF;
            transform: translateY(-2px);
          }
          .ww-dock-btn:active {
            transform: scale(0.94);
          }
          .ww-dock-btn svg,
          .ww-dock-btn img {
            width: 22px;
            height: 22px;
            object-fit: contain;
            display: block;
          }
          .ww-dock-btn--center svg,
          .ww-dock-btn--center img {
            width: 25px;
            height: 25px;
          }
        </style>
        <nav class="ww-dock-wrap" aria-label="Нижня панель">
          ${buttonsHtml}
        </nav>
      `;

      this.querySelectorAll('[data-dock-id]').forEach((el) => {
        el.addEventListener('click', (e) => {
          const id = el.getAttribute('data-dock-id') || '';
          const item = this._items.find((x, i) => String(x.id || x.key || i) === id) || null;
          this._activeId = id;
          this.querySelectorAll('[data-dock-id]').forEach((node) => {
            node.classList.toggle('is-active', node.getAttribute('data-dock-id') === id);
          });
          this.dispatchEvent(new CustomEvent('weebwe-dock-select', {
            bubbles: true,
            detail: { id, item, originalEvent: e }
          }));
        });
      });
    }
  }

  if (!customElements.get('weebwe-dock')) {
    customElements.define('weebwe-dock', WeebweDock);
  }
})();
