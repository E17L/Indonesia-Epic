import "server-only";
import { z } from "zod";
import { serverEnv } from "@/server/config/env";
import { DomainError } from "@/server/domain/errors";
import { logger } from "@/server/observability/logger";
import { signDokuPayload } from "@/server/payments/doku-signature";

export interface DokuCreateInvoiceInput {
  idempotencyKey: string;
  invoiceNumber: string;
  bookingReference: string;
  amount: number;
  currency: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  callbackReturnUrl: string;
  holdMinutes: number;
}

export interface DokuCreatedInvoice {
  paymentUrl: string;
  providerReference: string;
}

export type DokuGatewayAdapter = (input: DokuCreateInvoiceInput) => Promise<DokuCreatedInvoice>;

let customAdapterForTests: DokuGatewayAdapter | null = null;

export function setDokuGatewayForTests(adapter: DokuGatewayAdapter | null): void {
  customAdapterForTests = adapter;
}

const dokuCheckoutResponseSchema = z.object({
  response: z.object({
    payment: z.object({
      url: z.string().url(),
      token_id: z.string().optional(),
    }),
    order: z
      .object({
        invoice_number: z.string().optional(),
        session_id: z.string().optional(),
      })
      .optional(),
  }),
});

const REQUEST_TARGET = "/checkout/v1/payment";

/**
 * Calls DOKU Jokul Checkout (`/checkout/v1/payment`) using `idempotencyKey` as `Request-Id` (`FR-15`).
 * In local development when DOKU keys are unset, returns a local sandbox simulator URL.
 */
export async function createDokuPaymentInvoice(
  input: DokuCreateInvoiceInput,
): Promise<DokuCreatedInvoice> {
  if (customAdapterForTests) {
    return customAdapterForTests(input);
  }

  const env = serverEnv();
  if (!env.DOKU_CLIENT_ID || !env.DOKU_SECRET_KEY) {
    if (process.env.NODE_ENV !== "production") {
      logger.info("payment.doku_dev_stub", {
        invoiceNumber: input.invoiceNumber,
        bookingReference: input.bookingReference,
      });
      return {
        paymentUrl: `${input.callbackReturnUrl}&gateway=dev-sandbox`,
        providerReference: `DEV-DOKU-${input.invoiceNumber}`,
      };
    }
    throw new DomainError(
      "PAYMENT_GATEWAY_NOT_CONFIGURED",
      "DOKU payment gateway credentials are not configured",
    );
  }

  const requestTimestamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const payload = {
    order: {
      amount: Math.round(input.amount),
      invoice_number: input.invoiceNumber,
      currency: input.currency,
      callback_url: input.callbackReturnUrl,
      auto_redirect: true,
    },
    payment: {
      payment_due_date: input.holdMinutes,
    },
    customer: {
      id: input.bookingReference,
      name: input.customerName,
      email: input.customerEmail,
      phone: input.customerPhone,
    },
  };

  const rawBody = JSON.stringify(payload);
  const signature = signDokuPayload({
    clientId: env.DOKU_CLIENT_ID,
    secretKey: env.DOKU_SECRET_KEY,
    requestId: input.idempotencyKey,
    requestTimestamp,
    requestTarget: REQUEST_TARGET,
    rawBody,
  });

  let response: Response;
  try {
    response = await fetch(`${env.DOKU_BASE_URL.replace(/\/$/, "")}${REQUEST_TARGET}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Client-Id": env.DOKU_CLIENT_ID,
        "Request-Id": input.idempotencyKey,
        "Request-Timestamp": requestTimestamp,
        Signature: signature,
      },
      body: rawBody,
      signal: AbortSignal.timeout(8_000),
    });
  } catch (err) {
    logger.error("payment.doku_network_error", { invoiceNumber: input.invoiceNumber, err });
    throw new DomainError("PAYMENT_GATEWAY_ERROR", "Unable to reach DOKU payment gateway");
  }

  if (!response.ok) {
    logger.error("payment.doku_http_error", {
      invoiceNumber: input.invoiceNumber,
      status: response.status,
    });
    throw new DomainError("PAYMENT_GATEWAY_ERROR", "DOKU rejected payment invoice creation");
  }

  const json = await response.json();
  const parsed = dokuCheckoutResponseSchema.safeParse(json);
  if (!parsed.success) {
    logger.error("payment.doku_malformed_response", { invoiceNumber: input.invoiceNumber });
    throw new DomainError("PAYMENT_GATEWAY_ERROR", "Unexpected response from DOKU payment gateway");
  }

  const payment = parsed.data.response.payment;
  const providerReference =
    payment.token_id ?? parsed.data.response.order?.session_id ?? input.invoiceNumber;

  return {
    paymentUrl: payment.url,
    providerReference,
  };
}
