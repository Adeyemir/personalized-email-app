import { NextResponse } from "next/server";
import { z } from "zod";
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public headers?: Record<string, string>,
  ) {
    super(message);
  }
}
export function apiError(error: unknown): NextResponse {
  if (error instanceof HttpError)
    return NextResponse.json(
      { error: error.message },
      {
        status: error.status,
        headers: { "Cache-Control": "no-store", ...error.headers },
      },
    );
  if (error instanceof z.ZodError)
    return NextResponse.json(
      { error: "Invalid input." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    ["40001", "40P01"].includes(String(error.code))
  )
    return NextResponse.json(
      { error: "The data changed during this request. Reload and try again." },
      { status: 409, headers: { "Cache-Control": "no-store" } },
    );
  console.error("Request could not be completed");
  return NextResponse.json(
    { error: "Request could not be completed. Try again later." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
export async function readJson<T>(
  request: Request,
  schema: z.ZodType<T>,
  maxBytes = 4096,
): Promise<T> {
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  )
    throw new HttpError(415, "Expected application/json.");
  if (!request.body) throw new HttpError(400, "Request body is required.");
  const reader = request.body.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new HttpError(413, "Request is too large.");
      }
      chunks.push(value);
    }
    let value: unknown;
    try {
      value = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
      );
    } catch {
      throw new HttpError(400, "Invalid JSON.");
    }
    return schema.parse(value);
  } finally {
    reader.releaseLock();
  }
}

export async function readBytes(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Request body required.");
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      size += r.value.length;
      if (size > maxBytes) {
        await reader.cancel();
        throw new HttpError(413, "Request is too large.");
      }
      parts.push(r.value);
    }
    return new Uint8Array(Buffer.concat(parts));
  } finally {
    reader.releaseLock();
  }
}
