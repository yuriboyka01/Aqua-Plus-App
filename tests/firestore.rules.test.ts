import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-aquaplus-service';
const OWNER_EMAIL = 'nisanth.t9c@gmail.com';
const OWNER_ID = 'aquaplus-business';
let testEnv: RulesTestEnvironment;

function ownerDb() {
  return testEnv.authenticatedContext('authorized-owner', {
    email: OWNER_EMAIL,
    email_verified: true,
  }).firestore();
}

function unverifiedOwnerDb() {
  return testEnv.authenticatedContext('unverified-owner', {
    email: OWNER_EMAIL,
    email_verified: false,
  }).firestore();
}

function validCustomer(id: string, isSampleData = false) {
  return {
    id,
    customerId: isSampleData ? 'AP-SAMPLE' : 'AP-REAL',
    fullName: 'Rules Test Customer',
    primaryPhone: '9876543210',
    status: 'active',
    ownerId: OWNER_ID,
    isSampleData,
    createdAt: '2026-10-19T00:00:00.000Z',
    updatedAt: '2026-10-19T00:00:00.000Z',
  };
}

function validServiceRecord(id: string, customerId: string, isSampleData = false) {
  return {
    id,
    customerId,
    serviceDate: '2026-10-01',
    serviceCategory: 'Routine Filter Change',
    serviceCharge: 100,
    partsCharge: 50,
    totalAmount: 150,
    ownerId: OWNER_ID,
    isSampleData,
    createdAt: '2026-10-19T00:00:00.000Z',
    updatedAt: '2026-10-19T00:00:00.000Z',
  };
}

function validWholesaleSale(id: string, isSampleData = false) {
  return {
    id,
    billNumber: isSampleData ? 'WS-261019-SAMP' : 'WS-261019-REAL',
    saleDate: '2026-10-19',
    technicianName: 'Karthik RO Tech',
    technicianPhone: '9842112233',
    items: [
      {
        itemId: 'inv_spun_1',
        itemName: '5u PP Spun Filter',
        category: 'spun_filter',
        quantity: 5,
        unitPrice: 100,
        lineTotal: 500,
      },
    ],
    totalUnits: 5,
    subtotal: 500,
    isCustomTotal: false,
    totalAmount: 500,
    paymentStatus: 'Pending',
    isSampleData,
    ownerId: OWNER_ID,
    createdAt: '2026-10-19T00:00:00.000Z',
    updatedAt: '2026-10-19T00:00:00.000Z',
  };
}

function validCustomerBill(id: string, customerId?: string, isSampleData = false) {
  return {
    id,
    billNumber: isSampleData ? 'CB-261019-SAMP' : 'CB-261019-REAL',
    billDate: '2026-10-19',
    ...(customerId !== undefined ? { customerId } : {}),
    customerName: customerId ? 'Rules Test Customer' : 'Walk-in Counter Customer',
    customerPhone: '9876543210',
    items: [
      {
        itemType: 'part',
        itemId: 'inv_spun_1',
        itemName: '5u PP Spun Filter',
        category: 'spun_filter',
        quantity: 2,
        unitPrice: 120,
        lineTotal: 240,
      },
    ],
    totalUnits: 2,
    subtotal: 240,
    isCustomTotal: false,
    totalAmount: 240,
    paymentStatus: 'Paid',
    isSampleData,
    ownerId: OWNER_ID,
    createdAt: '2026-10-19T00:00:00.000Z',
    updatedAt: '2026-10-19T00:00:00.000Z',
  };
}

function validReminder(id: string, customerId: string, isSampleData = false) {
  return {
    id,
    customerId,
    reminderDate: '2026-10-01',
    status: 'overdue',
    messageStatus: 'not_sent',
    ownerId: OWNER_ID,
    isSampleData,
    createdAt: '2026-10-19T00:00:00.000Z',
    updatedAt: '2026-10-19T00:00:00.000Z',
  };
}

before(async () => {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (!emulatorHost) {
    throw new Error('Firestore rules tests must run through the local Firebase Emulator, not production.');
  }
  const [host, portValue] = emulatorHost.split(':');
  const port = Number(portValue);
  if (!host || !Number.isInteger(port) || port <= 0) {
    throw new Error(`Unexpected FIRESTORE_EMULATOR_HOST value: ${emulatorHost}`);
  }
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host,
      port,
      rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
    },
  });
});

