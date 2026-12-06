export interface AndroidAppDefinition {
  id: string;
  name: string;
  category: 'Communication' | 'Media' | 'Utilities' | 'Navigation' | 'Social';
  androidPackage: string;
  buildIntentUrl: (query?: string, recipient?: string) => string;
  buildWebFallback: (query?: string, recipient?: string) => string;
  aliases: string[];
}

function encode(val?: string): string {
  return encodeURIComponent((val || '').trim());
}

export const ANDROID_APPS: AndroidAppDefinition[] = [
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    category: 'Communication',
    androidPackage: 'com.whatsapp',
    aliases: ['whatsapp', 'wa', 'whats app', 'व्हाट्सएप'],
    buildIntentUrl: (query, recipient) => {
      const digits = (recipient || '').replace(/[^\d+]/g, '');
      const textParam = query ? `text=${encode(query)}` : '';
      const path = digits
        ? `send?phone=${encode(digits)}${textParam ? `&${textParam}` : ''}`
        : `send${textParam ? `?${textParam}` : ''}`;
      const fallback = encode(
        digits
          ? `https://wa.me/${digits.replace(/^\+/, '')}${textParam ? `?${textParam}` : ''}`
          : `https://web.whatsapp.com/${textParam ? `send?${textParam}` : ''}`
      );
      return `intent://${path}#Intent;scheme=whatsapp;package=com.whatsapp;S.browser_fallback_url=${fallback};end`;
    },
    buildWebFallback: (query, recipient) => {
      const digits = (recipient || '').replace(/[^\d]/g, '');
      const textParam = query ? `text=${encode(query)}` : '';
      if (digits) {
        return `https://wa.me/${digits}${textParam ? `?${textParam}` : ''}`;
      }
      return `https://wa.me/${textParam ? `?${textParam}` : ''}`;
    },
  },
  {
    id: 'youtube',
    name: 'YouTube',
    category: 'Media',
    androidPackage: 'com.google.android.youtube',
    aliases: ['youtube', 'yt', 'यूट्यूब'],
    buildIntentUrl: (query) => {
      const target = query
        ? `www.youtube.com/results?search_query=${encode(query)}`
        : 'www.youtube.com/';
      const fallback = encode(`https://${target}`);
      return `intent://${target}#Intent;scheme=https;package=com.google.android.youtube;S.browser_fallback_url=${fallback};end`;
    },
    buildWebFallback: (query) =>
      query
        ? `https://www.youtube.com/results?search_query=${encode(query)}`
        : 'https://www.youtube.com/',
  },
  {
    id: 'maps',
    name: 'Google Maps',
    category: 'Navigation',
    androidPackage: 'com.google.android.apps.maps',
    aliases: ['maps', 'google maps', 'map', 'navigation', 'मैप्स'],
    buildIntentUrl: (query) => {
      const q = encode(query || '');
      const fallback = encode(
        q ? `https://www.google.com/maps/search/?api=1&query=${q}` : 'https://maps.google.com/'
      );
      return q
        ? `intent://maps.google.com/maps?q=${q}#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=${fallback};end`
        : `intent://maps.google.com/#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=${fallback};end`;
    },
    buildWebFallback: (query) =>
      query
        ? `https://www.google.com/maps/search/?api=1&query=${encode(query)}`
        : 'https://maps.google.com/',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    category: 'Media',
    androidPackage: 'com.spotify.music',
    aliases: ['spotify', 'music', 'गाने', 'स्पॉटिफाई'],
    buildIntentUrl: (query) => {
      const fallback = encode(
        query ? `https://open.spotify.com/search/${encode(query)}` : 'https://open.spotify.com/'
      );
      return query
        ? `intent://search/${encode(query)}#Intent;scheme=spotify;package=com.spotify.music;S.browser_fallback_url=${fallback};end`
        : `intent://open.spotify.com/#Intent;scheme=https;package=com.spotify.music;S.browser_fallback_url=${fallback};end`;
    },
    buildWebFallback: (query) =>
      query ? `https://open.spotify.com/search/${encode(query)}` : 'https://open.spotify.com/',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    category: 'Social',
    androidPackage: 'com.instagram.android',
    aliases: ['instagram', 'insta', 'ig', 'इंस्टाग्राम'],
    buildIntentUrl: (query) => {
      const handle = (query || '').replace(/^@/, '').trim();
      const fallback = encode(
        handle ? `https://www.instagram.com/${encode(handle)}/` : 'https://www.instagram.com/'
      );
      return `intent://instagram.com/${handle ? encode(handle) : ''}#Intent;scheme=https;package=com.instagram.android;S.browser_fallback_url=${fallback};end`;
    },
    buildWebFallback: (query) => {
      const handle = (query || '').replace(/^@/, '').trim();
      return handle
        ? `https://www.instagram.com/${encode(handle)}/`
        : 'https://www.instagram.com/';
    },
  },
  {
    id: 'phone',
    name: 'Phone Dialer',
    category: 'Communication',
    androidPackage: 'com.google.android.dialer',
    aliases: ['phone', 'dialer', 'call', 'फ़ोन', 'कॉल'],
    buildIntentUrl: (_query, recipient) => {
      const num = (recipient || '').replace(/[^\d+*#]/g, '');
      return `tel:${num}`;
    },
    buildWebFallback: (_query, recipient) => {
      const num = (recipient || '').replace(/[^\d+*#]/g, '');
      return `tel:${num}`;
    },
  },
  {
    id: 'messages',
    name: 'Messages',
    category: 'Communication',
    androidPackage: 'com.google.android.apps.messaging',
    aliases: ['messages', 'sms', 'text', 'मैसेज'],
    buildIntentUrl: (query, recipient) => {
      const num = (recipient || '').replace(/[^\d+]/g, '');
      return `sms:${num}${query ? `?body=${encode(query)}` : ''}`;
    },
    buildWebFallback: (query, recipient) => {
      const num = (recipient || '').replace(/[^\d+]/g, '');
      return `sms:${num}${query ? `?body=${encode(query)}` : ''}`;
    },
  },
  {
    id: 'gmail',
    name: 'Gmail',
    category: 'Communication',
    androidPackage: 'com.google.android.gm',
    aliases: ['gmail', 'email', 'mail', 'ईमेल', 'जीमेल'],
    buildIntentUrl: (query, recipient) => {
      if (recipient) {
        return `mailto:${encode(recipient)}${query ? `?body=${encode(query)}` : ''}`;
      }
      const fallback = encode('https://mail.google.com/');
      return `intent://mail.google.com/#Intent;scheme=https;package=com.google.android.gm;S.browser_fallback_url=${fallback};end`;
    },
    buildWebFallback: (query, recipient) =>
      recipient
        ? `mailto:${encode(recipient)}${query ? `?body=${encode(query)}` : ''}`
        : 'https://mail.google.com/',
  },
  {
    id: 'chrome',
    name: 'Chrome',
    category: 'Utilities',
    androidPackage: 'com.android.chrome',
    aliases: ['chrome', 'browser', 'google', 'search', 'क्रोम', 'गूगल'],
    buildIntentUrl: (query) => {
      const url = query
        ? `www.google.com/search?q=${encode(query)}`
        : 'www.google.com/';
      const fallback = encode(`https://${url}`);
      return `intent://${url}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
    },
    buildWebFallback: (query) =>
      query ? `https://www.google.com/search?q=${encode(query)}` : 'https://www.google.com/',
  },
  {
    id: 'telegram',
    name: 'Telegram',
    category: 'Communication',
    androidPackage: 'org.telegram.messenger',
    aliases: ['telegram', 'tg', 'टेलीग्राम'],
    buildIntentUrl: (query) => {
      const fallback = encode('https://web.telegram.org/');
      return `intent://resolve?domain=${encode(query || '')}#Intent;scheme=tg;package=org.telegram.messenger;S.browser_fallback_url=${fallback};end`;
    },
    buildWebFallback: () => 'https://web.telegram.org/',
  },
  {
    id: 'upi',
    name: 'UPI / GPay',
    category: 'Utilities',
    androidPackage: 'com.google.android.apps.nbu.paisa.user',
    aliases: ['upi', 'gpay', 'google pay', 'paytm', 'phonepe', 'payment', 'पेमेंट'],
    buildIntentUrl: () =>
      `intent://pay#Intent;scheme=upi;S.browser_fallback_url=${encode('https://pay.google.com/')};end`,
    buildWebFallback: () => 'https://pay.google.com/',
  },
  {
    id: 'camera',
    name: 'Camera',
    category: 'Utilities',
    androidPackage: 'com.android.camera2',
    aliases: ['camera', 'photo', 'कैमरा'],
    buildIntentUrl: () =>
      'intent:#Intent;action=android.media.action.STILL_IMAGE_CAMERA;end',
    buildWebFallback: () => '',
  },
  {
    id: 'settings',
    name: 'Android Settings',
    category: 'Utilities',
    androidPackage: 'com.android.settings',
    aliases: ['settings', 'android settings', 'सेटिंग्स'],
    buildIntentUrl: () => 'intent:#Intent;action=android.settings.SETTINGS;end',
    buildWebFallback: () => '',
  },
  {
    id: 'calculator',
    name: 'Calculator',
    category: 'Utilities',
    androidPackage: 'com.google.android.calculator',
    aliases: ['calculator', 'calc', 'कैलकुलेटर'],
    buildIntentUrl: () =>
      'intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.APP_CALCULATOR;end',
    buildWebFallback: () => 'https://www.google.com/search?q=calculator',
  },
  {
    id: 'calendar',
    name: 'Calendar',
    category: 'Utilities',
    androidPackage: 'com.google.android.calendar',
    aliases: ['calendar', 'schedule', 'कैलेंडर'],
    buildIntentUrl: () =>
      `intent://calendar.google.com/#Intent;scheme=https;package=com.google.android.calendar;S.browser_fallback_url=${encode('https://calendar.google.com/')};end`,
    buildWebFallback: () => 'https://calendar.google.com/',
  },
  {
    id: 'playstore',
    name: 'Play Store',
    category: 'Utilities',
    androidPackage: 'com.android.vending',
    aliases: ['play store', 'playstore', 'store', 'प्ले स्टोर'],
    buildIntentUrl: (query) => {
      const target = query
        ? `play.google.com/store/search?q=${encode(query)}&c=apps`
        : 'play.google.com/store';
      const fallback = encode(`https://${target}`);
      return `intent://${target}#Intent;scheme=https;package=com.android.vending;S.browser_fallback_url=${fallback};end`;
    },
    buildWebFallback: (query) =>
      query
        ? `https://play.google.com/store/search?q=${encode(query)}&c=apps`
        : 'https://play.google.com/store',
  },
];

export const ANDROID_SETTINGS_INTENTS: Record<string, { label: string; intentUrl: string }> = {
  open_wifi_settings: {
    label: 'Wi-Fi Settings',
    intentUrl: 'intent:#Intent;action=android.settings.WIFI_SETTINGS;end',
  },
  open_bluetooth_settings: {
    label: 'Bluetooth Settings',
    intentUrl: 'intent:#Intent;action=android.settings.BLUETOOTH_SETTINGS;end',
  },
  open_display_settings: {
    label: 'Display & Brightness Settings',
    intentUrl: 'intent:#Intent;action=android.settings.DISPLAY_SETTINGS;end',
  },
  open_sound_settings: {
    label: 'Sound & Volume Settings',
    intentUrl: 'intent:#Intent;action=android.settings.SOUND_SETTINGS;end',
  },
};

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent);
}

export function resolveAndroidApp(
  appName: string,
  query?: string,
  recipient?: string
): {
  app: AndroidAppDefinition | null;
  displayName: string;
  intentUrl: string;
  fallbackUrl: string;
} {
  const normalized = appName.trim().toLowerCase();
  const matched =
    ANDROID_APPS.find(
      (item) =>
        item.id === normalized ||
        item.name.toLowerCase() === normalized ||
        item.aliases.some((alias) => normalized.includes(alias))
    ) || null;

  if (matched) {
    return {
      app: matched,
      displayName: matched.name,
      intentUrl: matched.buildIntentUrl(query, recipient),
      fallbackUrl: matched.buildWebFallback(query, recipient),
    };
  }

  // Dynamic Play Store / Google search fallback for unknown app names
  const searchQuery = encode(query ? `${appName} ${query}` : appName);
  const fallback = `https://play.google.com/store/search?q=${encode(appName)}&c=apps`;
  return {
    app: null,
    displayName: appName,
    intentUrl: `intent://play.google.com/store/search?q=${searchQuery}&c=apps#Intent;scheme=https;package=com.android.vending;S.browser_fallback_url=${encode(fallback)};end`,
    fallbackUrl: fallback,
  };
}

/**
 * Safely triggers a URL/Intent without using window.open (iframe-safe).
 */
export function launchUriSafely(url: string, preferNewTab = false): boolean {
  if (!url) return false;
  try {
    const isDirectScheme =
      url.startsWith('intent:') ||
      url.startsWith('tel:') ||
      url.startsWith('sms:') ||
      url.startsWith('mailto:');

    const anchor = document.createElement('a');
    anchor.href = url;
    if (!isDirectScheme && preferNewTab) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(() => {
      anchor.remove();
    }, 100);
    return true;
  } catch {
    return false;
  }
}
