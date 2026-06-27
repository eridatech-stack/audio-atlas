// =============================================================
//  Symmetric encryption for user-supplied API keys
//  -----------------------------------------------------------
//  Uses AES-256-GCM with a key derived from KEY_ENCRYPTION_SECRET.
//  Keys are never logged or returned in API responses — they leave
//  the server only as encrypted blobs in MySQL and as decrypted
//  values inside outbound API calls to ElevenLabs / Anthropic.
// =============================================================

const crypto = require('crypto');

function getKey() {
  const secret = process.env.KEY_ENCRYPTION_SECRET;
  if (!secret) {
    throw new Error('KEY_ENCRYPTION_SECRET is not set. Generate one with: openssl rand -base64 32');
  }
  // Derive a fixed-length key from the secret
  return crypto.scryptSync(secret, 'audioatlas-key-salt', 32);
}

function encrypt(plaintext) {
  if (plaintext == null || plaintext === '') return null;
  const key = getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Concatenate iv | tag | ciphertext, base64-encode the result
  return Buffer.concat([iv, tag, enc]).toString('base64');
}

function decrypt(blob) {
  if (!blob) return null;
  try {
    const key = getKey();
    const buf = Buffer.from(blob, 'base64');
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const enc = buf.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  } catch (e) {
    // Don't leak internals; the caller logs as needed.
    return null;
  }
}

module.exports = { encrypt, decrypt };
