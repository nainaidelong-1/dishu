import { useEffect, useMemo, useRef, useState } from "react";
import { renderMarkdown } from "./render";

export function useRenderedMarkdown(source: string, imageSrc?: (src: string) => string | null) {
  const large = source.length > 80000 || source.split("\n", 2001).length > 2000;
  const asyncRender = large && typeof Worker !== "undefined";
  const syncHtml = useMemo(() => asyncRender ? null : renderMarkdown(source, { imageSrc }), [source, imageSrc, asyncRender]);
  const [result, setResult] = useState({ html: "", source: "", error: "" });
  const lastSync = useRef(result);
  if (syncHtml !== null) lastSync.current = { html: syncHtml, source, error: "" };
  const workerRef = useRef<Worker | null>(null);
  const sequence = useRef(0);
  useEffect(() => {
    if (!asyncRender) return;
    const id = ++sequence.current;
    // Stop obsolete work so a long render never queues behind stale documents.
    workerRef.current?.terminate();
    let worker: Worker;
    try { worker = new Worker(new URL("./render.worker.ts", import.meta.url), { type: "module" }); }
    catch (error) { setResult(previous => ({ ...previous, error: `预览加载失败：${String(error)}` })); return; }
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<{ id: number; html: string; images: Record<string, string>; error?: string }>) => {
      if (event.data.id !== sequence.current) return;
      if (event.data.error) { setResult(previous => ({ ...previous, error: event.data.error! })); return; }
      const template = document.createElement("template");
      template.innerHTML = event.data.html; // Worker output passed the same sanitizer as synchronous rendering.
      for (const image of template.content.querySelectorAll("img")) {
        const original = event.data.images[image.getAttribute("src") ?? ""];
        if (original !== undefined) image.setAttribute("src", imageSrc?.(original) ?? original);
      }
      setResult({ html: template.innerHTML, source, error: "" });
    };
    worker.onerror = () => setResult(previous => ({ ...previous, error: "预览处理失败，源码仍可编辑和保存" }));
    worker.postMessage({ id, source });
    return () => { sequence.current++; worker.terminate(); };
  }, [source, imageSrc, asyncRender]);
  return syncHtml !== null ? lastSync.current : result.source === "" ? { ...lastSync.current, error: result.error } : result;
}
