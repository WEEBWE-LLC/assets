const ALLOWED_HOSTS = new Set([
  'gowid.weebwe.com',
  'assets.weebwe.com',
  'app.weebwe.com'
]);

function isWeebweHost(host) {
  if (!host) return false;
  const clean = host.toLowerCase().replace(/:\d+$/, '');
  return ALLOWED_HOSTS.has(clean) || clean.endsWith('.weebwe.com');
}

function resolveCorsOrigin(request) {
  const origin = request.headers.get('Origin');
  if (origin) {
    try {
      const u = new URL(origin);
      if (isWeebweHost(u.hostname)) return origin;
    } catch {}
  }
  return 'https://weebwe.com';
}

function hasAllowedSource(request) {
  const origin = request.headers.get('Origin');
  if (origin) {
    try {
      if (isWeebweHost(new URL(origin).hostname)) return true;
    } catch {}
  }

  const referer = request.headers.get('Referer');
  if (referer) {
    try {
      if (isWeebweHost(new URL(referer).hostname)) return true;
    } catch {}
  }

  return false;
}

function isPublicAssetPath(pathname) {
  return pathname.startsWith('/brand/') || pathname === '/ui/weebwe-login-btn.js';
}

function forbiddenPage() {
  const html = `<!DOCTYPE html>
<html lang="uk">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>403 — WEEBWE</title>
  <style>
    :root {
      --ww-blue: #0094FE;
      --ww-white: #FFFFFF;
    }
    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    html, body {
      height: 100dvh;
      width: 100%;
      overflow: hidden;
      background: var(--ww-blue);
      color: var(--ww-white);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .ww-403 {
      height: 100dvh;
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 20px;
      padding: 24px;
      text-align: center;
    }
    .ww-403__badge {
      width: 96px;
      height: 96px;
      border-radius: 28px;
      background: var(--ww-white);
      color: var(--ww-blue);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 20px 44px -12px rgba(0, 32, 74, 0.35);
    }
    .ww-403__badge svg {
      width: 64px;
      height: 64px;
      display: block;
    }
    .ww-403__code {
      font-size: clamp(56px, 12vw, 92px);
      font-weight: 800;
      letter-spacing: -0.04em;
      line-height: 1;
    }
    .ww-403__label {
      font-size: 16px;
      font-weight: 600;
      opacity: 0.92;
      letter-spacing: 0.02em;
    }
    .ww-403__btn {
      margin-top: 6px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 42px;
      padding: 0 22px;
      border-radius: 12px;
      border: 1.5px solid var(--ww-white);
      background: transparent;
      color: var(--ww-white);
      font-family: inherit;
      font-size: 14px;
      font-weight: 700;
      text-decoration: none;
      transition: background 0.16s ease, color 0.16s ease, transform 0.14s ease;
    }
    .ww-403__btn:hover {
      background: var(--ww-white);
      color: var(--ww-blue);
    }
    .ww-403__btn:active {
      transform: scale(0.97);
    }
  </style>
</head>
<body>
  <main class="ww-403">
    <div class="ww-403__badge" aria-hidden="true">
      <svg viewBox="0 0 512 512" fill="currentColor">
        <g transform="translate(256, 256) scale(0.78) translate(-500, -492.5)">
          <path d="M 191.72 325 H 271.62 A 48 48 0 0 1 314.56 351.54 L 435.83 594.09 A 49 49 0 0 1 348.17 637.91 Z"/>
          <polygon points="431.22,436 483.5,540.57 460.79,586 408.5,481.43"/>
          <path d="M 458.17 431.91 A 49 49 0 0 1 545.83 388.09 L 648.83 594.09 A 49 49 0 0 1 561.17 637.91 Z"/>
          <path d="M 808.28 325 H 728.38 A 48 48 0 0 0 685.44 351.54 L 621 480.43 L 675.79 590 Z"/>
        </g>
      </svg>
    </div>
    <div class="ww-403__code">403</div>
    <div class="ww-403__label">WEEBWE</div>
    <a class="ww-403__btn" href="https://weebwe.com">weebwe.com</a>
  </main>
</body>
</html>`;

  return new Response(html, {
    status: 403,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

export default {
  async fetch(request, env) {
    const corsOrigin = resolveCorsOrigin(request);

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': corsOrigin,
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
          'Access-Control-Allow-Credentials': 'true',
          'Vary': 'Origin'
        }
      });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const dest = request.headers.get('Sec-Fetch-Dest') || '';
    const accept = request.headers.get('Accept') || '';

    if (isPublicAssetPath(path)) {
      const res = await env.ASSETS.fetch(request);
      const headers = new Headers(res.headers);
      headers.set('Access-Control-Allow-Origin', '*');
      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers
      });
    }

    const isDirectNavigation =
      dest === 'document' || (dest === '' && accept.includes('text/html'));

    if (isDirectNavigation || !hasAllowedSource(request)) {
      return forbiddenPage();
    }

    const res = await env.ASSETS.fetch(request);
    const headers = new Headers(res.headers);
    headers.set('Access-Control-Allow-Origin', corsOrigin);
    headers.set('Access-Control-Allow-Credentials', 'true');
    headers.set('Vary', 'Origin, Referer, Sec-Fetch-Dest');

    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers
    });
  }
};