after(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'customers', 'c-real'), validCustomer('c-real'));
    await setDoc(doc(db, 'customers', 'c-sample'), validCustomer('c-sample', true));
    await setDoc(doc(db, 'serviceRecords', 's-real'), validServiceRecord('s-real', 'c-real'));
    await setDoc(doc(db, 'serviceRecords', 's-sample'), validServiceRecord('s-sample', 'c-sample', true));
    await setDoc(doc(db, 'reminders', 'r-real'), validReminder('r-real', 'c-real'));
    await setDoc(doc(db, 'reminders', 'r-sample'), validReminder('r-sample', 'c-sample', true));
    await setDoc(doc(db, 'messageAttempts', 'm-real'), {
      id: 'm-real',
      customerId: 'c-real',
      idempotencyKey: 'c-real_s-real_2026-10-01_whatsapp',
      ownerId: OWNER_ID,
    });
    await setDoc(doc(db, 'wholesaleSales', 'ws-real'), validWholesaleSale('ws-real', false));
    await setDoc(doc(db, 'wholesaleSales', 'ws-sample'), validWholesaleSale('ws-sample', true));
    await setDoc(doc(db, 'customerBills', 'cb-real'), validCustomerBill('cb-real', 'c-real', false));
    await setDoc(doc(db, 'customerBills', 'cb-walkin'), validCustomerBill('cb-walkin', undefined, false));
  });
});

test('unauthenticated clients cannot read customer records', async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, 'customers', 'c-real')));
});

test('non-allowlisted users cannot read customer records', async () => {
  const db = testEnv.authenticatedContext('attacker', {
    email: 'attacker@example.com',
    email_verified: true,
  }).firestore();
  await assertFails(getDoc(doc(db, 'customers', 'c-real')));
});

test('allowlisted accounts must have verified email addresses', async () => {
  await assertFails(getDoc(doc(unverifiedOwnerDb(), 'customers', 'c-real')));
});

test('verified allowlisted owner can read existing business records', async () => {
  await assertSucceeds(getDoc(doc(ownerDb(), 'customers', 'c-real')));
});

test('valid owner updates to real customer, service, and reminder records remain allowed', async () => {
  const db = ownerDb();
  await assertSucceeds(updateDoc(doc(db, 'customers', 'c-real'), { fullName: 'Updated Test Customer' }));
  await assertSucceeds(updateDoc(doc(db, 'serviceRecords', 's-real'), { serviceCharge: 125, partsCharge: 50, totalAmount: 175 }));
  await assertSucceeds(updateDoc(doc(db, 'reminders', 'r-real'), { status: 'paused' }));
});

test('customer updates reject unknown fields', async () => {
  await assertFails(updateDoc(doc(ownerDb(), 'customers', 'c-real'), {
    extraMaliciousAdminFlag: true,
  }));
});

test('all service charge fields must be numeric, non-negative, and within the cap', async () => {
  const db = ownerDb();
  const serviceRef = doc(db, 'serviceRecords', 's-real');
  await assertFails(updateDoc(serviceRef, { serviceCharge: -1 }));
  await assertFails(updateDoc(serviceRef, { partsCharge: -1 }));
  await assertFails(updateDoc(serviceRef, { totalAmount: -1 }));
  await assertFails(updateDoc(serviceRef, { serviceCharge: 1_000_001 }));
  await assertFails(updateDoc(serviceRef, { partsCharge: 1_000_001 }));
  await assertFails(updateDoc(serviceRef, { totalAmount: 1_000_001 }));
  await assertFails(updateDoc(serviceRef, { serviceCharge: '100' }));
  await assertSucceeds(updateDoc(serviceRef, { serviceCharge: 125 }));
});

test('owners cannot hard-delete real customers or reminders', async () => {
  const db = ownerDb();
  await assertFails(deleteDoc(doc(db, 'customers', 'c-real')));
  await assertFails(deleteDoc(doc(db, 'reminders', 'r-real')));
});

test('authorized owners can delete both real and sample service records while unauthorized users cannot', async () => {
  const db = ownerDb();
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const attackerDb = testEnv.authenticatedContext('attacker', {
    email: 'attacker@example.com',
    email_verified: true,
  }).firestore();

  await assertFails(deleteDoc(doc(unauthDb, 'serviceRecords', 's-real')));
  await assertFails(deleteDoc(doc(attackerDb, 'serviceRecords', 's-real')));
  await assertFails(deleteDoc(doc(unverifiedOwnerDb(), 'serviceRecords', 's-real')));
  await assertSucceeds(deleteDoc(doc(db, 'serviceRecords', 's-real')));
  await assertSucceeds(deleteDoc(doc(db, 'serviceRecords', 's-sample')));
});

test('owners cannot promote real records to sample data to bypass delete protection', async () => {
  const db = ownerDb();
  await assertFails(updateDoc(doc(db, 'customers', 'c-real'), { isSampleData: true }));
  await assertFails(updateDoc(doc(db, 'serviceRecords', 's-real'), { isSampleData: true }));
  await assertFails(updateDoc(doc(db, 'reminders', 'r-real'), { isSampleData: true }));
  await assertFails(deleteDoc(doc(db, 'customers', 'c-real')));
  await assertFails(deleteDoc(doc(db, 'reminders', 'r-real')));
});

