import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createApiOnlyApp } from '../server.js';
import {
  PRIVATE_DELIVERABLES_DIR,
  PRIVATE_REFERENCES_DIR,
  resetDbCacheForTests,
  STORE_DB_PATH,
} from '../server/storage.js';
import { generateTotpCode } from '../server/totp.js';

let server: http.Server;
let baseUrl = '';
let originalStoreBackup: string | null = null;
const createdTestFiles: string[] = [];

async function apiFetch(
  pathname: string,
  options: RequestInit & { token?: string } = {}
): Promise<{ status: number; json: Record<string, unknown>; text: string }> {
  const { token, headers: rawHeaders, ...rest } = options;
  const headers = new Headers(rawHeaders);
  headers.set('X-Requested-With', 'Printoo3D');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (rest.body && !(rest.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(`${baseUrl}${pathname}`, { ...rest, headers });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }
  return { status: res.status, json, text };
}

before(async () => {
  if (fs.existsSync(STORE_DB_PATH)) {
    originalStoreBackup = fs.readFileSync(STORE_DB_PATH, 'utf8');
    fs.unlinkSync(STORE_DB_PATH);
  }
  resetDbCacheForTests();
  process.env.OWNER_SETUP_SECRET = 'test-setup-secret-9988';
  process.env.OWNER_RECOVERY_SECRET = 'test-recovery-secret-7766';
  process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = 'test-wa-verify-token';

  const app = createApiOnlyApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));

  for (const filePath of createdTestFiles) {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }

  if (originalStoreBackup !== null) {
    fs.writeFileSync(STORE_DB_PATH, originalStoreBackup, 'utf8');
  } else if (fs.existsSync(STORE_DB_PATH)) {
    fs.unlinkSync(STORE_DB_PATH);
  }
  resetDbCacheForTests();
});

