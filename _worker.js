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

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type'
        }
      });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const dest = request.headers.get('Sec-Fetch-Dest') || '';
    const accept = request.headers.get('Accept') || '';

    if (path.startsWith('/brand/')) {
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
      return new Response('Forbidden', {
        status: 403,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store'
        }
      });
    }

    const res = await env.ASSETS.fetch(request);
    const headers = new Headers(res.headers);
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Vary', 'Origin, Referer, Sec-Fetch-Dest');

    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers
    });
  }
};
