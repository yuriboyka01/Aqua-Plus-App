import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  Customer,
  CustomerBill,
  CustomerBillInput,
  CustomerBillLineItem,
  ServicePartLineItem,
  ServiceRecord,
  validateCustomerBill,
} from '../src/types';
import { buildCompletedServiceWrites } from '../src/services/dbService';
import { hasSpunFilterChanged } from '../src/utils/businessLogic';
import {
  formatBillText,
  generateBillPdf,
  normalizeCustomerBill,
  normalizeServiceVisitBill,
} from '../src/utils/billGenerator';

function createLineItem(overrides: Partial<CustomerBillLineItem> = {}): CustomerBillLineItem {
  const quantity = overrides.quantity ?? 1;
  const unitPrice = overrides.unitPrice ?? 150;
  return {
    itemType: 'part',
    itemId: 'inv_sample_spun_5u',
    itemName: '5µ PP Spun Filter Cartridge (10-inch)',
    category: 'spun_filter',
    quantity,
    unitPrice,
    lineTotal: overrides.lineTotal ?? quantity * unitPrice,
    ...overrides,
  };
}

function createValidCustomerBillInput(overrides: Partial<CustomerBillInput> = {}): CustomerBillInput {
  const items = overrides.items ?? [
    createLineItem({
      itemType: 'part',
      itemId: 'inv_sample_spun_5u',
      itemName: '5µ PP Spun Filter Cartridge',
      category: 'spun_filter',
      quantity: 2,
      unitPrice: 120,
      lineTotal: 240,
    }),
    createLineItem({
      itemType: 'service',
      itemId: undefined,
      category: undefined,
      itemName: 'RO Pressure Check & Sanitization',
      quantity: 1,
      unitPrice: 350,
      lineTotal: 350,
    }),
    createLineItem({
      itemType: 'custom',
      itemId: undefined,
      category: undefined,
      itemName: 'TDS Calibration & Pipe Fitting',
      quantity: 1,
      unitPrice: 110,
      lineTotal: 110,
    }),
  ];
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);

  return {
    billDate: '2026-12-05',
    customerId: 'cust_101',
    customerName: 'R. Murugesan',
    customerPhone: '9842145670',
    customerAddress: '14/B, Alagappan Nagar, Thirunagar, Madurai',
    items,
    totalUnits,
    subtotal,
    isCustomTotal: false,
    totalAmount: subtotal,
    paymentStatus: 'Paid',
    notes: 'Counter pickup & installation',
    ...overrides,
  };
}

