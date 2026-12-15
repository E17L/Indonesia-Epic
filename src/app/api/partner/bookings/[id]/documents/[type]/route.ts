import type { NextRequest } from "next/server";
import { toErrorResponse, toPdfResponse } from "@/server/http/api-response";
import { generatePartnerBookingDocumentPdfForCurrentRequest } from "@/server/services/document-pdf-service";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; type: string }> },
) {
  try {
    const { id, type } = await context.params;
    const disposition =
      request.nextUrl.searchParams.get("disposition") === "inline" ? "inline" : "attachment";
    const generated = await generatePartnerBookingDocumentPdfForCurrentRequest(id, type);
    return toPdfResponse({
      filename: generated.filename,
      pdfBuffer: generated.pdfBuffer,
      disposition,
    });
  } catch (err) {
    return toErrorResponse(err, "GET /api/partner/bookings/[id]/documents/[type]");
  }
}
