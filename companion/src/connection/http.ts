// The iPad page's only HTTP calls, all to the computer that served the page (same origin):
// pairing and the handwriting fonts. This code runs in Safari, not in Obsidian, so Obsidian's
// requestUrl() does not exist here; the live connection itself is a WebSocket (client.ts).
export function http(url: string, init?: RequestInit): Promise<Response> {
  return fetch(url, init);
}
