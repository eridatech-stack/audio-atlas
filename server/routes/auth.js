// =============================================================
//  Auth routes — signup, login, logout, me, update-account
// =============================================================

const express = require('express');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { query, queryOne, insertReturningId } = require('../db');
const { encrypt, decrypt } = require('../crypto-util');
const { requireAuth } = require('../auth-middleware');

const router = express.Router();

const BCRYPT_ROUNDS = 12;
const SESSION_HOURS = parseInt(process.env.SESSION_HOURS || '720', 10);

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: (process.env.PUBLIC_URL || '').startsWith('https://'),
    maxAge: SESSION_HOURS * 60 * 60 * 1000,
    path: '/',
  };
}

async function createSession(userId, userAgent) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_HOURS * 3600 * 1000);
  await query(
    `INSERT INTO sessions (token, user_id, expires_at, user_agent) VALUES (?, ?, ?, ?)`,
    [token, userId, expires, (userAgent || '').slice(0, 250)]
  );
  return token;
}

// ----- POST /api/auth/signup -----
router.post('/signup', async (req, res) => {
  if (process.env.ALLOW_SIGNUP === 'false') {
    return res.status(403).json({ error: 'Signup is disabled on this server.' });
  }
  const { email, password, name } = req.body || {};
  if (!isValidEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }

  try {
    const exists = await queryOne(`SELECT id FROM users WHERE email = ?`, [email.toLowerCase()]);
    if (exists) return res.status(409).json({ error: 'An account with that email already exists.' });

    // First user becomes owner; subsequent users are editors.
    const userCount = await queryOne(`SELECT COUNT(*) as n FROM users`);
    const role = userCount.n === 0 ? 'owner' : 'editor';

    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const userId = await insertReturningId(
      `INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, ?)`,
      [email.toLowerCase(), hash, name || null, role]
    );

    const token = await createSession(userId, req.headers['user-agent']);
    res.cookie('atlas_session', token, cookieOptions());
    res.json({ user: { id: userId, email: email.toLowerCase(), name: name || null, role } });
  } catch (e) {
    console.error('signup:', e);
    res.status(500).json({ error: 'Could not create account.' });
  }
});

// ----- POST /api/auth/login -----
router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!isValidEmail(email) || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email and password required.' });
  }
  try {
    const user = await queryOne(
      `SELECT id, email, password_hash, name, role FROM users WHERE email = ?`,
      [email.toLowerCase()]
    );
    if (!user) return res.status(401).json({ error: 'Invalid email or password.' });
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid email or password.' });

    const token = await createSession(user.id, req.headers['user-agent']);
    res.cookie('atlas_session', token, cookieOptions());
    res.json({ user: { id: user.id, email: user.email, name: user.name, role: user.role } });
  } catch (e) {
    console.error('login:', e);
    res.status(500).json({ error: 'Login failed.' });
  }
});

// ----- POST /api/auth/logout -----
router.post('/logout', async (req, res) => {
  const token = req.cookies?.atlas_session;
  if (token) {
    try { await query(`DELETE FROM sessions WHERE token = ?`, [token]); } catch {}
  }
  res.clearCookie('atlas_session', { path: '/' });
  res.json({ ok: true });
});

// ----- GET /api/auth/me -----
router.get('/me', requireAuth, async (req, res) => {
  // Surface whether keys are set (but never the keys themselves)
  const user = await queryOne(
    `SELECT id, email, name, role,
            (elevenlabs_key_encrypted IS NOT NULL) as has_eleven_key,
            (anthropic_key_encrypted IS NOT NULL) as has_claude_key,
            voice_id, voice_settings
     FROM users WHERE id = ?`,
    [req.user.id]
  );
  if (!user) return res.status(404).json({ error: 'User not found.' });
  res.json({
    user: {
      id: user.id, email: user.email, name: user.name, role: user.role,
      hasElevenLabsKey: !!user.has_eleven_key,
      hasClaudeKey: !!user.has_claude_key,
      voiceId: user.voice_id,
      voiceSettings: user.voice_settings,
    },
  });
});

// ----- PATCH /api/auth/me — update profile / keys / voice prefs -----
router.patch('/me', requireAuth, async (req, res) => {
  const { name, elevenLabsKey, anthropicKey, voiceId, voiceSettings, clearElevenLabsKey, clearClaudeKey } = req.body || {};
  const updates = [];
  const params = [];

  if (typeof name === 'string') { updates.push(`name = ?`); params.push(name); }
  if (typeof elevenLabsKey === 'string' && elevenLabsKey.length > 0) {
    updates.push(`elevenlabs_key_encrypted = ?`); params.push(encrypt(elevenLabsKey));
  }
  if (clearElevenLabsKey === true) { updates.push(`elevenlabs_key_encrypted = NULL`); }
  if (typeof anthropicKey === 'string' && anthropicKey.length > 0) {
    updates.push(`anthropic_key_encrypted = ?`); params.push(encrypt(anthropicKey));
  }
  if (clearClaudeKey === true) { updates.push(`anthropic_key_encrypted = NULL`); }
  if (typeof voiceId === 'string') { updates.push(`voice_id = ?`); params.push(voiceId || null); }
  if (voiceSettings !== undefined) { updates.push(`voice_settings = ?`); params.push(JSON.stringify(voiceSettings)); }

  if (updates.length === 0) return res.json({ ok: true, noop: true });

  params.push(req.user.id);
  await query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
  res.json({ ok: true });
});

// ----- POST /api/auth/change-password -----
router.post('/change-password', requireAuth, async (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (typeof oldPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8) {
    return res.status(400).json({ error: 'Old password required; new password must be at least 8 characters.' });
  }
  const user = await queryOne(`SELECT password_hash FROM users WHERE id = ?`, [req.user.id]);
  const ok = await bcrypt.compare(oldPassword, user.password_hash);
  if (!ok) return res.status(401).json({ error: 'Current password is incorrect.' });
  const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await query(`UPDATE users SET password_hash = ? WHERE id = ?`, [hash, req.user.id]);
  // Invalidate all other sessions
  await query(`DELETE FROM sessions WHERE user_id = ? AND token != ?`, [req.user.id, req.sessionToken]);
  res.json({ ok: true });
});

// Internal helper used by other routes that need to decrypt the user's API keys.
async function getDecryptedKeys(userId) {
  const row = await queryOne(
    `SELECT elevenlabs_key_encrypted, anthropic_key_encrypted FROM users WHERE id = ?`,
    [userId]
  );
  if (!row) return { elevenLabs: null, anthropic: null };
  return {
    elevenLabs: decrypt(row.elevenlabs_key_encrypted),
    anthropic: decrypt(row.anthropic_key_encrypted),
  };
}

module.exports = router;
module.exports.getDecryptedKeys = getDecryptedKeys;
