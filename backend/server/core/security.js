import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DEFAULT_CANVAS_URL = 'https://institutoparalacalidad.instructure.com';
const DEFAULT_CANVAS_TOKEN = '';
const DEFAULT_META_ACCOUNT_ID = 'act_107291436391980';
const TOKEN_META_TXT_FALLBACK = 'D:\\4-DESARROLLO-PUCP\\7-Dashboard\\tokenMeta.txt';

function readEnvFile(envPath) {
  const map = {};
  if (!fs.existsSync(envPath)) return map;
  const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const k = trimmed.slice(0, eqIdx).trim();
    const v = trimmed.slice(eqIdx + 1).trim();
    map[k] = v;
  }
  return map;
}

function getMasterKeyBuffer(backendRoot) {
  let hexKey = process.env.APP_SECRET_KEY;
  const envPath = path.join(backendRoot, '.env');
  if (!hexKey) {
    const envVars = readEnvFile(envPath);
    hexKey = envVars.APP_SECRET_KEY;
  }
  if (!hexKey || !/^[0-9a-fA-F]{64}$/.test(hexKey)) {
    hexKey = crypto.randomBytes(32).toString('hex');
    const existing = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf-8') : '';
    const filtered = existing
      .split(/\r?\n/)
      .filter(l => l.trim() && !l.trim().startsWith('APP_SECRET_KEY='))
      .join('\n');
    const nextContent = filtered ? `${filtered}\nAPP_SECRET_KEY=${hexKey}\n` : `APP_SECRET_KEY=${hexKey}\n`;
    fs.writeFileSync(envPath, nextContent, 'utf-8');
  }
  return Buffer.from(hexKey, 'hex');
}

export function encryptText(plain, backendRoot) {
  if (!plain) return '';
  const key = getMasterKeyBuffer(backendRoot);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptText(payload, backendRoot) {
  if (!payload || typeof payload !== 'string') return '';
  const parts = payload.split(':');
  if (parts.length !== 3) return '';
  try {
    const key = getMasterKeyBuffer(backendRoot);
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const encrypted = Buffer.from(parts[2], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function maskSecret(value) {
  if (!value) return '';
  const str = String(value).trim();
  if (str.length <= 6) return '••••••';
  return `••••••••${str.slice(-4)}`;
}

function normalizeAdAccountId(raw) {
  const s = String(raw || '').trim();
  if (!s) return DEFAULT_META_ACCOUNT_ID;
  return s.startsWith('act_') ? s : `act_${s}`;
}

export function loadSecrets(secretsPath, backendRoot) {
  if (!fs.existsSync(secretsPath)) {
    return {
      metaAccessToken: '',
      metaAdAccountId: DEFAULT_META_ACCOUNT_ID,
      canvasToken: '',
      canvasBaseUrl: DEFAULT_CANVAS_URL
    };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(secretsPath, 'utf-8'));
    return {
      metaAccessToken: decryptText(raw.metaAccessTokenEnc, backendRoot),
      metaAdAccountId: raw.metaAdAccountId || DEFAULT_META_ACCOUNT_ID,
      canvasToken: decryptText(raw.canvasTokenEnc, backendRoot),
      canvasBaseUrl: (raw.canvasBaseUrl || DEFAULT_CANVAS_URL).replace(/\/+$/, '')
    };
  } catch {
    return {
      metaAccessToken: '',
      metaAdAccountId: DEFAULT_META_ACCOUNT_ID,
      canvasToken: '',
      canvasBaseUrl: DEFAULT_CANVAS_URL
    };
  }
}

export function saveSecrets(secretsPath, backendRoot, partial = {}) {
  const current = loadSecrets(secretsPath, backendRoot);
  const nextMetaToken =
    typeof partial.metaAccessToken === 'string' && partial.metaAccessToken.trim()
      ? partial.metaAccessToken.trim()
      : current.metaAccessToken;
  const nextCanvasToken =
    typeof partial.canvasToken === 'string' && partial.canvasToken.trim()
      ? partial.canvasToken.trim()
      : current.canvasToken;
  const nextAdAccountId =
    typeof partial.metaAdAccountId === 'string' && partial.metaAdAccountId.trim()
      ? normalizeAdAccountId(partial.metaAdAccountId)
      : current.metaAdAccountId || DEFAULT_META_ACCOUNT_ID;
  const nextCanvasUrl =
    typeof partial.canvasBaseUrl === 'string' && partial.canvasBaseUrl.trim()
      ? partial.canvasBaseUrl.trim().replace(/\/+$/, '')
      : current.canvasBaseUrl || DEFAULT_CANVAS_URL;

  const dir = path.dirname(secretsPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const stored = {
    version: 1,
    algorithm: 'aes-256-gcm',
    updatedAt: new Date().toISOString(),
    metaAdAccountId: nextAdAccountId,
    metaAccessTokenEnc: nextMetaToken ? encryptText(nextMetaToken, backendRoot) : '',
    canvasBaseUrl: nextCanvasUrl,
    canvasTokenEnc: nextCanvasToken ? encryptText(nextCanvasToken, backendRoot) : ''
  };
  fs.writeFileSync(secretsPath, JSON.stringify(stored, null, 2), 'utf-8');
  return getMaskedSecretsStatus(secretsPath, backendRoot);
}

export function getMaskedSecretsStatus(secretsPath, backendRoot) {
  const s = loadSecrets(secretsPath, backendRoot);
  let updatedAt = null;
  if (fs.existsSync(secretsPath)) {
    try {
      updatedAt = JSON.parse(fs.readFileSync(secretsPath, 'utf-8')).updatedAt || null;
    } catch {
      updatedAt = null;
    }
  }
  return {
    metaConfigured: Boolean(s.metaAccessToken),
    metaTokenMask: maskSecret(s.metaAccessToken),
    metaAdAccountId: s.metaAdAccountId,
    canvasConfigured: Boolean(s.canvasToken),
    canvasTokenMask: maskSecret(s.canvasToken),
    canvasBaseUrl: s.canvasBaseUrl,
    updatedAt
  };
}

function parseTokenFromText(rawTxt) {
  if (!rawTxt) return '';
  const match = rawTxt.match(/EA[A-Za-z0-9_-]{40,}/);
  if (match) return match[0].trim();
  const parts = rawTxt
    .split(/\s+/)
    .map(s => s.trim())
    .filter(s => s && !s.endsWith(':') && s.length > 20);
  return parts[0] || '';
}

export function seedInitialSecretsIfMissing(secretsPath, backendRoot) {
  const existing = fs.existsSync(secretsPath) ? loadSecrets(secretsPath, backendRoot) : null;
  if (existing && existing.metaAccessToken && existing.metaAccessToken !== 'token:') return;

  let initialMetaToken = process.env.META_ACCESS_TOKEN || '';
  if (!initialMetaToken && fs.existsSync(TOKEN_META_TXT_FALLBACK)) {
    try {
      const txt = fs.readFileSync(TOKEN_META_TXT_FALLBACK, 'utf-8').trim();
      initialMetaToken = parseTokenFromText(txt);
    } catch {
      initialMetaToken = '';
    }
  }
  const initialCanvasToken = existing?.canvasToken || process.env.CANVAS_TOKEN || DEFAULT_CANVAS_TOKEN;
  saveSecrets(secretsPath, backendRoot, {
    metaAccessToken: initialMetaToken,
    metaAdAccountId: existing?.metaAdAccountId || DEFAULT_META_ACCOUNT_ID,
    canvasToken: initialCanvasToken,
    canvasBaseUrl: existing?.canvasBaseUrl || DEFAULT_CANVAS_URL
  });
}
