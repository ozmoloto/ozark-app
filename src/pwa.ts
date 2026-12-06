import { registerSW } from "virtual:pwa-register";
import { RELOAD_KEY, UPDATE_EVENT, updateAction } from "./pwaPolicy";

export { RELOAD_KEY, UPDATE_EVENT, updateAction };

function announceUpdate(): void {
  window.dispatchEvent(new Event(UPDATE_EVENT));
}

export function applyAppUpdate(): void {
  sessionStorage.removeItem(RELOAD_KEY);
  window.location.reload();
}

export function registerAppUpdates(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;

  window.addEventListener("load", () => {
    window.setTimeout(() => sessionStorage.removeItem(RELOAD_KEY), 4000);
  });

  const onControllerChange = () => {
    if (updateAction(sessionStorage.getItem(RELOAD_KEY) === "1") === "banner") {
      announceUpdate();
      return;
    }
    sessionStorage.setItem(RELOAD_KEY, "1");
    window.location.reload();
  };
  navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

  registerSW({
    immediate: true,
    onNeedRefresh() {
      announceUpdate();
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => {
        void registration.update();
      };
      check();
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") check();
      });
    },
  });
}
