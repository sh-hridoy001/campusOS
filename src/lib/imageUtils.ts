export const MAX_PROFILE_PHOTO_LENGTH = 150000;

export function isSafeImageSrc(src: unknown): string | null {
  if (typeof src !== 'string') return null;
  const trimmed = src.trim();
  if (!trimmed || trimmed.length > MAX_PROFILE_PHOTO_LENGTH) return null;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  if (/^https:\/\/[^\s"'<>]+$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export async function compressProfileImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('শুধুমাত্র JPG, PNG বা WebP ছবি আপলোড করা যাবে।');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('ছবির আকার সর্বোচ্চ ১০ মেগাবাইট হতে পারবে।');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const imageEl = new Image();
      imageEl.onload = () => resolve(imageEl);
      imageEl.onerror = () =>
        reject(new Error('ছবিটি পড়া যায়নি। অন্য একটি ছবি নির্বাচন করুন।'));
      imageEl.src = objectUrl;
    });

    const maxDim = 240;
    const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
    const width = Math.max(1, Math.round((img.width || maxDim) * scale));
    const height = Math.max(1, Math.round((img.height || maxDim) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('ব্রাউজারে ছবি প্রসেস করা সম্ভব হচ্ছে না।');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const qualities = [0.8, 0.65, 0.5];
    for (const q of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= MAX_PROFILE_PHOTO_LENGTH) {
        return dataUrl;
      }
    }

    // Fallback smaller crop if image was unusually complex
    canvas.width = 160;
    canvas.height = 160;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 160, 160);
    ctx.drawImage(img, 0, 0, 160, 160);
    const smaller = canvas.toDataURL('image/jpeg', 0.6);
    if (smaller.length <= MAX_PROFILE_PHOTO_LENGTH) {
      return smaller;
    }

    throw new Error('ছবিটি অত্যন্ত বড়; অনুগ্রহ করে তুলনামূলক ছোট বা পরিষ্কার ছবি দিন।');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
