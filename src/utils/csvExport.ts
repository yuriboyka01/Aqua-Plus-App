import { Customer, ServiceRecord, InventoryItem, WholesaleSale, CustomerBill, INVENTORY_CATEGORY_LABELS, getStockStatus, STOCK_STATUS_LABELS } from '../types';
import { formatDisplayDate } from './dateUtils';

function escapeCsvCell(value: any): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (typeof value === 'string' && (/^\s*[=+\-@＝＋－＠]/u.test(str) || /^[\t\r\n]/u.test(str))) {
    str = `'${str}`;
  }
  if (/[",\r\n]/u.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportCustomersToCsv(customers: Customer[]): void {
  const headers = [
    'Customer ID',
    'Full Name',
    'Primary Phone',
    'Alternate Phone',
    'Locality',
    'Address',
    'Purifier Brand',
    'Purifier Model',
    'Installation Date',
    'Registration Date',
    'WhatsApp Consent',
    'Consent Source',
    'Consent Timestamp',
    'Default Interval (Days)',
    'Last Service Date',
    'Next Reminder Date',
    'Status',
    'Notes',
  ];

  const rows = customers.map((c) => [
    escapeCsvCell(c.customerId),
    escapeCsvCell(c.fullName),
    escapeCsvCell(c.primaryPhone),
    escapeCsvCell(c.alternatePhone || ''),
    escapeCsvCell(c.locality || ''),
    escapeCsvCell(c.address || ''),
    escapeCsvCell(c.purifierBrand || ''),
    escapeCsvCell(c.purifierModel || ''),
    escapeCsvCell(formatDisplayDate(c.installationDate)),
    escapeCsvCell(formatDisplayDate(c.registrationDate)),
    escapeCsvCell(c.whatsappConsent ? 'Yes' : 'No'),
    escapeCsvCell(c.consentSource || ''),
    escapeCsvCell(c.consentTimestamp || ''),
    escapeCsvCell(c.defaultIntervalDays || 90),
    escapeCsvCell(formatDisplayDate(c.lastServiceDate)),
    escapeCsvCell(formatDisplayDate(c.nextReminderDate)),
    escapeCsvCell(c.status),
    escapeCsvCell(c.customerNotes || ''),
  ]);

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  downloadBlob(csvContent, `AquaPlus_Customers_${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
}

export function exportServiceRecordsToCsv(records: ServiceRecord[]): void {
  const headers = [
    'Record ID',
    'Service Date',
    'Customer Name',
    'Customer Phone',
    'Service Category',
    'Problem Reported',
    'Work Performed',
    'Filters/Parts Replaced',
    'Service Charge (INR)',
    'Parts Charge (INR)',
    'Total Amount (INR)',
    'Payment Status',
    'Recommended Interval (Days)',
    'Calculated Reminder Date',
    'Actual Reminder Date',
    'Manual Date Override',
    'Technician Notes',
  ];

  const rows = records.map((r) => [
    escapeCsvCell(r.id),
    escapeCsvCell(formatDisplayDate(r.serviceDate)),
    escapeCsvCell(r.customerName),
    escapeCsvCell(r.customerPhone),
    escapeCsvCell(r.serviceCategory),
    escapeCsvCell(r.problemReported || ''),
    escapeCsvCell(r.workPerformed),
    escapeCsvCell(r.filtersReplaced || ''),
    escapeCsvCell(r.serviceCharge),
    escapeCsvCell(r.partsCharge),
    escapeCsvCell(r.totalAmount),
    escapeCsvCell(r.paymentStatus),
    escapeCsvCell(r.recommendedIntervalDays),
    escapeCsvCell(formatDisplayDate(r.calculatedNextReminderDate)),
    escapeCsvCell(formatDisplayDate(r.nextReminderDate)),
    escapeCsvCell(r.isDateOverridden ? 'Yes' : 'No'),
    escapeCsvCell(r.technicianNotes || ''),
  ]);

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  downloadBlob(csvContent, `AquaPlus_Service_History_${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
}

export function exportInventoryToCsv(items: InventoryItem[]): void {
  const headers = [
    'Item ID',
    'Part Name',
    'Category',
    'Quantity In Stock',
    'Low-Stock Threshold',
    'Stock Status',
    'Unit Cost (INR)',
    'Selling Price (INR)',
    'Total Cost Value (INR)',
    'Storage Location',
    'Notes',
    'Last Updated',
  ];

  const rows = items.map((item) => {
    const status = getStockStatus(item);
    return [
      escapeCsvCell(item.id),
      escapeCsvCell(item.name),
      escapeCsvCell(INVENTORY_CATEGORY_LABELS[item.category] || item.category),
      escapeCsvCell(item.quantity),
      escapeCsvCell(item.lowStockThreshold),
      escapeCsvCell(STOCK_STATUS_LABELS[status] || status),
      escapeCsvCell(item.unitCost),
      escapeCsvCell(item.sellingPrice),
      escapeCsvCell(Math.max(0, item.quantity) * (item.unitCost || 0)),
      escapeCsvCell(item.storageLocation || ''),
      escapeCsvCell(item.notes || ''),
      escapeCsvCell(item.updatedAt || ''),
    ];
  });

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  downloadBlob(csvContent, `AquaPlus_Inventory_${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
}

export function exportWholesaleSalesToCsv(sales: WholesaleSale[]): void {
  const headers = [
    'Bill Number',
    'Sale Date',
    'Technician Name',
    'Technician Phone',
    'Parts Sold',
    'Total Units',
    'Calculated Subtotal (INR)',
    'Custom Total Used',
    'Final Bill Amount (INR)',
    'Payment Status',
    'Notes',
  ];

  const rows = sales.map((sale) => [
    escapeCsvCell(sale.billNumber),
    escapeCsvCell(formatDisplayDate(sale.saleDate)),
    escapeCsvCell(sale.technicianName),
    escapeCsvCell(sale.technicianPhone || ''),
    escapeCsvCell(
      sale.items.map((item) => `${item.quantity}x ${item.itemName} (@₹${item.unitPrice})`).join('; ')
    ),
    escapeCsvCell(sale.totalUnits),
    escapeCsvCell(sale.subtotal),
    escapeCsvCell(sale.isCustomTotal ? 'Yes' : 'No'),
    escapeCsvCell(sale.totalAmount),
    escapeCsvCell(sale.paymentStatus),
    escapeCsvCell(sale.notes || ''),
  ]);

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  downloadBlob(csvContent, `AquaPlus_Wholesale_Sales_${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
}

export function exportCustomerBillsToCsv(bills: CustomerBill[]): void {
  const headers = [
    'Bill Number',
    'Bill Date',
    'Customer Name',
    'Customer Phone',
    'Customer Address',
    'Line Items',
    'Total Units',
    'Calculated Subtotal (INR)',
    'Custom Total Used',
    'Final Bill Amount (INR)',
    'Payment Status',
    'Notes',
  ];

  const rows = bills.map((bill) => [
    escapeCsvCell(bill.billNumber),
    escapeCsvCell(formatDisplayDate(bill.billDate)),
    escapeCsvCell(bill.customerName),
    escapeCsvCell(bill.customerPhone || ''),
    escapeCsvCell(bill.customerAddress || ''),
    escapeCsvCell(
      bill.items
        .map((item) => `${item.quantity}x ${item.itemName} [${item.itemType}] (@Rs.${item.unitPrice})`)
        .join('; ')
    ),
    escapeCsvCell(bill.totalUnits),
    escapeCsvCell(bill.subtotal),
    escapeCsvCell(bill.isCustomTotal ? 'Yes' : 'No'),
    escapeCsvCell(bill.totalAmount),
    escapeCsvCell(bill.paymentStatus),
    escapeCsvCell(bill.notes || ''),
  ]);

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  downloadBlob(csvContent, `AquaPlus_Customer_Bills_${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
}

function downloadBlob(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
