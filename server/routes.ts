import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import {
  ALL_ORDER_STATUSES,
  ALL_PROJECT_STATUSES,
  type CustomProject,
  type CustomProjectStatus,
  type Order,
  type OrderItem,
  type OrderStatus,
  type PrivateFileRecord,
  type Product,
  type ShippingAddress,
} from '../src/shared/types.js';
import {
  buildWhatsAppOrderUrl,
  calculateCartTotals,
  canCancelOrder,
  isValidEmail,
  isValidHexColor,
  normalizeWhatsAppNumber,
  slugify,
  validateShippingAddress,
} from '../src/shared/store.js';
import {
  type AuthenticatedBuyerRequest,
  type AuthenticatedOwnerRequest,
  clearAuthCookie,
  hashPassword,
  hashRecoveryCode,
  requireBuyerAuth,
  requireOwnerAuth,
  requireSameOriginOrCustomHeader,
  resolveBuyerFromRequest,
  resolveOwnerFromRequest,
  setAuthCookie,
  signPrivateFileToken,
  signSessionToken,
  timingSafeStringEqual,
  verifyFirebaseToken,
  verifyPassword,
  verifyPrivateFileToken,
} from './auth.js';
import {
  appendAdminLog,
  getDb,
  PRIVATE_DELIVERABLES_DIR,
  PRIVATE_REFERENCES_DIR,
  PRIVATE_STORAGE_DIR,
  PUBLIC_PRODUCT_DIR,
  saveDb,
} from './storage.js';
import { buildOtpAuthUri, generateBase32Secret, verifyTotpCode } from './totp.js';
import {
  extractWhatsAppWebhookActions,
  getWebhookVerifyToken,
  getWhatsAppCloudStatus,
  sendBuyerThankYouCloudMessage,
  sendOwnerOrderInteractiveAlert,
  verifyMetaWebhookSignature,
} from './whatsappCloud.js';

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const REFERENCE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.stl', '.obj', '.3mf']);
const DELIVERABLE_EXTENSIONS = new Set(['.stl', '.obj', '.3mf', '.glb', '.gltf', '.zip', '.pdf', '.png', '.jpg', '.jpeg', '.webp']);

const productImageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, PUBLIC_PRODUCT_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `product-${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: 6 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!IMAGE_EXTENSIONS.has(ext)) {
      return cb(new Error('Only JPG, PNG, and WEBP product images are allowed.'));
    }
    cb(null, true);
  },
});

const referenceFileUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, PRIVATE_REFERENCES_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `ref-${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 15 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!REFERENCE_EXTENSIONS.has(ext)) {
      return cb(new Error('Unsupported reference file type. Upload JPG, PNG, WEBP, PDF, STL, OBJ, or 3MF.'));
    }
    cb(null, true);
  },
});

const deliverableFileUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, PRIVATE_DELIVERABLES_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `deliv-${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!DELIVERABLE_EXTENSIONS.has(ext)) {
      return cb(new Error('Unsupported deliverable file type.'));
    }
    cb(null, true);
  },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again shortly.' },
});

function sanitizeImagePath(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('/src/assets/images/') ||
    trimmed.startsWith('/uploads/products/') ||
    trimmed.startsWith('https://')
  ) {
    return trimmed;
  }
  return null;
}

function generateRecoveryCodes(count = 6): { plain: string[]; hashes: string[] } {
  const plain: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < count; i++) {
    const code = `${crypto.randomBytes(2).toString('hex').toUpperCase()}-${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;
    plain.push(code);
    hashes.push(hashRecoveryCode(code));
  }
  return { plain, hashes };
}

function findPrivateFile(fileId: string): PrivateFileRecord | null {
  const db = getDb();
  for (const proj of db.customProjects) {
    const ref = proj.referenceFiles.find((f) => f.id === fileId);
    if (ref) return ref;
    const deliv = proj.deliverableFiles.find((f) => f.id === fileId);
    if (deliv) return deliv;
  }
  return null;
}

function resolvePublicAppOrigin(req: Request, domainFallback: string): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  const forwardedProto = (req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .toString()
    .split(',')[0]
    .trim();
  const forwardedHost = (req.headers['x-forwarded-host'] || req.headers.host || '')
    .toString()
    .split(',')[0]
    .trim();
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  if (/^https?:\/\//i.test(domainFallback)) {
    return domainFallback.replace(/\/+$/, '');
  }
  return `https://${domainFallback.replace(/\/+$/, '')}`;
}

function isGatedPreviewOrigin(origin: string): boolean {
  return /(?:^https?:\/\/(?:localhost|127\.0\.0\.1)(?::|\/|$))|(?:ais-(?:dev|pre)-[^/]+\.run\.app)/i.test(
    origin
  );
}

function withRefreshedWhatsAppLinks(
  order: Order,
  req: Request
): Omit<Order, 'receiptToken'> {
  const db = getDb();
  const publicOrigin = resolvePublicAppOrigin(req, db.storeSettings.domain);
  const ownerAcceptUrl = isGatedPreviewOrigin(publicOrigin)
    ? undefined
    : `${publicOrigin}/owner-accept?order=${encodeURIComponent(order.orderNumber)}`;
  const { url, message } = buildWhatsAppOrderUrl(
    db.storeSettings.whatsappNumber,
    order,
    db.storeSettings.storeName,
    ownerAcceptUrl ? { ownerAcceptUrl } : undefined
  );
  const { receiptToken: _rt, ...safeOrder } = order;
  return {
    ...safeOrder,
    whatsappUrl: url,
    whatsappMessage: message,
  };
}

