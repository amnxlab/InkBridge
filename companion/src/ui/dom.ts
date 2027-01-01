// One place that makes elements. The iPad page runs in Safari, not in Obsidian, so Obsidian's
// createEl() does not exist here; this is its small stand-in for the companion's own UI.
export function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}
