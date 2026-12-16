/** The published app's origin. Request routing never uses the incoming Host header. */
export const APP_ORIGIN = "https://ozark-app.apps.grok.bot";

export function requestUrl(pathAndQuery: string): string {
  const path = pathAndQuery.startsWith("/") ? pathAndQuery : `/${pathAndQuery}`;
  return new URL(path, APP_ORIGIN).toString();
}