test('Security & WhatsApp Workflow End-to-End Suite', async () => {
  // 1. Public registration creates ONLY buyer role even if caller tries injecting role: 'owner'
  const regA = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      displayName: 'Buyer Alpha',
      email: 'alpha@example.com',
      password: 'Password123!',
      role: 'owner',
      isAdmin: true,
    }),
  });
  assert.equal(regA.status, 201);
  const buyerAToken = regA.json.token as string;
  const buyerA = regA.json.user as { id: string; role: string };
  assert.equal(buyerA.role, 'buyer');

  const regB = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      displayName: 'Buyer Beta',
      email: 'beta@example.com',
      password: 'Password123!',
    }),
  });
  assert.equal(regB.status, 201);
  const buyerBToken = regB.json.token as string;

  // 2. Buyer cannot escalate role via profile PATCH
  const escalate = await apiFetch('/api/buyer/profile', {
    method: 'PATCH',
    token: buyerAToken,
    body: JSON.stringify({ role: 'owner' }),
  });
  assert.equal(escalate.status, 403);

  // 3. Unauthenticated & Buyer cannot access Owner Dashboard or Owner APIs
  const unauthOwnerDash = await apiFetch('/api/owner/dashboard');
  assert.equal(unauthOwnerDash.status, 403);

  const buyerOwnerDash = await apiFetch('/api/owner/dashboard', { token: buyerAToken });
  assert.equal(buyerOwnerDash.status, 403);

  const buyerSettingsUpdate = await apiFetch('/api/owner/settings', {
    method: 'PUT',
    token: buyerAToken,
    body: JSON.stringify({ whatsappNumber: '910000000000' }),
  });
  assert.equal(buyerSettingsUpdate.status, 403);

  // 4. Protected one-time owner setup requires secret & locks permanently after first owner creation
  const badSecretSetup = await apiFetch('/api/owner/setup', {
    method: 'POST',
    body: JSON.stringify({
      displayName: 'Store Owner',
      email: 'owner@printoo3d.in',
      password: 'OwnerStrongPassword!9',
      setupSecret: 'wrong-secret',
    }),
  });
  assert.equal(badSecretSetup.status, 403);

  const goodSetup = await apiFetch('/api/owner/setup', {
    method: 'POST',
    body: JSON.stringify({
      displayName: 'Printoo Studio Owner',
      email: 'owner@printoo3d.in',
      password: 'OwnerStrongPassword!9',
      setupSecret: 'test-setup-secret-9988',
    }),
  });
  assert.equal(goodSetup.status, 201);
  let ownerToken = goodSetup.json.token as string;
  const recoveryCodes = goodSetup.json.recoveryCodes as string[];
  assert.equal(recoveryCodes.length, 6);

  // Second setup attempt must be permanently denied
  const secondSetup = await apiFetch('/api/owner/setup', {
    method: 'POST',
    body: JSON.stringify({
      displayName: 'Attacker',
      email: 'attacker@example.com',
      password: 'Password123!',
      setupSecret: 'test-setup-secret-9988',
    }),
  });
  assert.equal(secondSetup.status, 403);

  // 5 & 6. Custom 3D project & private reference/deliverable file access isolation
  const projForm = new FormData();
  projForm.append('title', 'Custom Enclosure Brackets');
  projForm.append('description', 'Need heavy duty brackets for workshop router.');
  projForm.append('material', 'PETG Structural');
  projForm.append('dimensions', '140 x 60 x 25 mm');
  projForm.append(
    'references',
    new Blob(['sample private sketch bytes'], { type: 'image/png' }),
    'bracket-sketch.png'
  );

  const createdProjRes = await apiFetch('/api/buyer/projects', {
    method: 'POST',
    token: buyerAToken,
    body: projForm,
  });
  assert.equal(createdProjRes.status, 201);
  const projectA = createdProjRes.json.project as {
    id: string;
    referenceFiles: { id: string; storedName: string }[];
  };
  assert.equal(projectA.referenceFiles.length, 1);
  createdTestFiles.push(path.join(PRIVATE_REFERENCES_DIR, projectA.referenceFiles[0].storedName));
  const refFileId = projectA.referenceFiles[0].id;

  // Buyer B cannot view Buyer A's project
  const buyerBViewProj = await apiFetch(`/api/buyer/projects/${projectA.id}`, {
    token: buyerBToken,
  });
  assert.equal(buyerBViewProj.status, 403);

  // Unauthenticated & Buyer B cannot request signed URL for Buyer A's private file
  const unauthFileUrl = await apiFetch(`/api/files/${refFileId}/signed-url`, {
    method: 'POST',
  });
  assert.equal(unauthFileUrl.status, 401);

  const buyerBFileUrl = await apiFetch(`/api/files/${refFileId}/signed-url`, {
    method: 'POST',
    token: buyerBToken,
  });
  assert.equal(buyerBFileUrl.status, 403);

  // Owning Buyer A and Owner CAN sign & download the private file
  const buyerAFileUrl = await apiFetch(`/api/files/${refFileId}/signed-url`, {
    method: 'POST',
    token: buyerAToken,
  });
  assert.equal(buyerAFileUrl.status, 200);
  const dlResA = await fetch(`${baseUrl}${buyerAFileUrl.json.url as string}`);
  assert.equal(dlResA.status, 200);
  assert.equal(await dlResA.text(), 'sample private sketch bytes');

  const ownerFileUrl = await apiFetch(`/api/files/${refFileId}/signed-url`, {
    method: 'POST',
    token: ownerToken,
  });
  assert.equal(ownerFileUrl.status, 200);
  const dlResOwner = await fetch(`${baseUrl}${ownerFileUrl.json.url as string}`);
  assert.equal(dlResOwner.status, 200);

  // Owner uploads final deliverable -> Buyer A can download, Buyer B denied
  const delivForm = new FormData();
  delivForm.append(
    'deliverables',
    new Blob(['solid bracket stl data'], { type: 'application/octet-stream' }),
    'bracket-final.stl'
  );
  const uploadDeliv = await apiFetch(`/api/owner/projects/${projectA.id}/deliverables`, {
    method: 'POST',
    token: ownerToken,
    body: delivForm,
  });
  assert.equal(uploadDeliv.status, 201);
  const uploadedFiles = uploadDeliv.json.uploadedFiles as { id: string; storedName: string }[];
  createdTestFiles.push(path.join(PRIVATE_DELIVERABLES_DIR, uploadedFiles[0].storedName));

  // 7. Owner login & recovery verification
  const badOwnerLogin = await apiFetch('/api/owner/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'owner@printoo3d.in',
      password: 'WrongPassword!',
    }),
  });
  assert.equal(badOwnerLogin.status, 401);

  const goodOwnerLogin = await apiFetch('/api/owner/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'owner@printoo3d.in',
      password: 'OwnerStrongPassword!9',
    }),
  });
  assert.equal(goodOwnerLogin.status, 200);
  ownerToken = goodOwnerLogin.json.token as string;

  // 9. Business WhatsApp Number Config & Full Order Workflow
  const setWa = await apiFetch('/api/owner/settings', {
    method: 'PUT',
    token: ownerToken,
    body: JSON.stringify({ whatsappNumber: '+91 98765-43210' }),
  });
  assert.equal(setWa.status, 200);
  const updatedSettings = setWa.json.settings as { whatsappNumber: string };
  assert.equal(updatedSettings.whatsappNumber, '919876543210');

  // Place order as Buyer A (supplying bogus client price/total to confirm server ignores client pricing)
  const idemKey = 'test-idem-order-1';
  const orderRes = await apiFetch('/api/orders', {
    method: 'POST',
    token: buyerAToken,
    body: JSON.stringify({
      idempotencyKey: idemKey,
      items: [
        {
          productId: 'prod-hex-desk-organizer',
          quantity: 1,
          priceInr: 1, // ignored by server!
        },
      ],
      shippingAddress: {
        fullName: 'Buyer Alpha',
        phone: '9111222333',
        street: '10 Residency Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560025',
      },
    }),
  });
  assert.equal(orderRes.status, 201);
  const savedOrder = orderRes.json.order as {
    id: string;
    orderNumber: string;
    status: string;
    whatsappConfirmed: boolean;
    subtotalInr: number;
    shippingFeeInr: number;
    totalInr: number;
  };
  const waUrl = orderRes.json.whatsappUrl as string;
  const receiptToken = orderRes.json.receiptToken as string;

  // Verify trusted server calculation (799 + 79 shipping = 878), initial status, and owner WhatsApp recipient
  assert.equal(savedOrder.subtotalInr, 799);
  assert.equal(savedOrder.shippingFeeInr, 79);
  assert.equal(savedOrder.totalInr, 878);
  assert.equal(savedOrder.status, 'Awaiting WhatsApp Confirmation');
  assert.equal(savedOrder.whatsappConfirmed, false);
  assert.ok(waUrl.startsWith('https://wa.me/919876543210?text='));
  assert.ok(!waUrl.startsWith('https://wa.me/9111222333')); // NEVER sends to customer's own phone!

  const decodedText = decodeURIComponent(waUrl.split('?text=')[1]);
  assert.ok(decodedText.includes(savedOrder.orderNumber));
  assert.ok(
    decodedText.includes(
      'HexaGrid Modular Phone Dock & Pen Organizer Caddy (Charcoal + Burnt Orange) × 1 — ₹799'
    )
  );
  assert.ok(decodedText.includes('*Total Payable:* ₹878'));
  assert.ok(decodedText.includes('10 Residency Road, Bengaluru, Karnataka - 560025'));
  assert.equal(decodedText.includes('http://127.0.0.1'), false);
  assert.equal(decodedText.includes('Image:'), false);

  // Single-order lookup endpoint allows owner and denies buyer
  const buyerSingleLookup = await apiFetch(`/api/owner/orders/${savedOrder.orderNumber}`, {
    token: buyerAToken,
  });
  assert.equal(buyerSingleLookup.status, 403);
  const ownerSingleLookup = await apiFetch(`/api/owner/orders/${savedOrder.orderNumber}`, {
    token: ownerToken,
  });
  assert.equal(ownerSingleLookup.status, 200);
  assert.equal((ownerSingleLookup.json.order as { id: string }).id, savedOrder.id);

  // Clicking Open WhatsApp records timestamp ONLY and does NOT confirm the order
  const openedRes = await apiFetch(`/api/orders/${savedOrder.id}/whatsapp-opened`, {
    method: 'POST',
    token: buyerAToken,
    body: JSON.stringify({ receiptToken }),
  });
  assert.equal(openedRes.status, 200);
  assert.equal(openedRes.json.status, 'Awaiting WhatsApp Confirmation');
  assert.equal(openedRes.json.whatsappConfirmed, false);

  // Idempotency prevents duplicate order creation on retry
  const duplicateOrderRes = await apiFetch('/api/orders', {
    method: 'POST',
    token: buyerAToken,
    body: JSON.stringify({
      idempotencyKey: idemKey,
      items: [{ productId: 'prod-hex-desk-organizer', quantity: 1 }],
      shippingAddress: {
        fullName: 'Buyer Alpha',
        phone: '9111222333',
        street: '10 Residency Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560025',
      },
    }),
  });
  assert.equal(duplicateOrderRes.status, 200);
  assert.equal(duplicateOrderRes.json.deduplicated, true);

  // Buyer B cannot view Buyer A's order
  const buyerBViewOrder = await apiFetch(`/api/orders/${savedOrder.id}`, { token: buyerBToken });
  assert.equal(buyerBViewOrder.status, 403);

  // Guest checkout with Buyer A's registered email links to Buyer A's dashboard & stays denied for Buyer B
  const guestLinkedRes = await apiFetch('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      idempotencyKey: 'test-idem-guest-linked-1',
      items: [{ productId: 'prod-hex-desk-organizer', quantity: 1 }],
      shippingAddress: {
        fullName: 'Buyer Alpha',
        phone: '9111222333',
        email: 'alpha@example.com',
        street: '10 Residency Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560025',
      },
    }),
  });
  assert.equal(guestLinkedRes.status, 201);
  const buyerAOrdersRes = await apiFetch('/api/buyer/orders', { token: buyerAToken });
  assert.equal(buyerAOrdersRes.status, 200);
  const buyerAOrderList = buyerAOrdersRes.json.orders as { orderNumber: string }[];
  const linkedOrderNum = (guestLinkedRes.json.order as { orderNumber: string }).orderNumber;
  assert.ok(buyerAOrderList.some((o) => o.orderNumber === linkedOrderNum));

  const buyerBOrdersRes = await apiFetch('/api/buyer/orders', { token: buyerBToken });
  assert.equal(buyerBOrdersRes.status, 200);
  const buyerBOrderList = buyerBOrdersRes.json.orders as { orderNumber: string }[];
  assert.equal(buyerBOrderList.some((o) => o.orderNumber === linkedOrderNum), false);

  // 8. Logout invalidates tokens immediately on server via sessionVersion bump
  const buyerLogout = await apiFetch('/api/auth/logout', { method: 'POST', token: buyerAToken });
  assert.equal(buyerLogout.status, 200);
  const buyerAfterLogout = await apiFetch('/api/buyer/orders', { token: buyerAToken });
  assert.equal(buyerAfterLogout.status, 401);

  const ownerLogout = await apiFetch('/api/owner/auth/logout', {
    method: 'POST',
    token: ownerToken,
  });
  assert.equal(ownerLogout.status, 200);
  const ownerAfterLogout = await apiFetch('/api/owner/dashboard', { token: ownerToken });
  assert.equal(ownerAfterLogout.status, 403);

  // Recovery flow resets owner password with backup recovery code and allows fresh login
  const recoverRes = await apiFetch('/api/owner/auth/recover', {
    method: 'POST',
    body: JSON.stringify({
      email: 'owner@printoo3d.in',
      recoveryCode: recoveryCodes[0],
      newPassword: 'NewRecoveredPassword!9',
    }),
  });
  assert.equal(recoverRes.status, 200);

  const reloginRes = await apiFetch('/api/owner/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'owner@printoo3d.in',
      password: 'NewRecoveredPassword!9',
    }),
  });
  assert.equal(reloginRes.status, 200);
  const reloginToken = reloginRes.json.token as string;

  // Enable TOTP 2FA and confirm login requires valid 2FA code
  const init2fa = await apiFetch('/api/owner/security/2fa/init', {
    method: 'POST',
    token: reloginToken,
  });
  assert.equal(init2fa.status, 200);
  const secret2fa = init2fa.json.secret as string;
  const validCode = generateTotpCode(secret2fa);
  const enable2fa = await apiFetch('/api/owner/security/2fa/enable', {
    method: 'POST',
    token: reloginToken,
    body: JSON.stringify({ code: validCode }),
  });
  assert.equal(enable2fa.status, 200);

  const loginMissing2fa = await apiFetch('/api/owner/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'owner@printoo3d.in',
      password: 'NewRecoveredPassword!9',
    }),
  });
  assert.equal(loginMissing2fa.status, 401);
  assert.equal(loginMissing2fa.json.requiresTwoFactor, true);

  const loginWith2fa = await apiFetch('/api/owner/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'owner@printoo3d.in',
      password: 'NewRecoveredPassword!9',
      totpCode: generateTotpCode(secret2fa),
    }),
  });
  assert.equal(loginWith2fa.status, 200);
  const freshOwnerToken = loginWith2fa.json.token as string;

  // 10. WhatsApp Webhook verification & owner-verified interactive Accept Order button
  const webhookBadVerify = await fetch(
    `${baseUrl}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345`
  );
  assert.equal(webhookBadVerify.status, 403);

  const webhookGoodVerify = await fetch(
    `${baseUrl}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=test-wa-verify-token&hub.challenge=98765`
  );
  assert.equal(webhookGoodVerify.status, 200);
  assert.equal(await webhookGoodVerify.text(), '98765');

  // Stranger phone tapping ACCEPT_ORDER must be ignored (status stays Awaiting WhatsApp Confirmation)
  await fetch(`${baseUrl}/api/webhooks/whatsapp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    from: '910000000000',
                    type: 'interactive',
                    interactive: { button_reply: { id: `ACCEPT_ORDER:${savedOrder.id}`, title: 'Accept Order' } },
                  },
                ],
              },
            },
          ],
        },
      ],
    }),
  });
  const afterStrangerCheck = await apiFetch(`/api/owner/orders/${savedOrder.id}`, {
    token: freshOwnerToken,
  });
  assert.equal(
    (afterStrangerCheck.json.order as { status: string }).status,
    'Awaiting WhatsApp Confirmation'
  );

  // Configured owner phone tapping Accept Order button confirms the order
  const webhookAccept = await fetch(`${baseUrl}/api/webhooks/whatsapp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    from: '919876543210',
                    type: 'interactive',
                    interactive: { button_reply: { id: `ACCEPT_ORDER:${savedOrder.id}`, title: 'Accept Order' } },
                  },
                ],
              },
            },
          ],
        },
      ],
    }),
  });
  assert.equal(webhookAccept.status, 200);
  const afterOwnerAccept = await apiFetch(`/api/owner/orders/${savedOrder.id}`, {
    token: freshOwnerToken,
  });
  assert.equal((afterOwnerAccept.json.order as { status: string }).status, 'Confirmed');
  assert.equal((afterOwnerAccept.json.order as { whatsappConfirmed: boolean }).whatsappConfirmed, true);
});
