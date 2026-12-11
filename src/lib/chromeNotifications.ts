export type ChromeNotifState = "granted" | "default" | "denied" | "insecure" | "unsupported";

let swRegPromise: Promise<ServiceWorkerRegistration | null> | null = null;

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