test('owners can delete explicitly marked sample records', async () => {
  const db = ownerDb();
  await assertSucceeds(deleteDoc(doc(db, 'customers', 'c-sample')));
  await assertSucceeds(deleteDoc(doc(db, 'reminders', 'r-sample')));
});

test('audit events are append-only and cannot be updated or deleted', async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'auditEvents', 'audit-real'), {
      id: 'audit-real',
      action: 'SERVICE_RECORDED',
      details: 'Recorded service visit',
      entityType: 'ServiceRecord',
      entityId: 's-real',
      ownerId: OWNER_ID,
      timestamp: '2026-10-19T00:00:00.000Z',
    });
  });
  const db = ownerDb();
  await assertFails(updateDoc(doc(db, 'auditEvents', 'audit-real'), { details: 'tampered' }));
  await assertFails(deleteDoc(doc(db, 'auditEvents', 'audit-real')));
});

test('message-attempt history is append-only', async () => {
  const db = ownerDb();
  await assertFails(updateDoc(doc(db, 'messageAttempts', 'm-real'), { status: 'failed' }));
  await assertFails(deleteDoc(doc(db, 'messageAttempts', 'm-real')));
});

test('a superseded reminder cannot be reopened', async () => {
  const db = ownerDb();
  const reminderRef = doc(db, 'reminders', 'r-real');
  await assertSucceeds(updateDoc(reminderRef, { status: 'superseded' }));
  await assertFails(updateDoc(reminderRef, { status: 'overdue' }));
});

test('a service record must reference an existing customer', async () => {
  const db = ownerDb();
  await assertFails(setDoc(doc(db, 'serviceRecords', 's-ghost'), validServiceRecord('s-ghost', 'missing-customer')));
});

test('allowlisted owner can list collections without query filters', async () => {
  const db = ownerDb();
  await assertSucceeds(getDocs(collection(db, 'customers')));
  await assertSucceeds(getDocs(collection(db, 'serviceRecords')));
  await assertSucceeds(getDocs(collection(db, 'reminders')));
  await assertSucceeds(getDocs(collection(db, 'messageAttempts')));
  await assertSucceeds(getDocs(collection(db, 'ownerReports')));
  await assertSucceeds(getDocs(collection(db, 'auditEvents')));
});

test('unauthenticated or non-allowlisted clients cannot list collections', async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDocs(collection(unauthDb, 'customers')));
  await assertFails(getDocs(collection(unauthDb, 'serviceRecords')));

  const attackerDb = testEnv.authenticatedContext('attacker', {
    email: 'attacker@example.com',
    email_verified: true,
  }).firestore();
  await assertFails(getDocs(collection(attackerDb, 'customers')));
  await assertFails(getDocs(collection(attackerDb, 'serviceRecords')));
  await assertFails(getDocs(collection(attackerDb, 'wholesaleSales')));
  await assertFails(getDocs(collection(attackerDb, 'customerBills')));
});

test('serviceRecords support optional billNumber and partsUsed with validation bounds', async () => {
  const db = ownerDb();
  const validParts = [
    {
      itemId: 'inv_spun_1',
      itemName: '5u PP Spun Filter',
      quantity: 2,
      unitPrice: 120,
      lineTotal: 240,
    },
  ];

  await assertSucceeds(
    setDoc(doc(db, 'serviceRecords', 's-billed'), {
      ...validServiceRecord('s-billed', 'c-real'),
      billNumber: 'SV-261001-REAL',
      partsUsed: validParts,
      partsCharge: 240,
      totalAmount: 340,
    })
  );

  await assertSucceeds(
    updateDoc(doc(db, 'serviceRecords', 's-real'), {
      billNumber: 'SV-261001-UPDT',
      partsUsed: validParts,
    })
  );

  // Rejects oversized billNumber (>40 chars), non-string billNumber, and non-list or >50 partsUsed
  await assertFails(
    updateDoc(doc(db, 'serviceRecords', 's-real'), {
      billNumber: 'B'.repeat(41),
    })
  );
  await assertFails(
    updateDoc(doc(db, 'serviceRecords', 's-real'), {
      billNumber: 12345,
    })
  );
  await assertFails(
    updateDoc(doc(db, 'serviceRecords', 's-real'), {
      partsUsed: 'not-a-list',
    })
  );
  await assertFails(
    updateDoc(doc(db, 'serviceRecords', 's-real'), {
      partsUsed: Array.from({ length: 51 }, (_, idx) => ({
        itemId: `p_${idx}`,
        itemName: `Part ${idx}`,
        quantity: 1,
        unitPrice: 10,
        lineTotal: 10,
      })),
    })
  );
});

