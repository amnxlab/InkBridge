// Tiny Chrome DevTools Protocol client (Node 22+ has a global WebSocket).
export async function connectPage(port, match = (t) => t.type === "page" && t.url.startsWith("app://")) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const target = list.find(match);
  if (!target) throw new Error("no matching CDP target: " + list.map((t) => t.url).join(", "));
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    } else if (m.method) events.push(m);
  };
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const send = (method, params = {}) => {
    const i = ++id;
    ws.send(JSON.stringify({ id: i, method, params }));
    return new Promise((res, rej) => pending.set(i, (m) => (m.error ? rej(new Error(method + ": " + m.error.message)) : res(m.result))));
  };
  const js = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).slice(0, 500));
    return r.result.value;
  };
  return { send, js, events, close: () => ws.close() };
}
