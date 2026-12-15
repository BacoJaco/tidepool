// Prints a new VAPID key pair and a notify secret for phone push.
//   node scripts/vapid-keys.mjs
// The public key goes in the phone app's env (VITE_VAPID_PUBLIC_KEY) and the notify function's
// secrets; the private key and the secret only ever go in Supabase secrets, never in a file.
const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
  'verify',
]);
const b64url = (bytes) => Buffer.from(bytes).toString('base64url');
const publicKey = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)));
const { d } = await crypto.subtle.exportKey('jwk', kp.privateKey);
const secret = b64url(crypto.getRandomValues(new Uint8Array(32)));
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${d}`);
console.log(`NOTIFY_SECRET=${secret}`);
