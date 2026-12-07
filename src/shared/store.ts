import type { CartItem, Order, OrderStatus, Product, ShippingAddress } from './types';

export function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function isValidHexColor(hex: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(hex.trim());
}

/**
 * Normalizes a business WhatsApp number to digits only with country code.
 * - Removes +, spaces, hyphens, and non-digit characters.
 * - If 10 digits (Indian mobile), prepends 91 -> 91XXXXXXXXXX.
 * - Returns null if invalid (<10 or >15 digits).
 */
export function normalizeWhatsAppNumber(raw: string): string | null {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

export function sanitizeWhatsAppNumber(raw: string): string {
  return normalizeWhatsAppNumber(raw) || '919025394907';
}

export interface CartTotals {
  itemCount: number;
  subtotalInr: number;
  mrpTotalInr: number;
  savingsInr: number;
  shippingFeeInr: number;
  totalInr: number;
  freeShippingRemainingInr: number;
}

export function calculateCartTotals(
  cartItems: CartItem[],
  products: Product[],
  freeShippingThresholdInr = 999,
  standardShippingFeeInr = 79
): CartTotals {
  const productMap = new Map(products.map((p) => [p.id, p]));
  let itemCount = 0;
  let subtotalInr = 0;
  let mrpTotalInr = 0;

  for (const item of cartItems) {
    const product = productMap.get(item.productId);
    if (!product || !product.active) continue;
    const qty = Math.max(1, Math.min(99, Math.floor(item.quantity)));
    itemCount += qty;
    subtotalInr += product.priceInr * qty;
    mrpTotalInr += Math.max(product.mrpInr, product.priceInr) * qty;
  }

  const shippingFeeInr =
    itemCount === 0
      ? 0
      : subtotalInr >= freeShippingThresholdInr
      ? 0
      : Math.max(0, standardShippingFeeInr);
  const totalInr = subtotalInr + shippingFeeInr;
  const savingsInr = Math.max(0, mrpTotalInr - subtotalInr);
  const freeShippingRemainingInr =
    itemCount === 0
      ? freeShippingThresholdInr
      : Math.max(0, freeShippingThresholdInr - subtotalInr);

  return {
    itemCount,
    subtotalInr,
    mrpTotalInr,
    savingsInr,
    shippingFeeInr,
    totalInr,
    freeShippingRemainingInr,
  };
}

export function canCancelOrder(status: OrderStatus): boolean {
  return (
    status === 'Order Placed' ||
    status === 'Awaiting WhatsApp Confirmation' ||
    status === 'Confirmed' ||
    status === 'Packed'
  );
}

export function validateShippingAddress(addr: Partial<ShippingAddress>): string | null {
  if (!addr.fullName || addr.fullName.trim().length < 2) {
    return 'Please enter your full name.';
  }
  const phoneDigits = (addr.phone || '').replace(/\D/g, '');
  if (phoneDigits.length < 10 || phoneDigits.length > 15) {
    return 'Please enter a valid 10-digit WhatsApp / phone number.';
  }
  if (!addr.street || addr.street.trim().length < 5) {
    return 'Please enter your complete street / house address.';
  }
  if (!addr.city || addr.city.trim().length < 2) {
    return 'Please enter your city.';
  }
  if (!addr.state || addr.state.trim().length < 2) {
    return 'Please enter your state.';
  }
  const pincode = (addr.pincode || '').trim();
  if (!/^\d{6}$/.test(pincode)) {
    return 'Please enter a valid 6-digit PIN code.';
  }
  if (addr.email && addr.email.trim().length > 0 && !isValidEmail(addr.email)) {
    return 'Please enter a valid email address.';
  }
  return null;
}

export function resolveWhatsAppImageUrl(
  imagePath: string | undefined,
  publicOrigin?: string
): string | null {
  const raw = (imagePath || '').trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('/') && publicOrigin && /^https?:\/\//i.test(publicOrigin)) {
    return `${publicOrigin.replace(/\/+$/, '')}${raw}`;
  }
  return null;
}

export function buildWhatsAppOrderMessage(
  order: Pick<
    Order,
    | 'orderNumber'
    | 'customerName'
    | 'customerPhone'
    | 'shippingAddress'
    | 'items'
    | 'subtotalInr'
    | 'shippingFeeInr'
    | 'totalInr'
    | 'orderNote'
  >,
  storeName: string,
  options?: { ownerAcceptUrl?: string }
): string {
  const itemLines = order.items.map((item) => {
    const variantSuffix = item.selectedVariant ? ` (${item.selectedVariant})` : '';
    return `${item.title}${variantSuffix} × ${item.quantity} — ${formatInr(item.priceInr * item.quantity)}`;
  });

  const addr = order.shippingAddress;
  const addressParts = [
    addr.street,
    addr.landmark ? `Near ${addr.landmark}` : '',
    `${addr.city}, ${addr.state} - ${addr.pincode}`,
  ].filter(Boolean);

  const lines = [
    `Hello *${storeName}*! I just placed an order on your website.`,
    '',
    `*Order ID:* ${order.orderNumber}`,
    '',
    `*Customer:* ${order.customerName}`,
    '',
    `*Phone:* ${order.customerPhone}`,
    '',
    '*Ordered Items:*',
    ...itemLines,
    '',
    `*Subtotal:* ${formatInr(order.subtotalInr)}`,
    '',
    `*Delivery:* ${order.shippingFeeInr === 0 ? 'FREE' : formatInr(order.shippingFeeInr)}`,
    '',
    `*Total Payable:* ${formatInr(order.totalInr)}`,
    '',
    `*Delivery Address:* ${addressParts.join(', ')}`,
  ];

  if (order.orderNote && order.orderNote.trim()) {
    lines.push('', `*Order Note:* ${order.orderNote.trim()}`);
  }

  lines.push('', 'Please confirm my order.');

  if (options?.ownerAcceptUrl) {
    lines.push('', `*Accept Order (Owner):* ${options.ownerAcceptUrl}`);
  }

  return lines.join('\n');
}

