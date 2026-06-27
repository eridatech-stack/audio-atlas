// =============================================================
//  AI + TTS routes
//  -----------------------------------------------------------
//  These wrap external APIs using the authenticated user's
//  stored keys. Keys never leave the server in plaintext via
//  the API responses.
// =============================================================

const express = require('express');
const https = require('https');
const http = require('http');
const { URL } = require('url');
const { query, queryOne } = require('../db');
const { requireAuth } = require('../auth-middleware');
const { getDecryptedKeys } = require('./auth');
const { saveAudioFile } = require('./files');
const { canAccess } = require('./tours');

const router = express.Router();

// ============================================================
//  POST /api/ai/claude — text completion
// ============================================================
router.post('/claude', requireAuth, async (req, res) => {
  const { prompt, model, maxTokens } = req.body || {};
  if (!prompt) return res.status(400).json({ error: 'prompt required.' });

  const keys = await getDecryptedKeys(req.user.id);
  if (!keys.anthropic) return res.status(400).json({ error: 'No Anthropic API key on file. Add one in Settings.' });

  try {
    const result = await callAnthropic(keys.anthropic, prompt, model, maxTokens);
    // Log usage
    if (result.usage) {
      const chars = (result.usage.input_tokens || 0) * 4 + (result.usage.output_tokens || 0) * 4;
      await query(
        `INSERT INTO usage_log (user_id, kind, characters, metadata) VALUES (?, 'claude', ?, ?)`,
        [req.user.id, chars, JSON.stringify({ model, usage: result.usage })]
      );
    }
    res.json({ text: result.text, usage: result.usage });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

function callAnthropic(apiKey, prompt, model = 'claude-sonnet-4-20250514', maxTokens = 2500) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ model, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] });
    const req = https.request({
      host: 'api.anthropic.com',
      path: '/v1/messages',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
    }, r => {
      let body = '';
      r.on('data', c => { body += c; });
      r.on('end', () => {
        if (r.statusCode !== 200) {
          return reject(new Error(`Anthropic ${r.statusCode}: ${body.slice(0, 300)}`));
        }
        try {
          const data = JSON.parse(body);
          const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
          resolve({ text, usage: data.usage });
        } catch (e) {
          reject(new Error('Bad response from Anthropic: ' + e.message));
        }
      });
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

// ============================================================
//  POST /api/ai/fetch-url — fetch a public web page server-side
// ============================================================
router.post('/fetch-url', requireAuth, async (req, res) => {
  const { url } = req.body || {};
  if (!url) return res.status(400).json({ error: 'url required.' });
  try {
    const { html, finalUrl } = await fetchUrl(url);
    const { title, text } = htmlToText(html);
    const capped = text.length > 18000 ? text.slice(0, 18000) + '\n\n[...content truncated]' : text;
    await query(
      `INSERT INTO usage_log (user_id, kind, characters, metadata) VALUES (?, 'fetch', ?, ?)`,
      [req.user.id, capped.length, JSON.stringify({ url: finalUrl, title })]
    );
    res.json({ title, text: capped, finalUrl, originalLength: text.length });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

function fetchUrl(targetUrl, redirects = 0) {
  return new Promise((resolve, reject) => {
    let parsed;
    try { parsed = new URL(targetUrl); }
    catch { return reject(new Error('Invalid URL')); }
    if (!['https:', 'http:'].includes(parsed.protocol)) return reject(new Error('Only http/https URLs supported'));
    if (redirects > 5) return reject(new Error('Too many redirects'));

    const lib = parsed.protocol === 'https:' ? https : http;
    const r = lib.request({
      host: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      timeout: 15000,
    }, resp => {
      if (resp.statusCode >= 300 && resp.statusCode < 400 && resp.headers.location) {
        const redirectUrl = new URL(resp.headers.location, targetUrl).toString();
        resp.resume();
        return fetchUrl(redirectUrl, redirects + 1).then(resolve, reject);
      }
      if (resp.statusCode >= 400) return reject(new Error(`Upstream ${resp.statusCode}`));
      let raw = ''; resp.setEncoding('utf8');
      resp.on('data', c => { raw += c; });
      resp.on('end', () => resolve({ html: raw, finalUrl: targetUrl }));
    });
    r.on('error', reject);
    r.on('timeout', () => { r.destroy(); reject(new Error('Timeout')); });
    r.end();
  });
}

function htmlToText(html) {
  let s = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const titleMatch = s.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim() : '';
  s = s.replace(/<\/(p|div|h[1-6]|li|br|tr)>/gi, '\n')
       .replace(/<br\s*\/?>/gi, '\n')
       .replace(/<[^>]+>/g, ' ')
       .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
       .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&[a-z0-9#]+;/gi, ' ');
  s = s.replace(/[ \t]+/g, ' ').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { title, text: s };
}

// ============================================================
//  GET /api/tts/voices — list user's ElevenLabs voices
// ============================================================
router.get('/voices', requireAuth, async (req, res) => {
  const keys = await getDecryptedKeys(req.user.id);
  if (!keys.elevenLabs) return res.status(400).json({ error: 'No ElevenLabs API key on file.' });
  try {
    const data = await elevenGet(keys.elevenLabs, '/v1/voices');
    res.json({ voices: data.voices || [] });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

// ----- GET /api/tts/user — user info (character usage) -----
router.get('/user-info', requireAuth, async (req, res) => {
  const keys = await getDecryptedKeys(req.user.id);
  if (!keys.elevenLabs) return res.status(400).json({ error: 'No ElevenLabs API key on file.' });
  try {
    const data = await elevenGet(keys.elevenLabs, '/v1/user');
    res.json(data);
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

function elevenGet(apiKey, path) {
  return new Promise((resolve, reject) => {
    https.request({
      host: 'api.elevenlabs.io',
      path,
      method: 'GET',
      headers: { 'xi-api-key': apiKey, 'Accept': 'application/json' },
    }, r => {
      let body = '';
      r.on('data', c => { body += c; });
      r.on('end', () => {
        if (r.statusCode !== 200) return reject(new Error(`ElevenLabs ${r.statusCode}: ${body.slice(0, 200)}`));
        try { resolve(JSON.parse(body)); }
        catch (e) { reject(new Error('Bad ElevenLabs response')); }
      });
    }).on('error', reject).end();
  });
}

// ============================================================
//  POST /api/tts/synth/:tourId — generate audio for one track
// ============================================================
router.post('/synth/:tourId', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.tourId);
  const access = await canAccess(tourId, req.user.id, 'edit');
  if (!access) return res.status(403).json({ error: 'No edit access.' });

  const { trackId, text, voiceId, voiceName, voiceSettings, modelId } = req.body || {};
  if (!trackId || !text || !voiceId) return res.status(400).json({ error: 'trackId, text, voiceId required.' });

  const keys = await getDecryptedKeys(req.user.id);
  if (!keys.elevenLabs) return res.status(400).json({ error: 'No ElevenLabs API key on file.' });

  try {
    const audio = await elevenTTS(keys.elevenLabs, voiceId, text, voiceSettings, modelId);
    await saveAudioFile(tourId, trackId, audio, {
      voiceId, voiceName, characters: text.length, userId: req.user.id,
    });
    await query(
      `INSERT INTO usage_log (user_id, tour_id, kind, characters, metadata) VALUES (?, ?, 'tts', ?, ?)`,
      [req.user.id, tourId, text.length, JSON.stringify({ voiceId, modelId: modelId || 'eleven_multilingual_v2' })]
    );
    res.json({ ok: true, audioUrl: `/api/files/audio/${tourId}/${encodeURIComponent(trackId)}` });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

function elevenTTS(apiKey, voiceId, text, voiceSettings, modelId = 'eleven_multilingual_v2') {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      text, model_id: modelId,
      voice_settings: voiceSettings || { stability: 0.5, similarity_boost: 0.75, style: 0, use_speaker_boost: true },
    });
    const req = https.request({
      host: 'api.elevenlabs.io',
      path: `/v1/text-to-speech/${voiceId}`,
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        'Accept': 'audio/mpeg',
      },
    }, r => {
      const chunks = [];
      r.on('data', c => chunks.push(c));
      r.on('end', () => {
        if (r.statusCode !== 200) {
          const body = Buffer.concat(chunks).toString('utf8');
          return reject(new Error(`TTS ${r.statusCode}: ${body.slice(0, 200)}`));
        }
        resolve(Buffer.concat(chunks));
      });
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

// ============================================================
//  GET /api/usage — usage dashboard data
// ============================================================
router.get('/usage', requireAuth, async (req, res) => {
  const totals = await query(
    `SELECT kind, COUNT(*) as count, SUM(characters) as chars,
            SUM(cost_cents) as cost_cents,
            MAX(created_at) as last_used
     FROM usage_log WHERE user_id = ? GROUP BY kind`,
    [req.user.id]
  );
  const last30 = await query(
    `SELECT DATE(created_at) as day, kind, SUM(characters) as chars
     FROM usage_log
     WHERE user_id = ? AND created_at > DATE_SUB(NOW(), INTERVAL 30 DAY)
     GROUP BY day, kind ORDER BY day`,
    [req.user.id]
  );
  res.json({ totals, last30 });
});

module.exports = router;