function makeCustomer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: 'cust_101',
    customerId: 'AP-1001',
    fullName: 'R. Murugesan',
    primaryPhone: '9842145670',
    address: '14/B, Alagappan Nagar, Thirunagar',
    locality: 'Thirunagar',
    purifierBrand: 'Kent RO',
    registrationDate: '2024-03-10',
    whatsappConsent: true,
    status: 'active',
    ownerId: 'aquaplus-business',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('Customer Bill Validation (validateCustomerBill)', () => {
  test('accepts linked customer bill with part, service, and custom line items', () => {
    const input = createValidCustomerBillInput();
    const res = validateCustomerBill(input);

    assert.equal(res.isValid, true);
    assert.deepEqual(res.errors, {});
  });

  test('accepts walk-in customer bill without customerId, phone, address, or notes at max boundary limits', () => {
    const maxItems: CustomerBillLineItem[] = Array.from({ length: 50 }, (_, idx) =>
      createLineItem({
        itemType: idx % 3 === 0 ? 'part' : idx % 3 === 1 ? 'service' : 'custom',
        itemId: idx % 3 === 0 ? `inv_${idx}` : undefined,
        category: idx % 3 === 0 ? 'other' : undefined,
        itemName: 'X'.repeat(120),
        quantity: 1,
        unitPrice: idx === 0 ? 1000000 : 0,
        lineTotal: idx === 0 ? 1000000 : 0,
      })
    );

    const walkIn = createValidCustomerBillInput({
      customerId: undefined,
      customerName: `  ${'C'.repeat(120)}  `,
      customerPhone: '9'.repeat(20),
      customerAddress: 'A'.repeat(300),
      items: maxItems,
      totalUnits: 50,
      subtotal: 1000000,
      isCustomTotal: true,
      totalAmount: 10000000,
      notes: 'N'.repeat(500),
    });

    const res = validateCustomerBill(walkIn);
    assert.equal(res.isValid, true);
    assert.deepEqual(res.errors, {});
  });

  test('rejects invalid customerName, customerPhone, customerAddress, billDate, and notes boundaries', () => {
    for (const badName of [undefined, '', '   \t\n ', 'N'.repeat(121)]) {
      const res = validateCustomerBill(createValidCustomerBillInput({ customerName: badName }));
      assert.equal(res.isValid, false);
      assert.ok(res.errors.customerName);
    }

    const longPhone = validateCustomerBill(createValidCustomerBillInput({ customerPhone: '9'.repeat(21) }));
    assert.equal(longPhone.isValid, false);
    assert.match(longPhone.errors.customerPhone || '', /20/);

    const longAddress = validateCustomerBill(createValidCustomerBillInput({ customerAddress: 'A'.repeat(301) }));
    assert.equal(longAddress.isValid, false);
    assert.match(longAddress.errors.customerAddress || '', /300/);

    for (const badDate of [undefined, '', '05-12-2026', '2026/12/05', '2026-12-05T10:00:00Z']) {
      const res = validateCustomerBill(createValidCustomerBillInput({ billDate: badDate }));
      assert.equal(res.isValid, false, `Expected billDate "${String(badDate)}" to fail`);
      assert.ok(res.errors.billDate);
    }

    const longNotes = validateCustomerBill(createValidCustomerBillInput({ notes: 'N'.repeat(501) }));
    assert.equal(longNotes.isValid, false);
    assert.match(longNotes.errors.notes || '', /500/);
  });

  test('rejects invalid items list, itemType, itemName, quantity, unitPrice, and totalAmount', () => {
    assert.equal(validateCustomerBill(createValidCustomerBillInput({ items: undefined })).isValid, false);
    assert.equal(validateCustomerBill(createValidCustomerBillInput({ items: [] })).isValid, false);

    const tooManyItems = Array.from({ length: 51 }, (_, idx) =>
      createLineItem({ itemType: 'custom', itemId: undefined, itemName: `Line ${idx}` })
    );
    const overLimit = validateCustomerBill(createValidCustomerBillInput({ items: tooManyItems }));
    assert.equal(overLimit.isValid, false);
    assert.match(overLimit.errors.items || '', /50/);

    const badType = validateCustomerBill(
      createValidCustomerBillInput({
        items: [createLineItem({ itemType: 'invalid' as any })],
      })
    );
    assert.equal(badType.isValid, false);
    assert.match(badType.errors.items || '', /part, service, or custom/i);

    for (const badItemName of ['', '   ', 'I'.repeat(121)]) {
      const res = validateCustomerBill(
        createValidCustomerBillInput({
          items: [createLineItem({ itemName: badItemName })],
        })
      );
      assert.equal(res.isValid, false);
      assert.ok(res.errors.items);
    }

    for (const badQty of [0, -2, 1.5, Number.NaN]) {
      const res = validateCustomerBill(
        createValidCustomerBillInput({
          items: [createLineItem({ quantity: badQty })],
        })
      );
      assert.equal(res.isValid, false);
      assert.ok(res.errors.items);
    }

    for (const badUnitPrice of [-1, Number.NaN, 1000001]) {
      const res = validateCustomerBill(
        createValidCustomerBillInput({
          items: [createLineItem({ unitPrice: badUnitPrice })],
        })
      );
      assert.equal(res.isValid, false);
      assert.ok(res.errors.items);
    }

    for (const badTotal of [undefined, -1, Number.NaN, 10000001]) {
      const res = validateCustomerBill(createValidCustomerBillInput({ totalAmount: badTotal as number }));
      assert.equal(res.isValid, false);
      assert.ok(res.errors.totalAmount);
    }
  });

  test('firestore.rules defines customerBills schema and ownership checks', () => {
    const rulesContent = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
    assert.match(rulesContent, /function isValidCustomerBill\(data\)/);
    assert.match(rulesContent, /match \/customerBills\/\{billId\}/);

    const hasOnlyMatch = rulesContent.match(
      /isValidCustomerBill[\s\S]*?data\.keys\(\)\.hasOnly\(\[([\s\S]*?)\]\)/
    );
    assert.ok(hasOnlyMatch, 'isValidCustomerBill must define data.keys().hasOnly([...])');
    const rawFields = hasOnlyMatch[1]
      .split(',')
      .map((s) => s.trim().replace(/['"]/g, ''))
      .filter(Boolean);

    assert.equal(rawFields.length, 18);
    assert.deepEqual(
      [...rawFields].sort(),
      [
        'billDate',
        'billNumber',
        'createdAt',
        'customerAddress',
        'customerId',
        'customerName',
        'customerPhone',
        'id',
        'isCustomTotal',
        'isSampleData',
        'items',
        'notes',
        'ownerId',
        'paymentStatus',
        'subtotal',
        'totalAmount',
        'totalUnits',
        'updatedAt',
      ]
    );
  });
});

describe('buildCompletedServiceWrites (SV billNumber, partsUsed, spun-filter reminder)', () => {
  test('generates SV-YYMMDD-XXXX billNumber, preserves partsUsed, and creates reminder when spun filter changed', () => {
    const cust = makeCustomer({ nextReminderDate: '2026-11-01' });
    const partsUsed: ServicePartLineItem[] = [
      {
        itemId: 'inv_spun',
        itemName: '5µ PP Spun Filter Cartridge',
        quantity: 1,
        unitPrice: 120,
        lineTotal: 120,
      },
      {
        itemId: 'inv_cto',
        itemName: 'Carbon Block Filter',
        quantity: 1,
        unitPrice: 290,
        lineTotal: 290,
      },
    ];
    const inventory = [
      { id: 'inv_spun', category: 'spun_filter' as const },
      { id: 'inv_cto', category: 'carbon_block' as const },
    ];
    assert.equal(hasSpunFilterChanged(partsUsed, inventory, ''), true);

    const writes = buildCompletedServiceWrites(
      {
        customerId: cust.id,
        customerName: cust.fullName,
        customerPhone: cust.primaryPhone,
        customerAddress: cust.address,
        serviceDate: '2026-12-05',
        serviceCategory: 'Routine Filter Change',
        workPerformed: 'Replaced spun and carbon block',
        filtersReplaced: '5µ PP Spun Filter Cartridge, Carbon Block Filter',
        partsUsed,
        serviceCharge: 350,
        partsCharge: 410,
        totalAmount: 760,
        paymentStatus: 'Paid',
        recommendedIntervalDays: 90,
        calculatedNextReminderDate: '2027-03-05',
        nextReminderDate: '2027-03-05',
        isDateOverridden: false,
        internalNotes: undefined,
        ownerId: 'aquaplus-business',
      },
      'aquaplus-business',
      cust,
      { serviceId: 'srv_m9x_ab12', reminderId: 'rem_m9x_cd34', nowIso: '2026-12-05T08:00:00.000Z' }
    );

    assert.equal(writes.newServiceRecord.billNumber, 'SV-261205-AB12');
    assert.deepEqual(writes.newServiceRecord.partsUsed, partsUsed);
    assert.equal('internalNotes' in writes.newServiceRecord, false);
    assert.equal(writes.shouldUpdateReminders, true);
    assert.equal(writes.customerUpdate.nextReminderDate, '2027-03-05');
    assert.equal(writes.newReminder?.id, 'rem_m9x_cd34');
    assert.equal(writes.newReminder?.serviceRecordId, 'srv_m9x_ab12');
    assert.equal(writes.newReminder?.reminderDate, '2027-03-05');
  });

  test('preserves explicit billNumber and leaves existing reminder untouched when no spun filter was changed', () => {
    const cust = makeCustomer({ nextReminderDate: '2027-01-20' });
    const partsUsed: ServicePartLineItem[] = [
      {
        itemId: 'inv_mem',
        itemName: '75 GPD RO Membrane',
        quantity: 1,
        unitPrice: 1450,
        lineTotal: 1450,
      },
    ];
    const inventory = [{ id: 'inv_mem', category: 'ro_membrane' as const }];
    assert.equal(hasSpunFilterChanged(partsUsed, inventory, '75 GPD RO Membrane'), false);

    const writes = buildCompletedServiceWrites(
      {
        billNumber: 'SV-261205-CUST',
        customerId: cust.id,
        customerName: cust.fullName,
        customerPhone: cust.primaryPhone,
        serviceDate: '2026-12-05',
        serviceCategory: 'RO Membrane Replacement',
        workPerformed: 'Replaced RO membrane only',
        filtersReplaced: '75 GPD RO Membrane',
        partsUsed,
        serviceCharge: 400,
        partsCharge: 1450,
        totalAmount: 1850,
        paymentStatus: 'Pending',
        ownerId: 'aquaplus-business',
      },
      'aquaplus-business',
      cust,
      { serviceId: 'srv_m9x_9999', nowIso: '2026-12-05T08:30:00.000Z' }
    );

    assert.equal(writes.newServiceRecord.billNumber, 'SV-261205-CUST');
    assert.deepEqual(writes.newServiceRecord.partsUsed, partsUsed);
    assert.equal(writes.shouldUpdateReminders, false);
    assert.equal(writes.newReminder, null);
    assert.equal('nextReminderDate' in writes.customerUpdate, false);
  });
});

describe('billGenerator.ts (normalization, WhatsApp text, and PDF generation)', () => {
  test('normalizeCustomerBill maps part/service/custom lines and computes subtotal accurately', () => {
    const bill: CustomerBill = {
      id: 'cb_test_1',
      billNumber: 'CB-261205-T001',
      billDate: '2026-12-05',
      customerId: 'cust_101',
      customerName: 'R. Murugesan',
      customerPhone: '9842145670',
      customerAddress: '14/B, Thirunagar, Madurai',
      items: [
        {
          itemType: 'part',
          itemId: 'inv_spun',
          itemName: '5µ PP Spun Filter',
          category: 'spun_filter',
          quantity: 2,
          unitPrice: 120,
          lineTotal: 240,
        },
        {
          itemType: 'service',
          itemName: 'Installation Labour',
          quantity: 1,
          unitPrice: 300,
          lineTotal: 300,
        },
        {
          itemType: 'custom',
          itemName: 'Connector Tube',
          quantity: 1,
          unitPrice: 60,
          lineTotal: 60,
        },
      ],
      totalUnits: 4,
      subtotal: 600,
      isCustomTotal: true,
      totalAmount: 550,
      paymentStatus: 'Partial',
      notes: 'Festival discount ₹50',
      ownerId: 'aquaplus-business',
      createdAt: '2026-12-05T05:00:00.000Z',
      updatedAt: '2026-12-05T05:00:00.000Z',
    };

    const normalized = normalizeCustomerBill(bill);
    assert.equal(normalized.billKind, 'customer_bill');
    assert.equal(normalized.billNumber, 'CB-261205-T001');
    assert.equal(normalized.lines.length, 3);
    assert.deepEqual(
      normalized.lines.map((l) => l.typeLabel),
      ['Part', 'Service', 'Custom']
    );
    assert.equal(normalized.subtotal, 600);
    assert.equal(normalized.isCustomTotal, true);
    assert.equal(normalized.totalAmount, 550);
    assert.equal(normalized.paymentStatus, 'Partial');
    assert.equal(normalized.notes, 'Festival discount ₹50');
  });

  test('normalizeServiceVisitBill handles itemized partsUsed and legacy filtersReplaced/partsCharge', () => {
    const itemizedRecord: ServiceRecord = {
      id: 'srv_itemized_ab12',
      customerId: 'cust_101',
      customerName: 'S. Meenakshi',
      customerPhone: '9443218765',
      customerAddress: '28, KK Nagar',
      serviceDate: '2026-12-05',
      serviceCategory: 'Routine Filter Change',
      workPerformed: 'Replaced spun and inline sediment filter',
      partsUsed: [
        { itemId: 'inv_1', itemName: 'Spun Filter', quantity: 2, unitPrice: 120, lineTotal: 240 },
        { itemId: 'inv_2', itemName: 'Inline Sediment', quantity: 1, unitPrice: 260, lineTotal: 260 },
      ],
      serviceCharge: 350,
      partsCharge: 500,
      totalAmount: 800, // discounted vs 850 subtotal
      paymentStatus: 'Paid',
      technicianNotes: 'Output TDS 42 ppm',
      nextReminderDate: '2027-03-05',
      internalNotes: 'Customer paid via UPI',
      ownerId: 'aquaplus-business',
      createdAt: '2026-12-05T05:00:00.000Z',
      updatedAt: '2026-12-05T05:00:00.000Z',
    };

    const itemized = normalizeServiceVisitBill(itemizedRecord);
    assert.equal(itemized.billKind, 'service_visit');
    assert.equal(itemized.billNumber, 'SV-261205-AB12'); // fallback derived from serviceDate & id
    assert.equal(itemized.lines.length, 3);
    assert.equal(itemized.lines[0].typeLabel, 'Service');
    assert.equal(itemized.lines[1].description, 'Spun Filter');
    assert.equal(itemized.lines[1].quantity, 2);
    assert.equal(itemized.subtotal, 850);
    assert.equal(itemized.isCustomTotal, true);
    assert.equal(itemized.totalAmount, 800);

    const legacyRecord: ServiceRecord = {
      id: 'srv_legacy_9876',
      billNumber: 'SV-261120-LEG1',
      customerId: 'cust_102',
      customerName: 'P. Anandhan',
      customerPhone: '9944087654',
      serviceDate: '2026-11-20',
      serviceCategory: 'Pre-Filter Service',
      workPerformed: 'Cleaned housing and changed spun filter',
      filtersReplaced: '5" PP Spun Filter, O-Ring',
      serviceCharge: 300,
      partsCharge: 180,
      totalAmount: 480,
      paymentStatus: 'Pending',
      ownerId: 'aquaplus-business',
      createdAt: '2026-11-20T05:00:00.000Z',
      updatedAt: '2026-11-20T05:00:00.000Z',
    };

    const legacy = normalizeServiceVisitBill(legacyRecord);
    assert.equal(legacy.billNumber, 'SV-261120-LEG1');
    assert.equal(legacy.lines.length, 2);
    assert.equal(legacy.lines[1].description, '5" PP Spun Filter, O-Ring');
    assert.equal(legacy.lines[1].typeLabel, 'Part');
    assert.equal(legacy.lines[1].lineTotal, 180);
    assert.equal(legacy.isCustomTotal, false);
    assert.equal(legacy.subtotal, 480);
  });

  test('formatBillText renders formatted receipt text with custom settings and subtotal when overridden', () => {
    const printable = normalizeCustomerBill({
      id: 'cb_txt_1',
      billNumber: 'CB-261205-TXT1',
      billDate: '2026-12-05',
      customerName: 'Karthik',
      customerPhone: '9842100011',
      items: [
        {
          itemType: 'part',
          itemId: 'inv_1',
          itemName: '5u PP Spun Filter',
          quantity: 3,
          unitPrice: 120,
          lineTotal: 360,
        },
      ],
      totalUnits: 3,
      subtotal: 360,
      isCustomTotal: true,
      totalAmount: 330,
      paymentStatus: 'Paid',
      notes: 'Walk-in discount',
      ownerId: 'aquaplus-business',
      createdAt: '2026-12-05T05:00:00.000Z',
      updatedAt: '2026-12-05T05:00:00.000Z',
    });

    const text = formatBillText(printable, {
      businessName: 'AquaPlus Madurai',
      businessAddress: 'SS Colony, Madurai',
      primaryPhone: '7010329920',
      secondaryPhone: '9842111111',
    });

    assert.match(text, /\*AquaPlus Madurai\*/);
    assert.match(text, /CUSTOMER BILL \/ RECEIPT/);
    assert.match(text, /Bill No: CB-261205-TXT1/);
    assert.match(text, /Date: 05 Dec 2026/);
    assert.match(text, /1\. 5u PP Spun Filter \(3 x Rs\. 120\) - Rs\. 360/);
    assert.match(text, /Subtotal: Rs\. 360/);
    assert.match(text, /\*Total Amount: Rs\. 330\*/);
    assert.match(text, /Payment Status: Paid/);
    assert.match(text, /Remarks: Walk-in discount/);
    assert.match(text, /Thank you for choosing AquaPlus Madurai!/);
  });

  test('generateBillPdf produces non-empty valid PDF bytes starting with %PDF- for both bill types', () => {
    const customerPrintable = normalizeCustomerBill({
      id: 'cb_pdf_1',
      billNumber: 'CB-261205-PDF1',
      billDate: '2026-12-05',
      customerName: 'R. Murugesan',
      customerPhone: '9842145670',
      customerAddress: '14/B, Alagappan Nagar, Thirunagar, Madurai',
      items: [
        {
          itemType: 'part',
          itemId: 'inv_1',
          itemName: '75 GPD TFC RO Membrane',
          quantity: 1,
          unitPrice: 1450,
          lineTotal: 1450,
        },
        {
          itemType: 'service',
          itemName: 'Membrane Flush & TDS Calibration',
          quantity: 1,
          unitPrice: 350,
          lineTotal: 350,
        },
      ],
      totalUnits: 2,
      subtotal: 1800,
      isCustomTotal: true,
      totalAmount: 1700,
      paymentStatus: 'Paid',
      notes: 'Rounded total',
      ownerId: 'aquaplus-business',
      createdAt: '2026-12-05T05:00:00.000Z',
      updatedAt: '2026-12-05T05:00:00.000Z',
    });

    const custPdf = generateBillPdf(customerPrintable);
    const custBytes = new Uint8Array(custPdf.output('arraybuffer'));
    assert.ok(custBytes.byteLength > 500, 'Expected non-empty PDF output for customer bill');
    const custHeader = new TextDecoder('ascii').decode(custBytes.slice(0, 5));
    assert.equal(custHeader, '%PDF-');

    const servicePrintable = normalizeServiceVisitBill({
      id: 'srv_pdf_abcd',
      billNumber: 'SV-261205-ABCD',
      customerId: 'cust_101',
      customerName: 'Dr. K. Venkatesh',
      customerPhone: '9789012345',
      customerAddress: '102, HIG Colony, Anna Nagar',
      serviceDate: '2026-12-05',
      serviceCategory: 'Full Service & Sanitization',
      workPerformed: 'Complete 5-stage overhaul',
      partsUsed: Array.from({ length: 30 }, (_, idx) => ({
        itemId: `part_${idx + 1}`,
        itemName: `Spare Component #${idx + 1}`,
        quantity: 1,
        unitPrice: 100,
        lineTotal: 100,
      })),
      serviceCharge: 500,
      partsCharge: 3000,
      totalAmount: 3500,
      paymentStatus: 'Pending',
      technicianNotes: 'Multi-page test visit',
      nextReminderDate: '2027-03-05',
      ownerId: 'aquaplus-business',
      createdAt: '2026-12-05T05:00:00.000Z',
      updatedAt: '2026-12-05T05:00:00.000Z',
    });

    const srvPdf = generateBillPdf(servicePrintable);
    const srvBytes = new Uint8Array(srvPdf.output('arraybuffer'));
    assert.ok(srvBytes.byteLength > 500, 'Expected non-empty PDF output for service visit bill');
    const srvHeader = new TextDecoder('ascii').decode(srvBytes.slice(0, 5));
    assert.equal(srvHeader, '%PDF-');
  });
});
