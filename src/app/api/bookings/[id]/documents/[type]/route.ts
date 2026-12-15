import type { NextRequest } from "next/server";
import { toErrorResponse, toPdfResponse } from "@/server/http/api-response";
import { generateB2cBookingDocumentPdfForCurrentRequest } from "@/server/services/document-pdf-service";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; type: string }> },
) {
  try {
    const { id, type } = await context.params;
    const magicToken = request.nextUrl.searchParams.get("token");
    const disposition =
      request.nextUrl.searchParams.get("disposition") === "inline" ? "inline" : "attachment";
    const generated = await generateB2cBookingDocumentPdfForCurrentRequest(
      id,
      type,
      magicToken,
    );
    return toPdfResponse({
      filename: generated.filename,
      pdfBuffer: generated.pdfBuffer,
      disposition,
    });
  } catch (err) {
    return toErrorResponse(err, "GET /api/bookings/[id]/documents/[type]");
  }
}
