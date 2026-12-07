import crypto from 'node:crypto';
import {
  buildBuyerThankYouWhatsAppMessage,
  formatInr,
  normalizeWhatsAppNumber,
  resolveWhatsAppImageUrl,
} from '../src/shared/store.js';
import type { Order } from '../src/shared/types.js';

export interface WhatsAppCloudStatus {
  enabled: boolean;
  webhookVerifyConfigured: boolean;
  appSecretConfigured: boolean;
  ownerTemplateConfigured: boolean;
  buyerTemplateConfigured: boolean;
  apiVersion: string;
}

export interface WhatsAppSendResult {
  attempted: boolean;
  sent: boolean;
  messageId?: string;
  error?: string;
}

export interface WhatsAppWebhookAction {
  senderPhone: string;
  action: 'accept' | 'cancel';
  orderIdentifier: string;
}

function getCloudConfig() {
  const accessToken = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim() || '';
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '';
  const webhookVerifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() || '';
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim() || '';
  const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || 'v21.0';
  const ownerTemplateName = process.env.WHATSAPP_OWNER_TEMPLATE_NAME?.trim() || '';
  const buyerTemplateName = process.env.WHATSAPP_BUYER_TEMPLATE_NAME?.trim() || '';
  return {
    accessToken,
    phoneNumberId,
    webhookVerifyToken,
    appSecret,
    apiVersion,
    ownerTemplateName,
    buyerTemplateName,
  };
}

export function getWhatsAppCloudStatus(): WhatsAppCloudStatus {
  const cfg = getCloudConfig();
  return {
    enabled: Boolean(cfg.accessToken && cfg.phoneNumberId),
    webhookVerifyConfigured: Boolean(cfg.webhookVerifyToken),
    appSecretConfigured: Boolean(cfg.appSecret),
    ownerTemplateConfigured: Boolean(cfg.ownerTemplateName),
    buyerTemplateConfigured: Boolean(cfg.buyerTemplateName),
    apiVersion: cfg.apiVersion,
  };
}

export function getWebhookVerifyToken(): string {
  return getCloudConfig().webhookVerifyToken;
}

export function verifyMetaWebhookSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined
): boolean {
  const { appSecret } = getCloudConfig();
  if (!appSecret) return true;
  if (!rawBody || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expectedHex = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const providedHex = signatureHeader.slice('sha256='.length).trim();
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(providedHex, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function postCloudMessage(payload: Record<string, unknown>): Promise<WhatsAppSendResult> {
  const cfg = getCloudConfig();
  if (!cfg.accessToken || !cfg.phoneNumberId) {
    return { attempted: false, sent: false };
  }

  try {
    const endpoint = `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = (await response.json().catch(() => ({}))) as {
      messages?: { id?: string }[];
      error?: { message?: string };
    };

    if (!response.ok) {
      return {
        attempted: true,
        sent: false,
        error: data.error?.message || `WhatsApp API error (${response.status})`,
      };
    }

    return {
      attempted: true,
      sent: true,
      messageId: data.messages?.[0]?.id,
    };
  } catch (err) {
    return {
      attempted: true,
      sent: false,
      error: err instanceof Error ? err.message : 'Network error calling WhatsApp Cloud API.',
    };
  }
}

export async function sendOwnerOrderInteractiveAlert(
  ownerWhatsappNumber: string,
  order: Order,
  storeName: string,
  ownerAcceptUrl?: string,
  publicOrigin?: string
): Promise<WhatsAppSendResult> {
  const cfg = getCloudConfig();
  if (!cfg.accessToken || !cfg.phoneNumberId) {
    return { attempted: false, sent: false };
  }

  const recipient = normalizeWhatsAppNumber(ownerWhatsappNumber);
  if (!recipient) {
    return { attempted: true, sent: false, error: 'Invalid owner WhatsApp number.' };
  }

  const primaryImageUrl = resolveWhatsAppImageUrl(order.items[0]?.image, publicOrigin);
  const isPublicHttpsImage =
    Boolean(primaryImageUrl) &&
    /^https:\/\//i.test(primaryImageUrl!) &&
    !/^https:\/\/(?:localhost|127\.0\.0\.1)/i.test(primaryImageUrl!);

  const itemsText = order.items
    .map((item) => {
      const imgUrl = resolveWhatsAppImageUrl(item.image, publicOrigin);
      const line = `• ${item.title} × ${item.quantity} (${formatInr(item.priceInr * item.quantity)})`;
      return imgUrl ? `${line}\n  Image: ${imgUrl}` : line;
    })
    .join('\n');

  const bodyText = [
    `New order placed on ${storeName}!`,
    `Order ID: ${order.orderNumber}`,
    `Customer: ${order.customerName} (${order.customerPhone})`,
    '',
    itemsText,
    '',
    `Total Payable: ${formatInr(order.totalInr)}`,
    `Address: ${order.shippingAddress.street}, ${order.shippingAddress.city} - ${order.shippingAddress.pincode}`,
    ownerAcceptUrl ? `\nDashboard Link: ${ownerAcceptUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 1000);

  const interactiveResult = await postCloudMessage({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: recipient,
    type: 'interactive',
    interactive: {
      type: 'button',
      header: isPublicHttpsImage
        ? {
            type: 'image',
            image: { link: primaryImageUrl },
          }
        : {
            type: 'text',
            text: `New Order · ${order.orderNumber}`,
          },
      body: {
        text: bodyText,
      },
      footer: {
        text: 'Tap Accept Order to auto-thank the buyer',
      },
      action: {
        buttons: [
          {
            type: 'reply',
            reply: {
              id: `ACCEPT_ORDER:${order.id}`,
              title: 'Accept Order',
            },
          },
          {
            type: 'reply',
            reply: {
              id: `CANCEL_ORDER:${order.id}`,
              title: 'Decline Order',
            },
          },
        ],
      },
    },
  });

  if (interactiveResult.sent || !cfg.ownerTemplateName) {
    return interactiveResult;
  }

  // Fallback to approved utility template if outside the 24-hour customer care window
  return postCloudMessage({
    messaging_product: 'whatsapp',
    to: recipient,
    type: 'template',
    template: {
      name: cfg.ownerTemplateName,
      language: { code: 'en' },
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', text: order.orderNumber },
            { type: 'text', text: order.customerName },
            { type: 'text', text: formatInr(order.totalInr) },
          ],
        },
      ],
    },
  });
}

export async function sendBuyerThankYouCloudMessage(
  order: Order,
  storeName: string
): Promise<WhatsAppSendResult> {
  const cfg = getCloudConfig();
  if (!cfg.accessToken || !cfg.phoneNumberId) {
    return { attempted: false, sent: false };
  }

  const recipient = normalizeWhatsAppNumber(order.customerPhone);
  if (!recipient) {
    return { attempted: true, sent: false, error: 'Customer phone number invalid for WhatsApp.' };
  }

  const textBody = buildBuyerThankYouWhatsAppMessage(order, storeName);
  const directTextResult = await postCloudMessage({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: recipient,
    type: 'text',
    text: {
      preview_url: false,
      body: textBody,
    },
  });

  if (directTextResult.sent || !cfg.buyerTemplateName) {
    return directTextResult;
  }

  // Fallback to approved customer thank-you template when 24h session isn't open
  return postCloudMessage({
    messaging_product: 'whatsapp',
    to: recipient,
    type: 'template',
    template: {
      name: cfg.buyerTemplateName,
      language: { code: 'en' },
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', text: order.customerName },
            { type: 'text', text: storeName },
            { type: 'text', text: order.orderNumber },
            { type: 'text', text: formatInr(order.totalInr) },
          ],
        },
      ],
    },
  });
}

