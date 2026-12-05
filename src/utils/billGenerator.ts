import { jsPDF } from 'jspdf';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { AppSettings, CustomerBill, PaymentStatus, ServiceRecord } from '../types';
import { BUSINESS_CONFIG } from '../lib/constants';
import { isNativeShell } from './apiUtils';
import { formatDisplayDate } from './dateUtils';

export interface PrintableBillLine {
  description: string;
  typeLabel?: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface PrintableBillData {
  billKind: 'customer_bill' | 'service_visit';
  billNumber: string;
  billDate: string; // YYYY-MM-DD
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  serviceCategory?: string;
  workPerformed?: string;
  technicianNotes?: string;
  nextReminderDate?: string;
  lines: PrintableBillLine[];
  subtotal: number;
  isCustomTotal: boolean;
  totalAmount: number;
  paymentStatus: PaymentStatus;
  notes?: string;
}

const LINE_TYPE_LABELS: Record<string, string> = {
  part: 'Part',
  service: 'Service',
  custom: 'Custom',
};

/**
 * Formats an INR amount using ASCII-safe `Rs. ` prefix so jsPDF's built-in
 * Helvetica font renders cleanly on all browsers and Android WebViews.
 */
export function formatCurrencyRs(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${safe.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function normalizeCustomerBill(bill: CustomerBill): PrintableBillData {
  const lines: PrintableBillLine[] = (bill.items || []).map((item) => ({
    description: item.itemName,
    typeLabel: LINE_TYPE_LABELS[item.itemType] || 'Item',
    quantity: Number(item.quantity) || 1,
    unitPrice: Number(item.unitPrice) || 0,
    lineTotal: Number(item.lineTotal) || 0,
  }));

  const subtotal =
    typeof bill.subtotal === 'number'
      ? bill.subtotal
      : lines.reduce((sum, l) => sum + l.lineTotal, 0);

  return {
    billKind: 'customer_bill',
    billNumber: bill.billNumber || bill.id,
    billDate: bill.billDate,
    customerName: bill.customerName,
    customerPhone: bill.customerPhone,
    customerAddress: bill.customerAddress,
    lines,
    subtotal,
    isCustomTotal: Boolean(bill.isCustomTotal),
    totalAmount: Number(bill.totalAmount) || 0,
    paymentStatus: bill.paymentStatus,
    notes: bill.notes,
  };
}

export function normalizeServiceVisitBill(record: ServiceRecord): PrintableBillData {
  const lines: PrintableBillLine[] = [];

  const serviceCharge = Number(record.serviceCharge) || 0;
  if (serviceCharge > 0) {
    lines.push({
      description: record.serviceCategory || 'Service Charge',
      typeLabel: 'Service',
      quantity: 1,
      unitPrice: serviceCharge,
      lineTotal: serviceCharge,
    });
  }

  if (Array.isArray(record.partsUsed) && record.partsUsed.length > 0) {
    for (const part of record.partsUsed) {
      lines.push({
        description: part.itemName,
        typeLabel: 'Part',
        quantity: Number(part.quantity) || 1,
        unitPrice: Number(part.unitPrice) || 0,
        lineTotal: Number(part.lineTotal) || 0,
      });
    }
  } else {
    const partsCharge = Number(record.partsCharge) || 0;
    const filtersSummary = record.filtersReplaced?.trim();
    if (partsCharge > 0 || filtersSummary) {
      lines.push({
        description: filtersSummary || 'Spare Parts / Filters Replaced',
        typeLabel: 'Part',
        quantity: 1,
        unitPrice: partsCharge,
        lineTotal: partsCharge,
      });
    }
  }

  const totalAmount = Number(record.totalAmount) || 0;
  if (lines.length === 0) {
    lines.push({
      description: record.serviceCategory || 'RO Purifier Service',
      typeLabel: 'Service',
      quantity: 1,
      unitPrice: totalAmount,
      lineTotal: totalAmount,
    });
  }

  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  const datePart = (record.serviceDate || '').replace(/-/g, '').slice(2);
  const fallbackBillNo = `SV-${datePart || '000000'}-${(record.id || '0000').slice(-4).toUpperCase()}`;

  return {
    billKind: 'service_visit',
    billNumber: record.billNumber || fallbackBillNo,
    billDate: record.serviceDate,
    customerName: record.customerName,
    customerPhone: record.customerPhone,
    customerAddress: record.customerAddress,
    serviceCategory: record.serviceCategory,
    workPerformed: record.workPerformed,
    technicianNotes: record.technicianNotes,
    nextReminderDate: record.nextReminderDate,
    lines,
    subtotal,
    isCustomTotal: Math.abs(subtotal - totalAmount) > 0.01,
    totalAmount,
    paymentStatus: record.paymentStatus,
    notes: record.internalNotes,
  };
}

export function formatBillText(
  bill: PrintableBillData,
  settings?: Partial<AppSettings>
): string {
  const businessName = settings?.businessName || BUSINESS_CONFIG.businessName;
  const businessAddress = settings?.businessAddress || BUSINESS_CONFIG.businessAddress;
  const primaryPhone = settings?.primaryPhone || BUSINESS_CONFIG.primaryPhone;
  const secondaryPhone = settings?.secondaryPhone || BUSINESS_CONFIG.secondaryPhone;

  const headerTitle =
    bill.billKind === 'service_visit' ? 'SERVICE BILL / RECEIPT' : 'CUSTOMER BILL / RECEIPT';

  const out: string[] = [
    `*${businessName}*`,
    businessAddress,
    `Ph: ${primaryPhone}${secondaryPhone ? ` / ${secondaryPhone}` : ''}`,
    '--------------------------------',
    `*${headerTitle}*`,
    `Bill No: ${bill.billNumber}`,
    `Date: ${formatDisplayDate(bill.billDate)}`,
    `Customer: ${bill.customerName}`,
  ];

  if (bill.customerPhone) out.push(`Phone: ${bill.customerPhone}`);
  if (bill.customerAddress) out.push(`Address: ${bill.customerAddress}`);
  if (bill.serviceCategory) out.push(`Service: ${bill.serviceCategory}`);
  if (bill.workPerformed) out.push(`Work Done: ${bill.workPerformed}`);

  out.push('--------------------------------');
  bill.lines.forEach((line, idx) => {
    const qtyRate =
      line.quantity > 1
        ? ` (${line.quantity} x ${formatCurrencyRs(line.unitPrice)})`
        : '';
    out.push(`${idx + 1}. ${line.description}${qtyRate} - ${formatCurrencyRs(line.lineTotal)}`);
  });
  out.push('--------------------------------');

  if (bill.isCustomTotal && Math.abs(bill.subtotal - bill.totalAmount) > 0.01) {
    out.push(`Subtotal: ${formatCurrencyRs(bill.subtotal)}`);
  }
  out.push(`*Total Amount: ${formatCurrencyRs(bill.totalAmount)}*`);
  out.push(`Payment Status: ${bill.paymentStatus}`);

  if (bill.nextReminderDate) {
    out.push(`Next Service Due: ${formatDisplayDate(bill.nextReminderDate)}`);
  }
  if (bill.technicianNotes) {
    out.push(`Tech Notes: ${bill.technicianNotes}`);
  }
  if (bill.notes) {
    out.push(`Remarks: ${bill.notes}`);
  }
  out.push('');
  out.push(`Thank you for choosing ${businessName}!`);

  return out.join('\n');
}

export function generateBillPdf(
  bill: PrintableBillData,
  settings?: Partial<AppSettings>
): jsPDF {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth(); // 210
  const pageHeight = pdf.internal.pageSize.getHeight(); // 297
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  const businessName = settings?.businessName || BUSINESS_CONFIG.businessName;
  const businessAddress = settings?.businessAddress || BUSINESS_CONFIG.businessAddress;
  const primaryPhone = settings?.primaryPhone || BUSINESS_CONFIG.primaryPhone;
  const secondaryPhone = settings?.secondaryPhone || BUSINESS_CONFIG.secondaryPhone;
  const businessEmail = settings?.businessEmail || BUSINESS_CONFIG.businessEmail;
  const website = settings?.website || BUSINESS_CONFIG.website;

  // Color palette: AquaPlus Service Register (deep navy + crisp teal accent)
  const navy: [number, number, number] = [15, 39, 68];
  const teal: [number, number, number] = [13, 148, 136];
  const slateText: [number, number, number] = [30, 41, 59];
  const mutedText: [number, number, number] = [100, 116, 139];
  const borderColor: [number, number, number] = [203, 213, 225];
  const softFill: [number, number, number] = [248, 250, 252];

  // Top Header Band
  pdf.setFillColor(...navy);
  pdf.rect(0, 0, pageWidth, 34, 'F');
  pdf.setFillColor(...teal);
  pdf.rect(0, 34, pageWidth, 1.5, 'F');

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(17);
  pdf.text(businessName, margin, 13);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(226, 232, 240);
  const addressLines = pdf.splitTextToSize(businessAddress, 112);
  pdf.text(addressLines, margin, 19);
  const contactLine = `Ph: ${primaryPhone}${secondaryPhone ? ` / ${secondaryPhone}` : ''}  |  ${businessEmail}`;
  pdf.text(contactLine, margin, 29.5);

  // Right-side Bill Title & Number in Header
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  const docLabel = bill.billKind === 'service_visit' ? 'SERVICE INVOICE' : 'CUSTOMER BILL';
  pdf.text(docLabel, pageWidth - margin, 13, { align: 'right' });

  pdf.setFontSize(10);
  pdf.setTextColor(153, 246, 228);
  pdf.text(bill.billNumber, pageWidth - margin, 20, { align: 'right' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(226, 232, 240);
  pdf.text(`Date: ${formatDisplayDate(bill.billDate)}`, pageWidth - margin, 26, { align: 'right' });
  pdf.text(`Status: ${bill.paymentStatus.toUpperCase()}`, pageWidth - margin, 30.5, { align: 'right' });

  let y = 43;

  // Customer & Register Info Card
  pdf.setDrawColor(...borderColor);
  pdf.setFillColor(...softFill);
  const infoBoxStartY = y;

  const leftColWidth = 104;
  const addrWrapped = bill.customerAddress
    ? pdf.splitTextToSize(bill.customerAddress, leftColWidth - 8)
    : [];
  const workWrapped = bill.workPerformed
    ? pdf.splitTextToSize(bill.workPerformed, contentWidth - leftColWidth - 10)
    : [];

  const leftHeight = 16 + (bill.customerPhone ? 5 : 0) + addrWrapped.length * 4.2;
  const rightHeight =
    (bill.serviceCategory ? 6 : 0) +
    workWrapped.length * 4.2 +
    (bill.nextReminderDate ? 6 : 0) +
    12;
  const boxHeight = Math.max(24, leftHeight, rightHeight);

  pdf.roundedRect(margin, infoBoxStartY, contentWidth, boxHeight, 2, 2, 'FD');

  // Left: Bill To
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(...mutedText);
  pdf.text('BILL TO', margin + 4, y + 5.5);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(...slateText);
  pdf.text(bill.customerName, margin + 4, y + 11.5);

  let leftY = y + 16.5;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  if (bill.customerPhone) {
    pdf.text(`Phone: ${bill.customerPhone}`, margin + 4, leftY);
    leftY += 4.8;
  }
  if (addrWrapped.length > 0) {
    pdf.setTextColor(...mutedText);
    pdf.text(addrWrapped, margin + 4, leftY);
  }

  // Right: Service Register Metadata
  const rightX = margin + leftColWidth + 4;
  let rightY = y + 5.5;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(...mutedText);
  pdf.text(
    bill.billKind === 'service_visit' ? 'SERVICE REGISTER DETAILS' : 'BILL SUMMARY',
    rightX,
    rightY
  );
  rightY += 5.5;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...slateText);
  if (bill.serviceCategory) {
    pdf.setFont('helvetica', 'bold');
    pdf.text(bill.serviceCategory, rightX, rightY);
    pdf.setFont('helvetica', 'normal');
    rightY += 4.8;
  }
  if (workWrapped.length > 0) {
    pdf.setTextColor(...mutedText);
    pdf.text(workWrapped, rightX, rightY);
    rightY += workWrapped.length * 4.2 + 1;
  }
  if (bill.nextReminderDate) {
    pdf.setTextColor(...teal);
    pdf.setFont('helvetica', 'bold');
    pdf.text(`Next Service Due: ${formatDisplayDate(bill.nextReminderDate)}`, rightX, rightY);
  } else if (bill.billKind === 'customer_bill') {
    pdf.setTextColor(...mutedText);
    pdf.text(`Items: ${bill.lines.length} line(s)`, rightX, rightY);
    rightY += 4.8;
    pdf.text(`Payment: ${bill.paymentStatus}`, rightX, rightY);
  }

  y = infoBoxStartY + boxHeight + 7;

  // Table Column Definitions
  const colX = {
    num: margin + 3,
    desc: margin + 12,
    type: margin + 106,
    qty: margin + 132,
    rate: margin + 156,
    amt: pageWidth - margin - 3,
  };

  const drawTableHeader = (topY: number) => {
    pdf.setFillColor(...navy);
    pdf.rect(margin, topY, contentWidth, 8, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.text('#', colX.num, topY + 5.4);
    pdf.text('DESCRIPTION', colX.desc, topY + 5.4);
    pdf.text('TYPE', colX.type, topY + 5.4);
    pdf.text('QTY', colX.qty, topY + 5.4, { align: 'right' });
    pdf.text('RATE', colX.rate, topY + 5.4, { align: 'right' });
    pdf.text('AMOUNT', colX.amt, topY + 5.4, { align: 'right' });
    return topY + 8;
  };

  y = drawTableHeader(y);

  // Table Rows
  bill.lines.forEach((line, index) => {
    const descLines = pdf.splitTextToSize(line.description || '-', 88);
    const rowHeight = Math.max(8, descLines.length * 4.4 + 3.5);

    if (y + rowHeight > pageHeight - 48) {
      pdf.addPage();
      y = 18;
      y = drawTableHeader(y);
    }

    if (index % 2 === 1) {
      pdf.setFillColor(...softFill);
      pdf.rect(margin, y, contentWidth, rowHeight, 'F');
    }

    pdf.setDrawColor(...borderColor);
    pdf.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);

    const textY = y + 5.2;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(...mutedText);
    pdf.text(String(index + 1), colX.num, textY);

    pdf.setTextColor(...slateText);
    pdf.setFont('helvetica', 'bold');
    pdf.text(descLines, colX.desc, textY);

    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(...mutedText);
    pdf.text(line.typeLabel || '-', colX.type, textY);

    pdf.setTextColor(...slateText);
    pdf.text(String(line.quantity), colX.qty, textY, { align: 'right' });
    pdf.text(formatCurrencyRs(line.unitPrice), colX.rate, textY, { align: 'right' });
    pdf.setFont('helvetica', 'bold');
    pdf.text(formatCurrencyRs(line.lineTotal), colX.amt, textY, { align: 'right' });

    y += rowHeight;
  });

  y += 6;
  if (y > pageHeight - 52) {
    pdf.addPage();
    y = 20;
  }

  // Totals Box (right-aligned)
  const totalsWidth = 76;
  const totalsX = pageWidth - margin - totalsWidth;
  const showSubtotalRow = bill.isCustomTotal && Math.abs(bill.subtotal - bill.totalAmount) > 0.01;
  const totalsHeight = showSubtotalRow ? 24 : 16;

  pdf.setFillColor(...softFill);
  pdf.setDrawColor(...borderColor);
  pdf.roundedRect(totalsX, y, totalsWidth, totalsHeight, 2, 2, 'FD');

  let totY = y + 6;
  if (showSubtotalRow) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(...mutedText);
    pdf.text('Calculated Subtotal', totalsX + 4, totY);
    pdf.text(formatCurrencyRs(bill.subtotal), pageWidth - margin - 4, totY, { align: 'right' });
    totY += 6.5;
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(...navy);
  pdf.text(showSubtotalRow ? 'Final Total' : 'Total Amount', totalsX + 4, totY + 1);
  pdf.text(formatCurrencyRs(bill.totalAmount), pageWidth - margin - 4, totY + 1, { align: 'right' });

  // Left side Notes / Tech Notes alongside Totals
  const extraNotes: string[] = [];
  if (bill.technicianNotes) extraNotes.push(`Technician Notes: ${bill.technicianNotes}`);
  if (bill.notes) extraNotes.push(`Remarks: ${bill.notes}`);
  if (extraNotes.length > 0) {
    const noteMaxWidth = contentWidth - totalsWidth - 8;
    const noteLines = pdf.splitTextToSize(extraNotes.join('\n'), noteMaxWidth);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(...mutedText);
    pdf.text(noteLines, margin, y + 5);
  }

  // Footer
  const footerY = pageHeight - 14;
  pdf.setDrawColor(...borderColor);
  pdf.line(margin, footerY - 5, pageWidth - margin, footerY - 5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(...mutedText);
  pdf.text(`Thank you for choosing ${businessName}!`, margin, footerY);
  if (website) {
    pdf.text(website, pageWidth - margin, footerY, { align: 'right' });
  }

  return pdf;
}

export async function downloadOrShareBillPdf(
  bill: PrintableBillData,
  settings?: Partial<AppSettings>
): Promise<{ filename: string; mode: 'native_share' | 'web_download' }> {
  const pdf = generateBillPdf(bill, settings);
  const safeFilename = `${(bill.billNumber || 'AquaPlus_Bill').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;

  if (isNativeShell()) {
    const dataUri = pdf.output('datauristring');
    const commaIdx = dataUri.indexOf(',');
    const base64Data = commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : dataUri;

    const writeRes = await Filesystem.writeFile({
      path: safeFilename,
      data: base64Data,
      directory: Directory.Cache,
    });

    await Share.share({
      title: `Bill ${bill.billNumber}`,
      text: `${settings?.businessName || BUSINESS_CONFIG.businessName} Bill ${bill.billNumber} for ${bill.customerName} (${formatCurrencyRs(bill.totalAmount)})`,
      files: [writeRes.uri],
      dialogTitle: `Share Bill ${bill.billNumber}`,
    });

    return { filename: safeFilename, mode: 'native_share' };
  }

  pdf.save(safeFilename);
  return { filename: safeFilename, mode: 'web_download' };
}