export function registerApiRoutes(app: Express): void {
  // Meta WhatsApp Business Cloud API Webhooks (verified via token / X-Hub-Signature-256)
  app.get('/api/webhooks/whatsapp', (req, res) => {
    const mode = typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : '';
    const token =
      typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'] : '';
    const challenge =
      typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : '';

    const expected = getWebhookVerifyToken();
    if (mode === 'subscribe' && expected && timingSafeStringEqual(token, expected)) {
      return res.status(200).send(challenge);
    }
    return res.status(403).json({ error: 'Webhook verification failed.' });
  });

  app.post('/api/webhooks/whatsapp', async (req, res) => {
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    const sig = req.header('x-hub-signature-256');
    if (!verifyMetaWebhookSignature(rawBody, sig)) {
      return res.status(403).json({ error: 'Invalid webhook signature.' });
    }

    const db = getDb();
    const configuredOwnerWa = normalizeWhatsAppNumber(db.storeSettings.whatsappNumber);
    const actions = extractWhatsAppWebhookActions(req.body);

    for (const act of actions) {
      if (!configuredOwnerWa || act.senderPhone !== configuredOwnerWa) {
        continue;
      }
      const order = db.orders.find(
        (o) => o.id === act.orderIdentifier || o.orderNumber === act.orderIdentifier
      );
      if (!order) continue;

      const now = new Date().toISOString();
      if (act.action === 'accept' && order.status !== 'Cancelled') {
        const prevStatus = order.status;
        order.status = 'Confirmed';
        order.whatsappConfirmed = true;
        order.updatedAt = now;
        appendAdminLog(db, {
          actorId: db.ownerAccount?.id || 'whatsapp-webhook',
          actorEmail: db.ownerAccount?.email || 'whatsapp@owner',
          action: 'WHATSAPP_BUTTON_ACCEPTED',
          targetType: 'order',
          targetId: order.id,
          summary: `Owner accepted ${order.orderNumber} via WhatsApp button (${prevStatus} → Confirmed).`,
        });
        saveDb(db);

        const thankYouRes = await sendBuyerThankYouCloudMessage(order, db.storeSettings.storeName);
        if (thankYouRes.sent) {
          appendAdminLog(db, {
            actorId: 'system',
            actorEmail: 'whatsapp-cloud@printoo3d.local',
            action: 'BUYER_WHATSAPP_THANKYOU_SENT',
            targetType: 'order',
            targetId: order.id,
            summary: `Automatically sent WhatsApp Thank-You confirmation to ${order.customerName} (${order.customerPhone}).`,
          });
          saveDb(db);
        }
      } else if (act.action === 'cancel' && order.status !== 'Cancelled') {
        for (const item of order.items) {
          const product = db.products.find((p) => p.id === item.productId);
          if (product) {
            product.stock += item.quantity;
            product.updatedAt = now;
          }
        }
        order.status = 'Cancelled';
        order.cancelledBy = 'owner';
        order.cancelledAt = now;
        order.cancellationReason = 'Declined by owner via WhatsApp button';
        order.updatedAt = now;
        appendAdminLog(db, {
          actorId: db.ownerAccount?.id || 'whatsapp-webhook',
          actorEmail: db.ownerAccount?.email || 'whatsapp@owner',
          action: 'WHATSAPP_BUTTON_CANCELLED',
          targetType: 'order',
          targetId: order.id,
          summary: `Owner declined ${order.orderNumber} via WhatsApp button.`,
        });
        saveDb(db);
      }
    }

    return res.status(200).json({ received: true });
  });

  // Legacy /api/admin/* alias for owner endpoints (strictly still requires requireOwnerAuth)
  app.use((req, _res, next) => {
    if (
      req.url === '/api/admin' ||
      req.url.startsWith('/api/admin/') ||
      req.url.startsWith('/api/admin?')
    ) {
      req.url = `/api/owner${req.url.slice('/api/admin'.length)}`;
    }
    next();
  });

  app.use('/api', requireSameOriginOrCustomHeader);

  // ==================== PUBLIC STORE & CATALOG ====================
  app.get('/api/store/public', (_req, res) => {
    const db = getDb();
    const activeCategories = [...db.categories]
      .filter((c) => c.active)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((cat) => ({
        ...cat,
        productCount: db.products.filter((p) => p.active && p.categoryId === cat.id).length,
      }));
    res.json({
      settings: db.storeSettings,
      categories: activeCategories,
    });
  });

  app.get('/api/products', (req, res) => {
    const db = getDb();
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const minPrice = req.query.minPrice ? Number(req.query.minPrice) : undefined;
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;
    const minRating = req.query.minRating ? Number(req.query.minRating) : undefined;
    const inStockOnly = req.query.inStockOnly === 'true';
    const featuredOnly = req.query.featured === 'true';
    const sort =
      typeof req.query.sort === 'string'
        ? (req.query.sort as 'featured' | 'price-asc' | 'price-desc' | 'rating' | 'newest')
        : 'featured';
    const page = req.query.page ? Number(req.query.page) : 1;
    const pageSize = req.query.pageSize ? Number(req.query.pageSize) : 12;

    const pool = featuredOnly ? db.products.filter((p) => p.featured) : db.products;
    let list = pool.filter((p) => p.active);

    if (category && category !== 'all') {
      const target = category.toLowerCase();
      list = list.filter(
        (p) => p.categoryId.toLowerCase() === target || slugify(p.categoryName) === target
      );
    }
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
      );
    }
    if (typeof minPrice === 'number' && Number.isFinite(minPrice)) {
      list = list.filter((p) => p.priceInr >= minPrice);
    }
    if (typeof maxPrice === 'number' && Number.isFinite(maxPrice)) {
      list = list.filter((p) => p.priceInr <= maxPrice);
    }
    if (typeof minRating === 'number' && Number.isFinite(minRating)) {
      list = list.filter((p) => p.rating >= minRating);
    }
    if (inStockOnly) {
      list = list.filter((p) => p.stock > 0);
    }

    list = [...list].sort((a, b) => {
      if (sort === 'price-asc') return a.priceInr - b.priceInr;
      if (sort === 'price-desc') return b.priceInr - a.priceInr;
      if (sort === 'rating') return b.rating - a.rating || b.reviewCount - a.reviewCount;
      if (sort === 'newest') return b.createdAt.localeCompare(a.createdAt);
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return b.reviewCount - a.reviewCount;
    });

    const safePageSize = Math.max(1, Math.min(48, pageSize || 12));
    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / safePageSize));
    const safePage = Math.max(1, Math.min(totalPages, page || 1));
    const start = (safePage - 1) * safePageSize;

    res.json({
      items: list.slice(start, start + safePageSize),
      total,
      page: safePage,
      totalPages,
    });
  });

  app.get('/api/products/:slugOrId', (req, res) => {
    const db = getDb();
    const target = req.params.slugOrId;
    const product = db.products.find(
      (p) => p.active && (p.id === target || p.slug === target)
    );
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    const reviews = db.reviews
      .filter((r) => r.productId === product.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const related = db.products
      .filter((p) => p.active && p.id !== product.id && p.categoryId === product.categoryId)
      .slice(0, 4);
    res.json({ product, reviews, related });
  });

  app.post('/api/products/:id/reviews', requireBuyerAuth, (req, res) => {
    const buyer = (req as AuthenticatedBuyerRequest).buyer;
    const db = getDb();
    const product = db.products.find((p) => p.id === req.params.id && p.active);
    if (!product) return res.status(404).json({ error: 'Product not found.' });

    const rating = Number(req.body?.rating);
    const title = String(req.body?.title || '').trim().slice(0, 120);
    const comment = String(req.body?.comment || '').trim().slice(0, 1000);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Please select a star rating from 1 to 5.' });
    }
    if (title.length < 2 || comment.length < 5) {
      return res.status(400).json({ error: 'Please write a short review title and comment.' });
    }

    const verifiedPurchase = db.orders.some(
      (o) =>
        o.buyerId === buyer.id &&
        o.status !== 'Cancelled' &&
        o.items.some((item) => item.productId === product.id)
    );

    const review = {
      id: `rev-${crypto.randomUUID().slice(0, 10)}`,
      productId: product.id,
      userId: buyer.id,
      authorName: buyer.displayName,
      rating: Math.round(rating),
      title,
      comment,
      verifiedPurchase,
      createdAt: new Date().toISOString(),
    };
    db.reviews.unshift(review);

    const productReviews = db.reviews.filter((r) => r.productId === product.id);
    const avgRating =
      productReviews.reduce((acc, r) => acc + r.rating, 0) / Math.max(1, productReviews.length);
    product.rating = Number(avgRating.toFixed(1));
    product.reviewCount = Math.max(product.reviewCount, productReviews.length);
    product.updatedAt = new Date().toISOString();
    saveDb(db);

    res.status(201).json({ review, product });
  });

  app.post('/api/contact', (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 120);
    const email = String(req.body?.email || '').trim().slice(0, 200);
    const phone = String(req.body?.phone || '').trim().slice(0, 32);
    const subject = String(req.body?.subject || '').trim().slice(0, 160);
    const message = String(req.body?.message || '').trim().slice(0, 3000);
    if (name.length < 2 || !isValidEmail(email) || subject.length < 2 || message.length < 10) {
      return res.status(400).json({ error: 'Please complete all required contact fields.' });
    }
    const db = getDb();
    db.contactMessages.unshift({
      id: `msg-${crypto.randomUUID().slice(0, 10)}`,
      name,
      email,
      phone: phone || undefined,
      subject,
      message,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.status(201).json({ message: 'Thank you! Your message has been sent to our team.' });
  });

  app.post('/api/newsletter', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 200);
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    const db = getDb();
    if (!db.subscribers.some((s) => s.email === email)) {
      db.subscribers.unshift({
        id: `sub-${crypto.randomUUID().slice(0, 10)}`,
        email,
        subscribedAt: new Date().toISOString(),
      });
      saveDb(db);
    }
    res.json({ message: 'Subscribed for Printoo.3D_27 product drops and deals.' });
  });

  // ==================== BUYER AUTH (PUBLIC REGISTRATION = BUYER ONLY) ====================
  app.get('/api/auth/me', async (req, res) => {
    const buyer = await resolveBuyerFromRequest(req);
    res.json({ user: buyer });
  });

  app.post('/api/auth/register', authLimiter, (req, res) => {
    const displayName = String(req.body?.displayName || '').trim().slice(0, 120);
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 200);
    const password = String(req.body?.password || '');
    const phone = String(req.body?.phone || '').trim().slice(0, 32);

    if (displayName.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const db = getDb();
    if (db.buyers.some((b) => b.email === email)) {
      return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    }
    if (db.ownerAccount && db.ownerAccount.email === email) {
      return res.status(409).json({ error: 'This email is reserved. Please use another email address.' });
    }

    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    const id = `buyer-${crypto.randomUUID().slice(0, 12)}`;
    // Role is ALWAYS enforced on the server as 'buyer'; any client-supplied role is ignored.
    const record = {
      id,
      email,
      displayName,
      phone: phone || undefined,
      wishlistIds: [],
      authProvider: 'password' as const,
      role: 'buyer' as const,
      sessionVersion: 1,
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: now,
      updatedAt: now,
    };
    db.buyers.push(record);
    saveDb(db);

    const token = signSessionToken({
      sub: id,
      email,
      name: displayName,
      scope: 'buyer',
      ver: record.sessionVersion,
      authMethod: 'password',
    });
    setAuthCookie(res, 'printoo_buyer_session', token, 60 * 60 * 24 * 7);

    const { passwordHash: _h, passwordSalt: _s, ...safeBuyer } = record;
    res.status(201).json({ token, user: safeBuyer });
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const db = getDb();
    const buyer = db.buyers.find((b) => b.email === email);
    if (!buyer || !buyer.passwordHash || !buyer.passwordSalt) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (!verifyPassword(password, buyer.passwordHash, buyer.passwordSalt)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signSessionToken({
      sub: buyer.id,
      email: buyer.email,
      name: buyer.displayName,
      scope: 'buyer',
      ver: buyer.sessionVersion || 1,
      authMethod: 'password',
    });
    setAuthCookie(res, 'printoo_buyer_session', token, 60 * 60 * 24 * 7);

    const { passwordHash: _h, passwordSalt: _s, ...safeBuyer } = buyer;
    res.json({ token, user: safeBuyer });
  });

  app.post('/api/auth/google-sync', async (req, res) => {
    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearer) {
      return res.status(401).json({ error: 'Firebase ID token is required.' });
    }
    const decoded = await verifyFirebaseToken(bearer);
    if (!decoded || !decoded.email) {
      return res.status(401).json({ error: 'Invalid Google authentication token.' });
    }

    const db = getDb();
    const emailLower = decoded.email.toLowerCase();
    const now = new Date().toISOString();
    let buyer = db.buyers.find((b) => b.id === decoded.uid || b.email === emailLower);
    if (!buyer) {
      buyer = {
        id: decoded.uid,
        email: emailLower,
        displayName: (decoded.name || emailLower.split('@')[0]).slice(0, 120),
        wishlistIds: [],
        authProvider: 'google',
        role: 'buyer',
        sessionVersion: 1,
        createdAt: now,
        updatedAt: now,
      };
      db.buyers.push(buyer);
    } else {
      buyer.displayName = (decoded.name || buyer.displayName).slice(0, 120);
      buyer.updatedAt = now;
    }
    saveDb(db);

    const token = signSessionToken({
      sub: buyer.id,
      email: buyer.email,
      name: buyer.displayName,
      scope: 'buyer',
      ver: buyer.sessionVersion || 1,
      authMethod: 'google',
    });
    setAuthCookie(res, 'printoo_buyer_session', token, 60 * 60 * 24 * 7);

    const { passwordHash: _h, passwordSalt: _s, ...safeBuyer } = buyer;
    res.json({ token, user: safeBuyer });
  });

  app.post('/api/auth/logout', async (req, res) => {
    const buyer = await resolveBuyerFromRequest(req);
    if (buyer) {
      const db = getDb();
      const stored = db.buyers.find((b) => b.id === buyer.id);
      if (stored) {
        stored.sessionVersion = (stored.sessionVersion || 1) + 1;
        stored.updatedAt = new Date().toISOString();
        saveDb(db);
      }
    }
    clearAuthCookie(res, 'printoo_buyer_session');
    res.json({ ok: true });
  });

  // ==================== BUYER DASHBOARD ROUTES ====================
  app.patch('/api/buyer/profile', requireBuyerAuth, (req, res) => {
    const authBuyer = (req as AuthenticatedBuyerRequest).buyer;
    if (req.body && ('role' in req.body || 'isAdmin' in req.body || 'accountType' in req.body)) {
      return res.status(403).json({ error: 'Account role cannot be modified.' });
    }

    const db = getDb();
    const buyer = db.buyers.find((b) => b.id === authBuyer.id);
    if (!buyer) return res.status(404).json({ error: 'Account not found.' });

    if (typeof req.body?.displayName === 'string' && req.body.displayName.trim().length >= 2) {
      buyer.displayName = req.body.displayName.trim().slice(0, 120);
    }
    if (typeof req.body?.phone === 'string') {
      buyer.phone = req.body.phone.trim().slice(0, 32) || undefined;
    }
    if (req.body?.defaultAddress) {
      const addrErr = validateShippingAddress(req.body.defaultAddress);
      if (addrErr) return res.status(400).json({ error: addrErr });
      buyer.defaultAddress = {
        fullName: String(req.body.defaultAddress.fullName).trim().slice(0, 120),
        phone: String(req.body.defaultAddress.phone).trim().slice(0, 32),
        email: req.body.defaultAddress.email
          ? String(req.body.defaultAddress.email).trim().slice(0, 200)
          : buyer.email,
        street: String(req.body.defaultAddress.street).trim().slice(0, 240),
        city: String(req.body.defaultAddress.city).trim().slice(0, 80),
        state: String(req.body.defaultAddress.state).trim().slice(0, 80),
        pincode: String(req.body.defaultAddress.pincode).trim().slice(0, 10),
        landmark: req.body.defaultAddress.landmark
          ? String(req.body.defaultAddress.landmark).trim().slice(0, 160)
          : undefined,
      };
    }

    buyer.updatedAt = new Date().toISOString();
    saveDb(db);

    const { passwordHash: _h, passwordSalt: _s, ...safeBuyer } = buyer;
    res.json({ user: safeBuyer });
  });

  app.post('/api/buyer/wishlist/:productId', requireBuyerAuth, (req, res) => {
    const authBuyer = (req as AuthenticatedBuyerRequest).buyer;
    const db = getDb();
    const buyer = db.buyers.find((b) => b.id === authBuyer.id);
    if (!buyer) return res.status(404).json({ error: 'Account not found.' });
    const product = db.products.find((p) => p.id === req.params.productId && p.active);
    if (!product) return res.status(404).json({ error: 'Product not found.' });

    const list = new Set(buyer.wishlistIds || []);
    let saved = false;
    if (list.has(product.id)) {
      list.delete(product.id);
    } else {
      list.add(product.id);
      saved = true;
    }
    buyer.wishlistIds = Array.from(list);
    buyer.updatedAt = new Date().toISOString();
    saveDb(db);

    res.json({ wishlistIds: buyer.wishlistIds, saved });
  });

  app.get('/api/buyer/orders', requireBuyerAuth, (req, res) => {
    const authBuyer = (req as AuthenticatedBuyerRequest).buyer;
    const db = getDb();
    const orders = db.orders
      .filter((o) => o.buyerId === authBuyer.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((o) => withRefreshedWhatsAppLinks(o, req));
    res.json({ orders });
  });

  app.get('/api/buyer/projects', requireBuyerAuth, (req, res) => {
    const authBuyer = (req as AuthenticatedBuyerRequest).buyer;
    const db = getDb();
    const projects = db.customProjects
      .filter((p) => p.buyerId === authBuyer.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ projects });
  });

  app.get('/api/buyer/projects/:id', requireBuyerAuth, (req, res) => {
    const authBuyer = (req as AuthenticatedBuyerRequest).buyer;
    const db = getDb();
    const project = db.customProjects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found.' });
    if (project.buyerId !== authBuyer.id) {
      return res.status(403).json({ error: 'You are not authorized to view this project.' });
    }
    res.json({ project });
  });

  app.post(
    '/api/buyer/projects',
    requireBuyerAuth,
    referenceFileUpload.array('references', 5),
    (req, res) => {
      const authBuyer = (req as AuthenticatedBuyerRequest).buyer;
      const title = String(req.body?.title || '').trim().slice(0, 160);
      const description = String(req.body?.description || '').trim().slice(0, 3000);
      const category = String(req.body?.category || 'Custom 3D Model').trim().slice(0, 80);
      const material = String(req.body?.material || 'Matte PLA+').trim().slice(0, 80);
      const dimensions = String(req.body?.dimensions || 'Standard').trim().slice(0, 120);
      const targetDate = req.body?.targetDate
        ? String(req.body.targetDate).trim().slice(0, 40)
        : undefined;

      if (title.length < 3 || description.length < 10) {
        return res.status(400).json({
          error: 'Please provide a project title (3+ chars) and detailed description (10+ chars).',
        });
      }

      const db = getDb();
      const now = new Date().toISOString();
      const projectId = `prj-${crypto.randomUUID().slice(0, 10)}`;
      const projectNumber = `PRJ-${Math.floor(10000 + Math.random() * 90000)}`;
      const uploadedFiles = (req.files as Express.Multer.File[]) || [];

      const referenceFiles: PrivateFileRecord[] = uploadedFiles.map((f) => ({
        id: `file-${crypto.randomUUID().slice(0, 12)}`,
        projectId,
        buyerId: authBuyer.id,
        kind: 'reference',
        originalName: path.basename(f.originalname).slice(0, 160),
        storedName: f.filename,
        mimeType: f.mimetype || 'application/octet-stream',
        sizeBytes: f.size,
        uploadedByRole: 'buyer',
        createdAt: now,
      }));

      const project: CustomProject = {
        id: projectId,
        projectNumber,
        buyerId: authBuyer.id,
        buyerName: authBuyer.displayName,
        buyerEmail: authBuyer.email,
        buyerPhone: authBuyer.phone,
        title,
        category,
        material,
        dimensions,
        description,
        targetDate,
        status: 'Requested',
        paymentStatus: 'Unpaid',
        referenceFiles,
        deliverableFiles: [],
        revisions: [],
        createdAt: now,
        updatedAt: now,
      };

      db.customProjects.unshift(project);
      saveDb(db);
      res.status(201).json({ project });
    }
  );

  app.post('/api/buyer/projects/:id/quote-response', requireBuyerAuth, (req, res) => {
    const authBuyer = (req as AuthenticatedBuyerRequest).buyer;
    const db = getDb();
    const project = db.customProjects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found.' });
    if (project.buyerId !== authBuyer.id) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    if (project.status !== 'Quoted') {
      return res.status(400).json({ error: 'Only quoted projects can be approved or rejected.' });
    }

    const action = req.body?.action === 'approve' ? 'approve' : req.body?.action === 'reject' ? 'reject' : null;
    if (!action) {
      return res.status(400).json({ error: 'Action must be approve or reject.' });
    }

    project.status = action === 'approve' ? 'Approved' : 'Rejected';
    project.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ project });
  });

  app.post('/api/buyer/projects/:id/payment', requireBuyerAuth, (req, res) => {
    const authBuyer = (req as AuthenticatedBuyerRequest).buyer;
    const db = getDb();
    const project = db.customProjects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found.' });
    if (project.buyerId !== authBuyer.id) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    if (!project.quotePriceInr || project.quotePriceInr <= 0) {
      return res.status(400).json({ error: 'No quotation amount set for this project.' });
    }
    if (!['Approved', 'In Progress', 'Review', 'Revision Requested', 'Completed'].includes(project.status)) {
      return res.status(400).json({ error: 'Please approve the quotation before paying.' });
    }

    const method = String(req.body?.method || 'UPI / WhatsApp').trim().slice(0, 60);
    const transactionRef = String(req.body?.transactionRef || '').trim().slice(0, 120);
    if (transactionRef.length < 4) {
      return res.status(400).json({ error: 'Please enter a valid UPI / transaction reference ID.' });
    }

    const now = new Date().toISOString();
    project.paymentStatus = 'Paid';
    project.paymentReference = transactionRef;
    project.paidAt = now;
    if (project.status === 'Approved') {
      project.status = 'In Progress';
    }
    project.updatedAt = now;

    db.payments.unshift({
      id: `pay-${crypto.randomUUID().slice(0, 10)}`,
      sourceType: 'project',
      sourceId: project.id,
      referenceNumber: project.projectNumber,
      buyerId: authBuyer.id,
      customerName: authBuyer.displayName,
      amountInr: project.quotePriceInr,
      method,
      transactionRef,
      status: 'Paid',
      createdAt: now,
    });
    saveDb(db);
    res.json({ project });
  });

  app.post('/api/buyer/projects/:id/revision', requireBuyerAuth, (req, res) => {
    const authBuyer = (req as AuthenticatedBuyerRequest).buyer;
    const db = getDb();
    const project = db.customProjects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found.' });
    if (project.buyerId !== authBuyer.id) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const notes = String(req.body?.notes || '').trim().slice(0, 1000);
    if (notes.length < 5) {
      return res.status(400).json({ error: 'Please describe the requested revision clearly.' });
    }

    const now = new Date().toISOString();
    project.revisions.unshift({
      id: `rev-${crypto.randomUUID().slice(0, 8)}`,
      notes,
      requestedBy: 'buyer',
      status: 'Open',
      createdAt: now,
    });
    project.status = 'Revision Requested';
    project.updatedAt = now;
    saveDb(db);
    res.json({ project });
  });

  // ==================== PRIVATE STORAGE SIGNED URLS ====================
  app.post('/api/files/:fileId/signed-url', async (req, res) => {
    const owner = await resolveOwnerFromRequest(req);
    const buyer = owner ? null : await resolveBuyerFromRequest(req);
    if (!owner && !buyer) {
      return res.status(401).json({ error: 'Authentication required for private file access.' });
    }

    const fileRecord = findPrivateFile(req.params.fileId);
    if (!fileRecord) {
      return res.status(404).json({ error: 'File not found.' });
    }
    if (!owner && fileRecord.buyerId !== buyer!.id) {
      return res.status(403).json({ error: 'You are not authorized to access this file.' });
    }

    const token = signPrivateFileToken(
      fileRecord.id,
      owner ? owner.id : buyer!.id,
      owner ? 'owner' : 'buyer',
      300
    );
    res.json({
      url: `/api/files/download?token=${encodeURIComponent(token)}`,
      expiresInSeconds: 300,
    });
  });

  app.get('/api/files/download', (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const payload = verifyPrivateFileToken(token);
    if (!payload) {
      return res.status(403).json({ error: 'Download link is invalid or expired.' });
    }

    const fileRecord = findPrivateFile(payload.fileId);
    if (!fileRecord) {
      return res.status(404).json({ error: 'File not found.' });
    }
    if (payload.role === 'buyer' && fileRecord.buyerId !== payload.uid) {
      return res.status(403).json({ error: 'Unauthorized file download.' });
    }

    const baseDir =
      fileRecord.kind === 'reference' ? PRIVATE_REFERENCES_DIR : PRIVATE_DELIVERABLES_DIR;
    const resolvedPath = path.resolve(baseDir, path.basename(fileRecord.storedName));
    if (
      !resolvedPath.startsWith(PRIVATE_STORAGE_DIR + path.sep) ||
      !resolvedPath.startsWith(baseDir + path.sep)
    ) {
      return res.status(403).json({ error: 'Invalid file path.' });
    }
    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: 'Stored file missing on disk.' });
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    return res.download(resolvedPath, fileRecord.originalName);
  });

  // ==================== ORDERS & WHATSAPP CHECKOUT ====================
  app.post('/api/orders', async (req, res) => {
    const db = getDb();
    if (db.storeSettings.maintenanceMode) {
      return res.status(503).json({
        error: 'Store checkout is temporarily paused for maintenance. Please try again shortly.',
      });
    }

    const buyer = await resolveBuyerFromRequest(req);
    const idempotencyKey =
      typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()
        ? req.body.idempotencyKey.trim().slice(0, 80)
        : undefined;

    if (idempotencyKey) {
      const existingOrder = db.orders.find((o) => o.idempotencyKey === idempotencyKey);
      if (existingOrder) {
        const { receiptToken, ...safeOrder } = existingOrder;
        return res.status(200).json({
          order: safeOrder,
          whatsappUrl: existingOrder.whatsappUrl,
          whatsappMessage: existingOrder.whatsappMessage,
          receiptToken,
          deduplicated: true,
        });
      }
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0 || rawItems.length > 30) {
      return res.status(400).json({ error: 'Your cart is empty.' });
    }

    const addressInput = (req.body?.shippingAddress || {}) as Partial<ShippingAddress>;
    const addrError = validateShippingAddress(addressInput);
    if (addrError) {
      return res.status(400).json({ error: addrError });
    }

    const normalizedCart: { productId: string; quantity: number; selectedVariant?: string }[] = [];
    const orderItems: OrderItem[] = [];
    for (const rawItem of rawItems) {
      const productId = String(rawItem?.productId || '').trim();
      const quantity = Math.floor(Number(rawItem?.quantity));
      if (!productId || !Number.isFinite(quantity) || quantity < 1 || quantity > 50) {
        return res.status(400).json({ error: 'Invalid cart item quantity.' });
      }
      const product = db.products.find((p) => p.id === productId && p.active);
      if (!product) {
        return res.status(404).json({ error: 'One of the products in your cart is unavailable.' });
      }
      if (product.stock < quantity) {
        return res.status(400).json({
          error: `Only ${product.stock} unit(s) left in stock for ${product.title}.`,
        });
      }
      const selectedVariant =
        typeof rawItem.selectedVariant === 'string' && product.variants.includes(rawItem.selectedVariant)
          ? rawItem.selectedVariant
          : product.variants[0];

      normalizedCart.push({ productId: product.id, quantity, selectedVariant });
      orderItems.push({
        productId: product.id,
        sku: product.sku,
        title: product.title,
        priceInr: product.priceInr,
        mrpInr: product.mrpInr,
        quantity,
        selectedVariant,
        image: product.images[0] || '',
      });
    }

    // Always compute prices and delivery strictly on the server
    const totals = calculateCartTotals(
      normalizedCart,
      db.products,
      db.storeSettings.freeShippingThresholdInr,
      db.storeSettings.shippingFeeInr
    );

    const shippingAddress: ShippingAddress = {
      fullName: String(addressInput.fullName).trim().slice(0, 120),
      phone: String(addressInput.phone).trim().slice(0, 32),
      email: addressInput.email
        ? String(addressInput.email).trim().toLowerCase().slice(0, 200)
        : buyer?.email,
      street: String(addressInput.street).trim().slice(0, 240),
      city: String(addressInput.city).trim().slice(0, 80),
      state: String(addressInput.state).trim().slice(0, 80),
      pincode: String(addressInput.pincode).trim().slice(0, 10),
      landmark: addressInput.landmark ? String(addressInput.landmark).trim().slice(0, 160) : undefined,
    };

    for (const item of orderItems) {
      const product = db.products.find((p) => p.id === item.productId);
      if (product) {
        product.stock = Math.max(0, product.stock - item.quantity);
        product.updatedAt = new Date().toISOString();
      }
    }

    if (buyer) {
      const storedBuyer = db.buyers.find((b) => b.id === buyer.id);
      if (storedBuyer) {
        storedBuyer.defaultAddress = shippingAddress;
        if (!storedBuyer.phone) storedBuyer.phone = shippingAddress.phone;
        storedBuyer.updatedAt = new Date().toISOString();
      }
    }

    const now = new Date().toISOString();
    const orderId = `ord-${crypto.randomUUID().slice(0, 12)}`;
    const orderNumber = `P3D-${Math.floor(100000 + Math.random() * 900000)}`;
    const receiptToken = crypto.randomBytes(24).toString('hex');
    const orderNote =
      typeof req.body?.orderNote === 'string' ? req.body.orderNote.trim().slice(0, 400) : undefined;

    const publicOrigin = resolvePublicAppOrigin(req, db.storeSettings.domain);
    const ownerAcceptUrl = isGatedPreviewOrigin(publicOrigin)
      ? undefined
      : `${publicOrigin}/owner-accept?order=${encodeURIComponent(orderNumber)}`;

    // Construct WhatsApp link addressed exclusively to the OWNER'S configured business WhatsApp number
    const { url: whatsappUrl, message: whatsappMessage } = buildWhatsAppOrderUrl(
      db.storeSettings.whatsappNumber,
      {
        orderNumber,
        customerName: shippingAddress.fullName,
        customerPhone: shippingAddress.phone,
        shippingAddress,
        items: orderItems,
        subtotalInr: totals.subtotalInr,
        shippingFeeInr: totals.shippingFeeInr,
        totalInr: totals.totalInr,
        orderNote,
      },
      db.storeSettings.storeName,
      ownerAcceptUrl ? { ownerAcceptUrl } : undefined
    );

    // If placing an order while logged out using an already-registered buyer email or unique phone, associate it with that buyer account
    const normOrderPhone = shippingAddress.phone.replace(/\D/g, '').slice(-10);
    const matchedRegisteredBuyer = !buyer
      ? (shippingAddress.email
          ? db.buyers.find((b) => b.email === shippingAddress.email!.toLowerCase())
          : undefined) ||
        (normOrderPhone.length === 10
          ? (() => {
              const phoneMatches = db.buyers.filter(
                (b) => b.phone && b.phone.replace(/\D/g, '').slice(-10) === normOrderPhone
              );
              return phoneMatches.length === 1 ? phoneMatches[0] : undefined;
            })()
          : undefined)
      : undefined;
    const effectiveBuyerId = buyer?.id || matchedRegisteredBuyer?.id || null;

    const order: Order = {
      id: orderId,
      orderNumber,
      idempotencyKey,
      buyerId: effectiveBuyerId,
      customerName: shippingAddress.fullName,
      customerPhone: shippingAddress.phone,
      customerEmail: shippingAddress.email,
      shippingAddress,
      items: orderItems,
      subtotalInr: totals.subtotalInr,
      shippingFeeInr: totals.shippingFeeInr,
      totalInr: totals.totalInr,
      orderNote,
      status: 'Awaiting WhatsApp Confirmation',
      whatsappUrl,
      whatsappMessage,
      whatsappConfirmed: false,
      receiptToken,
      createdAt: now,
      updatedAt: now,
    };

    db.orders.unshift(order);
    db.payments.unshift({
      id: `pay-${crypto.randomUUID().slice(0, 10)}`,
      sourceType: 'order',
      sourceId: order.id,
      referenceNumber: order.orderNumber,
      buyerId: effectiveBuyerId,
      customerName: order.customerName,
      amountInr: order.totalInr,
      method: 'WhatsApp Direct Confirmation',
      status: 'Pending',
      createdAt: now,
    });
    saveDb(db);

    // If Meta WhatsApp Cloud API is configured, also push an interactive Accept/Decline message with product image to owner's WhatsApp
    void sendOwnerOrderInteractiveAlert(
      db.storeSettings.whatsappNumber,
      order,
      db.storeSettings.storeName,
      ownerAcceptUrl,
      publicOrigin
    ).catch(() => undefined);

    const { receiptToken: _rt, ...safeOrder } = order;
    res.status(201).json({
      order: safeOrder,
      whatsappUrl,
      whatsappMessage,
      receiptToken,
    });
  });

  app.post('/api/orders/:id/whatsapp-opened', async (req, res) => {
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const buyer = await resolveBuyerFromRequest(req);
    const tokenParam =
      typeof req.body?.receiptToken === 'string'
        ? req.body.receiptToken
        : typeof req.query.token === 'string'
        ? req.query.token
        : '';

    const isBuyerOwner = Boolean(buyer && order.buyerId && order.buyerId === buyer.id);
    const hasReceiptToken = Boolean(
      order.receiptToken && tokenParam && timingSafeStringEqual(order.receiptToken, tokenParam)
    );
    if (!isBuyerOwner && !hasReceiptToken) {
      return res.status(403).json({ error: 'Unauthorized.' });
    }

    // Records chat click timestamp ONLY; never auto-confirms the order.
    order.whatsappOpenedAt = new Date().toISOString();
    order.updatedAt = order.whatsappOpenedAt;
    saveDb(db);
    res.json({ status: order.status, whatsappConfirmed: order.whatsappConfirmed });
  });

  app.get('/api/orders/:idOrNumber', async (req, res) => {
    const db = getDb();
    const key = req.params.idOrNumber;
    const order = db.orders.find((o) => o.id === key || o.orderNumber === key);
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const owner = await resolveOwnerFromRequest(req);
    const buyer = await resolveBuyerFromRequest(req);
    const tokenParam = typeof req.query.token === 'string' ? req.query.token : '';

    const isOwner = Boolean(owner);
    const isBuyerOwner = Boolean(buyer && order.buyerId && order.buyerId === buyer.id);
    const hasReceiptToken = Boolean(
      order.receiptToken && tokenParam && timingSafeStringEqual(order.receiptToken, tokenParam)
    );

    if (!isOwner && !isBuyerOwner && !hasReceiptToken) {
      return res.status(403).json({ error: 'You are not authorized to view this order.' });
    }

    res.json({ order: withRefreshedWhatsAppLinks(order, req) });
  });

  app.post('/api/orders/:id/cancel', async (req, res) => {
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const buyer = await resolveBuyerFromRequest(req);
    const tokenParam =
      typeof req.body?.receiptToken === 'string'
        ? req.body.receiptToken
        : typeof req.body?.token === 'string'
        ? req.body.token
        : typeof req.query.token === 'string'
        ? req.query.token
        : '';

    const isBuyerOwner = Boolean(buyer && order.buyerId && order.buyerId === buyer.id);
    const hasReceiptToken = Boolean(
      order.receiptToken && tokenParam && timingSafeStringEqual(order.receiptToken, tokenParam)
    );

    if (!isBuyerOwner && !hasReceiptToken) {
      return res.status(403).json({ error: 'You are not authorized to cancel this order.' });
    }
    if (!canCancelOrder(order.status)) {
      return res.status(400).json({
        error: `Order cannot be cancelled once it is ${order.status}. Please contact us on WhatsApp.`,
      });
    }

    const reason = String(req.body?.reason || 'Cancelled by customer').trim().slice(0, 300);
    const now = new Date().toISOString();
    order.status = 'Cancelled';
    order.cancellationReason = reason;
    order.cancelledBy = 'buyer';
    order.cancelledAt = now;
    order.updatedAt = now;

    for (const item of order.items) {
      const product = db.products.find((p) => p.id === item.productId);
      if (product) {
        product.stock += item.quantity;
        product.updatedAt = now;
      }
    }
    saveDb(db);

    const { receiptToken: _rt, ...safeOrder } = order;
    res.json({ order: safeOrder });
  });

  // ==================== DEDICATED OWNER AUTH & ONE-TIME SETUP ====================
  app.get('/api/owner/setup-status', async (req, res) => {
    const db = getDb();
    const owner = await resolveOwnerFromRequest(req);
    const envSetupSecret = Boolean(process.env.OWNER_SETUP_SECRET?.trim());
    const envRecoverySecret = Boolean(process.env.OWNER_RECOVERY_SECRET?.trim());
    res.json({
      ownerConfigured: Boolean(db.ownerAccount),
      requiresSetupSecret: !db.ownerAccount && envSetupSecret,
      recoverySecretConfigured: envRecoverySecret,
      authenticated: Boolean(owner),
      owner,
    });
  });

  app.post('/api/owner/setup', authLimiter, (req, res) => {
    const db = getDb();
    // Permanently closed once initial owner account exists
    if (db.ownerAccount) {
      return res.status(403).json({
        error: 'Initial owner setup has already been completed and is now permanently closed.',
      });
    }

    const envSetupSecret = process.env.OWNER_SETUP_SECRET?.trim();
    if (envSetupSecret) {
      const suppliedSecret = String(req.body?.setupSecret || '');
      if (!suppliedSecret || !timingSafeStringEqual(suppliedSecret, envSetupSecret)) {
        return res.status(403).json({ error: 'Invalid server setup secret.' });
      }
    }

    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 200);
    const password = String(req.body?.password || '');
    const displayName = String(req.body?.displayName || 'Store Owner').trim().slice(0, 120);

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid owner email address.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Owner password must be at least 8 characters.' });
    }
    if (db.buyers.some((b) => b.email === email)) {
      return res.status(400).json({
        error: 'This email is already registered as a buyer. Please use a dedicated owner email.',
      });
    }

    const { hash, salt } = hashPassword(password);
    const recovery = generateRecoveryCodes(6);
    const now = new Date().toISOString();
    const ownerId = `owner-${crypto.randomUUID().slice(0, 10)}`;

    db.ownerAccount = {
      id: ownerId,
      email,
      displayName: displayName || 'Store Owner',
      passwordHash: hash,
      passwordSalt: salt,
      emailVerified: true,
      twoFactorEnabled: false,
      recoveryCodeHashes: recovery.hashes,
      sessionVersion: 1,
      createdAt: now,
      updatedAt: now,
    };
    if (!db.authorizedAdminEmails.includes(email)) {
      db.authorizedAdminEmails.push(email);
    }

    appendAdminLog(db, {
      actorId: ownerId,
      actorEmail: email,
      action: 'INITIAL_OWNER_CREATED',
      targetType: 'owner',
      targetId: ownerId,
      summary: `Initial owner account configured for ${email}. Setup endpoint is now locked.`,
    });
    saveDb(db);

    const token = signSessionToken(
      {
        sub: ownerId,
        email,
        name: db.ownerAccount.displayName,
        scope: 'owner',
        ver: db.ownerAccount.sessionVersion,
        authMethod: 'password',
      },
      60 * 60 * 24 * 3
    );
    setAuthCookie(res, 'printoo_owner_session', token, 60 * 60 * 24 * 3);

    res.status(201).json({
      token,
      owner: {
        id: ownerId,
        email,
        displayName: db.ownerAccount.displayName,
        role: 'owner',
        emailVerified: true,
        twoFactorEnabled: false,
        authMethod: 'password',
      },
      recoveryCodes: recovery.plain,
    });
  });

  app.post('/api/owner/auth/login', authLimiter, (req, res) => {
    const db = getDb();
    const owner = db.ownerAccount;
    if (!owner) {
      return res.status(401).json({ error: 'Invalid owner credentials or verification code.' });
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const totpCode = String(req.body?.totpCode || '').trim();
    const recoveryCode = String(req.body?.recoveryCode || '').trim();

    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const emailMatches = timingSafeStringEqual(email, owner.email);
    const passwordMatches = verifyPassword(password, owner.passwordHash, owner.passwordSalt);
    if (!emailMatches || !passwordMatches) {
      return res.status(401).json({ error: 'Invalid owner credentials or verification code.' });
    }

    if (owner.twoFactorEnabled) {
      let twoFactorOk = false;
      if (totpCode && owner.twoFactorSecret) {
        twoFactorOk = verifyTotpCode(owner.twoFactorSecret, totpCode);
      } else if (recoveryCode) {
        const candidateHash = hashRecoveryCode(recoveryCode);
        const matchIdx = owner.recoveryCodeHashes.findIndex((h) =>
          timingSafeStringEqual(h, candidateHash)
        );
        if (matchIdx !== -1) {
          owner.recoveryCodeHashes.splice(matchIdx, 1);
          twoFactorOk = true;
          saveDb(db);
        }
      }
      if (!twoFactorOk) {
        return res.status(401).json({
          error: 'Two-factor authentication code required or invalid.',
          requiresTwoFactor: true,
        });
      }
    }

    const token = signSessionToken(
      {
        sub: owner.id,
        email: owner.email,
        name: owner.displayName,
        scope: 'owner',
        ver: owner.sessionVersion,
        authMethod: 'password',
      },
      60 * 60 * 24 * 3
    );
    setAuthCookie(res, 'printoo_owner_session', token, 60 * 60 * 24 * 3);

    res.json({
      token,
      owner: {
        id: owner.id,
        email: owner.email,
        displayName: owner.displayName,
        role: 'owner',
        emailVerified: owner.emailVerified,
        twoFactorEnabled: owner.twoFactorEnabled,
        authMethod: 'password',
      },
    });
  });

  app.post('/api/owner/auth/recover', authLimiter, (req, res) => {
    const db = getDb();
    const owner = db.ownerAccount;
    if (!owner) {
      return res.status(404).json({ error: 'Owner account has not been initialized yet.' });
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const recoveryCode = String(req.body?.recoveryCode || '').trim();
    const recoverySecret = String(req.body?.recoverySecret || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!isValidEmail(email) || !timingSafeStringEqual(email, owner.email)) {
      return res.status(403).json({ error: 'Recovery verification failed.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    }

    let authorized = false;
    const envRecoverySecret = process.env.OWNER_RECOVERY_SECRET?.trim();
    if (envRecoverySecret && recoverySecret && timingSafeStringEqual(recoverySecret, envRecoverySecret)) {
      authorized = true;
    } else if (recoveryCode) {
      const hashed = hashRecoveryCode(recoveryCode);
      const idx = owner.recoveryCodeHashes.findIndex((h) => timingSafeStringEqual(h, hashed));
      if (idx !== -1) {
        owner.recoveryCodeHashes.splice(idx, 1);
        authorized = true;
      }
    }

    if (!authorized) {
      return res.status(403).json({ error: 'Recovery verification failed.' });
    }

    const { hash, salt } = hashPassword(newPassword);
    owner.passwordHash = hash;
    owner.passwordSalt = salt;
    owner.sessionVersion += 1;
    owner.updatedAt = new Date().toISOString();
    appendAdminLog(db, {
      actorId: owner.id,
      actorEmail: owner.email,
      action: 'OWNER_PASSWORD_RECOVERED',
      targetType: 'owner',
      targetId: owner.id,
      summary: 'Owner password reset completed via verified account recovery.',
    });
    saveDb(db);

    res.json({ ok: true, message: 'Owner password updated. You can now sign in.' });
  });

  app.post('/api/owner/auth/google-verify', async (req, res) => {
    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearer) {
      return res.status(401).json({ error: 'Google ID token required.' });
    }
    const decoded = await verifyFirebaseToken(bearer);
    if (!decoded || !decoded.email || decoded.email_verified !== true) {
      return res.status(401).json({ error: 'Verified Google account required.' });
    }

    const db = getDb();
    const owner = db.ownerAccount;
    const emailLower = decoded.email.toLowerCase();
    if (!owner || owner.email !== emailLower) {
      return res.status(403).json({ error: 'This Google account is not authorized as the store owner.' });
    }

    const token = signSessionToken(
      {
        sub: owner.id,
        email: owner.email,
        name: owner.displayName,
        scope: 'owner',
        ver: owner.sessionVersion,
        authMethod: 'google',
      },
      60 * 60 * 24 * 3
    );
    setAuthCookie(res, 'printoo_owner_session', token, 60 * 60 * 24 * 3);

    res.json({
      token,
      owner: {
        id: owner.id,
        email: owner.email,
        displayName: owner.displayName,
        role: 'owner',
        emailVerified: true,
        twoFactorEnabled: owner.twoFactorEnabled,
        authMethod: 'google',
      },
    });
  });

  app.post('/api/owner/auth/logout', async (req, res) => {
    const owner = await resolveOwnerFromRequest(req);
    if (owner) {
      const db = getDb();
      if (db.ownerAccount) {
        db.ownerAccount.sessionVersion += 1;
        db.ownerAccount.updatedAt = new Date().toISOString();
        saveDb(db);
      }
    }
    clearAuthCookie(res, 'printoo_owner_session');
    res.json({ ok: true });
  });

  // ==================== OWNER DASHBOARD (PROTECTED) ====================
  app.get('/api/owner/dashboard', requireOwnerAuth, (_req, res) => {
    const db = getDb();
    const totalRevenueInr = db.orders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + o.totalInr, 0);
    const activeOrdersCount = db.orders.filter(
      (o) => o.status !== 'Delivered' && o.status !== 'Cancelled'
    ).length;
    const activeProjectsCount = db.customProjects.filter(
      (p) => p.status !== 'Completed' && p.status !== 'Rejected'
    ).length;

    const safeBuyers = db.buyers.map(({ passwordHash: _h, passwordSalt: _s, ...rest }) => ({
      ...rest,
      orderCount: db.orders.filter((o) => o.buyerId === rest.id).length,
      projectCount: db.customProjects.filter((p) => p.buyerId === rest.id).length,
    }));
    const safeOrders = db.orders.map(({ receiptToken: _rt, ...rest }) => rest);

    res.json({
      stats: {
        totalRevenueInr,
        totalOrders: db.orders.length,
        activeOrdersCount,
        activeProjectsCount,
        totalProducts: db.products.length,
        lowStockCount: db.products.filter((p) => p.active && p.stock <= 5).length,
        totalCustomers: safeBuyers.length,
      },
      settings: db.storeSettings,
      whatsappCloud: getWhatsAppCloudStatus(),
      categories: [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder),
      products: [...db.products].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      orders: safeOrders,
      customProjects: [...db.customProjects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      customers: safeBuyers,
      payments: db.payments.slice(0, 200),
      contactMessages: db.contactMessages,
      adminLogs: db.adminLogs.slice(0, 100),
    });
  });

  app.post('/api/owner/security/2fa/init', requireOwnerAuth, (_req, res) => {
    const db = getDb();
    const owner = db.ownerAccount;
    if (!owner) return res.status(404).json({ error: 'Owner not found.' });
    const secret = generateBase32Secret();
    owner.twoFactorSecret = secret;
    owner.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({
      secret,
      otpauthUri: buildOtpAuthUri(owner.email, db.storeSettings.storeName, secret),
    });
  });

  app.post('/api/owner/security/2fa/enable', requireOwnerAuth, (req, res) => {
    const db = getDb();
    const owner = db.ownerAccount;
    if (!owner || !owner.twoFactorSecret) {
      return res.status(400).json({ error: 'Initialize 2FA secret first.' });
    }
    const code = String(req.body?.code || '').trim();
    if (!verifyTotpCode(owner.twoFactorSecret, code)) {
      return res.status(400).json({ error: 'Invalid 6-digit authenticator code.' });
    }
    owner.twoFactorEnabled = true;
    owner.updatedAt = new Date().toISOString();
    const recovery = generateRecoveryCodes(6);
    owner.recoveryCodeHashes = recovery.hashes;
    appendAdminLog(db, {
      actorId: owner.id,
      actorEmail: owner.email,
      action: 'TWO_FACTOR_ENABLED',
      targetType: 'owner',
      targetId: owner.id,
      summary: 'Enabled TOTP two-factor authentication for owner account.',
    });
    saveDb(db);
    res.json({ twoFactorEnabled: true, recoveryCodes: recovery.plain });
  });

  app.post('/api/owner/security/2fa/disable', requireOwnerAuth, (req, res) => {
    const db = getDb();
    const owner = db.ownerAccount;
    if (!owner) return res.status(404).json({ error: 'Owner not found.' });
    const password = String(req.body?.password || '');
    if (!verifyPassword(password, owner.passwordHash, owner.passwordSalt)) {
      return res.status(403).json({ error: 'Current password is incorrect.' });
    }
    owner.twoFactorEnabled = false;
    owner.twoFactorSecret = undefined;
    owner.updatedAt = new Date().toISOString();
    appendAdminLog(db, {
      actorId: owner.id,
      actorEmail: owner.email,
      action: 'TWO_FACTOR_DISABLED',
      targetType: 'owner',
      targetId: owner.id,
      summary: 'Disabled TOTP two-factor authentication for owner account.',
    });
    saveDb(db);
    res.json({ twoFactorEnabled: false });
  });

  app.post('/api/owner/security/change-password', requireOwnerAuth, (req, res) => {
    const db = getDb();
    const owner = db.ownerAccount;
    if (!owner) return res.status(404).json({ error: 'Owner not found.' });
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (!verifyPassword(currentPassword, owner.passwordHash, owner.passwordSalt)) {
      return res.status(403).json({ error: 'Current password is incorrect.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    }
    const { hash, salt } = hashPassword(newPassword);
    owner.passwordHash = hash;
    owner.passwordSalt = salt;
    owner.sessionVersion += 1;
    owner.updatedAt = new Date().toISOString();
    saveDb(db);

    const token = signSessionToken(
      {
        sub: owner.id,
        email: owner.email,
        name: owner.displayName,
        scope: 'owner',
        ver: owner.sessionVersion,
        authMethod: 'password',
      },
      60 * 60 * 24 * 3
    );
    setAuthCookie(res, 'printoo_owner_session', token, 60 * 60 * 24 * 3);
    res.json({ ok: true, token });
  });

  app.post(
    '/api/owner/upload-image',
    requireOwnerAuth,
    productImageUpload.array('images', 6),
    (req, res) => {
      const files = (req.files as Express.Multer.File[]) || [];
      if (!files.length) {
        return res.status(400).json({ error: 'Please select at least one image file.' });
      }
      const urls = files.map((f) => `/uploads/products/${f.filename}`);
      res.status(201).json({ urls });
    }
  );

  // Categories
  app.post('/api/owner/categories', requireOwnerAuth, (req, res) => {
    const authOwner = (req as AuthenticatedOwnerRequest).owner;
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const description = String(req.body?.description || '').trim().slice(0, 400);
    const imageRaw = String(req.body?.image || '/src/assets/images/product_desk_organizer_1796298114996.jpg');
    const image = sanitizeImagePath(imageRaw) || '/src/assets/images/product_desk_organizer_1796298114996.jpg';
    const sortOrder = Number(req.body?.sortOrder || 10);
    if (name.length < 2) {
      return res.status(400).json({ error: 'Category name is required.' });
    }
    const db = getDb();
    const now = new Date().toISOString();
    const category = {
      id: `cat-${crypto.randomUUID().slice(0, 8)}`,
      name,
      slug: slugify(name),
      description,
      image,
      sortOrder: Number.isFinite(sortOrder) ? sortOrder : 10,
      active: req.body?.active !== false,
      updatedAt: now,
    };
    db.categories.push(category);
    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: 'CATEGORY_CREATED',
      targetType: 'category',
      targetId: category.id,
      summary: `Created category "${category.name}".`,
    });
    saveDb(db);
    res.status(201).json({ category });
  });

  app.put('/api/owner/categories/:id', requireOwnerAuth, (req, res) => {
    const db = getDb();
    const cat = db.categories.find((c) => c.id === req.params.id);
    if (!cat) return res.status(404).json({ error: 'Category not found.' });
    if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) {
      cat.name = req.body.name.trim().slice(0, 80);
      cat.slug = slugify(cat.name);
      for (const p of db.products) {
        if (p.categoryId === cat.id) p.categoryName = cat.name;
      }
    }
    if (typeof req.body?.description === 'string') {
      cat.description = req.body.description.trim().slice(0, 400);
    }
    if (typeof req.body?.image === 'string') {
      const safe = sanitizeImagePath(req.body.image);
      if (safe) cat.image = safe;
    }
    if (typeof req.body?.sortOrder === 'number' && Number.isFinite(req.body.sortOrder)) {
      cat.sortOrder = req.body.sortOrder;
    }
    if (typeof req.body?.active === 'boolean') {
      cat.active = req.body.active;
    }
    cat.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ category: cat });
  });

  app.delete('/api/owner/categories/:id', requireOwnerAuth, (req, res) => {
    const authOwner = (req as AuthenticatedOwnerRequest).owner;
    const db = getDb();
    const idx = db.categories.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Category not found.' });
    const inUse = db.products.some((p) => p.categoryId === req.params.id);
    if (inUse) {
      return res.status(400).json({ error: 'Cannot delete a category that still has products.' });
    }
    const [removed] = db.categories.splice(idx, 1);
    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: 'CATEGORY_DELETED',
      targetType: 'category',
      targetId: removed.id,
      summary: `Deleted category "${removed.name}".`,
    });
    saveDb(db);
    res.json({ ok: true });
  });

  // Products
  app.post('/api/owner/products', requireOwnerAuth, (req, res) => {
    const authOwner = (req as AuthenticatedOwnerRequest).owner;
    const db = getDb();
    const title = String(req.body?.title || '').trim().slice(0, 160);
    const categoryId = String(req.body?.categoryId || '').trim();
    const category = db.categories.find((c) => c.id === categoryId);
    const priceInr = Number(req.body?.priceInr);
    const mrpInr = Number(req.body?.mrpInr || priceInr);
    const stock = Math.max(0, Math.floor(Number(req.body?.stock ?? 10)));

    if (title.length < 2) return res.status(400).json({ error: 'Product title is required.' });
    if (!category) return res.status(400).json({ error: 'Please select a valid category.' });
    if (!Number.isFinite(priceInr) || priceInr < 1) {
      return res.status(400).json({ error: 'Price must be at least ₹1.' });
    }

    const rawImages = Array.isArray(req.body?.images)
      ? req.body.images
          .map((u: unknown) => sanitizeImagePath(String(u)))
          .filter((u: string | null): u is string => Boolean(u))
      : [];
    const images = rawImages.length
      ? rawImages.slice(0, 6)
      : ['/src/assets/images/product_desk_organizer_1796298114996.jpg'];
    const variants = Array.isArray(req.body?.variants)
      ? req.body.variants.map((v: unknown) => String(v).trim()).filter(Boolean).slice(0, 8)
      : ['Standard'];
    const highlights = Array.isArray(req.body?.highlights)
      ? req.body.highlights.map((h: unknown) => String(h).trim()).filter(Boolean).slice(0, 8)
      : [];
    const specifications = Array.isArray(req.body?.specifications)
      ? req.body.specifications
          .filter(
            (s: unknown): s is { label: string; value: string } =>
              Boolean(s && typeof (s as { label?: unknown }).label === 'string' && typeof (s as { value?: unknown }).value === 'string')
          )
          .slice(0, 12)
      : [];

    const now = new Date().toISOString();
    const id = `prod-${crypto.randomUUID().slice(0, 8)}`;
    const product: Product = {
      id,
      sku: String(req.body?.sku || `P3D-${Math.floor(1000 + Math.random() * 9000)}`).trim().slice(0, 40),
      title,
      slug: `${slugify(title)}-${id.slice(-4)}`,
      brand: String(req.body?.brand || db.storeSettings.storeName).trim().slice(0, 80),
      categoryId: category.id,
      categoryName: category.name,
      description: String(req.body?.description || title).trim().slice(0, 4000),
      priceInr: Math.round(priceInr),
      mrpInr: Math.max(Math.round(priceInr), Math.round(mrpInr)),
      stock,
      rating: 4.8,
      reviewCount: 0,
      images,
      variants: variants.length ? variants : ['Standard'],
      highlights,
      specifications,
      deliveryEstimate: String(req.body?.deliveryEstimate || '2–4 business days').trim().slice(0, 60),
      featured: Boolean(req.body?.featured),
      active: req.body?.active !== false,
      createdAt: now,
      updatedAt: now,
    };

    db.products.unshift(product);
    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: 'PRODUCT_CREATED',
      targetType: 'product',
      targetId: product.id,
      summary: `Added product "${product.title}" (₹${product.priceInr}).`,
    });
    saveDb(db);
    res.status(201).json({ product });
  });

  app.put('/api/owner/products/:id', requireOwnerAuth, (req, res) => {
    const authOwner = (req as AuthenticatedOwnerRequest).owner;
    const db = getDb();
    const product = db.products.find((p) => p.id === req.params.id);
    if (!product) return res.status(404).json({ error: 'Product not found.' });

    if (typeof req.body?.title === 'string' && req.body.title.trim().length >= 2) {
      product.title = req.body.title.trim().slice(0, 160);
    }
    if (typeof req.body?.sku === 'string' && req.body.sku.trim()) {
      product.sku = req.body.sku.trim().slice(0, 40);
    }
    if (typeof req.body?.brand === 'string' && req.body.brand.trim()) {
      product.brand = req.body.brand.trim().slice(0, 80);
    }
    if (typeof req.body?.categoryId === 'string') {
      const cat = db.categories.find((c) => c.id === req.body.categoryId);
      if (cat) {
        product.categoryId = cat.id;
        product.categoryName = cat.name;
      }
    }
    if (typeof req.body?.description === 'string') {
      product.description = req.body.description.trim().slice(0, 4000);
    }
    if (typeof req.body?.priceInr === 'number' && Number.isFinite(req.body.priceInr) && req.body.priceInr >= 1) {
      product.priceInr = Math.round(req.body.priceInr);
    }
    if (typeof req.body?.mrpInr === 'number' && Number.isFinite(req.body.mrpInr)) {
      product.mrpInr = Math.max(product.priceInr, Math.round(req.body.mrpInr));
    }
    if (typeof req.body?.stock === 'number' && Number.isFinite(req.body.stock)) {
      product.stock = Math.max(0, Math.floor(req.body.stock));
    }
    if (Array.isArray(req.body?.images)) {
      const safeImgs = req.body.images
        .map((u: unknown) => sanitizeImagePath(String(u)))
        .filter((u: string | null): u is string => Boolean(u));
      if (safeImgs.length) product.images = safeImgs.slice(0, 6);
    }
    if (Array.isArray(req.body?.variants)) {
      const vars = req.body.variants.map((v: unknown) => String(v).trim()).filter(Boolean).slice(0, 8);
      if (vars.length) product.variants = vars;
    }
    if (Array.isArray(req.body?.highlights)) {
      product.highlights = req.body.highlights.map((h: unknown) => String(h).trim()).filter(Boolean).slice(0, 8);
    }
    if (Array.isArray(req.body?.specifications)) {
      product.specifications = req.body.specifications
        .filter(
          (s: unknown): s is { label: string; value: string } =>
            Boolean(s && typeof (s as { label?: unknown }).label === 'string' && typeof (s as { value?: unknown }).value === 'string')
        )
        .slice(0, 12);
    }
    if (typeof req.body?.deliveryEstimate === 'string') {
      product.deliveryEstimate = req.body.deliveryEstimate.trim().slice(0, 60);
    }
    if (typeof req.body?.featured === 'boolean') product.featured = req.body.featured;
    if (typeof req.body?.active === 'boolean') product.active = req.body.active;

    product.updatedAt = new Date().toISOString();
    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: 'PRODUCT_UPDATED',
      targetType: 'product',
      targetId: product.id,
      summary: `Updated product "${product.title}".`,
    });
    saveDb(db);
    res.json({ product });
  });

  app.delete('/api/owner/products/:id', requireOwnerAuth, (req, res) => {
    const authOwner = (req as AuthenticatedOwnerRequest).owner;
    const db = getDb();
    const idx = db.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Product not found.' });
    const [removed] = db.products.splice(idx, 1);
    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: 'PRODUCT_DELETED',
      targetType: 'product',
      targetId: removed.id,
      summary: `Deleted product "${removed.title}".`,
    });
    saveDb(db);
    res.json({ ok: true });
  });

  // Orders Management
  app.get('/api/owner/orders/:idOrNumber', requireOwnerAuth, (req, res) => {
    const db = getDb();
    const target = req.params.idOrNumber;
    const order = db.orders.find((o) => o.id === target || o.orderNumber === target);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    const { receiptToken: _rt, ...safeOrder } = order;
    res.json({
      order: safeOrder,
      storeName: db.storeSettings.storeName,
      cloudEnabled: getWhatsAppCloudStatus().enabled,
    });
  });

  app.patch('/api/owner/orders/:id/status', requireOwnerAuth, async (req, res) => {
    const authOwner = (req as AuthenticatedOwnerRequest).owner;
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const nextStatus = String(req.body?.status || '') as OrderStatus;
    if (!ALL_ORDER_STATUSES.includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid order status.' });
    }

    const prevStatus = order.status;
    const now = new Date().toISOString();

    if (prevStatus !== 'Cancelled' && nextStatus === 'Cancelled') {
      for (const item of order.items) {
        const product = db.products.find((p) => p.id === item.productId);
        if (product) {
          product.stock += item.quantity;
          product.updatedAt = now;
        }
      }
      order.cancelledBy = 'owner';
      order.cancelledAt = now;
      order.cancellationReason = String(req.body?.reason || 'Cancelled by store owner').trim().slice(0, 300);
    }

    if (['Confirmed', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered'].includes(nextStatus)) {
      order.whatsappConfirmed = true;
      const pay = db.payments.find((p) => p.sourceType === 'order' && p.sourceId === order.id);
      if (pay && nextStatus === 'Delivered') {
        pay.status = 'Paid';
      }
    }

    order.status = nextStatus;
    order.updatedAt = now;

    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: 'ORDER_STATUS_UPDATED',
      targetType: 'order',
      targetId: order.id,
      summary: `Updated order ${order.orderNumber} from "${prevStatus}" to "${nextStatus}".`,
    });
    saveDb(db);

    let cloudNotification: { attempted: boolean; sent: boolean; error?: string } = {
      attempted: false,
      sent: false,
    };
    if (nextStatus === 'Confirmed') {
      cloudNotification = await sendBuyerThankYouCloudMessage(order, db.storeSettings.storeName);
      if (cloudNotification.sent) {
        appendAdminLog(db, {
          actorId: authOwner.id,
          actorEmail: authOwner.email,
          action: 'BUYER_WHATSAPP_THANKYOU_SENT',
          targetType: 'order',
          targetId: order.id,
          summary: `Sent automated WhatsApp Thank-You message to ${order.customerName} (${order.customerPhone}).`,
        });
        saveDb(db);
      }
    }

    const { receiptToken: _rt, ...safeOrder } = order;
    res.json({ order: safeOrder, cloudNotification });
  });

  // Custom 3D Modelling Projects Management
  app.post('/api/owner/projects/:id/quote', requireOwnerAuth, (req, res) => {
    const authOwner = (req as AuthenticatedOwnerRequest).owner;
    const db = getDb();
    const project = db.customProjects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found.' });

    const quotePriceInr = Number(req.body?.quotePriceInr);
    const deliveryDate = String(req.body?.deliveryDate || '').trim().slice(0, 40);
    const quoteNotes = String(req.body?.quoteNotes || '').trim().slice(0, 1000);

    if (!Number.isFinite(quotePriceInr) || quotePriceInr < 1) {
      return res.status(400).json({ error: 'Quote price must be at least ₹1.' });
    }
    if (!deliveryDate) {
      return res.status(400).json({ error: 'Estimated delivery date is required.' });
    }

    const now = new Date().toISOString();
    project.quotePriceInr = Math.round(quotePriceInr);
    project.deliveryDate = deliveryDate;
    project.quoteNotes = quoteNotes || undefined;
    project.quotedAt = now;
    project.status = 'Quoted';
    project.updatedAt = now;

    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: 'PROJECT_QUOTED',
      targetType: 'project',
      targetId: project.id,
      summary: `Sent ₹${project.quotePriceInr} quote for ${project.projectNumber}.`,
    });
    saveDb(db);
    res.json({ project });
  });

  app.patch('/api/owner/projects/:id/status', requireOwnerAuth, (req, res) => {
    const authOwner = (req as AuthenticatedOwnerRequest).owner;
    const db = getDb();
    const project = db.customProjects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found.' });

    const nextStatus = String(req.body?.status || '') as CustomProjectStatus;
    if (!ALL_PROJECT_STATUSES.includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid project status.' });
    }

    const now = new Date().toISOString();
    project.status = nextStatus;
    if (req.body?.resolveRevisions) {
      for (const rev of project.revisions) rev.status = 'Resolved';
    }
    project.updatedAt = now;

    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: 'PROJECT_STATUS_UPDATED',
      targetType: 'project',
      targetId: project.id,
      summary: `Updated project ${project.projectNumber} status to "${nextStatus}".`,
    });
    saveDb(db);
    res.json({ project });
  });

  app.post(
    '/api/owner/projects/:id/deliverables',
    requireOwnerAuth,
    deliverableFileUpload.array('deliverables', 5),
    (req, res) => {
      const authOwner = (req as AuthenticatedOwnerRequest).owner;
      const db = getDb();
      const project = db.customProjects.find((p) => p.id === req.params.id);
      if (!project) return res.status(404).json({ error: 'Project not found.' });

      const uploaded = (req.files as Express.Multer.File[]) || [];
      if (!uploaded.length) {
        return res.status(400).json({ error: 'Please select at least one deliverable file.' });
      }

      const now = new Date().toISOString();
      const records: PrivateFileRecord[] = uploaded.map((f) => ({
        id: `file-${crypto.randomUUID().slice(0, 12)}`,
        projectId: project.id,
        buyerId: project.buyerId,
        kind: 'deliverable',
        originalName: path.basename(f.originalname).slice(0, 160),
        storedName: f.filename,
        mimeType: f.mimetype || 'application/octet-stream',
        sizeBytes: f.size,
        uploadedByRole: 'owner',
        createdAt: now,
      }));

      project.deliverableFiles.push(...records);
      if (project.status === 'In Progress' || project.status === 'Revision Requested') {
        project.status = 'Review';
      }
      project.updatedAt = now;

      appendAdminLog(db, {
        actorId: authOwner.id,
        actorEmail: authOwner.email,
        action: 'DELIVERABLES_UPLOADED',
        targetType: 'project',
        targetId: project.id,
        summary: `Uploaded ${records.length} final deliverable(s) to ${project.projectNumber}.`,
      });
      saveDb(db);
      res.status(201).json({ project, uploadedFiles: records });
    }
  );

  // Store Settings (including Business WhatsApp Number)
  app.put('/api/owner/settings', requireOwnerAuth, (req, res) => {
    const authOwner = (req as AuthenticatedOwnerRequest).owner;
    const db = getDb();
    const s = db.storeSettings;

    if (typeof req.body?.whatsappNumber === 'string') {
      const normalized = normalizeWhatsAppNumber(req.body.whatsappNumber);
      if (!normalized) {
        return res.status(400).json({
          error: 'Please enter a valid WhatsApp number with country code (e.g. 919025394907 for India).',
        });
      }
      s.whatsappNumber = normalized;
    }

    if (typeof req.body?.storeName === 'string' && req.body.storeName.trim().length >= 2) {
      s.storeName = req.body.storeName.trim().slice(0, 80);
      s.logoText = s.storeName;
    }
    if (typeof req.body?.tagline === 'string') {
      s.tagline = req.body.tagline.trim().slice(0, 220);
    }
    if (typeof req.body?.whatsappBusinessName === 'string' && req.body.whatsappBusinessName.trim()) {
      s.whatsappBusinessName = req.body.whatsappBusinessName.trim().slice(0, 80);
    }
    if (typeof req.body?.contactEmail === 'string' && isValidEmail(req.body.contactEmail)) {
      s.contactEmail = req.body.contactEmail.trim().slice(0, 200);
    }
    if (typeof req.body?.supportPhone === 'string') {
      s.supportPhone = req.body.supportPhone.trim().slice(0, 32);
    }
    if (typeof req.body?.businessAddress === 'string') {
      s.businessAddress = req.body.businessAddress.trim().slice(0, 240);
    }
    if (typeof req.body?.primaryColor === 'string' && isValidHexColor(req.body.primaryColor)) {
      s.primaryColor = req.body.primaryColor.trim();
    }
    if (
      typeof req.body?.freeShippingThresholdInr === 'number' &&
      Number.isFinite(req.body.freeShippingThresholdInr)
    ) {
      s.freeShippingThresholdInr = Math.max(0, Math.round(req.body.freeShippingThresholdInr));
    }
    if (typeof req.body?.shippingFeeInr === 'number' && Number.isFinite(req.body.shippingFeeInr)) {
      s.shippingFeeInr = Math.max(0, Math.round(req.body.shippingFeeInr));
    }
    if (typeof req.body?.maintenanceMode === 'boolean') {
      s.maintenanceMode = req.body.maintenanceMode;
    }
    if (req.body?.policies && typeof req.body.policies === 'object') {
      s.policies = {
        ...s.policies,
        aboutSummary: String(req.body.policies.aboutSummary ?? s.policies.aboutSummary).slice(0, 1200),
        privacySummary: String(req.body.policies.privacySummary ?? s.policies.privacySummary).slice(0, 1200),
        termsSummary: String(req.body.policies.termsSummary ?? s.policies.termsSummary).slice(0, 1200),
        shippingSummary: String(req.body.policies.shippingSummary ?? s.policies.shippingSummary).slice(0, 1200),
        refundSummary: String(req.body.policies.refundSummary ?? s.policies.refundSummary).slice(0, 1200),
      };
    }

    s.updatedAt = new Date().toISOString();
    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: 'SETTINGS_UPDATED',
      targetType: 'settings',
      targetId: 'default',
      summary: `Updated store settings (Business WhatsApp: ${s.whatsappNumber}, Free delivery ≥ ₹${s.freeShippingThresholdInr}).`,
    });
    saveDb(db);
    res.json({ settings: s });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    if (
      err instanceof multer.MulterError ||
      message.includes('images are allowed') ||
      message.includes('Unsupported')
    ) {
      return res.status(400).json({ error: message });
    }
    console.error('API Error:', err);
    return res.status(500).json({ error: 'An internal server error occurred.' });
  });
}
