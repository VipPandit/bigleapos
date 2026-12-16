export type ChromeNotifState = "granted" | "default" | "denied" | "insecure" | "unsupported";

const SOUND_MUTE_KEY = "bigleap_notif_sound_muted";
let swRegPromise: Promise<ServiceWorkerRegistration | null> | null = null;
let sharedAudioCtx: AudioContext | null = null;
let sharedAudioBus: GainNode | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
    sharedAudioBus = null;
  }
  return sharedAudioCtx;
}

function getAudioBus(ctx: AudioContext): AudioNode {
  if (sharedAudioBus && sharedAudioBus.context === ctx) {
    return sharedAudioBus;
  }
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-10, ctx.currentTime);
  compressor.knee.setValueAtTime(12, ctx.currentTime);
  compressor.ratio.setValueAtTime(6, ctx.currentTime);
  compressor.attack.setValueAtTime(0.003, ctx.currentTime);
  compressor.release.setValueAtTime(0.18, ctx.currentTime);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.95, ctx.currentTime);
  master.connect(compressor);
  compressor.connect(ctx.destination);
  sharedAudioBus = master;
  return master;
}

function scheduleHarmonicBell(
  ctx: AudioContext,
  bus: AudioNode,
  freq: number,
  startAt: number,
  duration: number,
  peak: number
) {
  const partials: { mult: number; type: OscillatorType; weight: number }[] = [
    { mult: 1, type: "sine", weight: 1 },
    { mult: 2, type: "triangle", weight: 0.34 },
    { mult: 3, type: "sine", weight: 0.14 },
  ];

  for (const part of partials) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = part.type;
    osc.frequency.setValueAtTime(freq * part.mult, startAt);

    const pGain = Math.max(0.001, peak * part.weight);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(pGain, startAt + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

    osc.connect(gain);
    gain.connect(bus);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.025);
  }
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

/** Resume/unlock Web Audio on the first user gesture so background notifications & calls chime loudly. */
export function unlockNotificationAudio(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    // Warm up a 1-sample silent buffer so iOS Safari / Chrome unlocks playback
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
  } catch {}
}

/** Play a loud, crisp, layered luxury chime for incoming messages, tasks, and alerts. */
export async function playNotificationSound(kind: "message" | "task" | "mention" = "message"): Promise<void> {
  if (isSoundMuted()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => {});
    }
    if (ctx.state !== "running") return;

    const bus = getAudioBus(ctx);
    const now = ctx.currentTime;

    const notes =
      kind === "task" || kind === "mention"
        ? [
            { freq: 698.46, offset: 0, dur: 0.24, peak: 0.72 }, // F5
            { freq: 880.0, offset: 0.095, dur: 0.28, peak: 0.76 }, // A5
            { freq: 1046.5, offset: 0.19, dur: 0.42, peak: 0.8 }, // C6
          ]
        : [
            { freq: 659.25, offset: 0, dur: 0.22, peak: 0.72 }, // E5
            { freq: 830.61, offset: 0.085, dur: 0.26, peak: 0.76 }, // G#5
            { freq: 987.77, offset: 0.17, dur: 0.4, peak: 0.78 }, // B5
          ];

    for (const note of notes) {
      scheduleHarmonicBell(ctx, bus, note.freq, now + note.offset, note.dur, note.peak);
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

    const bus = getAudioBus(ctx);
    const now = ctx.currentTime;
    // Rich, loud modern polyphonic marimba ringtone burst
    const rings = [
      { freq: 523.25, offset: 0.0, dur: 0.22, peak: 0.82 }, // C5
      { freq: 659.25, offset: 0.1, dur: 0.24, peak: 0.84 }, // E5
      { freq: 783.99, offset: 0.2, dur: 0.26, peak: 0.86 }, // G5
      { freq: 1046.5, offset: 0.3, dur: 0.38, peak: 0.88 }, // C6
      { freq: 659.25, offset: 0.72, dur: 0.22, peak: 0.82 }, // E5
      { freq: 783.99, offset: 0.82, dur: 0.24, peak: 0.84 }, // G5
      { freq: 1046.5, offset: 0.92, dur: 0.42, peak: 0.88 }, // C6
    ];
    for (const r of rings) {
      scheduleHarmonicBell(ctx, bus, r.freq, now + r.offset, r.dur, r.peak);
    }
  } catch {}
}

export function startCallRingtone(): void {
  stopCallRingtone();
  if (typeof window === "undefined") return;
  void playRingBurst();
  callRingInterval = window.setInterval(() => {
    void playRingBurst();
  }, 2100);
}

export function stopCallRingtone(): void {
  if (typeof window === "undefined") return;
  if (callRingInterval !== null) {
    window.clearInterval(callRingInterval);
    callRingInterval = null;
  }
}

let taskAlarmInterval: number | null = null;

async function playTaskAlarmBurst() {
  if (isSoundMuted()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => {});
    }
    if (ctx.state !== "running") return;

    const bus = getAudioBus(ctx);
    const now = ctx.currentTime;
    // Urgent yet crisp alarm clock chime pattern (double-ring cadence)
    const tones = [
      { freq: 880.0, offset: 0.0, dur: 0.16, peak: 0.88 }, // A5
      { freq: 1174.66, offset: 0.12, dur: 0.16, peak: 0.9 }, // D6
      { freq: 1318.51, offset: 0.24, dur: 0.22, peak: 0.92 }, // E6
      { freq: 880.0, offset: 0.52, dur: 0.16, peak: 0.88 }, // A5
      { freq: 1174.66, offset: 0.64, dur: 0.16, peak: 0.9 }, // D6
      { freq: 1318.51, offset: 0.76, dur: 0.28, peak: 0.92 }, // E6
    ];
    for (const t of tones) {
      scheduleHarmonicBell(ctx, bus, t.freq, now + t.offset, t.dur, t.peak);
    }
  } catch {}
}

export function startTaskAlarmRingtone(): void {
  stopTaskAlarmRingtone();
  if (typeof window === "undefined") return;
  void playTaskAlarmBurst();
  taskAlarmInterval = window.setInterval(() => {
    void playTaskAlarmBurst();
  }, 1750);
}

export function stopTaskAlarmRingtone(): void {
  if (typeof window === "undefined") return;
  if (taskAlarmInterval !== null) {
    window.clearInterval(taskAlarmInterval);
    taskAlarmInterval = null;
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
  requireInteraction = false,
  onClick,
}: {
  title: string;
  body?: string;
  tag?: string;
  data?: Record<string, any>;
  requireInteraction?: boolean;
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
        requireInteraction,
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
      requireInteraction,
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
