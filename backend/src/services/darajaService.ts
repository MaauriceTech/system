import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { clock } from '../lib/clock.js';
import { logger } from '../lib/logger.js';

export type DarajaMockOutcome = 'success' | 'failed' | 'cancelled';

export interface StkPushRequest {
  amount: number;
  accountReference?: string;
  transactionDesc?: string;
  paymentId?: string;
  providerId?: string;
  phone?: string;
}

export interface StkPushResponse {
  checkoutRequestId: string;
  merchantRequestId: string;
  darajaResponse?: unknown;
}

export interface DarajaCallbackItem {
  Name?: string;
  Value?: string | number;
}

export interface DarajaCallbackBody {
  Body?: {
    stkCallback?: {
      MerchantRequestID?: string;
      CheckoutRequestID?: string;
      ResultCode?: number;
      ResultDesc?: string;
      CallbackMetadata?: {
        Item?: DarajaCallbackItem[];
      };
    };
  };
}

export interface ParsedDarajaCallback {
  checkoutRequestId: string;
  merchantRequestId: string | null;
  resultCode: number;
  resultDesc: string;
  status: 'success' | 'failed' | 'cancelled';
  amount: number | null;
  mpesaReceipt: string | null;
}

/**
 * Formats a Date as a 14-digit YYYYMMDDHHmmss timestamp required by Safaricom Daraja.
 */
export function formatDarajaTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    String(date.getUTCFullYear()) +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds())
  );
}

/**
 * Computes Base64(Shortcode + Passkey + Timestamp) for Safaricom Daraja STK Push.
 */
export function buildDarajaPassword(shortcode: string, passkey: string, timestamp: string): string {
  return Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
}

/**
 * Generates a realistic 10-character M-PESA receipt number (e.g. QJK84M29P3).
 */
