import { renderMarkdown } from "./render";

self.onmessage = (event: MessageEvent<{ id: number; source: string }>) => {
  const { id, source } = event.data;
  try {
    const images: Record<string, string> = {};
    let index = 0;
    const html = renderMarkdown(source, { imageSrc: src => {
      const key = `mdreader-image-${index++}`;
      images[key] = src;
      return key;
    } });
    self.postMessage({ id, html, images });
  } catch (error) { self.postMessage({ id, error: String(error) }); }
};
