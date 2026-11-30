import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const BOOTSTRAP_ADMIN_EMAIL = 'm.shirakawa1204@gmail.com';

const MAX_VIDEO_BYTES = 200 * 1024 * 1024; // 200 MB
const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024; // 5 MB

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
const VIDEO_DIR = path.resolve(UPLOADS_ROOT, 'videos');
const THUMB_DIR = path.resolve(UPLOADS_ROOT, 'thumbnails');

fs.mkdirSync(VIDEO_DIR, { recursive: true });
fs.mkdirSync(THUMB_DIR, { recursive: true });

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

const firebaseConfig: FirebaseAppletConfig = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8'),
);

const VIDEO_MIME_TO_EXT: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
};

const EXT_TO_VIDEO_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

const THUMB_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const EXT_TO_THUMB_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

// ---------------------------------------------------------------------------
// Firebase ID Token RS256 Verification (Google SecureToken JWKS — Zero IAM)
// ---------------------------------------------------------------------------
interface JwkKey {
  kid: string;
  kty: string;
  alg?: string;
  n: string;
  e: string;
}

interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  emailVerified: boolean;
}

let cachedJwks: Record<string, crypto.KeyObject> = {};
let jwksExpiresAt = 0;

async function getGoogleSecureTokenKeys(): Promise<Record<string, crypto.KeyObject>> {
  const now = Date.now();
  if (now < jwksExpiresAt && Object.keys(cachedJwks).length > 0) {
    return cachedJwks;
  }

  const res = await fetch(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
  );
  if (!res.ok) {
    throw new Error('Failed to fetch Google JWKS');
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

  const data = (await res.json()) as { keys?: JwkKey[] };
  const nextKeys: Record<string, crypto.KeyObject> = {};
  for (const jwk of data.keys || []) {
    if (jwk.kid && jwk.kty === 'RSA') {
      nextKeys[jwk.kid] = crypto.createPublicKey({ key: jwk as unknown as crypto.JsonWebKey, format: 'jwk' });
    }
  }
  cachedJwks = nextKeys;
  jwksExpiresAt = now + Math.max(300, maxAgeSec) * 1000;
  return cachedJwks;
}

function base64UrlToBuffer(str: string): Buffer {
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseToken> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported JWT algorithm or missing kid');
  }

  const keys = await getGoogleSecureTokenKeys();
  const publicKey = keys[header.kid];
  if (!publicKey) {
    throw new Error('Unknown JWT signing key');
  }

  const signedContent = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = base64UrlToBuffer(signatureB64);
  const isValidSig = crypto.verify('RSA-SHA256', signedContent, publicKey, signature);
  if (!isValidSig) {
    throw new Error('Invalid JWT signature');
  }

  const payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${firebaseConfig.projectId}`;
  if (payload.aud !== firebaseConfig.projectId) {
    throw new Error('Invalid token audience');
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error('Invalid token issuer');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Missing token subject');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Expired token');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 120) {
    throw new Error('Token issued in the future');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    emailVerified: payload.email_verified === true,
  };
}

async function checkDelegatedAdminDoc(uid: string, idToken: string): Promise<boolean> {
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId,
  )}/databases/${encodeURIComponent(databaseId)}/documents/admins/${encodeURIComponent(uid)}`;
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function requireAdminAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  // Keep binary upload stream paused while verifying JWT asynchronously
  req.pause();
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: '管理者認証が必要です。再度ログインしてください。' });
    return;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: '認証トークンが見つかりません。' });
    return;
  }

  try {
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified.emailVerified) {
      res.status(403).json({ error: '認証済みメールアドレスが必要です。' });
      return;
    }
    const isBootstrap = verified.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    const isDelegated = isBootstrap ? true : await checkDelegatedAdminDoc(verified.uid, idToken);
    if (!isDelegated) {
      res.status(403).json({ error: '管理者権限がありません。' });
      return;
    }
    next();
  } catch {
    res.status(401).json({ error: '認証トークンの検証に失敗しました。再ログインしてください。' });
  }
}

