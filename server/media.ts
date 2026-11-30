import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, UPLOADS_DIR } from './db.ts';

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function detectImageTypeFromMagicBytes(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
  );
}

async function uploadToCloudinary(buffer: Buffer, mime: string, ext: string): Promise<string> {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME!.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY!.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET!.trim();
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const folder = 'dimple-makeover';

  const toSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(toSign).digest('hex');

  const form = new FormData();
  const blob = new Blob([new Uint8Array(buffer)], { type: mime });
  form.append('file', blob, `upload.${ext}`);
  form.append('api_key', apiKey);
  form.append('timestamp', timestamp);
  form.append('folder', folder);
  form.append('signature', signature);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
    method: 'POST',
    body: form,
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Cloudinary upload failed (${response.status}): ${errText}`);
  }

  const data = (await response.json()) as { secure_url?: string };
  if (!data.secure_url) {
    throw new Error('Cloudinary did not return a secure_url.');
  }
  return data.secure_url;
}

export async function saveUploadedImage(
  buffer: Buffer,
  declaredMime: string
): Promise<{ id: string; url: string; mime: string; sizeBytes: number; provider: string }> {
  if (!ALLOWED_MIME_TO_EXT[declaredMime]) {
    throw new Error('Unsupported file format. Please upload JPG, PNG, or WebP images.');
  }

  const detected = detectImageTypeFromMagicBytes(buffer);
  if (!detected) {
    throw new Error('Invalid image file signature. Only authentic JPG, PNG, or WebP images are allowed.');
  }

  const id = crypto.randomUUID();
  const filename = `${id}.${detected.ext}`;
  const now = new Date().toISOString();

  if (isCloudinaryConfigured()) {
    const cloudUrl = await uploadToCloudinary(buffer, detected.mime, detected.ext);
    db.prepare(
      `INSERT INTO media_assets (id, filename, mime_type, size_bytes, storage_provider, url, data_blob, created_at)
       VALUES (?, ?, ?, ?, 'cloudinary', ?, NULL, ?)`
    ).run(id, filename, detected.mime, buffer.length, cloudUrl, now);

    return {
      id,
      url: cloudUrl,
      mime: detected.mime,
      sizeBytes: buffer.length,
      provider: 'cloudinary',
    };
  }

  const resolvedPath = path.resolve(UPLOADS_DIR, filename);
  if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload path.');
  }

  fs.writeFileSync(resolvedPath, buffer);
  const localUrl = `/uploads/${filename}`;

  db.prepare(
    `INSERT INTO media_assets (id, filename, mime_type, size_bytes, storage_provider, url, data_blob, created_at)
     VALUES (?, ?, ?, ?, 'server-vault', ?, ?, ?)`
  ).run(id, filename, detected.mime, buffer.length, localUrl, buffer, now);

  return {
    id,
    url: localUrl,
    mime: detected.mime,
    sizeBytes: buffer.length,
    provider: 'server-vault',
  };
}

export function resolveSafeUploadFile(filenameParam: string): {
  mime: string;
  buffer: Buffer;
} | null {
  if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(filenameParam)) {
    return null;
  }

  const targetPath = path.resolve(UPLOADS_DIR, filenameParam);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }

  const row = db
    .prepare('SELECT mime_type, data_blob FROM media_assets WHERE filename = ?')
    .get(filenameParam) as { mime_type: string; data_blob: Uint8Array | null } | undefined;

  if (fs.existsSync(targetPath)) {
    const ext = path.extname(filenameParam).toLowerCase();
    const fallbackMime =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    return {
      mime: row?.mime_type || fallbackMime,
      buffer: fs.readFileSync(targetPath),
    };
  }

  if (row && row.data_blob) {
    const buf = Buffer.from(row.data_blob);
    fs.writeFileSync(targetPath, buf);
    return {
      mime: row.mime_type,
      buffer: buf,
    };
  }

  return null;
}

export function deleteStoredUploadByUrl(url: string): void {
  if (!url || !url.startsWith('/uploads/')) return;
  const filename = url.slice('/uploads/'.length);
  if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(filename)) return;

  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (targetPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(targetPath)) {
    try {
      fs.unlinkSync(targetPath);
    } catch {
      // Ignore unlink race
    }
  }
  db.prepare('DELETE FROM media_assets WHERE filename = ?').run(filename);
}
