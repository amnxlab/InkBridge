// Plugin code calls window.setTimeout & co. (Obsidian popout-window guidance). Obsidian always has a
// window; the unit tests run in plain Node, so point `window` at the global object there.
const g = globalThis as unknown as { window?: typeof globalThis };
g.window ??= globalThis;