export function extractWhatsAppWebhookActions(payload: unknown): WhatsAppWebhookAction[] {
  const actions: WhatsAppWebhookAction[] = [];
  if (!payload || typeof payload !== 'object') return actions;

  const entries = (payload as { entry?: unknown[] }).entry;
  if (!Array.isArray(entries)) return actions;

  for (const entry of entries) {
    const changes = (entry as { changes?: unknown[] }).changes;
    if (!Array.isArray(changes)) continue;

    for (const change of changes) {
      const messages = (change as { value?: { messages?: unknown[] } }).value?.messages;
      if (!Array.isArray(messages)) continue;

      for (const msg of messages) {
        if (!msg || typeof msg !== 'object') continue;
        const m = msg as {
          from?: string;
          type?: string;
          interactive?: { button_reply?: { id?: string; title?: string } };
          button?: { payload?: string; text?: string };
          text?: { body?: string };
        };

        const senderPhone = normalizeWhatsAppNumber(String(m.from || '')) || '';
        if (!senderPhone) continue;

        const buttonId =
          m.interactive?.button_reply?.id ||
          m.button?.payload ||
          '';

        if (buttonId.startsWith('ACCEPT_ORDER:')) {
          const orderIdentifier = buttonId.slice('ACCEPT_ORDER:'.length).trim();
          if (orderIdentifier) {
            actions.push({ senderPhone, action: 'accept', orderIdentifier });
          }
          continue;
        }
        if (buttonId.startsWith('CANCEL_ORDER:')) {
          const orderIdentifier = buttonId.slice('CANCEL_ORDER:'.length).trim();
          if (orderIdentifier) {
            actions.push({ senderPhone, action: 'cancel', orderIdentifier });
          }
          continue;
        }

        const textBody = String(m.text?.body || '').trim();
        const acceptMatch = /^accept\s+(P3D-\d+|ord-[a-z0-9-]+)$/i.exec(textBody);
        if (acceptMatch?.[1]) {
          actions.push({ senderPhone, action: 'accept', orderIdentifier: acceptMatch[1].trim() });
          continue;
        }
        const cancelMatch = /^(?:cancel|decline)\s+(P3D-\d+|ord-[a-z0-9-]+)$/i.exec(textBody);
        if (cancelMatch?.[1]) {
          actions.push({ senderPhone, action: 'cancel', orderIdentifier: cancelMatch[1].trim() });
        }
      }
    }
  }

  return actions;
}
