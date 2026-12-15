import { NextResponse } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { listAdminManualPaymentsForCurrentRequest } from "@/server/services/admin-payment-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await listAdminManualPaymentsForCurrentRequest();
    return NextResponse.json(data, {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "GET /api/admin/payments");
  }
}
