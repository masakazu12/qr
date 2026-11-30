import { auth } from './firebase';

export const MAX_VIDEO_UPLOAD_MB = 200;
export const MAX_THUMBNAIL_UPLOAD_MB = 5;

export const ACCEPTED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

export const ACCEPTED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export interface InspectedVideoMetadata {
  durationSec: number;
  fileSizeMb: number;
  posterBlob: Blob | null;
  posterPreviewUrl: string | null;
}

export interface UploadedVideoResult {
  storagePath: string;
  filename: string;
  sizeBytes: number;
  fileSizeMb: number;
  mimeType: string;
}

export interface UploadedThumbnailResult {
  thumbnailUrl: string;
  filename: string;
  sizeBytes: number;
  mimeType: string;
}

export function isUploadedMediaVideoPath(storagePath: string | undefined | null): boolean {
  if (!storagePath) return false;
  return /^\/api\/media\/videos\/[a-zA-Z0-9_-]+\.(mp4|webm|mov)$/.test(storagePath);
}

export function getVideoFormatLabel(storagePath: string | undefined | null): string {
  if (!storagePath) return 'MP4 / WebM';
  const lower = storagePath.toLowerCase();
  if (lower.endsWith('.mp4')) return 'MP4';
  if (lower.endsWith('.webm')) return 'WebM';
  if (lower.endsWith('.mov')) return 'MOV';
  return 'MP4 / WebM';
}

export function inferVideoMimeType(file: File): string {
  if (ACCEPTED_VIDEO_MIMES.has(file.type.toLowerCase())) {
    return file.type.toLowerCase();
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  return '';
}

export function inferImageMimeType(file: File): string {
  if (ACCEPTED_IMAGE_MIMES.has(file.type.toLowerCase())) {
    return file.type.toLowerCase();
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return '';
}

/**
 * Inspects a selected local video File in the browser:
 * - Reads real playback duration (seconds)
 * - Computes file size (MB, >= 1 for Firestore schema)
 * - Captures a 16:9 JPEG poster frame onto an offscreen canvas
 */
export async function inspectVideoFile(file: File): Promise<InspectedVideoMetadata> {
  const fileSizeMb = Math.max(1, Math.round((file.size / (1024 * 1024)) * 10) / 10);
  const objectUrl = URL.createObjectURL(file);

  try {
    const result = await new Promise<{ durationSec: number; posterBlob: Blob | null }>((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      video.src = objectUrl;

      let settled = false;
      const finish = (durationSec: number, posterBlob: Blob | null) => {
        if (settled) return;
        settled = true;
        resolve({ durationSec, posterBlob });
      };

      const timeout = window.setTimeout(() => {
        finish(60, null);
      }, 6000);

      video.onloadedmetadata = () => {
        const rawDuration = Number.isFinite(video.duration) ? Math.round(video.duration) : 60;
        const clampedDuration = Math.min(18000, Math.max(5, rawDuration));
        const seekTime = Math.min(1.5, Math.max(0.1, (video.duration || 2) * 0.15));

        video.onseeked = () => {
          window.clearTimeout(timeout);
          try {
            const w = video.videoWidth || 1280;
            const h = video.videoHeight || 720;
            const targetW = Math.min(1280, w);
            const targetH = Math.round((targetW * h) / w);
            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              finish(clampedDuration, null);
              return;
            }
            ctx.drawImage(video, 0, 0, targetW, targetH);
            canvas.toBlob(
              (blob) => finish(clampedDuration, blob),
              'image/jpeg',
              0.84,
            );
          } catch {
            finish(clampedDuration, null);
          }
        };

        try {
          video.currentTime = seekTime;
        } catch {
          window.clearTimeout(timeout);
          finish(clampedDuration, null);
        }
      };

      video.onerror = () => {
        window.clearTimeout(timeout);
        finish(60, null);
      };
    });

    const posterPreviewUrl = result.posterBlob ? URL.createObjectURL(result.posterBlob) : null;
    return {
      durationSec: result.durationSec,
      fileSizeMb,
      posterBlob: result.posterBlob,
      posterPreviewUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function getAdminIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('管理者アカウントでログインしてください。');
  }
  return user.getIdToken();
}

export async function uploadVideoFile(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<UploadedVideoResult> {
  const mimeType = inferVideoMimeType(file);
  if (!mimeType) {
    throw new Error('MP4 / WebM / MOV 形式の動画ファイルを選択してください。');
  }
  if (file.size > MAX_VIDEO_UPLOAD_MB * 1024 * 1024) {
    throw new Error(`動画ファイルは ${MAX_VIDEO_UPLOAD_MB}MB 以下にしてください。`);
  }

  const idToken = await getAdminIdToken();

  return new Promise<UploadedVideoResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/videos/upload', true);
    xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);
    xhr.setRequestHeader('Content-Type', mimeType);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}') as UploadedVideoResult & { error?: string };
        if (xhr.status >= 200 && xhr.status < 300 && data.storagePath) {
          onProgress?.(100);
          resolve(data);
        } else {
          reject(new Error(data.error || '動画のアップロードに失敗しました。'));
        }
      } catch {
        reject(new Error('サーバー応答の解析に失敗しました。'));
      }
    };

    xhr.onerror = () => {
      reject(new Error('ネットワークエラーによりアップロードが中断されました。'));
    };

    xhr.send(file);
  });
}

export async function uploadThumbnailBlob(
  blob: Blob,
  mimeType: string,
): Promise<UploadedThumbnailResult> {
  if (!ACCEPTED_IMAGE_MIMES.has(mimeType)) {
    throw new Error('JPEG / PNG / WebP 形式の画像を選択してください。');
  }
  if (blob.size > MAX_THUMBNAIL_UPLOAD_MB * 1024 * 1024) {
    throw new Error(`サムネイル画像は ${MAX_THUMBNAIL_UPLOAD_MB}MB 以下にしてください。`);
  }

  const idToken = await getAdminIdToken();
  const res = await fetch('/api/thumbnails/upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': mimeType,
    },
    body: blob,
  });

  const data = (await res.json().catch(() => ({}))) as UploadedThumbnailResult & { error?: string };
  if (!res.ok || !data.thumbnailUrl) {
    throw new Error(data.error || 'サムネイルのアップロードに失敗しました。');
  }
  return data;
}

export function triggerUploadedVideoDownload(storagePath: string, fileName: string): void {
  const url = `${storagePath}?download=1&name=${encodeURIComponent(fileName)}`;
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}
