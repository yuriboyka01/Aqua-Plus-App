import { readFileSync } from 'node:fs';

// Read a local, normalized snapshot from stdin. This tool has no datastore client.
const snapshot = JSON.parse(readFileSync(0, 'utf8'));
function byId(collection) {
  const rows = snapshot[collection];
  if (!Array.isArray(rows)) throw new Error(`Expected a ${collection} array.`);
  const index = new Map();
  for (const row of rows) {
    if (typeof row?.id !== 'string' || !row.id || index.has(row.id)) {
      throw new Error(`Missing or duplicate document ID in ${collection}.`);
    }
    index.set(row.id, row);
  }
  return index;
}

const customers = byId('customers');
const services = byId('serviceRecords');
const reminders = byId('reminders');
const groups = new Map();
for (const reminder of reminders.values()) {
  const customer = customers.get(reminder.customerId);
  if (!customer || customer.isSampleData || reminder.isSampleData || reminder.status === 'superseded' ||
      !customer.nextReminderDate || reminder.reminderDate !== customer.nextReminderDate) continue;
  const group = groups.get(customer.id) || [];
  group.push(reminder);
  groups.set(customer.id, group);
}

const review = [];
for (const [customerId, group] of groups) {
  const customer = customers.get(customerId);
  const anchor = customer.reminderServiceDate || customer.lastServiceDate;
  if (group.every(reminder => reminder.lastServiceDate === anchor)) continue;
  const reminder = group[0];
  const service = services.get(reminder.serviceRecordId);
  const linked = group.length === 1 && service?.customerId === customerId &&
    Boolean(service.serviceDate) && service.serviceDate === reminder.lastServiceDate;
  review.push({
    customerId, reminderIds: group.map(row => row.id),
    evidence: linked ? 'single_matches_service_record' : 'ambiguous_or_missing_service_record',
  });
}
console.log(JSON.stringify({ customersExamined: customers.size, review }, null, 2));
