// Downloads one model file with Obsidian's requestUrl (it follows redirects and needs no CORS).
// requestUrl has neither streaming nor cancel: progress moves once per file, and a cancelled
// download is dropped as soon as the file in flight arrives (nothing of it is kept).
import { requestUrl } from "obsidian";
import type { Fetcher } from "./model";

export const downloadFile: Fetcher = async (url, progress, signal) => {
  if (signal.aborted) throw new Error("Download cancelled.");
  const res = await requestUrl({ url, method: "GET", throw: false });
  if (signal.aborted) throw new Error("Download cancelled.");
  if (res.status < 200 || res.status >= 300) throw new Error(`${new URL(url).hostname} answered ${res.status}.`);
  const data = res.arrayBuffer;
  progress(data.byteLength);
  return data;
};
