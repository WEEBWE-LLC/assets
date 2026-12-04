const JWKS_URL = 'https://gowid.weebwe.com/.well-known/jwks.json';
const EXPECTED_ISSUER = 'https://gowid.weebwe.com';

let cachedKeys = null;
let cacheExpiresAt = 0;

function base64UrlToBytes(b64url) {
  const clean = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = clean.padEnd(Math.ceil(clean.length / 4) * 4, '=');
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function decodeBase64UrlJson(b64url) {
  const bytes = base64UrlToBytes(b64url);
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function getJwksKeys(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedKeys && now < cacheExpiresAt) {
    return cachedKeys;
  }
  const res = await fetch(JWKS_URL, { cf: { cacheTtl: 300 } });
  if (!res.ok) throw new Error('jwks_fetch_failed');
  const data = await res.json();
  if (!data || !Array.isArray(data.keys)) throw new Error('jwks_invalid');
  cachedKeys = data.keys;
  cacheExpiresAt = now + 5 * 60 * 1000;
  return cachedKeys;
}

export async function verifyWeebweJwt(token, { audience = null } = {}) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = decodeBase64UrlJson(parts[0]);
    const payload = decodeBase64UrlJson(parts[1]);
    if (header.alg !== 'ES256' || header.typ !== 'JWT') return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.iss !== EXPECTED_ISSUER) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 15) return null;
    if (audience && payload.aud !== audience) return null;

    let keys = await getJwksKeys(false);
    let jwk = keys.find((k) => k.kid === header.kid && k.kty === 'EC' && k.crv === 'P-256');
    if (!jwk) {
      keys = await getJwksKeys(true);
      jwk = keys.find((k) => k.kid === header.kid && k.kty === 'EC' && k.crv === 'P-256');
    }
    if (!jwk) return null;

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );

    const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const signature = base64UrlToBytes(parts[2]);

    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      cryptoKey,
      signature,
      signingInput
    );

    return valid ? payload : null;
  } catch {
    return null;
  }
}
