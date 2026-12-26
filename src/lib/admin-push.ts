// The owner's phone alerts on the device in use: whether they are on, turning them on and off.
import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getPushKey, registerAdminDevice, unregisterDevice } from "./notify.functions";
import { disablePush, enablePush, preparePush, pushState, type EnableResult, type PushState } from "./push";
import { useLang } from "./i18n";

/** Set on a device where the owner turned alerts on. A browser can hold a registration for order updates only. */
const FLAG = "ja_admin_push";

export function useAdminPush() {
  const { lang } = useLang();
  const queryClient = useQueryClient();
  const getKey = useServerFn(getPushKey);
  const register = useServerFn(registerAdminDevice);
  const unregister = useServerFn(unregisterDevice);
  const [busy, setBusy] = useState(false);

  // Fetched ahead of the tap, for the same reason the worker is registered ahead of it.
  const key = useQuery({ queryKey: ["admin", "push-key"], queryFn: async () => (await getKey()).key, staleTime: Infinity });
  useEffect(() => { void preparePush().catch(() => undefined); }, []);

  const subscribe = useCallback(
    () => enablePush(async () => key.data ?? (await getKey()).key, async (r) => (await register({ data: { ...r, lang } })).ok),
    [key.data, getKey, register, lang],
  );

  // On opening the dashboard the registration is saved again, so one the server had dropped or an old one is renewed.
  const device = useQuery({
    queryKey: ["admin", "push-device", lang],
    queryFn: async (): Promise<PushState> => {
      const state = await pushState();
      if (state === "unsupported" || state === "in-frame" || state === "denied") return state;
      if (localStorage.getItem(FLAG) !== "1" || Notification.permission !== "granted") return "off";
      return (await subscribe()) === "registered" ? "on" : "off";
    },
    staleTime: 5 * 60_000,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin", "push-device"] });

  /** Call straight from the button: the browser ignores a permission request the user did not start. */
  async function enable(): Promise<EnableResult> {
    setBusy(true);
    const result = await subscribe().catch((): EnableResult => "failed");
    if (result === "registered") localStorage.setItem(FLAG, "1");
    await refresh();
    setBusy(false);
    return result;
  }

  async function disable() {
    setBusy(true);
    await forgetAdminDevice((endpoint) => unregister({ data: { endpoint } }));
    await refresh();
    setBusy(false);
  }

  return { state: device.data ?? null, busy, enable, disable };
}

/** Stops the owner's alerts on this device. Does nothing where they were never turned on. */
export async function forgetAdminDevice(unregister: (endpoint: string) => Promise<unknown>) {
  if (localStorage.getItem(FLAG) !== "1") return;
  localStorage.removeItem(FLAG);
  const endpoint = await disablePush().catch(() => null);
  if (endpoint) await unregister(endpoint).catch(() => undefined);
}
