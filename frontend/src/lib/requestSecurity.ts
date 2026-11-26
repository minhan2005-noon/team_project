export function isTrustedMutation(request: Request, trustedOrigins: readonly string[]) {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  return origin !== null && trustedOrigins.includes(origin) && (fetchSite === null || fetchSite === "same-origin");
}

export function hasJsonContentType(request: Request) {
  return request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json";
}

export class RequestBodyTooLarge extends Error {}
export class RequestBodyTimeout extends Error {}

export async function readBoundedBody(request: Request, maxBytes: number, signal: AbortSignal): Promise<ArrayBuffer | undefined> {
  if (Number(request.headers.get("content-length")) > maxBytes) throw new RequestBodyTooLarge();
  if (!request.body) return undefined;

  const reader = request.body.getReader();
  const stopReading = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", stopReading, { once: true });
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    if (signal.aborted) {
      stopReading();
      throw new RequestBodyTimeout();
    }
    while (true) {
      const { done, value } = await reader.read();
      if (signal.aborted) throw new RequestBodyTimeout();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        stopReading();
        throw new RequestBodyTooLarge();
      }
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener("abort", stopReading);
    reader.releaseLock();
  }

  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result.buffer;
}
