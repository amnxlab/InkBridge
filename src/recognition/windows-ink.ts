// Handwriting recognition with the recognizer built into Windows (Windows.UI.Input.Inking).
// It runs offline on this PC: no cloud service, no download, nothing leaves the computer.
//
// Node cannot call WinRT directly, so one long-lived PowerShell process hosts the recognizer
// and answers one JSON line per request on stdin/stdout. The script is fixed and the input is
// numbers only (validated by the protocol), so no request can change what PowerShell runs.
import { spawn, type ChildProcessWithoutNullStreams } from "child_process";
import type { RecognizedLine } from "../../shared/protocol";

export interface Recognizer {
  recognize(strokes: number[][]): Promise<RecognizedLine[]>;
  dispose(): void;
}

/** A recognised word with its candidates and its box (world units). */
export interface RawWord { c: string[]; x: number; y: number; w: number; h: number }

const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding $false
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
[void][Windows.UI.Input.Inking.InkManager, Windows.UI.Input.Inking, ContentType = WindowsRuntime]
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation*' } | Select-Object -First 1
$resultType = [System.Collections.Generic.IReadOnlyList[Windows.UI.Input.Inking.InkRecognitionResult]]
$builder = New-Object Windows.UI.Input.Inking.InkStrokeBuilder
[Console]::Out.WriteLine('{"ready":true}')
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $id = 0
  try {
    $req = $line | ConvertFrom-Json
    $id = [long]$req.id
    $im = New-Object Windows.UI.Input.Inking.InkManager
    foreach ($s in $req.s) {
      $pts = New-Object 'System.Collections.Generic.List[Windows.Foundation.Point]'
      for ($i = 0; $i + 1 -lt $s.Count; $i += 2) { $pts.Add((New-Object Windows.Foundation.Point ([double]$s[$i]), ([double]$s[$i + 1]))) }
      if ($pts.Count -eq 1) { $pts.Add((New-Object Windows.Foundation.Point ($pts[0].X + 0.5), ($pts[0].Y + 0.5))) }
      $im.AddStroke($builder.CreateStroke($pts))
    }
    $task = $asTask.MakeGenericMethod($resultType).Invoke($null, @($im.RecognizeAsync([Windows.UI.Input.Inking.InkRecognitionTarget]::All)))
    [void]$task.Wait(15000)
    $words = @()
    foreach ($r in $task.Result) {
      $b = $r.BoundingRect
      $words += ,@{ c = @($r.GetTextCandidates()); x = $b.X; y = $b.Y; w = $b.Width; h = $b.Height }
    }
    [Console]::Out.WriteLine((@{ id = $id; ok = $true; words = $words } | ConvertTo-Json -Depth 6 -Compress))
  } catch {
    [Console]::Out.WriteLine((@{ id = $id; ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress))
  }
}
`;

/** Group words into lines (top to bottom) and order each line left to right. */
export function groupLines(words: RawWord[]): RecognizedLine[] {
  const ws = words.filter((w) => w.c.length > 0).sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  const lines: { top: number; bottom: number; words: RawWord[] }[] = [];
  for (const w of ws) {
    const line = lines.find((l) => Math.min(l.bottom, w.y + w.h) - Math.max(l.top, w.y) > 0.4 * Math.min(l.bottom - l.top, w.h));
    if (line) {
      line.words.push(w);
      line.top = Math.min(line.top, w.y);
      line.bottom = Math.max(line.bottom, w.y + w.h);
    } else lines.push({ top: w.y, bottom: w.y + w.h, words: [w] });
  }
  return lines.sort((a, b) => a.top - b.top).map((l) => ({ words: l.words.sort((a, b) => a.x - b.x).map((w) => w.c.slice(0, 6)) }));
}

interface Pending { resolve(lines: RecognizedLine[]): void; reject(e: Error): void; timer: number }

export class WindowsInkRecognizer implements Recognizer {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private buf = "";
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private disposed = false;

  constructor(private readonly log: (m: string) => void = () => undefined, private readonly timeoutMs = 20_000) {}

  static supported(): boolean {
    return process.platform === "win32";
  }

  private start(): ChildProcessWithoutNullStreams {
    if (this.proc) return this.proc;
    const encoded = Buffer.from(SCRIPT, "utf16le").toString("base64");
    const p = spawn("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    this.proc = p;
    this.buf = "";
    p.stdout.setEncoding("utf8");
    p.stdout.on("data", (chunk: string) => {
      this.buf += chunk;
      let nl: number;
      while ((nl = this.buf.indexOf("\n")) >= 0) {
        const line = this.buf.slice(0, nl).trim();
        this.buf = this.buf.slice(nl + 1);
        if (line) this.onLine(line);
      }
    });
    p.stderr.setEncoding("utf8");
    p.stderr.on("data", (d: string) => this.log(`recognizer: ${d.trim().slice(0, 300)}`));
    const gone = (why: string) => {
      if (this.proc !== p) return;
      this.proc = null;
      for (const [, w] of this.pending) {
        window.clearTimeout(w.timer);
        w.reject(new Error(why));
      }
      this.pending.clear();
    };
    p.on("error", (e) => gone(`recognizer could not start: ${e.message}`));
    p.on("exit", (code) => gone(`recognizer stopped (exit ${code})`));
    p.stdin.on("error", () => undefined);
    return p;
  }

  private onLine(line: string): void {
    let m: { id?: number; ok?: boolean; words?: unknown; error?: string; ready?: boolean };
    try {
      m = JSON.parse(line) as typeof m;
    } catch {
      return;
    }
    if (m.ready || typeof m.id !== "number") return;
    const w = this.pending.get(m.id);
    if (!w) return;
    this.pending.delete(m.id);
    window.clearTimeout(w.timer);
    if (!m.ok) return w.reject(new Error(String(m.error ?? "recognition failed").slice(0, 200)));
    // PowerShell 5.1 turns a one-element array into a plain object; accept both.
    const raw = Array.isArray(m.words) ? m.words : m.words ? [m.words] : [];
    const words: RawWord[] = raw.map((x: Record<string, unknown>) => ({
      c: (Array.isArray(x.c) ? x.c : [x.c]).filter((s): s is string => typeof s === "string" && s.length > 0).map((s) => s.slice(0, 80)),
      x: Number(x.x) || 0,
      y: Number(x.y) || 0,
      w: Number(x.w) || 0,
      h: Number(x.h) || 0,
    }));
    w.resolve(groupLines(words));
  }

  recognize(strokes: number[][]): Promise<RecognizedLine[]> {
    if (this.disposed) return Promise.reject(new Error("recognizer closed"));
    if (strokes.length === 0) return Promise.resolve([]);
    const p = this.start();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("recognition timed out"));
        p.kill(); // a stuck recognizer is restarted on the next request
      }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      p.stdin.write(JSON.stringify({ id, s: strokes }) + "\n");
    });
  }

  dispose(): void {
    this.disposed = true;
    const p = this.proc;
    this.proc = null;
    for (const [, w] of this.pending) {
      window.clearTimeout(w.timer);
      w.reject(new Error("recognizer closed"));
    }
    this.pending.clear();
    if (p) {
      p.stdin.end();
      window.setTimeout(() => p.kill(), 500);
    }
  }
}
