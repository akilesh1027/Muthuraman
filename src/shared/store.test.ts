import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBuyerThankYouWhatsAppUrl,
  buildWhatsAppOrderMessage,
  buildWhatsAppOrderUrl,
  calculateCartTotals,
  canCancelOrder,
  normalizeWhatsAppNumber,
  validateShippingAddress,
} from './store.js';
import type { Product } from './types.js';

test('normalizeWhatsAppNumber formats Indian and international numbers without +, spaces, or hyphens', () => {
  assert.equal(normalizeWhatsAppNumber('9876543210'), '919876543210');
  assert.equal(normalizeWhatsAppNumber('+91 98765-43210'), '919876543210');
  assert.equal(normalizeWhatsAppNumber('919025394907'), '919025394907');
  assert.equal(normalizeWhatsAppNumber('12345'), null);
});

test('buildWhatsAppOrderUrl encodes complete order summary addressed to owner number', () => {
  const result = buildWhatsAppOrderUrl(
    '+91 90253-94907',
    {
      orderNumber: 'P3D-123456',
      customerName: 'Aarav Sharma',
      customerPhone: '9988776655',
      shippingAddress: {
        fullName: 'Aarav Sharma',
        phone: '9988776655',
        street: '42 Maker Street',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560038',
      },
      items: [
        {
          productId: 'prod-1',
          sku: 'SKU-1',
          title: 'HexaGrid Desk Organizer',
          priceInr: 799,
          mrpInr: 1199,
          quantity: 2,
          image: '',
        },
      ],
      subtotalInr: 1598,
      shippingFeeInr: 0,
      totalInr: 1598,
    },
    'Printoo.3D_27'
  );

  assert.equal(result.recipientNumber, '919025394907');
  assert.ok(result.url.startsWith('https://wa.me/919025394907?text='));

  const msg = buildWhatsAppOrderMessage(
    {
      orderNumber: 'P3D-123456',
      customerName: 'Aarav Sharma',
      customerPhone: '9988776655',
      shippingAddress: {
        fullName: 'Aarav Sharma',
        phone: '9988776655',
        street: '42 Maker Street',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560038',
      },
      items: [
        {
          productId: 'prod-1',
          sku: 'SKU-1',
          title: 'HexaGrid Desk Organizer',
          priceInr: 799,
          mrpInr: 1199,
          quantity: 2,
          image: '',
        },
      ],
      subtotalInr: 1598,
      shippingFeeInr: 0,
      totalInr: 1598,
    },
    'Printoo.3D_27'
  );

  assert.match(msg, /Hello \*Printoo\.3D_27\*!/);
  assert.match(msg, /\*Order ID:\* P3D-123456/);
  assert.match(msg, /HexaGrid Desk Organizer × 2 — ₹1,598/);
  assert.match(msg, /\*Delivery:\* FREE/);
  assert.match(msg, /\*Total Payable:\* ₹1,598/);
  assert.match(msg, /Please confirm my order\./);
});

test('calculateCartTotals computes subtotal, free shipping threshold, and total accurately', () => {
  const products: Product[] = [
    {
      id: 'p1',
      sku: 'S1',
      title: 'Organizer',
      slug: 'organizer',
      brand: 'Printoo',
      categoryId: 'c1',
      categoryName: 'Desk',
      description: 'desc',
      priceInr: 799,
      mrpInr: 1199,
      stock: 10,
      rating: 4.8,
      reviewCount: 10,
      images: [],
      variants: ['Black'],
      highlights: [],
      specifications: [],
      deliveryEstimate: '2 days',
      featured: true,
      active: true,
      createdAt: '',
      updatedAt: '',
    },
  ];

  const single = calculateCartTotals([{ productId: 'p1', quantity: 1 }], products, 999, 79);
  assert.equal(single.subtotalInr, 799);
  assert.equal(single.shippingFeeInr, 79);
  assert.equal(single.totalInr, 878);

  const double = calculateCartTotals([{ productId: 'p1', quantity: 2 }], products, 999, 79);
  assert.equal(double.subtotalInr, 1598);
  assert.equal(double.shippingFeeInr, 0);
  assert.equal(double.totalInr, 1598);
});

test('canCancelOrder and validateShippingAddress enforce business rules', () => {
  assert.equal(canCancelOrder('Order Placed'), true);
  assert.equal(canCancelOrder('Awaiting WhatsApp Confirmation'), true);
  assert.equal(canCancelOrder('Confirmed'), true);
  assert.equal(canCancelOrder('Packed'), true);
  assert.equal(canCancelOrder('Shipped'), false);
  assert.equal(canCancelOrder('Delivered'), false);

  assert.equal(
    validateShippingAddress({
      fullName: 'Aarav',
      phone: '9876543210',
      street: '42 Maker Street',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560038',
    }),
    null
  );
  assert.ok(
    validateShippingAddress({
      fullName: 'Aarav',
      phone: '123',
      street: '42 Maker Street',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560038',
    })
  );
});

test('buildBuyerThankYouWhatsAppUrl addresses buyer phone and formats confirmation message', () => {
  const result = buildBuyerThankYouWhatsAppUrl(
    {
      orderNumber: 'P3D-123456',
      customerName: 'Akilesh',
      customerPhone: '9025394907',
      shippingAddress: {
        fullName: 'Akilesh',
        phone: '9025394907',
        street: "Rolex Men's Hostel",
        city: 'Chennai',
        state: 'Tamilnadu',
        pincode: '600047',
      },
      items: [
        {
          productId: 'prod-1',
          sku: 'SKU-1',
          title: 'HexaGrid Modular Phone Dock',
          priceInr: 799,
          mrpInr: 1199,
          quantity: 1,
          image: '',
        },
      ],
      totalInr: 878,
    },
    'Printoo.3D_27'
  );

  assert.equal(result.recipientNumber, '919025394907');
  assert.ok(result.url && result.url.startsWith('https://wa.me/919025394907?text='));
  assert.match(result.message, /Thank you for ordering from \*Printoo\.3D_27\*! Your order has been \*Confirmed\*\./);
  assert.match(result.message, /\*Order ID:\* P3D-123456/);

  const withAccept = buildWhatsAppOrderMessage(
    {
      orderNumber: 'P3D-123456',
      customerName: 'Akilesh',
      customerPhone: '9025394907',
      shippingAddress: {
        fullName: 'Akilesh',
        phone: '9025394907',
        street: "Rolex Men's Hostel",
        city: 'Chennai',
        state: 'Tamilnadu',
        pincode: '600047',
      },
      items: [
        {
          productId: 'prod-1',
          sku: 'SKU-1',
          title: 'HexaGrid Modular Phone Dock',
          priceInr: 799,
          mrpInr: 1199,
          quantity: 1,
          image: '/src/assets/images/product_desk_organizer_1796298114996.jpg',
        },
      ],
      subtotalInr: 799,
      shippingFeeInr: 79,
      totalInr: 878,
    },
    'Printoo.3D_27',
    {
      ownerAcceptUrl: 'https://example.com/owner-accept?order=P3D-123456',
    }
  );
  assert.match(withAccept, /\*Accept Order \(Owner\):\* https:\/\/example\.com\/owner-accept\?order=P3D-123456/);
  assert.doesNotMatch(withAccept, /Image:/);
});

