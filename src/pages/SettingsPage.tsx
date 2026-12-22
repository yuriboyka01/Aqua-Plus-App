import { PageHeading } from '../components/OperationsUI';
import React, { useState, useEffect } from 'react';
import { AppSettings, Customer, ServiceRecord, InventoryItem } from '../types';
import { DEFAULT_SERVICE_CATEGORIES, APP_VERSION, APP_LATEST_RELEASE_URL, APP_RELEASES_URL } from '../lib/constants';
import { exportCustomersToCsv, exportServiceRecordsToCsv, exportInventoryToCsv } from '../utils/csvExport';
import { useAuth } from '../context/AuthContext';
import {
  fetchIntegrationStatus,
  testWhatsAppIntegration,
  testEmailIntegration,
  getApiBaseUrl,
  checkBackendHealth,
} from '../services/apiService';
import { isNativeShell } from '../utils/apiUtils';
import {
  fetchLatestRelease,
  GitHubReleaseInfo,
  isOtaCompatible,
} from '../services/releaseService';
import {
  applyPendingOtaUpdate,
  checkAndDownloadOtaUpdate,
  getInstalledOtaState,
  InstalledOtaState,
  resetToBuiltinBundle,
  subscribeOtaState,
} from '../services/otaService';

interface SettingsPageProps {
  settings: AppSettings;
  onSaveSettings: (updated: Partial<AppSettings>) => Promise<void>;
  customers: Customer[];
  serviceRecords: ServiceRecord[];
  inventory?: InventoryItem[];
  onOpenSeedDataModal: () => void;
  hasSampleData: boolean;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  onSaveSettings,
  customers,
  serviceRecords,
  inventory = [],
  onOpenSeedDataModal,
  hasSampleData,
}) => {
  const { currentUser, isOwner, logOut } = useAuth();

  // Local state for editable settings
  const [formData, setFormData] = useState<AppSettings>(settings);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Integration testing state
  const [integrationStatuses, setIntegrationStatuses] = useState<{
    whatsapp: { status: string; details: string };
    email: { status: string; details: string };
    gemini: { status: string; details: string; model?: string };
  }>({
    whatsapp: { status: 'not_configured', details: 'Checking status...' },
    email: { status: 'not_configured', details: 'Checking status...' },
    gemini: { status: 'not_configured', details: 'Checking status...' },
  });

  const [testPhone, setTestPhone] = useState('7010329920');
  const [testEmail, setTestEmail] = useState('aquaplusrosales@gmail.com');
  const [testingWa, setTestingWa] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [waTestOutput, setWaTestOutput] = useState<string | null>(null);
  const [emailTestOutput, setEmailTestOutput] = useState<string | null>(null);
  const apiBaseUrl = getApiBaseUrl();
  const [apiHealthNote, setApiHealthNote] = useState<{ ok: boolean; message: string } | null>(null);
  const nativeShell = isNativeShell();
  const apiEndpointMode = apiBaseUrl ? 'Trusted backend configured' : 'Backend unavailable';

  // GitHub Release & OTA update inspection state
  const [releaseInfo, setReleaseInfo] = useState<GitHubReleaseInfo | null>(null);
  const [checkingRelease, setCheckingRelease] = useState(false);
  const [releaseCheckError, setReleaseCheckError] = useState<string | null>(null);
  const [otaState, setOtaState] = useState<InstalledOtaState | null>(null);
  const [installingOta, setInstallingOta] = useState(false);
  const [otaActionMessage, setOtaActionMessage] = useState<string | null>(null);

  const checkReleaseStatus = async (currentVer?: string) => {
    setCheckingRelease(true);
    setReleaseCheckError(null);
    try {
      const installed = otaState ?? (nativeShell ? await getInstalledOtaState().catch(() => null) : null);
      if (installed && !otaState) setOtaState(installed);
      const effectiveVersion = currentVer || installed?.activeVersion || APP_VERSION;
      const info = await fetchLatestRelease(effectiveVersion);
      setReleaseInfo(info);
    } catch (err: any) {
      setReleaseCheckError(err?.message || 'Unable to check GitHub Releases automatically');
    } finally {
      setCheckingRelease(false);
    }
  };

  const handleInstallOtaUpdate = async () => {
    if (!nativeShell) return;
    setInstallingOta(true);
    setReleaseCheckError(null);
    setOtaActionMessage(null);
    try {
      if (otaState?.pendingBundleId && releaseInfo?.version === otaState.pendingVersion) {
        await applyPendingOtaUpdate(otaState.pendingBundleId);
        return;
      }
      const res = await checkAndDownloadOtaUpdate({
        applyImmediately: true,
        preloadedRelease: releaseInfo ?? undefined,
      });
      if (res.status === 'up_to_date') {
        setOtaActionMessage(`Already running the latest version (v${res.currentVersion}).`);
      } else if (res.status === 'apk_required') {
        setOtaActionMessage(
          `Release ${res.release.tagName} requires a full APK install (native update or no OTA bundle attached).`
        );
      }
    } catch (err: any) {
      setReleaseCheckError(err?.message || 'Live OTA update failed');
    } finally {
      setInstallingOta(false);
    }
  };

  const handleRevertBuiltin = async () => {
    if (!nativeShell) return;
    setInstallingOta(true);
    setReleaseCheckError(null);
    try {
      await resetToBuiltinBundle();
    } catch (err: any) {
      setReleaseCheckError(err?.message || 'Failed to revert to built-in bundle');
      setInstallingOta(false);
    }
  };

  useEffect(() => {
    setFormData(settings);
  }, [settings]);

  useEffect(() => {
    loadIntegrationStatus();
    let unsubscribe = () => {};
    if (nativeShell) {
      unsubscribe = subscribeOtaState((nextState) => {
        setOtaState(nextState);
      });
      getInstalledOtaState()
        .then((installed) => {
          setOtaState(installed);
          return checkReleaseStatus(installed.activeVersion);
        })
        .catch(() => checkReleaseStatus());
    } else {
      checkReleaseStatus();
    }
    return unsubscribe;
  }, []);

  const loadIntegrationStatus = async () => {
    try {
      const res = await fetchIntegrationStatus();
      setIntegrationStatuses({
        whatsapp: {
          status: res.whatsapp?.status || 'not_configured',
          details: res.whatsapp?.details || 'Credentials not verified in server environment',
        },
        email: {
          status: res.email?.status || 'not_configured',
          details: res.email?.details || 'SMTP credentials not configured on server',
        },
        gemini: {
          status: res.gemini?.status || 'not_configured',
          details: res.gemini?.details || 'GEMINI_API_KEY not configured on server',
          model: res.gemini?.model,
        },
      });
    } catch {
      // fallback
    }
  };

  const handleChange = (field: keyof AppSettings, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleCategoryIntervalChange = (category: string, days: number) => {
    setFormData((prev) => ({
      ...prev,
      categoryIntervals: {
        ...prev.categoryIntervals,
        [category]: Number(days) || 90,
      },
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedSuccess(false);
    setSaveError(null);
    try {
      await onSaveSettings(formData);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err: any) {
      console.error(err);
      setSaveError(err?.message || 'Failed to save settings. Please check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestWhatsApp = async () => {
    setTestingWa(true);
    setWaTestOutput(null);
    try {
      const res = await testWhatsAppIntegration(testPhone, 'AquaPlus Owner Test');
      if (res.success) {
        setWaTestOutput(`Accepted by Meta; delivery is not confirmed until a webhook status arrives. Message ID: ${res.providerMessageId}`);
      } else {
        setWaTestOutput(`Gateway response: ${res.error || 'Failed to dispatch'}`);
      }
    } catch (e: any) {
      setWaTestOutput(`Error: ${e.message}`);
    } finally {
      setTestingWa(false);
    }
  };

  const handleTestEmail = async () => {
    setTestingEmail(true);
    setEmailTestOutput(null);
    try {
      const res = await testEmailIntegration(testEmail);
      if (res.success) {
        setEmailTestOutput('Daily report test email successfully sent.');
      } else {
        setEmailTestOutput(`Provider response: ${res.error || 'Email credentials not configured'}`);
      }
    } catch (e: any) {
      setEmailTestOutput(`Error: ${e.message}`);
    } finally {
      setTestingEmail(false);
    }
  };

  const renderIntegrationState = (status: string) => {
    const connected = status === 'configured';
    return (
      <span className={connected ? 'text-[13px] font-semibold text-[var(--color-ink)]' : 'text-[13px] font-semibold text-[var(--color-stamp-red)]'}>
        {connected ? 'Connected' : 'Not connected'}
      </span>
    );
  };

  return (
    <div className="directory-page pb-8">
      <PageHeading
        title="Settings"
        detail="Business profile, service intervals and messaging"
        actions={savedSuccess ? <span role="status" className="text-[13px] font-semibold text-[var(--color-ink)]">Saved</span> : undefined}
      />

      {saveError && (
        <div className="flex items-center justify-between gap-2" role="alert">
          <p className="field-error">{saveError}</p>
          <button type="button" onClick={() => setSaveError(null)} className="action action-subtle">
            Dismiss
          </button>
        </div>
      )}

      <form onSubmit={handleSave} className="grid gap-6">
        <section className="sheet-section" style={{ borderTop: 0, paddingTop: 0 }}>
          <h2 className="sheet-section-title">1. Business profile</h2>
          <div className="field-row">
            <label className="field">
              <span className="field-label">Business name *</span>
              <input
                type="text"
                value={formData.businessName}
                onChange={(e) => handleChange('businessName', e.target.value)}
                required
              />
            </label>

            <label className="field">
              <span className="field-label">City / region *</span>
              <input
                type="text"
                value={formData.location}
                onChange={(e) => handleChange('location', e.target.value)}
                required
              />
            </label>
          </div>

          <label className="field">
            <span className="field-label">Shop / business address *</span>
            <input
              type="text"
              value={formData.businessAddress}
              onChange={(e) => handleChange('businessAddress', e.target.value)}
              required
            />
          </label>

          <div className="field-row">
            <label className="field">
              <span className="field-label">Primary business phone *</span>
              <input
                type="text"
                value={formData.primaryPhone}
                onChange={(e) => handleChange('primaryPhone', e.target.value)}
                required
              />
            </label>

            <label className="field">
              <span className="field-label">Secondary phone</span>
              <input
                type="text"
                value={formData.secondaryPhone}
                onChange={(e) => handleChange('secondaryPhone', e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Business email</span>
              <input
                type="email"
                value={formData.businessEmail}
                onChange={(e) => handleChange('businessEmail', e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Website</span>
              <input
                type="url"
                value={formData.website}
                onChange={(e) => handleChange('website', e.target.value)}
              />
            </label>
          </div>
        </section>

        <section className="sheet-section">
          <h2 className="sheet-section-title">2. Service intervals (days)</h2>
          <p className="field-hint">
            Default maintenance intervals in days. Individual records and customers can override these.
          </p>
          <div className="field-row">
            {DEFAULT_SERVICE_CATEGORIES.map((cat) => {
              const currentDays = formData.categoryIntervals?.[cat.category] || cat.defaultDays;
              return (
                <label key={cat.category} className="field">
                  <span className="field-label">{cat.category}</span>
                  <input
                    type="number"
                    min="15"
                    max="730"
                    step="15"
                    value={currentDays}
                    onChange={(e) => handleCategoryIntervalChange(cat.category, Number(e.target.value))}
                  />
                </label>
              );
            })}
          </div>
        </section>

        <section className="sheet-section">
          <h2 className="sheet-section-title">3. WhatsApp reminder templates</h2>
          <p className="field-hint">
            Variables: {'{{customer_name}}'} · {'{{last_service_date}}'} · {'{{business_phone}}'} · {'{{business_name}}'}
          </p>
          <label className="field">
            <span className="field-label">English template</span>
            <textarea
              rows={3}
              value={formData.whatsappTemplateEn}
              onChange={(e) => handleChange('whatsappTemplateEn', e.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Tamil template (தமிழ்)</span>
            <textarea
              rows={3}
              value={formData.whatsappTemplateTa}
              onChange={(e) => handleChange('whatsappTemplateTa', e.target.value)}
            />
          </label>
        </section>

        <section className="sheet-section">
          <div className="section-title">
            <h2 className="sheet-section-title">4. Integrations &amp; backend API</h2>
            <button type="button" onClick={loadIntegrationStatus} className="action action-subtle">
              Refresh
            </button>
          </div>

          <div className="sheet-kv">
            <div className="sheet-kv-row">
              <span>WhatsApp Cloud API</span>
              {renderIntegrationState(integrationStatuses.whatsapp.status)}
            </div>
            <div className="sheet-kv-row">
              <span>Gemini Vision AI</span>
              {renderIntegrationState(integrationStatuses.gemini.status)}
            </div>
            <div className="sheet-kv-row">
              <span>Email SMTP / Resend</span>
              {renderIntegrationState(integrationStatuses.email.status)}
            </div>
            <div className="sheet-kv-row">
              <span>API mode</span>
              <strong>{apiEndpointMode}</strong>
            </div>
          </div>

          <p className="field-hint">{integrationStatuses.whatsapp.details}</p>

          <details open={nativeShell || !!apiBaseUrl}>
            <summary className="text-[13px] font-semibold text-[var(--color-accent)] cursor-pointer py-1">
              Backend API URL (required for Android builds)
            </summary>
            <div className="grid gap-2.5 pt-2">
              <p className="field-hint">
                Android uses the HTTPS backend configured in the installed build.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <label className="field flex-1">
                  <input
                    type="url"
                    aria-label="Backend API URL"
                    value={apiBaseUrl}
                    readOnly
                    placeholder="No trusted backend configured"
                  />
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    const health = await checkBackendHealth();
                    setApiHealthNote(health);
                    loadIntegrationStatus();
                  }}
                  className="action"
                >
                  Check backend
                </button>
              </div>
              {apiHealthNote && (
                <p className={apiHealthNote.ok ? 'field-hint' : 'field-error'}>
                  {apiHealthNote.message}
                </p>
              )}
            </div>
          </details>

          <div className="grid gap-2 pt-1">
            <span className="field-label">Test WhatsApp gateway</span>
            <div className="flex flex-col sm:flex-row gap-2">
              <label className="field flex-1">
                <input
                  type="text"
                  aria-label="Test WhatsApp phone"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="Phone e.g. 7010329920"
                />
              </label>
              <button
                type="button"
                onClick={handleTestWhatsApp}
                disabled={testingWa}
                className="action"
              >
                {testingWa ? 'Testing...' : 'Test WhatsApp'}
              </button>
            </div>
            {waTestOutput && <p className="field-hint">{waTestOutput}</p>}
          </div>
        </section>

        <section className="sheet-section">
          <h2 className="sheet-section-title">5. Daily digest &amp; email</h2>
          <div className="field-row">
            <label className="field">
              <span className="field-label">Owner digest email *</span>
              <input
                type="email"
                value={formData.ownerNotificationEmail}
                onChange={(e) => handleChange('ownerNotificationEmail', e.target.value)}
                required
              />
            </label>

            <div className="field">
              <span className="field-label">Send schedule</span>
              <p className="field-hint">Managed by Cloud Scheduler for this deployment.</p>
            </div>
          </div>

          <label className="field-check">
            <input
              type="checkbox"
              checked={formData.ownerEmailConfirmed}
              onChange={(e) => handleChange('ownerEmailConfirmed', e.target.checked)}
            />
            <span>Confirm {formData.ownerNotificationEmail} as authorized owner recipient</span>
          </label>

          <div className="grid gap-2">
            <span className="field-label">Test owner email delivery</span>
            <div className="flex flex-col sm:flex-row gap-2">
              <label className="field flex-1">
                <input
                  type="email"
                  aria-label="Test email recipient"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                />
              </label>
              <button
                type="button"
                onClick={handleTestEmail}
                disabled={testingEmail}
                className="action"
              >
                {testingEmail ? 'Sending...' : 'Send test digest'}
              </button>
            </div>
            {emailTestOutput && <p className="field-hint">{emailTestOutput}</p>}
          </div>
        </section>

        <section className="sheet-section">
          <h2 className="sheet-section-title">6. Data export &amp; sample data</h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => exportCustomersToCsv(customers)} className="action">
              Export customers ({customers.length})
            </button>
            <button type="button" onClick={() => exportInventoryToCsv(inventory)} className="action">
              Export stock ({inventory.length})
            </button>
            <button type="button" onClick={() => exportServiceRecordsToCsv(serviceRecords)} className="action">
              Export history ({serviceRecords.length})
            </button>
            <button type="button" onClick={onOpenSeedDataModal} className="action">
              {hasSampleData ? 'Manage sample data' : 'Load sample data'}
            </button>
          </div>
        </section>

        <section className="sheet-section">
          <h2 className="sheet-section-title">7. Mobile app releases &amp; live OTA</h2>
          <div className="sheet-kv">
            <div className="sheet-kv-row">
              <span>Installed version</span>
              <strong>
                v{otaState?.activeVersion || APP_VERSION}
                {otaState?.isOtaActive ? ` (OTA over v${otaState.nativeVersion} APK)` : ''}
              </strong>
            </div>
            <div className="sheet-kv-row">
              <span>Release status</span>
              <strong>
                {checkingRelease
                  ? 'Checking...'
                  : otaState?.pendingVersion
                    ? `v${otaState.pendingVersion} downloaded · Ready to apply`
                    : releaseInfo?.isUpdateAvailable
                      ? `${releaseInfo.tagName} available`
                      : releaseInfo
                        ? 'Up to date'
                        : 'Unknown'}
              </strong>
            </div>
            {releaseInfo?.otaFileName && (
              <div className="sheet-kv-row">
                <span>Live OTA bundle</span>
                <strong>
                  {releaseInfo.otaFileName} · {releaseInfo.otaSizeFormatted}
                  {releaseInfo.otaChecksum ? ' · SHA-256 verified' : ''}
                </strong>
              </div>
            )}
            {releaseInfo?.apkFileName && (
              <div className="sheet-kv-row">
                <span>APK package</span>
                <strong>{releaseInfo.apkFileName} · {releaseInfo.apkSizeFormatted}</strong>
              </div>
            )}
          </div>

          {otaActionMessage && <p className="field-hint">{otaActionMessage}</p>}

          {releaseCheckError && (
            <div className="flex items-center justify-between gap-2">
              <p className="field-error">{releaseCheckError}</p>
              <button type="button" onClick={() => checkReleaseStatus()} disabled={checkingRelease} className="action action-subtle">
                Retry
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {nativeShell && (otaState?.pendingBundleId || (releaseInfo?.isUpdateAvailable && isOtaCompatible(releaseInfo, otaState?.nativeVersion || APP_VERSION))) && (
              <button
                type="button"
                onClick={handleInstallOtaUpdate}
                disabled={installingOta}
                className="action action-primary"
              >
                {installingOta
                  ? 'Installing live update...'
                  : otaState?.pendingVersion
                    ? `Restart & apply v${otaState.pendingVersion}`
                    : `Install live update (${releaseInfo?.tagName})`}
              </button>
            )}
            <a
              href={releaseInfo?.apkDownloadUrl || APP_LATEST_RELEASE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={
                nativeShell && (otaState?.pendingBundleId || (releaseInfo?.isUpdateAvailable && isOtaCompatible(releaseInfo, otaState?.nativeVersion || APP_VERSION)))
                  ? 'action'
                  : 'action action-primary'
              }
            >
              {releaseInfo?.isUpdateAvailable ? `Download ${releaseInfo.tagName} APK` : 'Download Android APK'}
            </a>
            <button type="button" onClick={() => checkReleaseStatus()} disabled={checkingRelease || installingOta} className="action">
              {checkingRelease ? 'Checking...' : 'Check for updates'}
            </button>
            <a href={APP_RELEASES_URL} target="_blank" rel="noopener noreferrer" className="action">
              GitHub releases
            </a>
            {!nativeShell && (
              <a href="/download/app.apk" download="AquaPlus-Service.apk" className="action">
                Direct server APK
              </a>
            )}
            {nativeShell && otaState?.isOtaActive && (
              <button
                type="button"
                onClick={handleRevertBuiltin}
                disabled={installingOta}
                className="action action-subtle"
              >
                Revert to built-in v{otaState.nativeVersion}
              </button>
            )}
          </div>
        </section>

        <section className="sheet-section">
          <h2 className="sheet-section-title">8. Account security</h2>
          <div className="sheet-kv">
            <div className="sheet-kv-row">
              <span>Active session</span>
              <strong>{currentUser?.email || 'Authenticated Owner'}</strong>
            </div>
            <div className="sheet-kv-row">
              <span>User UID</span>
              <strong>{currentUser?.uid || 'guest_owner'}</strong>
            </div>
            <div className="sheet-kv-row">
              <span>Authorized emails</span>
              <strong>nisanth.t9c@gmail.com · aquaplusrosales@gmail.com · vishaalchinnan@gmail.com</strong>
            </div>
          </div>
          {currentUser && (
            <div>
              <button type="button" onClick={logOut} className="action action-danger-solid">
                Sign out
              </button>
            </div>
          )}
        </section>

        <div className="sticky bottom-0 py-3 bg-[var(--color-paper)] border-t border-[var(--color-rule)] flex items-center justify-between gap-3">
          <span className="field-hint">Save changes after editing configuration.</span>
          <button type="submit" disabled={saving} className="action action-primary">
            {saving ? 'Saving...' : 'Save settings'}
          </button>
        </div>
      </form>
    </div>
  );
};