export function generateMpesaReceipt(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'QJ';
  for (let i = 0; i < 8; i += 1) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

/**
 * Builds a synthetic Safaricom Daraja stkCallback payload for mock mode and tests.
 * ResultCode 0 = success; ResultCode 1032 = user cancelled; ResultCode 1037 = DS timeout (failed).
 */
export function buildSyntheticCallbackBody(params: {
  checkoutRequestId: string;
  merchantRequestId: string;
  amount: number;
  phone: string;
  outcome: DarajaMockOutcome;
  mpesaReceipt?: string;
}): DarajaCallbackBody {
  const cleanPhone = Number(params.phone.replace(/^\+/, ''));
  if (params.outcome === 'success') {
    const receipt = params.mpesaReceipt ?? generateMpesaReceipt();
    return {
      Body: {
        stkCallback: {
          MerchantRequestID: params.merchantRequestId,
          CheckoutRequestID: params.checkoutRequestId,
          ResultCode: 0,
          ResultDesc: 'The service request is processed successfully.',
          CallbackMetadata: {
            Item: [
              { Name: 'Amount', Value: params.amount },
              { Name: 'MpesaReceiptNumber', Value: receipt },
              { Name: 'TransactionDate', Value: Number(formatDarajaTimestamp(clock.now())) },
              { Name: 'PhoneNumber', Value: cleanPhone },
            ],
          },
        },
      },
    };
  }

  if (params.outcome === 'cancelled') {
    return {
      Body: {
        stkCallback: {
          MerchantRequestID: params.merchantRequestId,
          CheckoutRequestID: params.checkoutRequestId,
          ResultCode: 1032,
          ResultDesc: 'Request cancelled by user.',
        },
      },
    };
  }

  return {
    Body: {
      stkCallback: {
        MerchantRequestID: params.merchantRequestId,
        CheckoutRequestID: params.checkoutRequestId,
        ResultCode: 1037,
        ResultDesc: 'DS timeout user cannot be reached',
      },
    },
  };
}

/**
 * Parses an incoming Safaricom Daraja callback body.
 * ResultCode 0 -> 'success', ResultCode 1032 -> 'cancelled', any other non-zero code -> 'failed'.
 */
export function parseDarajaCallbackBody(raw: unknown): ParsedDarajaCallback | null {
  if (!raw || typeof raw !== 'object') return null;
  const stk = (raw as DarajaCallbackBody).Body?.stkCallback;
  if (!stk || typeof stk.CheckoutRequestID !== 'string' || !stk.CheckoutRequestID.trim()) {
    return null;
  }

  const resultCode = typeof stk.ResultCode === 'number' ? stk.ResultCode : -1;
  const resultDesc = typeof stk.ResultDesc === 'string' ? stk.ResultDesc : '';
  const merchantRequestId =
    typeof stk.MerchantRequestID === 'string' ? stk.MerchantRequestID : null;

  let status: 'success' | 'failed' | 'cancelled' = 'failed';
  if (resultCode === 0) {
    status = 'success';
  } else if (resultCode === 1032) {
    status = 'cancelled';
  }

  let amount: number | null = null;
  let mpesaReceipt: string | null = null;

  const items = stk.CallbackMetadata?.Item;
  if (Array.isArray(items)) {
    for (const item of items) {
      if (item?.Name === 'Amount' && item.Value !== undefined) {
        const parsedAmount = Number(item.Value);
        if (!Number.isNaN(parsedAmount)) {
          amount = parsedAmount;
        }
      } else if (item?.Name === 'MpesaReceiptNumber' && item.Value !== undefined) {
        mpesaReceipt = String(item.Value);
      }
    }
  }

  return {
    checkoutRequestId: stk.CheckoutRequestID.trim(),
    merchantRequestId,
    resultCode,
    resultDesc,
    status,
    amount,
    mpesaReceipt,
  };
}

export interface DarajaSandboxConfig {
  consumerKey: string;
  consumerSecret: string;
  shortcode: string;
  passkey: string;
  callbackUrl: string;
  callbackToken?: string;
  testPhone?: string;
  testPhoneNumber?: string;
  env?: string;
}

export interface DarajaService {
  readonly mode: 'sandbox' | 'mock';
  /** On-screen STK prompt simulation for the project demo (no real money moves). */
  readonly simulation: boolean;
  readonly testPhoneNumber?: string;
  initiateStkPush(req: StkPushRequest): Promise<StkPushResponse>;
  scheduleMockCallback(params: {
    checkoutRequestId: string;
    merchantRequestId: string;
    amount: number;
    phone: string;
  }): void;
  setMockDelayMs(ms: number): void;
  setMockOutcome(outcome: DarajaMockOutcome): void;
  getLastCallbackBody(): DarajaCallbackBody | null;
  setLastCallbackBody(body: DarajaCallbackBody): void;
}

export function resolveDarajaCallbackEndpoint(baseUrl: string, token?: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '');
  if (trimmed.includes('/callback')) {
    return trimmed;
  }
  if (token) {
    return `${trimmed}/api/daraja/callback/${token}`;
  }
  return `${trimmed}/daraja/callback`;
}

