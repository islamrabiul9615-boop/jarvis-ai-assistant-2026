// Real browser + Android PWA hardware bridge (Torch, Wake Lock, Battery, Vibration, Geolocation, Audio Chimes)

interface BatteryManagerLike extends EventTarget {
  level: number;
  charging: boolean;
}

let audioCtx: AudioContext | null = null;
let torchStream: MediaStream | null = null;
let wakeLockSentinel: WakeLockSentinel | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playWakeChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const freqs = [520, 780, 1040];
  freqs.forEach((f, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now + idx * 0.055);
    gain.gain.setValueAtTime(0.0001, now + idx * 0.055);
    gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.055 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.055 + 0.19);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.055);
    osc.stop(now + idx * 0.055 + 0.21);
  });
}

export function playActionAck(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(660, now);
  osc.frequency.exponentialRampToValueAtTime(880, now + 0.09);
  gain.gain.setValueAtTime(0.06, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.15);
}

export function playTimerAlarm(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  for (let i = 0; i < 4; i++) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(i % 2 === 0 ? 880 : 1174.66, now + i * 0.22);
    gain.gain.setValueAtTime(0.001, now + i * 0.22);
    gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.22 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.22 + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * 0.22);
    osc.stop(now + i * 0.22 + 0.2);
  }
}

export async function setFlashlight(enable: boolean): Promise<{
  ok: boolean;
  active: boolean;
  supported: boolean;
  message: string;
}> {
  if (!enable) {
    if (torchStream) {
      try {
        const track = torchStream.getVideoTracks()[0];
        if (track) {
          await track.applyConstraints({
            advanced: [{ torch: false } as MediaTrackConstraintSet],
          }).catch(() => {});
          track.stop();
        }
      } catch {
        // ignore cleanup error
      }
      torchStream = null;
    }
    return { ok: true, active: false, supported: true, message: 'Flashlight turned off.' };
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return {
      ok: false,
      active: false,
      supported: false,
      message: 'Camera hardware API is unavailable in this browser.',
    };
  }

  try {
    if (!torchStream) {
      torchStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
    }
    const track = torchStream.getVideoTracks()[0];
    if (!track) {
      throw new Error('No camera video track detected.');
    }

    const capabilities =
      typeof track.getCapabilities === 'function'
        ? (track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean })
        : {};

    if (!('torch' in capabilities) || capabilities.torch === false) {
      track.stop();
      torchStream = null;
      return {
        ok: false,
        active: false,
        supported: false,
        message:
          'Torch hardware control is supported on Android Chrome with a rear LED flash, but not on this device camera.',
      };
    }

    await track.applyConstraints({
      advanced: [{ torch: true } as MediaTrackConstraintSet],
    });
    return { ok: true, active: true, supported: true, message: 'Rear LED flashlight turned on.' };
  } catch (err: unknown) {
    if (torchStream) {
      torchStream.getTracks().forEach((t) => t.stop());
      torchStream = null;
    }
    const msg =
      err instanceof DOMException && err.name === 'NotAllowedError'
        ? 'Camera permission denied. Allow camera access to control the Android flashlight.'
        : err instanceof Error
        ? err.message
        : 'Unable to activate device flashlight.';
    return { ok: false, active: false, supported: false, message: msg };
  }
}

export async function setScreenWakeLock(
  enable: boolean,
  onRelease?: () => void
): Promise<{ ok: boolean; active: boolean; message: string }> {
  if (!enable) {
    if (wakeLockSentinel) {
      try {
        await wakeLockSentinel.release();
      } catch {
        // ignore
      }
      wakeLockSentinel = null;
    }
    return { ok: true, active: false, message: 'Screen Wake Lock released.' };
  }

  if (!('wakeLock' in navigator)) {
    return {
      ok: false,
      active: false,
      message: 'Screen Wake Lock API is not supported in this browser.',
    };
  }

  try {
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    wakeLockSentinel.addEventListener('release', () => {
      wakeLockSentinel = null;
      onRelease?.();
    });
    return {
      ok: true,
      active: true,
      message: 'Screen Wake Lock active — JARVIS will stay awake while open.',
    };
  } catch (err: unknown) {
    return {
      ok: false,
      active: false,
      message: err instanceof Error ? err.message : 'Unable to acquire Screen Wake Lock.',
    };
  }
}

export function triggerVibration(pattern: number | number[] = [60, 40, 90]): {
  ok: boolean;
  message: string;
} {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    const ok = navigator.vibrate(pattern);
    return {
      ok,
      message: ok ? 'Device vibration pulse sent.' : 'Vibration ignored by device settings.',
    };
  }
  return {
    ok: false,
    message: 'Haptic vibration API is supported on Android Chrome, not this browser.',
  };
}

export async function subscribeBattery(
  onUpdate: (info: { level: number; charging: boolean }) => void
): Promise<() => void> {
  const nav = navigator as Navigator & {
    getBattery?: () => Promise<BatteryManagerLike>;
  };
  if (typeof nav.getBattery !== 'function') {
    return () => {};
  }
  try {
    const battery = await nav.getBattery();
    const emit = () => {
      onUpdate({
        level: Math.round(battery.level * 100),
        charging: Boolean(battery.charging),
      });
    };
    emit();
    battery.addEventListener('levelchange', emit);
    battery.addEventListener('chargingchange', emit);
    return () => {
      battery.removeEventListener('levelchange', emit);
      battery.removeEventListener('chargingchange', emit);
    };
  } catch {
    return () => {};
  }
}

export function requestCurrentLocation(): Promise<{
  ok: boolean;
  lat?: number;
  lng?: number;
  message: string;
}> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) {
      resolve({ ok: false, message: 'Geolocation is not supported in this browser.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        resolve({
          ok: true,
          lat,
          lng,
          message: `Location acquired (${lat}, ${lng}).`,
        });
      },
      (err) => {
        resolve({
          ok: false,
          message:
            err.code === err.PERMISSION_DENIED
              ? 'Location permission denied. Enable GPS access in browser settings.'
              : 'Unable to determine current GPS coordinates.',
        });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function sendLocalNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
      });
    } catch {
      // Service worker notification fallback if direct constructor blocked on Android
      navigator.serviceWorker?.ready
        .then((reg) => {
          reg.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
          });
        })
        .catch(() => {});
    }
  }
}

export async function shareOrCopyText(text: string): Promise<{ ok: boolean; message: string }> {
  try {
    if (typeof navigator.share === 'function') {
      await navigator.share({ title: 'JARVIS', text });
      return { ok: true, message: 'Opened native Android share sheet.' };
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return { ok: true, message: 'Copied text to clipboard.' };
    }
    return { ok: false, message: 'Share and clipboard APIs unavailable.' };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: true, message: 'Share sheet closed.' };
    }
    return { ok: false, message: 'Unable to share or copy text.' };
  }
}

export function updateAndroidMediaSession(statusText: string): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: 'JARVIS Assistant',
      artist: statusText,
      album: 'Personal AI',
      artwork: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
    });
  } catch {
    // ignore unsupported mediaSession fields
  }
}
