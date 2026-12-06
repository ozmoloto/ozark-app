export const RELOAD_KEY = "ozark-sw-reload";
export const UPDATE_EVENT = "ozark-app-update";

/** A new service worker reloads the page once. A second one in the same visit shows the banner. */
export function updateAction(alreadyReloaded: boolean): "reload" | "banner" {
  return alreadyReloaded ? "banner" : "reload";
}