test('authorized owners can create, update, and delete both real and sample wholesale bills', async () => {
  const db = ownerDb();
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const attackerDb = testEnv.authenticatedContext('attacker', {
    email: 'attacker@example.com',
    email_verified: true,
  }).firestore();

  await assertSucceeds(getDoc(doc(db, 'wholesaleSales', 'ws-real')));
  await assertSucceeds(getDocs(collection(db, 'wholesaleSales')));
  await assertSucceeds(setDoc(doc(db, 'wholesaleSales', 'ws-new'), validWholesaleSale('ws-new', false)));
  await assertSucceeds(updateDoc(doc(db, 'wholesaleSales', 'ws-new'), { paymentStatus: 'Paid' }));

  // Immutable guards
  await assertFails(updateDoc(doc(db, 'wholesaleSales', 'ws-new'), { ownerId: 'other-owner' }));
  await assertFails(updateDoc(doc(db, 'wholesaleSales', 'ws-new'), { isSampleData: true }));

  // Unauthorized delete is rejected; owner can delete both real and sample wholesale bills
  await assertFails(deleteDoc(doc(unauthDb, 'wholesaleSales', 'ws-real')));
  await assertFails(deleteDoc(doc(attackerDb, 'wholesaleSales', 'ws-real')));
  await assertFails(deleteDoc(doc(unverifiedOwnerDb(), 'wholesaleSales', 'ws-real')));
  await assertSucceeds(deleteDoc(doc(db, 'wholesaleSales', 'ws-real')));
  await assertSucceeds(deleteDoc(doc(db, 'wholesaleSales', 'ws-sample')));
  await assertSucceeds(deleteDoc(doc(db, 'wholesaleSales', 'ws-new')));
});

test('customerBills allow authorized owner CRUD and enforce linked customerId ownership', async () => {
  const db = ownerDb();

  // Read & list
  await assertSucceeds(getDoc(doc(db, 'customerBills', 'cb-real')));
  await assertSucceeds(getDoc(doc(db, 'customerBills', 'cb-walkin')));
  await assertSucceeds(getDocs(collection(db, 'customerBills')));

  // Create linked customer bill and walk-in customer bill
  await assertSucceeds(setDoc(doc(db, 'customerBills', 'cb-created-linked'), validCustomerBill('cb-created-linked', 'c-real')));
  await assertSucceeds(setDoc(doc(db, 'customerBills', 'cb-created-walkin'), validCustomerBill('cb-created-walkin')));

  // Linked customerId must reference an existing customer
  await assertFails(setDoc(doc(db, 'customerBills', 'cb-ghost-cust'), validCustomerBill('cb-ghost-cust', 'missing-customer')));
  await assertFails(setDoc(doc(db, 'customerBills', 'cb-empty-cust'), validCustomerBill('cb-empty-cust', '')));
  await assertFails(updateDoc(doc(db, 'customerBills', 'cb-real'), { customerId: 'missing-customer' }));

  // Update paymentStatus succeeds; unlisted field / immutable ownerId / isSampleData changes fail
  await assertSucceeds(updateDoc(doc(db, 'customerBills', 'cb-real'), { paymentStatus: 'Pending' }));
  await assertFails(updateDoc(doc(db, 'customerBills', 'cb-real'), { extraAdminField: true }));
  await assertFails(updateDoc(doc(db, 'customerBills', 'cb-real'), { ownerId: 'other-owner' }));
  await assertFails(updateDoc(doc(db, 'customerBills', 'cb-real'), { isSampleData: true }));

  // Owner can delete customer bills
  await assertSucceeds(deleteDoc(doc(db, 'customerBills', 'cb-real')));
  await assertSucceeds(deleteDoc(doc(db, 'customerBills', 'cb-walkin')));
});

test('unauthenticated, non-allowlisted, and unverified users are denied access to customerBills', async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const attackerDb = testEnv.authenticatedContext('attacker', {
    email: 'attacker@example.com',
    email_verified: true,
  }).firestore();
  const unverifiedDb = unverifiedOwnerDb();

  for (const clientDb of [unauthDb, attackerDb, unverifiedDb]) {
    await assertFails(getDoc(doc(clientDb, 'customerBills', 'cb-real')));
    await assertFails(getDocs(collection(clientDb, 'customerBills')));
    await assertFails(setDoc(doc(clientDb, 'customerBills', 'cb-unauth-create'), validCustomerBill('cb-unauth-create')));
    await assertFails(updateDoc(doc(clientDb, 'customerBills', 'cb-real'), { paymentStatus: 'Pending' }));
    await assertFails(deleteDoc(doc(clientDb, 'customerBills', 'cb-real')));
  }
});
