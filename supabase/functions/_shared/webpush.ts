// Web Push with only WebCrypto (works in Deno and Node 20+), so the notify function needs no
// third-party push library.
//
// - Message encryption: RFC 8291 (Message Encryption for Web Push) with the aes128gcm content
//   coding of RFC 8188, one record.
// - Sender identity: RFC 8292 (VAPID), an ES256 JWT for the push service's origin.

export interface PushSubscriptionKeys {
  readonly endpoint: string;
  /** The browser's P-256 public key, base64url (65 bytes uncompressed). */
  readonly p256dh: string;
  /** The browser's 16-byte auth secret, base64url. */
  readonly auth: string;
}

export interface VapidKeys {
  /** base64url, 65-byte uncompressed P-256 point (the key the phone app subscribes with). */
  readonly publicKey: string;
  /** base64url, 32-byte private scalar. */
  readonly privateKey: string;
  /** "mailto:…" or "https://…", so push services can reach the sender. */
  readonly subject: string;
}

export interface PushOptions {
  /** Seconds the push service may keep the message for an offline phone. */
  readonly ttl?: number;
  readonly urgency?: 'very-low' | 'low' | 'normal' | 'high';
  /** Replaces an undelivered message with the same topic (≤32 base64url characters). */
  readonly topic?: string;
}

const enc = new TextEncoder();

export function b64urlEncode(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}

async function hkdf(
  salt: Uint8Array<ArrayBuffer>,
  ikm: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  bytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info },
    key,
    bytes * 8,
  );
  return new Uint8Array(bits);
}

/** Import a raw 65-byte P-256 public key. */
function importPublic(raw: Uint8Array<ArrayBuffer>, usage: 'ecdh' | 'verify'): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    raw,
    usage === 'ecdh'
      ? { name: 'ECDH', namedCurve: 'P-256' }
      : { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    usage === 'ecdh' ? [] : ['verify'],
  );
}

/** The content-encryption key and nonce for one message (RFC 8291 §3.4, RFC 8188 §2.2). */
export async function deriveKeys(
  ecdhSecret: Uint8Array<ArrayBuffer>,
  authSecret: Uint8Array<ArrayBuffer>,
  uaPublic: Uint8Array<ArrayBuffer>,
  asPublic: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
): Promise<{ cek: Uint8Array<ArrayBuffer>; nonce: Uint8Array<ArrayBuffer> }> {
  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  return { cek, nonce };
}

/** Encrypt `payload` for one subscription. Returns the full aes128gcm request body. */
export async function encryptPayload(
  sub: Pick<PushSubscriptionKeys, 'p256dh' | 'auth'>,
  payload: Uint8Array,
  // Tests pass fixed values; normally both are fresh per message.
  fixed?: { salt: Uint8Array<ArrayBuffer>; keys: CryptoKeyPair },
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublic = b64urlDecode(sub.p256dh);
  const authSecret = b64urlDecode(sub.auth);
  if (uaPublic.length !== 65 || authSecret.length !== 16) throw new Error('bad subscription keys');
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const asKeys =
    fixed?.keys ??
    ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits',
    ])) as CryptoKeyPair);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', asKeys.publicKey));
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: await importPublic(uaPublic, 'ecdh') },
      asKeys.privateKey,
      256,
    ),
  );
  const { cek, nonce } = await deriveKeys(ecdhSecret, authSecret, uaPublic, asPublic, salt);
  // One record: the payload, then the 0x02 "last record" delimiter (no further padding).
  const plain = concat(payload, Uint8Array.of(2));
  const rs = 4096;
  // Header (86 bytes) and tag (16) must fit one record with the payload.
  if (plain.length + 16 > rs) throw new Error('payload too large');
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plain),
  );
  const header = concat(
    salt,
    Uint8Array.of((rs >>> 24) & 255, (rs >>> 16) & 255, (rs >>> 8) & 255, rs & 255),
    Uint8Array.of(asPublic.length),
    asPublic,
  );
  return concat(header, cipher);
}

/** Import the VAPID private key (raw scalar + public point) for signing. */
async function vapidSigningKey(keys: VapidKeys): Promise<CryptoKey> {
  const pub = b64urlDecode(keys.publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('bad VAPID public key');
  return crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      d: keys.privateKey,
      x: b64urlEncode(pub.slice(1, 33)),
      y: b64urlEncode(pub.slice(33, 65)),
      ext: true,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
}

/** The `Authorization` header value for a push to `endpoint` (RFC 8292 §3). */
export async function vapidAuthorization(
  endpoint: string,
  keys: VapidKeys,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<string> {
  const aud = new URL(endpoint).origin;
  const header = b64urlEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  // At most 24 hours ahead; 12 leaves room for clock skew.
  const claims = b64urlEncode(
    enc.encode(JSON.stringify({ aud, exp: nowSeconds + 12 * 3600, sub: keys.subject })),
  );
  const signingInput = `${header}.${claims}`;
  // WebCrypto ECDSA signatures are already the raw r‖s form that JWS ES256 uses.
  const sig = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      await vapidSigningKey(keys),
      enc.encode(signingInput),
    ),
  );
  return `vapid t=${signingInput}.${b64urlEncode(sig)}, k=${keys.publicKey}`;
}

/** Check a VAPID JWT against the public key (used by tests). */
export async function verifyVapid(
  authorization: string,
  publicKey: string,
): Promise<Record<string, unknown> | null> {
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(authorization);
  if (!m || m[2] !== publicKey) return null;
  const [h, c, s] = (m[1] as string).split('.');
  if (!h || !c || !s) return null;
  const ok = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    await importPublic(b64urlDecode(publicKey), 'verify'),
    b64urlDecode(s),
    enc.encode(`${h}.${c}`),
  );
  return ok
    ? (JSON.parse(new TextDecoder().decode(b64urlDecode(c))) as Record<string, unknown>)
    : null;
}

/** Build the HTTP request for one push. The caller sends it with `fetch`. */
export async function buildPushRequest(
  sub: PushSubscriptionKeys,
  payload: string,
  keys: VapidKeys,
  opts: PushOptions = {},
): Promise<{ url: string; init: RequestInit }> {
  const body = await encryptPayload(sub, enc.encode(payload));
  const headers: Record<string, string> = {
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(opts.ttl ?? 6 * 3600),
    Urgency: opts.urgency ?? 'normal',
    Authorization: await vapidAuthorization(sub.endpoint, keys),
  };
  if (opts.topic) headers['Topic'] = opts.topic;
  return { url: sub.endpoint, init: { method: 'POST', headers, body } };
}
