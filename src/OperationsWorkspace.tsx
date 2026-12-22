import React, { lazy, Suspense, useState, useEffect, useMemo } from 'react';
import { useAuth } from './context/AuthContext';
import { Sidebar, ActiveTab } from './components/Sidebar';
import { Navbar } from './components/Navbar';
import { MobileNav } from './components/MobileNav';

// Modals are loaded only when opened to keep the initial workspace bundle small.
const CustomerModal = lazy(() => import('./components/CustomerModal').then((module) => ({ default: module.CustomerModal })));
const CustomerDetailDrawer = lazy(() => import('./components/CustomerDetailDrawer').then((module) => ({ default: module.CustomerDetailDrawer })));
const RecordServiceModal = lazy(() => import('./components/RecordServiceModal').then((module) => ({ default: module.RecordServiceModal })));
const ReminderActionModal = lazy(() => import('./components/ReminderActionModal').then((module) => ({ default: module.ReminderActionModal })));
const DirectWhatsAppPreviewModal = lazy(() => import('./components/DirectWhatsAppPreviewModal').then((module) => ({ default: module.DirectWhatsAppPreviewModal })));
const DailyReportModal = lazy(() => import('./components/DailyReportModal').then((module) => ({ default: module.DailyReportModal })));
const SeedDataModal = lazy(() => import('./components/SeedDataModal').then((module) => ({ default: module.SeedDataModal })));

// Pages
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((module) => ({ default: module.DashboardPage })));
const CustomersPage = lazy(() => import('./pages/CustomersPage').then((module) => ({ default: module.CustomersPage })));
const ServiceHistoryPage = lazy(() => import('./pages/ServiceHistoryPage').then((module) => ({ default: module.ServiceHistoryPage })));
const RemindersQueuePage = lazy(() => import('./pages/RemindersQueuePage').then((module) => ({ default: module.RemindersQueuePage })));
const DailyReportsPage = lazy(() => import('./pages/DailyReportsPage').then((module) => ({ default: module.DailyReportsPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })));
const AutomatedTestsPage = lazy(() => import('./pages/AutomatedTestsPage').then((module) => ({ default: module.AutomatedTestsPage })));
const InventoryPage = lazy(() => import('./pages/InventoryPage').then((module) => ({ default: module.InventoryPage })));
const WholesaleSalesPage = lazy(() => import('./pages/WholesaleSalesPage').then((module) => ({ default: module.WholesaleSalesPage })));
const CustomerBillsPage = lazy(() => import('./pages/CustomerBillsPage').then((module) => ({ default: module.CustomerBillsPage })));

// Types and Services
import {
  Customer,
  ServiceRecord,
  Reminder,
  MessageAttempt,
  AppSettings,
  OwnerReport,
  InventoryItem,
  WholesaleSale,
  WholesaleSaleInput,
  CustomerBill,
  CustomerBillInput,
  PaymentStatus,
  getStockStatus,
} from './types';
import {
  subscribeCustomers,
  fetchCustomersFromServer,
  subscribeServiceRecords,
  subscribeReminders,
  subscribeMessageAttempts,
  subscribeMessageDeliveryStatus,
  subscribeSettings,
  subscribeOwnerReports,
  addCustomer,
  updateCustomer,
  archiveCustomer,
  restoreCustomer,
  recordCompletedServiceWithBill,
  deleteServiceRecord,
  updateServiceRecordPaymentStatus,
  rescheduleReminder,
  togglePauseReminder,
  setCustomerRemindersPaused,
  markReminderContactedManually,
  saveSettings,
  seedSampleData,
  purgeSampleData,
  subscribeInventory,
  fetchInventoryFromServer,
  addInventoryItem,
  updateInventoryItem,
  adjustInventoryQuantity,
  deleteInventoryItem,
  subscribeWholesaleSales,
  recordWholesaleSale,
  updateWholesaleSalePaymentStatus,
  deleteWholesaleSale,
  subscribeCustomerBills,
  recordCustomerBill,
  updateCustomerBillPaymentStatus,
  deleteCustomerBill,
} from './services/dbService';
import { testFirestoreConnection } from './lib/firebase';
import { runDailyBatch } from './services/apiService';
import { BUSINESS_OWNER_ID, DEFAULT_SETTINGS } from './lib/constants';
import { getTodayKolkata } from './utils/dateUtils';
import { buildLatestWhatsAppAttemptsMap, classifyReminderForQueue } from './utils/businessLogic';
import { MotionConfig } from 'motion/react';
import { Reveal, WorkspaceSkeleton } from './components/OperationsUI';
import type { QueueView } from './pages/RemindersQueuePage';
import { isNativeShell } from './utils/apiUtils';
import {
  applyPendingOtaUpdate,
  getInstalledOtaState,
  InstalledOtaState,
  subscribeOtaState,
} from './services/otaService';

