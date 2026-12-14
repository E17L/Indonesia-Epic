import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import { registerB2cCustomer } from "@/server/services/auth-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);
    const result = await registerB2cCustomer(body);
    return NextResponse.json(result, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "POST /api/auth/register");
  }
}
