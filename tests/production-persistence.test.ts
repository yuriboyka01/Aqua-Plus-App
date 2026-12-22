import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { initializeApp } from 'firebase/app';
import { connectFirestoreEmulator, doc, getDocFromServer, terminate } from 'firebase/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import type { Customer, InventoryItem, ScannedItemSuggestion, ServiceRecord } from '../src/types/index.ts';
import { isCurrentReminderCycle } from '../src/utils/businessLogic.ts';
import { getTodayKolkata } from '../src/utils/dateUtils.ts';

const projectId = 'demo-aquaplus-service';
const ownerId = 'audit-business';
const fixtureId = `regression_${Date.now()}`;
const today = getTodayKolkata();
let admin: Firestore;
let client: Awaited<typeof import('../src/lib/firebase.ts')>['db'];
let service: typeof import('../src/services/dbService.ts');

before(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST?.match(/^(localhost|127\.0\.0\.1):(\d+)$/);
  assert.ok(host, 'A loopback Firestore emulator is required');
  const config = JSON.parse(readFileSync('firebase-applet-config.json', 'utf8'));
  const ownerEmail = readFileSync('firestore.rules', 'utf8').match(/request\.auth\.token\.email in \['([^']+)'/)?.[1];
  assert.ok(ownerEmail, 'An allowlisted fixture identity is required for rules tests');
  process.env.FIREBASE_PROJECT_ID = projectId;
  process.env.FIRESTORE_DATABASE_ID = config.firestoreDatabaseId;
  initializeApp({ projectId, apiKey: 'emulator-api-key', appId: 'emulator-app' });
  client = (await import('../src/lib/firebase.ts')).db;
  connectFirestoreEmulator(client, host[1], Number(host[2]), {
    mockUserToken: { sub: 'emulator-owner', email: ownerEmail, email_verified: true },
  });
  service = await import('../src/services/dbService.ts');
  admin = (await import('../src/server/firebaseAdmin.ts')).getAdminDb();
  // This collection is covered only by the default deny rule.
  await assert.rejects(getDocFromServer(doc(client, 'rulesProbe', 'fixture')), { code: 'permission-denied' });
});

after(async () => {
  if (client) await terminate(client);
  if (admin) await admin.terminate();
});

function customer(id: string, overrides: Partial<Customer> = {}) {
  return { id, ownerId, fullName: 'Synthetic Customer', primaryPhone: '9000000001', status: 'active',
    whatsappConsent: false, createdAt: today, updatedAt: today, ...overrides } as Customer;
}

function part(itemId: string, quantity: number) {
  return { itemId, itemName: 'Synthetic part', unitPrice: 50, quantity, lineTotal: 50 * quantity };
}

function visit(cust: Customer, partsUsed: ServiceRecord['partsUsed'] = []) {
  return { ownerId, customerId: cust.id, customerName: cust.fullName, customerPhone: cust.primaryPhone,
    serviceDate: today, serviceCategory: 'Routine Filter Change' as const, workPerformed: 'Fixture visit',
    partsUsed, serviceCharge: 100, partsCharge: 50, totalAmount: 150, paymentStatus: 'Paid' as const };
}

async function inventory(id: string, quantity: number) {
  const row: InventoryItem = { id, name: 'Synthetic part', category: 'other', ownerId, quantity,
    lowStockThreshold: 1, unitCost: 1, sellingPrice: 2, createdAt: today, updatedAt: today };
  const ref = admin.collection('inventory').doc(id);
  await ref.set(row);
  return ref;
}