export default function OperationsWorkspace() {
  const { currentUser, loading: authLoading, isOwner } = useAuth();

  // App Navigation
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [queueView, setQueueView] = useState<QueueView | undefined>();
  const selectTab = (tab: ActiveTab) => {
    if (tab !== activeTab) window.scrollTo(0, 0);
    if (tab !== 'reminders') setQueueView(undefined);
    setActiveTab(tab);
  };
  const openQueue = (view: QueueView) => {
    setQueueView(view);
    selectTab('reminders');
  };
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Firestore Data State
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [serviceRecords, setServiceRecords] = useState<ServiceRecord[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [messageAttempts, setMessageAttempts] = useState<MessageAttempt[]>([]);
  const [deliveryStatuses, setDeliveryStatuses] = useState<{ providerMessageId: string; status: 'sent' | 'delivered' | 'read' | 'failed' }[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [ownerReports, setOwnerReports] = useState<OwnerReport[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [wholesaleSales, setWholesaleSales] = useState<WholesaleSale[]>([]);
  const [customerBills, setCustomerBills] = useState<CustomerBill[]>([]);

  // Modals state
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [customerToEdit, setCustomerToEdit] = useState<Customer | null>(null);
  const [selectedCustomerForDetail, setSelectedCustomerForDetail] = useState<Customer | null>(null);

  const [isRecordServiceModalOpen, setIsRecordServiceModalOpen] = useState(false);
  const [preselectedCustomerForService, setPreselectedCustomerForService] = useState<Customer | null>(null);
  const [preselectedCustomerForBill, setPreselectedCustomerForBill] = useState<Customer | null>(null);

  const [selectedReminderForAction, setSelectedReminderForAction] = useState<Reminder | null>(null);
  const [reminderForWhatsApp, setReminderForWhatsApp] = useState<Reminder | null>(null);
  const [customerForWhatsApp, setCustomerForWhatsApp] = useState<Customer | null>(null);

  const [selectedReportForView, setSelectedReportForView] = useState<OwnerReport | null>(null);
  const [isSeedModalOpen, setIsSeedModalOpen] = useState(false);
  const [batchRunning, setBatchRunning] = useState(false);
  const [toast, setToast] = useState<{ title: string; message: string; tone: 'success' | 'warning' | 'error' } | null>(null);
  const [otaBannerState, setOtaBannerState] = useState<InstalledOtaState | null>(null);
  const [otaBannerDismissed, setOtaBannerDismissed] = useState(false);

  const showToast = (title: string, message: string, tone: 'success' | 'warning' | 'error' = 'success') => {
    setToast({ title, message, tone });
  };

  useEffect(() => {
    if (!isNativeShell()) return;
    const unsubscribe = subscribeOtaState((nextState) => {
      setOtaBannerState(nextState);
    });
    void getInstalledOtaState()
      .then((state) => setOtaBannerState(state))
      .catch(() => undefined);
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(timer);
  }, [toast]);

  // Test Firestore Connection on boot
  useEffect(() => {
    testFirestoreConnection();
  }, []);

  // Subscribe to real-time collections ONLY when authenticated
  useEffect(() => {
    if (authLoading || !currentUser || !isOwner) return;

    let cancelled = false;
    const effectiveOwnerId = BUSINESS_OWNER_ID;

    const unsubCustomers = subscribeCustomers(effectiveOwnerId, setCustomers, (err) => {
      showToast('Customer Sync Error', err?.message || 'Could not load customers from Firestore.', 'error');
    });
    fetchCustomersFromServer(effectiveOwnerId)
      .then((serverCustomers) => {
        if (!cancelled && serverCustomers.length > 0) {
          setCustomers(serverCustomers);
        }
      })
      .catch((err) => {
        console.warn('Server customer sync check failed:', err?.message || err);
        if (!cancelled) {
          showToast('Customer Sync Error', err?.message || 'Could not sync customers from server.', 'error');
        }
      });
    const unsubServices = subscribeServiceRecords(effectiveOwnerId, setServiceRecords, (err) => {
      showToast('Service Sync Error', err?.message || 'Could not load service visits from Firestore.', 'error');
    });
    const unsubReminders = subscribeReminders(effectiveOwnerId, setReminders, (err) => {
      showToast('Queue Sync Error', err?.message || 'Could not load service queue reminders from Firestore.', 'error');
    });
    const unsubMessages = subscribeMessageAttempts(effectiveOwnerId, setMessageAttempts);
    const unsubDelivery = subscribeMessageDeliveryStatus(effectiveOwnerId, setDeliveryStatuses);
    const unsubSettings = subscribeSettings(effectiveOwnerId, setSettings);
    const unsubReports = subscribeOwnerReports(effectiveOwnerId, setOwnerReports);
    const unsubInventory = subscribeInventory(effectiveOwnerId, setInventory, (err) => {
      showToast('Inventory Sync Error', err?.message || 'Could not load inventory from Firestore.', 'error');
    });
    fetchInventoryFromServer(effectiveOwnerId)
      .then((serverInventory) => {
        if (!cancelled && serverInventory.length > 0) {
          setInventory(serverInventory);
        }
      })
      .catch((err) => {
        console.warn('Server inventory sync check failed:', err?.message || err);
        if (!cancelled) {
          showToast('Inventory Sync Error', err?.message || 'Could not sync inventory from server.', 'error');
        }
      });
    const unsubWholesale = subscribeWholesaleSales(effectiveOwnerId, setWholesaleSales);
    const unsubCustomerBills = subscribeCustomerBills(effectiveOwnerId, setCustomerBills);

    return () => {
      cancelled = true;
      unsubCustomers();
      unsubServices();
      unsubReminders();
      unsubMessages();
      unsubDelivery();
      unsubSettings();
      unsubReports();
      unsubInventory();
      unsubWholesale();
      unsubCustomerBills();
    };
  }, [currentUser, authLoading, isOwner]);

  const attemptsWithDelivery = messageAttempts.map((attempt) => ({
    ...attempt,
    providerDeliveryStatus: deliveryStatuses.find((delivery) => delivery.providerMessageId === attempt.providerMessageId)?.status,
  }));

  // Sync selectedCustomerForDetail when customers list updates
  useEffect(() => {
    if (selectedCustomerForDetail) {
      const updated = customers.find((c) => c.id === selectedCustomerForDetail.id);
      if (updated) setSelectedCustomerForDetail(updated);
    }
  }, [customers]);

  const hasSampleData = customers.some((c) => c.isSampleData) || inventory.some((i) => i.isSampleData);

  // Reminders badges (computed via shared queue classifier so counts match Today & Queue)
  const todayStr = getTodayKolkata();
  const { dueTodayCount, overdueCount } = useMemo(() => {
    const customerMap = new Map(customers.map((c) => [c.id, c]));
    const latestAttempts = buildLatestWhatsAppAttemptsMap(attemptsWithDelivery);
    let due = 0;
    let overdue = 0;
    for (const r of reminders) {
      const classification = classifyReminderForQueue(
        r,
        customerMap.get(r.customerId),
        todayStr,
        latestAttempts.get(r.id)
      );
      if (classification.bucket === 'due_today') due++;
      else if (classification.bucket === 'overdue') overdue++;
    }
    return { dueTodayCount: due, overdueCount: overdue };
  }, [customers, reminders, attemptsWithDelivery, todayStr]);
  const inventoryLowStockCount = inventory.filter(
    (item) => getStockStatus(item) === 'low_stock' || getStockStatus(item) === 'out_of_stock'
  ).length;

  // Handlers
  const handleOpenAddCustomer = () => {
    setCustomerToEdit(null);
    setIsCustomerModalOpen(true);
  };

  const handleEditCustomer = (cust: Customer) => {
    setCustomerToEdit(cust);
    setIsCustomerModalOpen(true);
  };

  const handleSaveCustomer = async (data: any) => {
    const effectiveOwnerId = BUSINESS_OWNER_ID;
    if (customerToEdit) {
      await updateCustomer(customerToEdit.id, data, effectiveOwnerId);
      showToast('Customer updated', `${data.fullName}’s details were saved.`);
    } else {
      await addCustomer(data, effectiveOwnerId);
      showToast('Customer added', `${data.fullName} is in the directory.`);
    }
  };

  const handleOpenRecordService = (targetCustomer?: Customer | null) => {
    setPreselectedCustomerForService(targetCustomer || null);
    setIsRecordServiceModalOpen(true);
  };

  const handleOpenNewBill = (customer?: Customer) => {
    setPreselectedCustomerForBill(customer || null);
    selectTab('customer_bills');
  };

  const handleUpdateBillPaymentStatus = async (billId: string, status: PaymentStatus) => {
    await updateCustomerBillPaymentStatus(billId, status, BUSINESS_OWNER_ID);
    showToast('Payment Updated', `Marked customer bill as ${status}.`, 'success');
  };

  const handleDeleteCustomerBill = async (billId: string, options: { restoreStock: boolean }) => {
    const res = await deleteCustomerBill(billId, options, BUSINESS_OWNER_ID);
    showToast(
      'Customer Bill Deleted',
      `${res.billNumber} deleted${res.restoredStock ? ` · Stock restored (${res.restoredItems.length} SKU)` : ''}.`,
      'warning'
    );
    return res;
  };

  const handleUpdateServicePaymentStatus = async (serviceRecordId: string, status: PaymentStatus) => {
    await updateServiceRecordPaymentStatus(serviceRecordId, status, BUSINESS_OWNER_ID);
    showToast('Payment Updated', `Marked service visit as ${status}.`, 'success');
  };

  const handleDeleteServiceRecord = async (serviceRecordId: string, options: { restoreStock: boolean }) => {
    const res = await deleteServiceRecord(serviceRecordId, options, BUSINESS_OWNER_ID);
    const details = [
      res.restoredStock ? `Stock restored (${res.restoredPartsCount} SKU)` : '',
      res.reminderAction === 'rolled_back' && res.restoredReminderDate
        ? 'Schedule rolled back'
        : res.reminderAction === 'cleared'
          ? 'Schedule cleared'
          : res.reminderAction === 'superseded'
            ? 'Reminder removed'
            : '',
    ].filter(Boolean).join(' · ');
    showToast('Visit Deleted', details || 'Service visit removed from history.', 'warning');
  };

  const handleSaveServiceRecord = async (
    recordData: any,
    customer: Customer,
    serviceId: string,
  ) => recordCompletedServiceWithBill(recordData, BUSINESS_OWNER_ID, customer, serviceId);

  const handleArchiveToggle = async (customer: Customer) => {
    const effectiveOwnerId = BUSINESS_OWNER_ID;
    if (customer.status === 'archived') {
      await restoreCustomer(customer.id, effectiveOwnerId);
    } else {
      await archiveCustomer(customer.id, effectiveOwnerId);
    }
  };

  const handleCustomerPauseToggle = async (customer: Customer) => {
    const effectiveOwnerId = BUSINESS_OWNER_ID;
    const isPaused = !customer.remindersPaused;
    try {
      await setCustomerRemindersPaused(customer.id, isPaused, effectiveOwnerId);
      showToast(
        isPaused ? 'Reminders paused' : 'Reminders resumed',
        `${customer.fullName}’s reminders were ${isPaused ? 'paused' : 'resumed'}.`,
        'success'
      );
    } catch (err: any) {
      showToast(
        'Reminder Update Error',
        err?.message || 'Could not update reminder pause state.',
        'error'
      );
    }
  };

  const handleTriggerDailyBatch = async () => {
    setBatchRunning(true);
    try {
      const batchResult = await runDailyBatch();
      if (batchResult.status === 'already_completed') {
        showToast('Morning Batch Current', `Today's batch (${batchResult.reportDate}) was already completed.`, 'success');
      } else if (batchResult.status === 'reconciliation_required' || batchResult.status === 'partial_failure') {
        showToast(
          'Reconciliation Required',
          `${batchResult.persistenceFailures || 0} dispatch result(s) unsaved; ${batchResult.unknownOutcomes || 0} outcome(s) unknown (${batchResult.reportDate}).`,
          'warning'
        );
      } else if (batchResult.status === 'not_configured') {
        showToast('WhatsApp Not Configured', 'Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID on the server, then retry.', 'warning');
      } else if (batchResult.status === 'disabled') {
        showToast('Scheduler Paused', 'Scheduled processing is currently disabled in Settings.', 'warning');
      } else {
        showToast(
          `Morning Batch Completed (${batchResult.reportDate})`,
          `Eligible: ${batchResult.eligibleCount} · Sent: ${batchResult.messagesSent} · Failed: ${batchResult.messagesFailed} · Skipped: ${batchResult.skippedCount}`,
          'success'
        );
      }
    } catch (err: any) {
      console.error(err);
      showToast('Batch Processing Error', err.message || 'Could not complete daily batch run.', 'error');
    } finally {
      setBatchRunning(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-paper text-ink flex flex-col antialiased">
      {/* Desktop Sidebar */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={selectTab}
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
        dueTodayCount={dueTodayCount}
        overdueCount={overdueCount}
        inventoryLowStockCount={inventoryLowStockCount}
        onOpenRecordService={() => handleOpenRecordService()}
      />

      {/* Main App Layout */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-200 ${
          sidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-[218px]'
        } pb-[calc(7rem+env(safe-area-inset-bottom))] lg:pb-8`}
      >
        {/* Navbar */}
        <Navbar
          activeTab={activeTab}
          setActiveTab={selectTab}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onOpenSeedDataModal={() => setIsSeedModalOpen(true)}
          hasSampleData={hasSampleData}
          pendingCount={dueTodayCount + overdueCount}
        />

        {/* Main Content Area */}
        <main className="workspace-main flex-1">
          {!otaBannerDismissed && otaBannerState?.pendingVersion && otaBannerState.pendingBundleId && (
            <div
              role="status"
              aria-live="polite"
              className="mb-4 p-3 rounded-[3px] border bg-[var(--color-sheet)] border-[var(--color-accent)] text-ink flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="space-y-0.5">
                <p className="font-bold">Live update v{otaBannerState.pendingVersion} ready</p>
                <p className="text-xs opacity-85">
                  Downloaded in the background. Restart now or it will apply next time you reopen the app.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void applyPendingOtaUpdate(otaBannerState.pendingBundleId)}
                  className="action action-primary"
                >
                  Restart &amp; apply
                </button>
                <button
                  type="button"
                  onClick={() => setOtaBannerDismissed(true)}
                  className="action action-subtle"
                >
                  Later
                </button>
              </div>
            </div>
          )}
          {toast && (
            <div
              role="status"
              aria-live="polite"
              className={`mb-4 p-3 rounded-[3px] border flex items-start justify-between gap-3 text-xs ${
                toast.tone === 'error'
                  ? 'bg-[var(--color-stamp-red-tint)] border-[var(--color-stamp-red)] text-[var(--color-stamp-red)]'
                  : toast.tone === 'warning'
                    ? 'bg-[var(--color-paper-alt)] border-[var(--color-rule-strong)] text-ink'
                    : 'bg-[var(--color-sheet)] border-[var(--color-accent)] text-ink'
              }`}
            >
              <div className="space-y-0.5">
                <p className="font-bold">{toast.title}</p>
                <p className="text-xs opacity-90 tabular-nums">{toast.message}</p>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-xs font-semibold px-2 py-1 rounded-[3px] hover:bg-black/5 shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
          <Suspense fallback={<WorkspaceSkeleton />}>
          <Reveal key={activeTab}>
          {activeTab === 'dashboard' && (
            <DashboardPage
              customers={customers}
              serviceRecords={serviceRecords}
              reminders={reminders}
              messageAttempts={attemptsWithDelivery}
              inventory={inventory}
              setActiveTab={selectTab}
              onOpenAddCustomer={handleOpenAddCustomer}
              onOpenRecordService={handleOpenRecordService}
              onOpenCustomerDetail={(cust) => setSelectedCustomerForDetail(cust)}
              onTriggerDailyBatch={handleTriggerDailyBatch}
              batchRunning={batchRunning}
              onOpenQueue={openQueue}
              onOpenCustomerBills={() => selectTab('customer_bills')}
            />
          )}

          {activeTab === 'customers' && (
            <CustomersPage
              customers={customers}
              onOpenAddCustomer={handleOpenAddCustomer}
              onEditCustomer={handleEditCustomer}
              onOpenCustomerDetail={(cust) => setSelectedCustomerForDetail(cust)}
              onRecordServiceForCustomer={(cust) => handleOpenRecordService(cust)}
              onOpenNewBill={handleOpenNewBill}
              onArchiveToggle={handleArchiveToggle}
              initialSearch={searchQuery}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryPage
              inventory={inventory}
              onAddItem={async (data) => {
                await addInventoryItem(data, BUSINESS_OWNER_ID);
                showToast('Part Added', `${data.name} added to store inventory.`, 'success');
              }}
              onUpdateItem={async (id, updates) => {
                await updateInventoryItem(id, updates, BUSINESS_OWNER_ID);
                showToast('Part Updated', `${updates.name || 'Inventory item'} updated.`, 'success');
              }}
              onAdjustQuantity={async (id, delta, reason) => {
                await adjustInventoryQuantity(id, delta, reason || 'Manual stock adjustment', BUSINESS_OWNER_ID);
              }}
              onDeleteItem={async (id) => {
                await deleteInventoryItem(id, BUSINESS_OWNER_ID);
                showToast('Part Removed', 'Inventory item deleted.', 'warning');
              }}
              ownerId={BUSINESS_OWNER_ID}
              initialSearch={searchQuery}
              onOpenWholesaleSales={() => selectTab('wholesale_sales')}
            />
          )}

          {activeTab === 'wholesale_sales' && (
            <WholesaleSalesPage
              inventory={inventory}
              wholesaleSales={wholesaleSales}
              initialSearch={searchQuery}
              onRecordSale={async (saleInput: WholesaleSaleInput) => {
                const res = await recordWholesaleSale(saleInput, BUSINESS_OWNER_ID);
                showToast(
                  `Wholesale Bill ${res.billNumber} Saved`,
                  `${saleInput.technicianName} · ₹${saleInput.totalAmount.toLocaleString('en-IN')} · Stock deducted`,
                  'success'
                );
                return res;
              }}
              onUpdatePaymentStatus={async (saleId: string, status: PaymentStatus) => {
                await updateWholesaleSalePaymentStatus(saleId, status, BUSINESS_OWNER_ID);
                showToast('Payment Updated', `Marked wholesale bill as ${status}.`, 'success');
              }}
              onDeleteSale={async (saleId: string, options: { restoreStock: boolean }) => {
                const res = await deleteWholesaleSale(saleId, options, BUSINESS_OWNER_ID);
                showToast(
                  'Wholesale Bill Deleted',
                  `${res.billNumber} deleted${res.restoredStock ? ` · Stock restored (${res.restoredItems.length} SKU)` : ''}.`,
                  'warning'
                );
                return res;
              }}
            />
          )}

          {activeTab === 'customer_bills' && (
            <CustomerBillsPage
              customers={customers}
              inventory={inventory}
              customerBills={customerBills}
              serviceRecords={serviceRecords}
              settings={settings}
              initialSearch={searchQuery}
              preselectedCustomer={preselectedCustomerForBill}
              onClearPreselectedCustomer={() => setPreselectedCustomerForBill(null)}
              onRecordBill={async (billInput: CustomerBillInput) => {
                const res = await recordCustomerBill(billInput, BUSINESS_OWNER_ID);
                showToast(
                  `Customer Bill ${res.billNumber} Saved`,
                  `${billInput.customerName} · ₹${billInput.totalAmount.toLocaleString('en-IN')}`,
                  'success'
                );
                return res;
              }}
              onUpdateBillPaymentStatus={handleUpdateBillPaymentStatus}
              onDeleteBill={handleDeleteCustomerBill}
              onUpdateServicePaymentStatus={handleUpdateServicePaymentStatus}
              onOpenCustomerDetail={(cust) => setSelectedCustomerForDetail(cust)}
            />
          )}

          {activeTab === 'service_history' && (
            <ServiceHistoryPage
              serviceRecords={serviceRecords}
              customers={customers}
              settings={settings}
              onOpenCustomerDetail={(cust) => setSelectedCustomerForDetail(cust)}
              onUpdatePaymentStatus={handleUpdateServicePaymentStatus}
              onDeleteServiceRecord={handleDeleteServiceRecord}
            />
          )}

          {activeTab === 'reminders' && (
            <RemindersQueuePage
              initialView={queueView}
              reminders={reminders}
              customers={customers}
              messageAttempts={attemptsWithDelivery}
              onOpenCustomerDetail={(cust) => setSelectedCustomerForDetail(cust)}
              onOpenReminderAction={(rem) => setSelectedReminderForAction(rem)}
              onOpenWhatsAppPreview={(rem, cust) => {
                setReminderForWhatsApp(rem);
                setCustomerForWhatsApp(cust);
              }}
              onOpenRecordService={(cust) => handleOpenRecordService(cust)}
            />
          )}

          {activeTab === 'daily_reports' && (
            <DailyReportsPage
              reports={ownerReports}
              settings={settings}
              onRunBatch={handleTriggerDailyBatch}
              onOpenReport={(rpt) => setSelectedReportForView(rpt)}
              batchRunning={batchRunning}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPage
              settings={settings}
              onSaveSettings={async (updated) => {
                const effectiveOwnerId = BUSINESS_OWNER_ID;
                await saveSettings(updated, effectiveOwnerId);
              }}
              customers={customers}
              serviceRecords={serviceRecords}
              inventory={inventory}
              onOpenSeedDataModal={() => setIsSeedModalOpen(true)}
              hasSampleData={hasSampleData}
            />
          )}

          {activeTab === 'automated_tests' && <AutomatedTestsPage />}
          </Reveal>
          </Suspense>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <MobileNav
        activeTab={activeTab}
        setActiveTab={selectTab}
        onOpenRecordService={() => handleOpenRecordService()}
        lowStockCount={inventoryLowStockCount}
      />

      {/* MODALS */}
      <Suspense fallback={<div className="modal-loading" role="status">Opening…</div>}>
      {isCustomerModalOpen && (
        <CustomerModal
          isOpen={isCustomerModalOpen}
        onClose={() => setIsCustomerModalOpen(false)}
        onSave={handleSaveCustomer}
        existingCustomers={customers}
          customerToEdit={customerToEdit}
        />
      )}

      {selectedCustomerForDetail && (
        <CustomerDetailDrawer
          customer={selectedCustomerForDetail}
          onClose={() => setSelectedCustomerForDetail(null)}
          serviceHistory={serviceRecords.filter((s) => s.customerId === selectedCustomerForDetail?.id)}
          reminders={reminders.filter((r) => r.customerId === selectedCustomerForDetail?.id)}
          customerBills={customerBills.filter((b) => b.customerId === selectedCustomerForDetail?.id)}
          settings={settings}
          onEdit={(cust) => {
            setSelectedCustomerForDetail(null);
            handleEditCustomer(cust);
          }}
          onRecordServiceForCustomer={(cust) => {
            setSelectedCustomerForDetail(null);
            handleOpenRecordService(cust);
          }}
          onOpenNewBill={(cust) => {
            setSelectedCustomerForDetail(null);
            handleOpenNewBill(cust);
          }}
          onArchiveToggle={handleArchiveToggle}
          onPauseToggle={handleCustomerPauseToggle}
          onUpdateBillPaymentStatus={handleUpdateBillPaymentStatus}
          onDeleteBill={handleDeleteCustomerBill}
          onUpdateServicePaymentStatus={handleUpdateServicePaymentStatus}
        />
      )}

      {isRecordServiceModalOpen && (
        <RecordServiceModal
          isOpen={isRecordServiceModalOpen}
          onClose={() => setIsRecordServiceModalOpen(false)}
          customers={customers.filter((c) => c.status === 'active')}
          preselectedCustomer={preselectedCustomerForService}
          onSave={handleSaveServiceRecord}
          inventory={inventory}
          settings={settings}
        />
      )}

      {selectedReminderForAction && (
        <ReminderActionModal
          isOpen={!!selectedReminderForAction}
        onClose={() => setSelectedReminderForAction(null)}
        reminder={selectedReminderForAction}
        customerPaused={customers.find((c) => c.id === selectedReminderForAction.customerId)?.remindersPaused}
        onReschedule={async (remId, custId, newDate, reason) => {
          const effectiveOwnerId = BUSINESS_OWNER_ID;
          await rescheduleReminder(remId, custId, newDate, reason, effectiveOwnerId);
        }}
        onPauseToggle={async (remId, custId, isPaused) => {
          const effectiveOwnerId = BUSINESS_OWNER_ID;
          await togglePauseReminder(remId, custId, isPaused, effectiveOwnerId);
        }}
        onMarkManualContact={async (remId, notes) => {
          const effectiveOwnerId = BUSINESS_OWNER_ID;
          await markReminderContactedManually(remId, notes, effectiveOwnerId);
        }}
        onOpenWhatsAppPreview={(rem) => {
          const c = customers.find((cust) => cust.id === rem.customerId);
          if (c) {
            setReminderForWhatsApp(rem);
            setCustomerForWhatsApp(c);
          }
        }}
        />
      )}

      {reminderForWhatsApp && customerForWhatsApp && (
        <DirectWhatsAppPreviewModal
        isOpen={!!reminderForWhatsApp && !!customerForWhatsApp}
        onClose={() => {
          setReminderForWhatsApp(null);
          setCustomerForWhatsApp(null);
        }}
        reminder={reminderForWhatsApp}
        customer={customerForWhatsApp}
          settings={settings}
        />
      )}

      {selectedReportForView && (
        <DailyReportModal
        isOpen={!!selectedReportForView}
        onClose={() => setSelectedReportForView(null)}
          report={selectedReportForView}
        />
      )}

      {isSeedModalOpen && (
        <SeedDataModal
        isOpen={isSeedModalOpen}
        onClose={() => setIsSeedModalOpen(false)}
        hasSampleData={hasSampleData}
        onSeedData={async () => {
          const effectiveOwnerId = BUSINESS_OWNER_ID;
          await seedSampleData(effectiveOwnerId);
        }}
        onPurgeData={async () => {
          const effectiveOwnerId = BUSINESS_OWNER_ID;
          return await purgeSampleData(customers, serviceRecords, reminders, effectiveOwnerId, inventory);
        }}
        />
      )}
      </Suspense>
    </div>
    </MotionConfig>
  );
}