export function createDarajaService(options: {
  mode: 'sandbox' | 'mock';
  pool?: pg.Pool;
  sandboxConfig?: DarajaSandboxConfig;
  onCallback: (body: DarajaCallbackBody) => Promise<void>;
  initialMockDelayMs?: number;
  simulation?: boolean;
}): DarajaService {
  let mockDelayMs = options.initialMockDelayMs ?? 3000;
  let mockOutcome: DarajaMockOutcome = 'success';
  let lastCallbackBody: DarajaCallbackBody | null = null;

  return {
    mode: options.mode,
    simulation: options.simulation ?? false,
    testPhoneNumber: options.sandboxConfig?.testPhoneNumber || options.sandboxConfig?.testPhone,

    setMockDelayMs(ms: number) {
      mockDelayMs = Math.max(0, ms);
    },

    setMockOutcome(outcome: DarajaMockOutcome) {
      mockOutcome = outcome;
    },

    getLastCallbackBody() {
      return lastCallbackBody;
    },

    setLastCallbackBody(body: DarajaCallbackBody) {
      lastCallbackBody = body;
    },

    scheduleMockCallback(params) {
      // In sandbox mode, NEVER fabricate a callback. Only mock mode (tests) can trigger.
      if (options.mode !== 'mock') return;
      const delay = mockDelayMs;
      const timer = setTimeout(() => {
        void (async () => {
          try {
            const outcome = mockOutcome;
            const synthetic = buildSyntheticCallbackBody({
              checkoutRequestId: params.checkoutRequestId,
              merchantRequestId: params.merchantRequestId,
              amount: params.amount,
              phone: params.phone,
              outcome,
            });
            lastCallbackBody = synthetic;
            await options.onCallback(synthetic);
          } catch (err) {
            logger.error({ err }, 'Mock Daraja callback execution failed');
          }
        })();
      }, delay);
      timer.unref();
    },

    async initiateStkPush(req: StkPushRequest): Promise<StkPushResponse> {
      if (options.mode === 'mock') {
        const suffix = randomUUID().replace(/-/g, '').slice(0, 12);
        const checkoutRequestId = `ws_CO_${Date.now()}_${suffix}`;
        const merchantRequestId = `mr_${Date.now()}_${suffix.slice(0, 6)}`;
        return {
          checkoutRequestId,
          merchantRequestId,
          darajaResponse: {
            CheckoutRequestID: checkoutRequestId,
            MerchantRequestID: merchantRequestId,
            ResponseCode: '0',
            ResponseDescription: 'Success. Request accepted for processing',
          },
        };
      }

      const cfg = options.sandboxConfig;
      if (!cfg) {
        throw new Error('Daraja sandbox configuration is missing.');
      }

      const baseUrl =
        cfg.env === 'production'
          ? 'https://api.safaricom.co.ke'
          : 'https://sandbox.safaricom.co.ke';

      // 1. Obtain Safaricom OAuth access token
      const basicAuth = Buffer.from(`${cfg.consumerKey}:${cfg.consumerSecret}`).toString('base64');
      const tokenRes = await fetch(
        `${baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
        {
          method: 'GET',
          headers: {
            Authorization: `Basic ${basicAuth}`,
          },
        },
      );

      if (!tokenRes.ok) {
        throw new Error(`Daraja OAuth failed with status ${tokenRes.status}`);
      }

      const tokenJson = (await tokenRes.json()) as { access_token?: string };
      if (!tokenJson.access_token) {
        throw new Error('Daraja OAuth response did not include access_token');
      }

      // 2. Send STK Push request
      const timestamp = formatDarajaTimestamp(clock.now());
      const password = buildDarajaPassword(cfg.shortcode, cfg.passkey, timestamp);
      const testPhone = (cfg.testPhoneNumber || cfg.testPhone || req.phone || '').replace(/^\+/, '');
      const callBackUrl = resolveDarajaCallbackEndpoint(cfg.callbackUrl, cfg.callbackToken);

      const payload = {
        BusinessShortCode: cfg.shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: 'CustomerPayBillOnline',
        Amount: Math.ceil(req.amount),
        PartyA: testPhone,
        PartyB: cfg.shortcode,
        PhoneNumber: testPhone,
        CallBackURL: callBackUrl,
        AccountReference: req.accountReference || `COMMISSION-${req.providerId ?? 'SETTLEMENT'}`,
        TransactionDesc: req.transactionDesc || 'Nyeri Errands Connect commission settlement',
      };

      const stkRes = await fetch(
        `${baseUrl}/mpesa/stkpush/v1/processrequest`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokenJson.access_token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        },
      );

      if (!stkRes.ok) {
        throw new Error(`Daraja STK Push failed with status ${stkRes.status}`);
      }

      const stkJson = (await stkRes.json()) as {
        CheckoutRequestID?: string;
        MerchantRequestID?: string;
        ResponseCode?: string;
      };

      if (!stkJson.CheckoutRequestID) {
        throw new Error('Daraja STK Push response did not include CheckoutRequestID');
      }

      return {
        checkoutRequestId: stkJson.CheckoutRequestID,
        merchantRequestId: stkJson.MerchantRequestID ?? `mr_${Date.now()}`,
        darajaResponse: stkJson,
      };
    },
  };
}
