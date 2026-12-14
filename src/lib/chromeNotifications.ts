export type ChromeNotifState = "granted" | "default" | "denied" | "insecure" | "unsupported";

const SOUND_MUTE_KEY = "bigleap_notif_sound_muted";
let swRegPromise: Promise<ServiceWorkerRegistration | null> | null = null;
let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function isSoundMuted(): boolean {
  try {
    return localStorage.getItem(SOUND_MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  try {
    localStorage.setItem(SOUND_MUTE_KEY, muted ? "1" : "0");
  } catch {}
}

/** Resume/unlock Web Audio on the first user gesture so background notifications can chime reliably. */
export function unlockNotificationAudio(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
  } catch {}
}

/** Play a clear, pleasant two-note notification chime (like standard chat/OS alerts). */
export async function playNotificationSound(): Promise<void> {
  if (isSoundMuted()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => {});
    }
    if (ctx.state !== "running") return;

    const now = ctx.currentTime;
    const notes = [
      { freq: 784, start: 0, duration: 0.11, peak: 0.18 }, // G5
      { freq: 1046.5, start: 0.095, duration: 0.18, peak: 0.2 }, // C6
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, now + note.start);
      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.linearRampToValueAtTime(note.peak, now + note.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.01);
    }
  } catch {}
}

let callRingInterval: number | null = null;

async function playRingBurst() {
  if (isSoundMuted()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => {});
    }
    if (ctx.state !== "running") return;

    const now = ctx.currentTime;
    const rings = [
      { freq: 659.25, start: 0, dur: 0.16 },
      { freq: 783.99, start: 0.17, dur: 0.22 },
      { freq: 659.25, start: 0.55, dur: 0.16 },
      { freq: 783.99, start: 0.72, dur: 0.24 },
    ];
    for (const r of rings) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(r.freq, now + r.start);
      gain.gain.setValueAtTime(0.0001, now + r.start);
      gain.gain.linearRampToValueAtTime(0.16, now + r.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + r.start + r.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + r.start);
      osc.stop(now + r.start + r.dur + 0.02);
    }
  } catch {}
}

export function startCallRingtone(): void {
  stopCallRingtone();
  if (typeof window === "undefined") return;
  void playRingBurst();
  callRingInterval = window.setInterval(() => {
    void playRingBurst();
  }, 2400);
}

export function stopCallRingtone(): void {
  if (typeof window === "undefined") return;
  if (callRingInterval !== null) {
    window.clearInterval(callRingInterval);
    callRingInterval = null;
  }
}

export function registerNotificationWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !window.isSecureContext) {
    return Promise.resolve(null);
  }
  if (!swRegPromise) {
    swRegPromise = navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => reg)
      .catch(() => null);
  }
  return swRegPromise;
}

export function getChromeNotifStatus(): {
  state: ChromeNotifState;
  isSecure: boolean;
  localhostUrl: string;
} {
  if (typeof window === "undefined") {
    return { state: "unsupported", isSecure: false, localhostUrl: "http://localhost:5173" };
  }
  const localhostUrl = `http://localhost:${window.location.port || "5173"}${window.location.pathname}${window.location.search}`;
  const isSecure = Boolean(window.isSecureContext);
  if (!isSecure) {
    return { state: "insecure", isSecure: false, localhostUrl };
  }
  if (!("Notification" in window)) {
    return { state: "unsupported", isSecure, localhostUrl };
  }
  const perm = (window as any).Notification?.permission as ChromeNotifState;
  return { state: perm || "default", isSecure: true, localhostUrl };
}

export async function requestChromeNotifPermission(): Promise<ChromeNotifState> {
  const status = getChromeNotifStatus();
  if (status.state === "unsupported" || status.state === "insecure") {
    return status.state;
  }
  await registerNotificationWorker();
  const perm = await Notification.requestPermission();
  if (perm === "granted") {
    await triggerChromeOsNotification({
      title: "Big Leap Chrome Notifications Enabled",
      body: "Ab naye tasks, project channel chats aur direct messages par instant Chrome alerts aayenge!",
      tag: "bigleap-enabled",
    });
  }
  return perm as ChromeNotifState;
}

export async function triggerChromeOsNotification({
  title,
  body,
  tag,
  data,
  onClick,
}: {
  title: string;
  body?: string;
  tag?: string;
  data?: Record<string, any>;
  onClick?: () => void;
}) {
  if (typeof window === "undefined" || !("Notification" in window) || !window.isSecureContext) {
    return false;
  }
  if (Notification.permission !== "granted") {
    return false;
  }

  try {
    const reg = await registerNotificationWorker();
    if (reg && typeof reg.showNotification === "function") {
      await reg.showNotification(title, {
        body: body || "",
        tag: tag || `bl-${Date.now()}`,
        renotify: true,
        requireInteraction: false,
        silent: false,
        data: {
          ...(data || {}),
          url: window.location.pathname || "/projectmanagament",
        },
      } as NotificationOptions);
      return true;
    }
  } catch {
    // Fallback below to standard Notification constructor
  }

  try {
    const n = new Notification(title, {
      body: body || "",
      tag: tag || `bl-${Date.now()}`,
      silent: false,
    });
    n.onclick = () => {
      window.focus();
      onClick?.();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
