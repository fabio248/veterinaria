import "server-only";

import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import type { ReactElement } from "react";

/** ASCII file name for the download: accents dropped, anything unusual becomes «-». */
export function safeFileName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-");
}

/**
 * Renders a report on the server and answers it as a download. Never cached: the content is
 * clinical or audit data read with the user's permissions.
 */
export async function pdfResponse(document: ReactElement, fileName: string): Promise<Response> {
  const buffer = await renderToBuffer(document as ReactElement<DocumentProps>);
  const name = safeFileName(fileName);
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Content-Length": String(buffer.length),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
