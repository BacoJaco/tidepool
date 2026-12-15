import { describe, expect, it } from 'vitest';
import {
  b64urlDecode,
  b64urlEncode,
  buildPushRequest,
  deriveKeys,
  encryptPayload,
  vapidAuthorization,
  verifyVapid,
} from './webpush.ts';

/** Import a P-256 key pair from raw base64url private scalar and public point. */
async function pair(priv: string, pub: string, alg: 'ECDH' | 'ECDSA'): Promise<CryptoKeyPair> {
  const p = b64urlDecode(pub);
  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: b64urlEncode(p.slice(1, 33)),
    y: b64urlEncode(p.slice(33)),
  };
  const usages: KeyUsage[] = alg === 'ECDH' ? ['deriveBits'] : ['sign'];
  return {
    privateKey: await crypto.subtle.importKey(
      'jwk',
      { ...jwk, d: priv },
      { name: alg, namedCurve: 'P-256' },
      true,
      usages,
    ),
    publicKey: await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: alg, namedCurve: 'P-256' },
      true,
      alg === 'ECDH' ? [] : ['verify'],
    ),
  };
}

/** What a browser does with an incoming push: decrypt with its own private key. */
async function decrypt(body: Uint8Array<ArrayBuffer>, uaKeys: CryptoKeyPair, auth: string) {
  const salt = body.slice(0, 16);
  const idlen = body[20] as number;
  const asPublic = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);
  const uaPublic = new Uint8Array(await crypto.subtle.exportKey('raw', uaKeys.publicKey));
  const asKey = await crypto.subtle.importKey(
    'raw',
    asPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const ecdh = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, uaKeys.privateKey, 256),
  );
  const { cek, nonce } = await deriveKeys(ecdh, b64urlDecode(auth), uaPublic, asPublic, salt);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, cipher),
  );
  expect(plain.at(-1)).toBe(2);
  return new TextDecoder().decode(plain.slice(0, -1));
}

// RFC 8291 Appendix A (published example values, not real keys). `clientRandom` is the
// subscription's 16-byte auth value.
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  clientRandom: 'BTBZMqHH6r4Tts7J_aSIgg',
  uaPublic:
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  asPublic:
    'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

describe('web push encryption', () => {
  it('matches the RFC 8291 example message', async () => {
    const body = await encryptPayload(
      { p256dh: RFC.uaPublic, auth: RFC.clientRandom },
      new TextEncoder().encode(RFC.plaintext),
      { salt: b64urlDecode(RFC.salt), keys: await pair(RFC.asPrivate, RFC.asPublic, 'ECDH') },
    );
    expect(b64urlEncode(body)).toBe(RFC.body);
  });

  it('decrypts the RFC example with the browser key', async () => {
    const ua = await pair(RFC.uaPrivate, RFC.uaPublic, 'ECDH');
    expect(await decrypt(b64urlDecode(RFC.body), ua, RFC.clientRandom)).toBe(RFC.plaintext);
  });

  it('round-trips a fresh message for a new subscription', async () => {
    const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits',
    ])) as CryptoKeyPair;
    const p256dh = b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey)));
    const auth = b64urlEncode(crypto.getRandomValues(new Uint8Array(16)));
    const text = JSON.stringify({ title: 'Tidepool', body: '🐢 is thinking of you' });
    const body = await encryptPayload({ p256dh, auth }, new TextEncoder().encode(text));
    expect(await decrypt(body, ua, auth)).toBe(text);
  });

  it('refuses malformed subscription keys', async () => {
    await expect(
      encryptPayload({ p256dh: 'AAAA', auth: RFC.clientRandom }, new Uint8Array(1)),
    ).rejects.toThrow();
  });
});

describe('VAPID', () => {
  it('signs a JWT for the push service origin that verifies with the public key', async () => {
    const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
    const publicKey = b64urlEncode(
      new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)),
    );
    const keys = { publicKey, privateKey: jwk.d!, subject: 'mailto:test@example.test' };
    const header = await vapidAuthorization('https://push.example.test/send/abc', keys, 1000);
    const claims = await verifyVapid(header, publicKey);
    expect(claims).toEqual({
      aud: 'https://push.example.test',
      exp: 1000 + 12 * 3600,
      sub: 'mailto:test@example.test',
    });

    const req = await buildPushRequest(
      {
        endpoint: 'https://push.example.test/send/abc',
        p256dh: RFC.uaPublic,
        auth: RFC.clientRandom,
      },
      '{"title":"x"}',
      keys,
      { topic: 'heart', urgency: 'high' },
    );
    const h = req.init.headers as Record<string, string>;
    expect([h['Content-Encoding'], h['Topic'], h['Urgency']]).toEqual([
      'aes128gcm',
      'heart',
      'high',
    ]);
  });
});
