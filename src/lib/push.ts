// Browser push: asks permission, registers this browser and hands its registration to the server.
export type PushState = "unsupported" | "in-frame" | "denied" | "off" | "on";
export type PushRegistration = { endpoint: string; p256dh: string; auth: string };
export type EnableResult = "registered" | "unsupported" | "in-frame" | "denied" | "failed";

const WORKER = "/push-sw.js";

function supported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function inFrame(): boolean {
  try {
    return window.top !== window.self;
  } catch {
    return true;
  }
}

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (key.length % 4)) % 4);
  const raw = atob((key + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration(WORKER);
  return reg ? reg.pushManager.getSubscription() : null;
}

export async function pushState(): Promise<PushState> {
  if (!supported()) return "unsupported";
  if (inFrame()) return "in-frame";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";
  return (await currentSubscription()) ? "on" : "off";
}

/**
 * Gets the worker ready before the button is pressed: an iPhone only accepts a registration made right after the
 * tap, so nothing slow should be left to do then.
 */
export async function preparePush(): Promise<void> {
  if (!supported() || inFrame()) return;
  await navigator.serviceWorker.register(WORKER);
}

/** Must be called from a click: browsers ignore a permission request that the user did not start. */
export async function enablePush(getKey: () => Promise<string>, save: (r: PushRegistration) => Promise<boolean>): Promise<EnableResult> {
  if (!supported()) return "unsupported";
  if (inFrame()) return "in-frame";
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") return "denied";
  try {
    const reg = await navigator.serviceWorker.register(WORKER);
    await navigator.serviceWorker.ready;
    const key = keyBytes(await getKey());
    let sub = await reg.pushManager.getSubscription();
    const used = sub?.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    if (sub && (!used || used.length !== key.length || used.some((b, i) => b !== key[i]))) {
      await sub.unsubscribe();
      sub = null;
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const json = sub.toJSON();
    const p256dh = json.keys?.["p256dh"];
    const auth = json.keys?.["auth"];
    if (!json.endpoint || !p256dh || !auth) return "failed";
    return (await save({ endpoint: json.endpoint, p256dh, auth })) ? "registered" : "failed";
  } catch (e) {
    console.error("push registration failed", e);
    return "failed";
  }
}

/** Turns push off in this browser and returns the registration the server should forget. */
export async function disablePush(): Promise<string | null> {
  if (!supported()) return null;
  const sub = await currentSubscription();
  if (!sub) return null;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  return endpoint;
}
