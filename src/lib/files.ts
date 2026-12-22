import { authFetch } from './firebase';

function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

async function compressImageIfNeeded(file: File, maxDim = 1200): Promise<{ mimeType: string; dataUrl: string }> {
  const rawUrl = await readFileAsDataURL(file);
  if (!file.type.startsWith('image/')) {
    return { mimeType: file.type, dataUrl: rawUrl };
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ mimeType: file.type, dataUrl: rawUrl });
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve({ mimeType: 'image/jpeg', dataUrl: canvas.toDataURL('image/jpeg', 0.82) });
    };
    img.onerror = () => resolve({ mimeType: file.type, dataUrl: rawUrl });
    img.src = rawUrl;
  });
}

export async function uploadPrivateFile(
  file: File,
  category: 'student_photo' | 'student_doc' | 'payment_proof',
): Promise<{ fileId: string; fileName: string; mimeType: string }> {
  if (file.size > 6 * 1024 * 1024) {
    throw new Error('File must be smaller than 6 MB.');
  }
  const { mimeType, dataUrl } = await compressImageIfNeeded(file);
  const res = await authFetch('/api/files', {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name,
      mimeType,
      category,
      dataBase64: dataUrl,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Upload failed.');
  return data;
}

const blobCache = new Map<string, string>();

export async function fetchProtectedFileUrl(fileId: string): Promise<string> {
  if (blobCache.has(fileId)) return blobCache.get(fileId)!;
  const res = await authFetch(`/api/files/${encodeURIComponent(fileId)}`);
  if (!res.ok) throw new Error('Unable to load file.');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  blobCache.set(fileId, url);
  return url;
}
