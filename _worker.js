const ALLOWED_HOSTS = new Set([
  'gowid.weebwe.com',
  'my.weebwe.com',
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
  return '*';
}

export default {
  async fetch(request, env) {
    try {
      const corsOrigin = resolveCorsOrigin(request);

      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': corsOrigin,
            'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization',
            'Vary': 'Origin'
          }
        });
      }

      const res = await env.ASSETS.fetch(request);
      const headers = new Headers(res.headers);
      headers.set('Access-Control-Allow-Origin', corsOrigin);
      headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      headers.set('Vary', 'Origin');

      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers
      });
    } catch {
      return new Response('Internal Server Error', { status: 500 });
    }
  }
};
