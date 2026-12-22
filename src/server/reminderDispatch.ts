import type { DocumentReference, DocumentSnapshot, Firestore } from 'firebase-admin/firestore';
import type { Customer, Reminder } from '../types/index.ts';
import { evaluateReminderEligibility, generateIdempotencyKey, isCurrentReminderCycle } from '../utils/businessLogic.ts';

export async function readEligibleReminder(
  db: Firestore,
  customerId: string,
  reminderId: string,
  read: (ref: DocumentReference) => Promise<DocumentSnapshot> = (ref) => ref.get(),
) {
  const [customerDoc, reminderDoc] = await Promise.all([
    read(db.collection('customers').doc(customerId)),
    read(db.collection('reminders').doc(reminderId)),
  ]);
  if (!customerDoc.exists || !reminderDoc.exists) return null;

  const customer = { ...customerDoc.data(), id: customerDoc.id } as Customer;
  const reminder = { ...reminderDoc.data(), id: reminderDoc.id } as Reminder;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reminder.reminderDate) ||
      !isCurrentReminderCycle(reminder, customer) ||
      !evaluateReminderEligibility(reminder, customer, [], true).isEligible) return null;

  if (reminder.serviceRecordId) {
    const service = await read(db.collection('serviceRecords').doc(reminder.serviceRecordId));
    if (service.data()?.customerId !== customerId || service.data()?.serviceDate !== reminder.lastServiceDate) return null;
  }

  return {
    customer,
    reminder,
    reminderRef: reminderDoc.ref,
    key: generateIdempotencyKey(customerId, reminder.serviceRecordId || reminderId, reminder.reminderDate),
  };
}