export function buildWhatsAppOrderUrl(
  ownerWhatsappNumber: string,
  order: Pick<
    Order,
    | 'orderNumber'
    | 'customerName'
    | 'customerPhone'
    | 'shippingAddress'
    | 'items'
    | 'subtotalInr'
    | 'shippingFeeInr'
    | 'totalInr'
    | 'orderNote'
  >,
  storeName: string,
  options?: { ownerAcceptUrl?: string }
): { url: string; message: string; recipientNumber: string } {
  const recipientNumber = sanitizeWhatsAppNumber(ownerWhatsappNumber);
  const message = buildWhatsAppOrderMessage(order, storeName, options);
  return {
    url: `https://wa.me/${recipientNumber}?text=${encodeURIComponent(message)}`,
    message,
    recipientNumber,
  };
}

export function buildBuyerThankYouWhatsAppMessage(
  order: Pick<
    Order,
    'orderNumber' | 'customerName' | 'shippingAddress' | 'items' | 'totalInr'
  >,
  storeName: string
): string {
  const itemLines = order.items.map((item) => {
    const variantSuffix = item.selectedVariant ? ` (${item.selectedVariant})` : '';
    return `${item.title}${variantSuffix} × ${item.quantity} — ${formatInr(item.priceInr * item.quantity)}`;
  });

  const addr = order.shippingAddress;
  const addressParts = [
    addr.street,
    addr.landmark ? `Near ${addr.landmark}` : '',
    `${addr.city}, ${addr.state} - ${addr.pincode}`,
  ].filter(Boolean);

  return [
    `Hello *${order.customerName}*!`,
    '',
    `Thank you for ordering from *${storeName}*! Your order has been *Confirmed*.`,
    '',
    `*Order ID:* ${order.orderNumber}`,
    '*Items:*',
    ...itemLines,
    '',
    `*Total Payable:* ${formatInr(order.totalInr)}`,
    `*Delivery To:* ${addressParts.join(', ')}`,
    '',
    'We will notify you once your order is packed and shipped!',
  ].join('\n');
}

export function buildBuyerThankYouWhatsAppUrl(
  order: Pick<
    Order,
    'orderNumber' | 'customerName' | 'customerPhone' | 'shippingAddress' | 'items' | 'totalInr'
  >,
  storeName: string
): { url: string | null; message: string; recipientNumber: string | null } {
  const recipientNumber = normalizeWhatsAppNumber(order.customerPhone);
  const message = buildBuyerThankYouWhatsAppMessage(order, storeName);
  return {
    url: recipientNumber
      ? `https://wa.me/${recipientNumber}?text=${encodeURIComponent(message)}`
      : null,
    message,
    recipientNumber,
  };
}

export interface ProductQuery {
  search?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  inStockOnly?: boolean;
  sort?: 'featured' | 'price-asc' | 'price-desc' | 'rating' | 'newest';
  page?: number;
  pageSize?: number;
}

export function filterAndSortProducts(products: Product[], query: ProductQuery): {
  items: Product[];
  total: number;
  page: number;
  totalPages: number;
} {
  let list = products.filter((p) => p.active);

  if (query.category && query.category !== 'all') {
    const target = query.category.toLowerCase();
    list = list.filter(
      (p) => p.categoryId.toLowerCase() === target || slugify(p.categoryName) === target
    );
  }

  if (query.search && query.search.trim()) {
    const q = query.search.trim().toLowerCase();
    list = list.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
    );
  }

  if (typeof query.minPrice === 'number' && Number.isFinite(query.minPrice)) {
    list = list.filter((p) => p.priceInr >= query.minPrice!);
  }
  if (typeof query.maxPrice === 'number' && Number.isFinite(query.maxPrice)) {
    list = list.filter((p) => p.priceInr <= query.maxPrice!);
  }
  if (typeof query.minRating === 'number' && Number.isFinite(query.minRating)) {
    list = list.filter((p) => p.rating >= query.minRating!);
  }
  if (query.inStockOnly) {
    list = list.filter((p) => p.stock > 0);
  }

  const sort = query.sort || 'featured';
  list = [...list].sort((a, b) => {
    if (sort === 'price-asc') return a.priceInr - b.priceInr;
    if (sort === 'price-desc') return b.priceInr - a.priceInr;
    if (sort === 'rating') return b.rating - a.rating || b.reviewCount - a.reviewCount;
    if (sort === 'newest') return b.createdAt.localeCompare(a.createdAt);
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    return b.reviewCount - a.reviewCount;
  });

  const pageSize = Math.max(1, Math.min(48, query.pageSize || 12));
  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(totalPages, query.page || 1));
  const start = (page - 1) * pageSize;

  return {
    items: list.slice(start, start + pageSize),
    total,
    page,
    totalPages,
  };
}