test('service bill and stock commit once, and a missing or exhausted part rolls back the visit', async () => {
  const cust = customer(`${fixtureId}_visit_customer`);
  await admin.collection('customers').doc(cust.id).set(cust);
  const sku = await inventory(`${fixtureId}_visit_stock`, 1);
  const draft = visit(cust, [part(sku.id, 1)]);
  const firstId = `${fixtureId}_service_a`;
  const secondId = `${fixtureId}_service_b`;
  const results = await Promise.allSettled([
    service.recordCompletedServiceWithBill(draft, ownerId, cust, firstId),
    service.recordCompletedServiceWithBill(draft, ownerId, cust, secondId),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const winnerId = results[0].status === 'fulfilled' ? firstId : secondId;
  const loserId = winnerId === firstId ? secondId : firstId;
  assert.equal((await admin.collection('serviceRecords').doc(loserId).get()).exists, false);
  assert.equal((await service.recordCompletedServiceWithBill(draft, ownerId, cust, winnerId)).serviceId, winnerId);
  assert.equal((await sku.get()).data()?.quantity, 0);

  const missingId = `${fixtureId}_missing_service`;
  await assert.rejects(service.recordCompletedServiceWithBill(visit(cust, [part('definitely-missing', 1)]), ownerId, cust, missingId), /no longer exists/);
  assert.equal((await admin.collection('serviceRecords').doc(missingId).get()).exists, false);
});

test('a no-filter visit preserves the previous cycle and a backdated entry preserves the latest visit', async () => {
  const priorDate = '2026-01-01';
  const cust = customer(`${fixtureId}_reminder_customer`, { lastServiceDate: priorDate, nextReminderDate: today });
  const ref = admin.collection('customers').doc(cust.id);
  await ref.set(cust);
  await service.recordCompletedServiceWithBill(visit(cust), ownerId, cust, `${fixtureId}_repair`);
  await service.recordCompletedServiceWithBill({ ...visit(cust), serviceDate: priorDate }, ownerId, cust, `${fixtureId}_historical`);
  const current = (await ref.get()).data() as Customer;
  assert.equal(current.lastServiceDate, today);
  assert.equal(current.reminderServiceDate, priorDate);
  assert.equal(isCurrentReminderCycle({ customerId: cust.id, lastServiceDate: priorDate, reminderDate: today } as any, current), true);
});

test('inventory import is atomic and its operation ID prevents replay', async () => {
  const sku = await inventory(`${fixtureId}_import_stock`, 1);
  const importId = `${fixtureId}_import`;
  const existing: ScannedItemSuggestion = { action: 'increment_existing', matchedItemId: sku.id, name: 'Fixture',
    quantity: 2, category: 'other', confidence: 'high' };
  const newPart: ScannedItemSuggestion = { action: 'add_new', name: 'Fixture new part', quantity: 1, category: 'other', confidence: 'high' };
  await assert.rejects(service.importScannedInventory([existing, newPart], ownerId, importId), /unit cost and selling price/);
  await assert.rejects(service.importScannedInventory([existing, { ...existing, matchedItemId: 'definitely-missing' }], ownerId, importId), /no longer exists/);
  assert.equal((await sku.get()).data()?.quantity, 1);
  const priced = { ...newPart, unitCost: 0, sellingPrice: 2 };
  await service.importScannedInventory([existing, priced], ownerId, importId);
  await service.importScannedInventory([existing, priced], ownerId, importId);
  assert.equal((await sku.get()).data()?.quantity, 3);
  assert.equal((await admin.collection('inventory').doc(`${importId}_1`).get()).data()?.unitCost, 0);
});

test('sample seed writes linked customers, services, and reminders in the same batch', async () => {
  const sampleOwner = `${ownerId}_${fixtureId}_seed`;
  await service.seedSampleData(sampleOwner);
  const customers = await admin.collection('customers').where('ownerId', '==', sampleOwner).get();
  assert.ok(customers.size > 0);
  const customerIds = new Set(customers.docs.map((snap) => snap.id));
  for (const name of ['serviceRecords', 'reminders']) {
    const rows = await admin.collection(name).where('ownerId', '==', sampleOwner).get();
    assert.equal(rows.size, customers.size);
    assert.ok(rows.docs.every((snap) => customerIds.has(snap.data().customerId)));
  }
});

test('provider receipts persist, deduplicate and retain the latest delivery status', async () => {
  const { processMetaWebhook } = await import('../src/server/metaWebhook.ts');
  const id = `${fixtureId}_receipt`;
  const attempt = admin.collection('messageAttempts').doc(`${id}_attempt`);
  await attempt.set({ ownerId, providerMessageId: id });
  const receipt = (status: string, timestamp: string) => ({ entry: [{ changes: [{ value: { statuses: [{ id, status, timestamp }] } }] }] });
  assert.equal((await processMetaWebhook(admin, receipt('delivered', '1796882400'))).processed, 1);
  assert.equal((await processMetaWebhook(admin, receipt('delivered', '1796882400'))).duplicates, 1);
  await processMetaWebhook(admin, receipt('read', '1796882400'));
  await processMetaWebhook(admin, receipt('sent', '1796882399'));
  const state = await admin.collection('messageDeliveryStatus').where('providerMessageId', '==', id).get();
  assert.equal(state.docs[0].data().status, 'read');
  assert.equal(state.docs[0].data().attemptId, attempt.id);
  assert.equal(state.docs[0].data().ownerId, ownerId);
});

test('scheduler stops a second dispatch after consent changes and preserves concurrent settings', async () => {
  const { runProductionDailyBatch } = await import('../src/server/productionScheduler.ts');
  const settings = admin.collection('settings').doc('app_settings');
  const customerIds = [0, 1].map((index) => `${fixtureId}_scheduled_${index}`);
  await settings.set({ ownerId, businessName: 'Before', ownerEmailConfirmed: false, scheduledProcessingEnabled: true });
  for (const [index, id] of customerIds.entries()) {
    const reminderId = `${fixtureId}_reminder_${index}`;
    await admin.collection('customers').doc(id).set(customer(id, {
      primaryPhone: `900000000${index + 1}`, whatsappConsent: true, lastServiceDate: today, nextReminderDate: today,
    }));
    await admin.collection('reminders').doc(reminderId).set({ id: reminderId, ownerId, customerId: id,
      lastServiceDate: today, reminderDate: today, status: 'due_today', messageStatus: 'not_sent' });
  }
  Object.assign(process.env, { WHATSAPP_ACCESS_TOKEN: 'emulator-only', WHATSAPP_PHONE_NUMBER_ID: '1234',
    WHATSAPP_TEMPLATE_NAME: 'fixture_template', WHATSAPP_APP_SECRET: 'fixture-secret-for-emulator',
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: 'fixture-verification-token-for-emulator' });
  const originalFetch = globalThis.fetch;
  let sends = 0;
  try {
    globalThis.fetch = async (url, request) => {
      assert.equal(new URL(String(url)).hostname, 'graph.facebook.com');
      assert.equal(JSON.parse(String(request?.body)).to, '919000000001');
      sends++;
      await admin.collection('customers').doc(customerIds[1]).update({ whatsappConsent: false });
      await settings.update({ businessName: 'Edited during send' });
      return new Response(JSON.stringify({ messages: [{ id: `${fixtureId}_provider` }] }));
    };
    const result = await runProductionDailyBatch(`${ownerId}_${fixtureId}`);
    assert.equal(result.messagesSent, 1);
    assert.equal(sends, 1);
    assert.equal((await settings.get()).data()?.businessName, 'Edited during send');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('deleteServiceRecord restores stock when requested and leaves stock untouched when disabled', async () => {
  const cust = customer(`${fixtureId}_del_stock_cust`);
  await admin.collection('customers').doc(cust.id).set(cust);
  const sku = await inventory(`${fixtureId}_del_stock_sku`, 5);

  const restoredVisitId = `${fixtureId}_del_srv_restore`;
  await service.recordCompletedServiceWithBill(visit(cust, [part(sku.id, 2)]), ownerId, cust, restoredVisitId);
  assert.equal((await sku.get()).data()?.quantity, 3);

  const restoredRes = await service.deleteServiceRecord(restoredVisitId, { restoreStock: true }, ownerId);
  assert.equal(restoredRes.deletedServiceId, restoredVisitId);
  assert.equal(restoredRes.restoredStock, true);
  assert.equal(restoredRes.restoredPartsCount, 1);
  assert.equal((await sku.get()).data()?.quantity, 5);
  assert.equal((await admin.collection('serviceRecords').doc(restoredVisitId).get()).exists, false);

  const noRestoreVisitId = `${fixtureId}_del_srv_keep`;
  await service.recordCompletedServiceWithBill(visit(cust, [part(sku.id, 2)]), ownerId, cust, noRestoreVisitId);
  assert.equal((await sku.get()).data()?.quantity, 3);

  const keepRes = await service.deleteServiceRecord(noRestoreVisitId, { restoreStock: false }, ownerId);
  assert.equal(keepRes.restoredStock, false);
  assert.equal(keepRes.restoredPartsCount, 0);
  assert.equal((await sku.get()).data()?.quantity, 3);
  assert.equal((await admin.collection('serviceRecords').doc(noRestoreVisitId).get()).exists, false);
});

test('deleteServiceRecord rolls back latest spun-filter visit to prior cycle and clears when none remain', async () => {
  const earlierDate = '2026-06-01';
  const earlierNext = today;
  const laterDate = today;
  const laterNext = '2099-03-01';
  const cust = customer(`${fixtureId}_del_cycle_cust`);
  const custRef = admin.collection('customers').doc(cust.id);
  await custRef.set(cust);

  const firstId = `${fixtureId}_del_cycle_1`;
  const secondId = `${fixtureId}_del_cycle_2`;
  await service.recordCompletedServiceWithBill(
    { ...visit(cust), serviceDate: earlierDate, nextReminderDate: earlierNext, filtersReplaced: 'Spun filter' },
    ownerId,
    cust,
    firstId
  );
  await service.recordCompletedServiceWithBill(
    { ...visit(cust), serviceDate: laterDate, nextReminderDate: laterNext, filtersReplaced: 'Spun filter' },
    ownerId,
    cust,
    secondId
  );

  // Deleting the latest spun-filter visit supersedes rem_${secondId} and restores the earlier cycle
  const rollbackRes = await service.deleteServiceRecord(secondId, { restoreStock: false }, ownerId);
  assert.equal(rollbackRes.reminderAction, 'rolled_back');
  assert.equal(rollbackRes.restoredReminderDate, earlierNext);

  const afterRollback = (await custRef.get()).data() as Customer;
  assert.equal(afterRollback.lastServiceDate, earlierDate);
  assert.equal(afterRollback.reminderServiceDate, earlierDate);
  assert.equal(afterRollback.nextReminderDate, earlierNext);
  assert.equal((await admin.collection('reminders').doc(`rem_${secondId}`).get()).data()?.status, 'superseded');

  const restoredReminders = await admin
    .collection('reminders')
    .where('customerId', '==', cust.id)
    .where('serviceRecordId', '==', firstId)
    .get();
  const activeRestored = restoredReminders.docs.find((d) => d.data().status !== 'superseded');
  assert.ok(activeRestored, 'Expected a freshly created active reminder for the previous cycle');
  assert.equal(activeRestored.data().status, 'due_today');
  assert.equal(activeRestored.data().reminderDate, earlierNext);

  // Deleting the only remaining visit clears lastServiceDate + reminder fields
  const clearRes = await service.deleteServiceRecord(firstId, { restoreStock: false }, ownerId);
  assert.equal(clearRes.reminderAction, 'cleared');
  const afterClear = (await custRef.get()).data() as Customer;
  assert.equal(afterClear.lastServiceDate, undefined);
  assert.equal(afterClear.nextReminderDate, undefined);
  assert.equal(afterClear.reminderServiceDate, undefined);
  assert.equal((await activeRestored.ref.get()).data()?.status, 'superseded');
});

test('deleteServiceRecord preserves active reminder cycle for backdated and no-filter visits', async () => {
  const cust = customer(`${fixtureId}_del_preserve_cust`);
  const custRef = admin.collection('customers').doc(cust.id);
  await custRef.set(cust);

  const activeCycleId = `${fixtureId}_del_active_cycle`;
  const repairId = `${fixtureId}_del_repair`;
  const backdatedId = `${fixtureId}_del_backdated`;
  const activeNext = '2099-04-01';

  await service.recordCompletedServiceWithBill(
    { ...visit(cust), serviceDate: '2026-08-01', nextReminderDate: activeNext, filtersReplaced: 'Spun filter' },
    ownerId,
    cust,
    activeCycleId
  );
  await service.recordCompletedServiceWithBill(
    { ...visit(cust), serviceDate: today },
    ownerId,
    cust,
    repairId
  );
  await service.recordCompletedServiceWithBill(
    { ...visit(cust), serviceDate: '2026-01-01', nextReminderDate: '2026-04-01', filtersReplaced: 'Spun filter' },
    ownerId,
    cust,
    backdatedId
  );

  const repairRes = await service.deleteServiceRecord(repairId, { restoreStock: false }, ownerId);
  assert.equal(repairRes.reminderAction, 'none');
  let latestCust = (await custRef.get()).data() as Customer;
  assert.equal(latestCust.lastServiceDate, '2026-08-01');
  assert.equal(latestCust.nextReminderDate, activeNext);
  assert.equal(latestCust.reminderServiceDate, '2026-08-01');

  const backdatedRes = await service.deleteServiceRecord(backdatedId, { restoreStock: false }, ownerId);
  assert.equal(backdatedRes.reminderAction, 'none');
  latestCust = (await custRef.get()).data() as Customer;
  assert.equal(latestCust.lastServiceDate, '2026-08-01');
  assert.equal(latestCust.nextReminderDate, activeNext);
  assert.equal((await admin.collection('reminders').doc(`rem_${activeCycleId}`).get()).data()?.status, 'upcoming');
});

test('deleteServiceRecord throws a clean error when the visit does not exist', async () => {
  await assert.rejects(
    service.deleteServiceRecord(`${fixtureId}_does_not_exist`, { restoreStock: true }, ownerId),
    /was not found/
  );
});
