import { Capacitor, registerPlugin } from '@capacitor/core';

type Files = { pdf(o: { name: string; data: string; action: 'whatsapp' | 'open' | 'save' | 'share'; number?: string; text?: string }): Promise<{ opened?: string }> };
const Files = registerPlugin<Files>('Files');

/** True inside the Android app. */
export const isApp = Capacitor.isNativePlatform();
/** True inside the Windows program. */
export const isDesktop = navigator.userAgent.includes('Electron/');
export const WEB = 'https://app.waterequationsolar.com/';

export async function nativePdf(file: File, action: 'whatsapp' | 'open' | 'save' | 'share', extra: { number?: string; text?: string } = {}) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return Files.pdf({ name: file.name, data: btoa(s), action, ...extra });
}