// ---------------------------------------------------------------------------
// Magic-Byte Signature Validation & Safe Streaming Disk Writer
// ---------------------------------------------------------------------------
function hasValidVideoMagicBytes(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  if (ext === '.webm') {
    // EBML header: 1A 45 DF A3
    return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  if (ext === '.mp4' || ext === '.mov') {
    // ISO BMFF / QuickTime boxes: 'ftyp', 'moov', 'mdat', 'wide', 'free' at offset 4
    const boxType = buf.subarray(4, 8).toString('ascii');
    return ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(boxType);
  }
  return false;
}

function hasValidImageMagicBytes(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  if (ext === '.jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === '.png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (ext === '.webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function resolveConfinedPath(baseDir: string, filename: string): string | null {
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

function streamUploadToDisk(params: {
  req: Request;
  baseDir: string;
  prefix: string;
  ext: string;
  maxBytes: number;
  validateMagic: (header: Buffer, ext: string) => boolean;
}): Promise<{ filename: string; sizeBytes: number }> {
  const { req, baseDir, prefix, ext, maxBytes, validateMagic } = params;

  return new Promise((resolve, reject) => {
    const filename = `${prefix}_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${ext}`;
    const targetPath = resolveConfinedPath(baseDir, filename);
    if (!targetPath) {
      reject(new Error('Invalid storage destination'));
      return;
    }

    const contentLengthHeader = req.headers['content-length'];
    if (contentLengthHeader) {
      const declared = Number(contentLengthHeader);
      if (Number.isFinite(declared) && declared > maxBytes) {
        reject(new Error('LIMIT_EXCEEDED'));
        return;
      }
    }

    const writeStream = fs.createWriteStream(targetPath, { flags: 'wx' });
    let totalBytes = 0;
    let magicChecked = false;
    let headerChunks: Buffer[] = [];
    let headerLen = 0;
    let settled = false;

    const cleanupAndReject = (err: Error) => {
      if (settled) return;
      settled = true;
      req.unpipe();
      writeStream.destroy();
      fs.unlink(targetPath, () => {});
      reject(err);
    };

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        cleanupAndReject(new Error('LIMIT_EXCEEDED'));
        return;
      }

      if (!magicChecked) {
        headerChunks.push(chunk);
        headerLen += chunk.length;
        if (headerLen >= 16) {
          const combined = Buffer.concat(headerChunks);
          magicChecked = true;
          headerChunks = [];
          if (!validateMagic(combined, ext)) {
            cleanupAndReject(new Error('INVALID_FILE_SIGNATURE'));
            return;
          }
        }
      }

      if (!writeStream.write(chunk)) {
        req.pause();
        writeStream.once('drain', () => {
          if (!settled) req.resume();
        });
      }
    });

    req.on('end', () => {
      if (settled) return;
      if (totalBytes === 0) {
        cleanupAndReject(new Error('EMPTY_FILE'));
        return;
      }
      if (!magicChecked) {
        const combined = Buffer.concat(headerChunks);
        if (!validateMagic(combined, ext)) {
          cleanupAndReject(new Error('INVALID_FILE_SIGNATURE'));
          return;
        }
      }
      writeStream.end();
    });

    req.on('aborted', () => {
      cleanupAndReject(new Error('UPLOAD_ABORTED'));
    });

    req.on('error', (err) => {
      cleanupAndReject(err);
    });

    writeStream.on('error', (err) => {
      cleanupAndReject(err);
    });

    writeStream.on('finish', () => {
      if (settled) return;
      settled = true;
      resolve({ filename, sizeBytes: totalBytes });
    });

    req.resume();
  });
}

function sanitizeDownloadFilename(rawName: string, fallbackExt: string): string {
  const base = rawName
    .replace(/[\r\n"\\/:*?<>|]/g, '_')
    .trim()
    .slice(0, 100);
  if (!base) return `reelqr_video${fallbackExt}`;
  return base.toLowerCase().endsWith(fallbackExt) ? base : `${base}${fallbackExt}`;
}

// ---------------------------------------------------------------------------
// Express Application
// ---------------------------------------------------------------------------
async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Upload Video File (Admin Only, streaming binary body)
  app.post('/api/videos/upload', requireAdminAuth, async (req, res) => {
    const rawContentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const ext = VIDEO_MIME_TO_EXT[rawContentType];
    if (!ext) {
      res.status(400).json({
        error: '対応していない動画形式です。MP4 / WebM / MOV 形式のファイルをアップロードしてください。',
      });
      return;
    }

    try {
      const { filename, sizeBytes } = await streamUploadToDisk({
        req,
        baseDir: VIDEO_DIR,
        prefix: 'vid',
        ext,
        maxBytes: MAX_VIDEO_BYTES,
        validateMagic: hasValidVideoMagicBytes,
      });

      const fileSizeMb = Math.max(1, Math.round((sizeBytes / (1024 * 1024)) * 10) / 10);
      res.status(201).json({
        storagePath: `/api/media/videos/${filename}`,
        filename,
        sizeBytes,
        fileSizeMb,
        mimeType: rawContentType,
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'LIMIT_EXCEEDED') {
        res.status(413).json({ error: '動画ファイルは200MB以下にしてください。' });
      } else if (code === 'INVALID_FILE_SIGNATURE') {
        res.status(400).json({
          error: '動画ファイルの形式を検証できませんでした。破損していない MP4 / WebM / MOV ファイルを選択してください。',
        });
      } else if (code === 'EMPTY_FILE') {
        res.status(400).json({ error: '空のファイルはアップロードできません。' });
      } else {
        res.status(500).json({ error: '動画ファイルの保存中にエラーが発生しました。' });
      }
    }
  });

  // Upload Custom or Auto-Captured Thumbnail Image (Admin Only)
  app.post('/api/thumbnails/upload', requireAdminAuth, async (req, res) => {
    const rawContentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const ext = THUMB_MIME_TO_EXT[rawContentType];
    if (!ext) {
      res.status(400).json({
        error: 'サムネイル画像は JPEG / PNG / WebP 形式でアップロードしてください。',
      });
      return;
    }

    try {
      const { filename, sizeBytes } = await streamUploadToDisk({
        req,
        baseDir: THUMB_DIR,
        prefix: 'thumb',
        ext,
        maxBytes: MAX_THUMBNAIL_BYTES,
        validateMagic: hasValidImageMagicBytes,
      });

      res.status(201).json({
        thumbnailUrl: `/api/media/thumbnails/${filename}`,
        filename,
        sizeBytes,
        mimeType: rawContentType,
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'LIMIT_EXCEEDED') {
        res.status(413).json({ error: 'サムネイル画像は5MB以下にしてください。' });
      } else if (code === 'INVALID_FILE_SIGNATURE') {
        res.status(400).json({ error: '画像ファイルの形式を検証できませんでした。' });
      } else {
        res.status(500).json({ error: 'サムネイルの保存中にエラーが発生しました。' });
      }
    }
  });

  // Stream or Download Uploaded Video (HTTP Range + Safe Path Confinement)
  app.get('/api/media/videos/:filename', (req, res) => {
    const { filename } = req.params;
    if (!/^[a-zA-Z0-9_-]+\.(mp4|webm|mov)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const filePath = resolveConfinedPath(VIDEO_DIR, filename);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Video not found' });
      return;
    }

    const ext = path.extname(filename).toLowerCase();
    const contentType = EXT_TO_VIDEO_MIME[ext] || 'application/octet-stream';
    const stat = fs.statSync(filePath);
    const fileSize = stat.size;

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Accept-Ranges', 'bytes');

    const isDownload = req.query.download === '1';
    if (isDownload) {
      const requestedName = typeof req.query.name === 'string' ? req.query.name : filename;
      const safeName = sanitizeDownloadFilename(requestedName, ext);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="video${ext}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
      );
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(fileSize));
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    const range = req.headers.range;
    if (range) {
      const match = range.match(/^bytes=(\d*)-(\d*)$/);
      if (!match) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileSize) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', String(chunkSize));
      res.setHeader('Content-Type', contentType);
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', String(fileSize));
    fs.createReadStream(filePath).pipe(res);
  });

  // Serve Uploaded Thumbnail (Safe Path Confinement)
  app.get('/api/media/thumbnails/:filename', (req, res) => {
    const { filename } = req.params;
    if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const filePath = resolveConfinedPath(THUMB_DIR, filename);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Thumbnail not found' });
      return;
    }
    const ext = path.extname(filename).toLowerCase();
    res.setHeader('Content-Type', EXT_TO_THUMB_MIME[ext] || 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    fs.createReadStream(filePath).pipe(res);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ReelQR server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
