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
  peak: number,
  marimbaMode = false
) {
  // Authentic Apple Glass/Marimba acoustic partials:
  // - 1.0x sine core + 2.0x warm octave + 3.98x marimba bar overtone (fast attack sparkle)
  const partials: { mult: number; type: OscillatorType; weight: number; maxDur?: number }[] = marimbaMode
    ? [
        { mult: 1, type: "sine", weight: 1 },
        { mult: 2, type: "sine", weight: 0.28, maxDur: Math.min(duration, 0.22) },
        { mult: 3.98, type: "sine", weight: 0.16, maxDur: 0.075 },
        { mult: 4, type: "triangle", weight: 0.06, maxDur: 0.05 },
      ]
    : [
        { mult: 1, type: "sine", weight: 1 },
        { mult: 2, type: "sine", weight: 0.36, maxDur: Math.min(duration, 0.28) },
        { mult: 3.01, type: "triangle", weight: 0.15, maxDur: 0.12 },
        { mult: 4.02, type: "sine", weight: 0.07, maxDur: 0.07 },
      ];

  for (const part of partials) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const noteDur = part.maxDur ? Math.min(duration, part.maxDur) : duration;
    osc.type = part.type;
    osc.frequency.setValueAtTime(freq * part.mult, startAt);

    const pGain = Math.max(0.001, peak * part.weight);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(pGain, startAt + 0.005); // 5ms crisp mallet pluck
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + noteDur);

    osc.connect(gain);
    gain.connect(bus);
    osc.start(startAt);
    osc.stop(startAt + noteDur + 0.03);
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

/** Play authentic iPhone Tri-tone (messages) or iOS Note/Chord chime (tasks & @mentions). */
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

    // iPhone Signature Tri-tone: B5 -> E6 -> F#6 (bright glassy chime)
    // iPhone Task / Mention Chime: G5 -> B5 -> D6 -> G6 (crisp iOS ascending alert)
    const notes =
      kind === "task" || kind === "mention"
        ? [
            { freq: 783.99, offset: 0.0, dur: 0.24, peak: 0.78 }, // G5
            { freq: 987.77, offset: 0.085, dur: 0.26, peak: 0.8 }, // B5
            { freq: 1174.66, offset: 0.17, dur: 0.28, peak: 0.84 }, // D6
            { freq: 1567.98, offset: 0.255, dur: 0.48, peak: 0.86 }, // G6
          ]
        : [
            { freq: 987.77, offset: 0.0, dur: 0.22, peak: 0.8 }, // B5
            { freq: 1318.51, offset: 0.115, dur: 0.24, peak: 0.84 }, // E6
            { freq: 1479.98, offset: 0.23, dur: 0.52, peak: 0.88 }, // F#6
          ];

    for (const note of notes) {
      scheduleHarmonicBell(ctx, bus, note.freq, now + note.offset, note.dur, note.peak, true);
      // Soft ambient shimmer echo (iOS spatial chime tail)
      scheduleHarmonicBell(ctx, bus, note.freq, now + note.offset + 0.075, note.dur * 0.7, note.peak * 0.2, false);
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
    // Iconic iPhone Opening / Classic Marimba polyphonic ringtone pattern
    const rings = [
      // Phrase 1 (bright rising G-major marimba hook)
      { freq: 587.33, offset: 0.0, dur: 0.18, peak: 0.82 }, // D5
      { freq: 783.99, offset: 0.13, dur: 0.18, peak: 0.86 }, // G5
      { freq: 987.77, offset: 0.26, dur: 0.2, peak: 0.88 }, // B5
      { freq: 783.99, offset: 0.39, dur: 0.18, peak: 0.82 }, // G5
      { freq: 1174.66, offset: 0.52, dur: 0.26, peak: 0.9 }, // D6
      { freq: 987.77, offset: 0.69, dur: 0.18, peak: 0.86 }, // B5
      { freq: 783.99, offset: 0.82, dur: 0.18, peak: 0.84 }, // G5
      { freq: 880.0, offset: 0.95, dur: 0.2, peak: 0.84 }, // A5
      { freq: 987.77, offset: 1.08, dur: 0.3, peak: 0.88 }, // B5
      // Phrase 2 (classic iPhone marimba turnaround)
      { freq: 659.25, offset: 1.38, dur: 0.18, peak: 0.82 }, // E5
      { freq: 880.0, offset: 1.51, dur: 0.18, peak: 0.86 }, // A5
      { freq: 1046.5, offset: 1.64, dur: 0.2, peak: 0.88 }, // C6
      { freq: 987.77, offset: 1.77, dur: 0.18, peak: 0.86 }, // B5
      { freq: 783.99, offset: 1.9, dur: 0.18, peak: 0.84 }, // G5
      { freq: 659.25, offset: 2.03, dur: 0.18, peak: 0.8 }, // E5
      { freq: 587.33, offset: 2.16, dur: 0.2, peak: 0.82 }, // D5
      { freq: 783.99, offset: 2.31, dur: 0.42, peak: 0.9 }, // G5
    ];
    for (const r of rings) {
      scheduleHarmonicBell(ctx, bus, r.freq, now + r.offset, r.dur, r.peak, true);
      scheduleHarmonicBell(ctx, bus, r.freq, now + r.offset + 0.085, r.dur * 0.65, r.peak * 0.18, false);
    }
  } catch {}
}

export function startCallRingtone(): void {
  stopCallRingtone();
  if (typeof window === "undefined") return;
  void playRingBurst();
  callRingInterval = window.setInterval(() => {
    void playRingBurst();
  }, 3050);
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
    // iPhone "Radar / Beacon" style bright ascending alarm chime cadence
    const tones = [
      { freq: 1108.73, offset: 0.0, dur: 0.14, peak: 0.88 }, // C#6
      { freq: 1479.98, offset: 0.11, dur: 0.18, peak: 0.92 }, // F#6
      { freq: 1108.73, offset: 0.34, dur: 0.14, peak: 0.88 }, // C#6
      { freq: 1479.98, offset: 0.45, dur: 0.22, peak: 0.92 }, // F#6
      { freq: 1661.22, offset: 0.64, dur: 0.3, peak: 0.94 }, // G#6
    ];
    for (const t of tones) {
      scheduleHarmonicBell(ctx, bus, t.freq, now + t.offset, t.dur, t.peak, true);
    }
  } catch {}
}

export function startTaskAlarmRingtone(): void {
  stopTaskAlarmRingtone();
  if (typeof window === "undefined") return;
  void playTaskAlarmBurst();
  taskAlarmInterval = window.setInterval(() => {
    void playTaskAlarmBurst();
  }, 1650);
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
      body: "You will now receive instant Chrome alerts for new tasks, project channel chats, and direct messages!",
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
