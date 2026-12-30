import { buildTelegramShareUrl, getTelegramWebApp, shareStationLink } from './telegram';

export type PassportShareOutcome =
  | 'native-file'
  | 'bot-photo'
  | 'telegram-image-url'
  | 'telegram'
  | 'web-share'
  | 'clipboard'
  | 'opened'
  | 'cancelled'
  | 'failed';

const SESSION_STORAGE_KEY = 'radio:session:v1';

const readStoredToken = (): string => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return window.localStorage.getItem(SESSION_STORAGE_KEY) || '';
  } catch {
    return '';
  }
};

const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('failed to read blob'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('file reader error'));
    reader.readAsDataURL(blob);
  });

export const sharePassportPostcard = async ({
  blob,
  filename,
  title,
  text,
  apiBase,
  fetchImpl = fetch
}: {
  blob: Blob | null;
  filename: string;
  title: string;
  text: string;
  apiBase: string;
  fetchImpl?: typeof fetch;
}): Promise<PassportShareOutcome> => {
  const tg = getTelegramWebApp();

  // 1) Outside Telegram WebView, try native OS share sheet with the real PNG file first.
  if (
    blob &&
    !tg?.initData &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File === 'function'
  ) {
    try {
      const file = new File([blob], filename, { type: 'image/png' });
      const canShareFiles =
        typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] });
      if (canShareFiles) {
        await navigator.share({ title, text, files: [file] });
        return 'native-file';
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return 'cancelled';
      // Fall through to upload/text fallback.
    }
  }

  // 2) Upload PNG so Telegram can either receive the photo in bot chat OR share a direct PNG URL.
  if (blob && apiBase) {
    try {
      const imageBase64 = await blobToBase64(blob);
      const token = readStoredToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetchImpl(`${apiBase}/share/passport-image`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ imageBase64, caption: text })
      });
      if (res.ok) {
        const data = (await res.json()) as { imageUrl?: string; sentToBot?: boolean };
        if (data.sentToBot) return 'bot-photo';
        const rawImageUrl = typeof data.imageUrl === 'string' ? data.imageUrl.trim() : '';
        const imageUrl =
          rawImageUrl && rawImageUrl.startsWith('/') && typeof window !== 'undefined'
            ? new URL(rawImageUrl, window.location.origin).toString()
            : rawImageUrl;
        if (imageUrl) {
          const shareUrl = buildTelegramShareUrl(imageUrl, text);
          if (tg?.openTelegramLink) {
            tg.openTelegramLink(shareUrl);
            return 'telegram-image-url';
          }
          if (typeof window !== 'undefined' && window.open(shareUrl, '_blank', 'noopener,noreferrer')) {
            return 'telegram-image-url';
          }
        }
      }
    } catch {
      // Fall through to plain link share.
    }
  }

  // 3) Graceful fallback: share text link.
  return shareStationLink({ url: 'https://radioatlas.ru', title, text });
};
