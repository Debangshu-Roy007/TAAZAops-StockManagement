import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Cloud, LogIn, LogOut, Plus, RotateCcw, Save, Store } from 'lucide-react';
import { getFirebaseProjectInfo } from '../lib/firebase';
import type { BusinessSettings, ShopSummary, WorkspaceSnapshot } from '../types/taaza';

interface SettingsViewProps {
  snapshot: WorkspaceSnapshot;
  shops: ShopSummary[];
  user: User | null;
  isCloudMode: boolean;
  onUpdateSettings: (updates: Partial<BusinessSettings>) => Promise<void>;
  onSwitchShop: (shopId: string) => Promise<void>;
  onCreateShop: (input: {
    name: string;
    tagline?: string;
    currency: string;
    seedDemo: boolean;
  }) => Promise<string>;
  onResetDemo: () => Promise<void>;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  snapshot,
  shops,
  user,
  isCloudMode,
  onUpdateSettings,
  onSwitchShop,
  onCreateShop,
  onResetDemo,
  onSignIn,
  onSignOut,
}) => {
  const b = snapshot.business;
  const [name, setName] = useState(b.name);
  const [tagline, setTagline] = useState(b.tagline);
  const [currency, setCurrency] = useState(b.currency);
  const [criticalDays, setCriticalDays] = useState(String(b.expiryCriticalDays));
  const [warningDays, setWarningDays] = useState(String(b.expiryWarningDays));
  const [slowDays, setSlowDays] = useState(String(b.slowMovingDays));
  const [excessDays, setExcessDays] = useState(String(b.excessCoverageDays));
  const [minMargin, setMinMargin] = useState(String(b.minGrossMarginPct));

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [geminiHealthy, setGeminiHealthy] = useState<boolean | null>(null);
  const [emailHealthy, setEmailHealthy] = useState<boolean | null>(null);

  const [newShopName, setNewShopName] = useState('');
  const [newShopTagline, setNewShopTagline] = useState('');
  const [newShopCurrency, setNewShopCurrency] = useState(b.currency || '₹');
  const [newShopSeedDemo, setNewShopSeedDemo] = useState(false);
  const [shopActionLoading, setShopActionLoading] = useState(false);
  const [shopActionError, setShopActionError] = useState<string | null>(null);
  const [shopActionMsg, setShopActionMsg] = useState<string | null>(null);

  const fbInfo = getFirebaseProjectInfo();

  useEffect(() => {
    setName(b.name);
    setTagline(b.tagline);
    setCurrency(b.currency);
    setCriticalDays(String(b.expiryCriticalDays));
    setWarningDays(String(b.expiryWarningDays));
    setSlowDays(String(b.slowMovingDays));
    setExcessDays(String(b.excessCoverageDays));
    setMinMargin(String(b.minGrossMarginPct));
  }, [b]);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => {
        setGeminiHealthy(Boolean(d?.geminiConfigured));
        setEmailHealthy(Boolean(d?.emailConfigured));
      })
      .catch(() => {
        setGeminiHealthy(false);
        setEmailHealthy(false);
      });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await onUpdateSettings({
        name: name.trim() || b.name,
        tagline: tagline.trim(),
        currency: currency.trim() || '₹',
        expiryCriticalDays: Math.max(1, Number(criticalDays) || 3),
        expiryWarningDays: Math.max(2, Number(warningDays) || 14),
        slowMovingDays: Math.max(7, Number(slowDays) || 30),
        excessCoverageDays: Math.max(14, Number(excessDays) || 45),
        minGrossMarginPct: Math.max(0, Math.min(95, Number(minMargin) || 18)),
      });
      setSavedMsg('Store settings and alert thresholds updated.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateShopSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShopName.trim()) {
      setShopActionError('Enter a shop location name.');
      return;
    }
    setShopActionLoading(true);
    setShopActionError(null);
    setShopActionMsg(null);
    try {
      await onCreateShop({
        name: newShopName.trim(),
        tagline: newShopTagline.trim() || 'Isolated branch inventory & sales workspace',
        currency: newShopCurrency.trim() || '₹',
        seedDemo: newShopSeedDemo,
      });
      setShopActionMsg(`Created and switched to "${newShopName.trim()}".`);
      setNewShopName('');
      setNewShopTagline('');
      setNewShopSeedDemo(false);
    } catch (err) {
      setShopActionError(err instanceof Error ? err.message : 'Unable to create shop location.');
    } finally {
      setShopActionLoading(false);
    }
  };

  const handleSwitchShopClick = async (shopId: string) => {
    if (shopId === snapshot.business.id) return;
    setShopActionLoading(true);
    setShopActionError(null);
    setShopActionMsg(null);
    try {
      await onSwitchShop(shopId);
      setShopActionMsg('Active shop location switched.');
    } catch (err) {
      setShopActionError(err instanceof Error ? err.message : 'Failed to switch shop location.');
    } finally {
      setShopActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Store Settings &amp; Workspace Configuration
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Configure expiry alert windows, slow-moving thresholds, multi-shop locations, and cloud sync.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Thresholds & Store Form */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 bg-white border border-slate-200/80 shadow-xs rounded-xl p-6 space-y-4 text-sm"
        >
          <h2 className="font-display text-base font-bold text-slate-900">
            Business Profile &amp; Alert Thresholds
          </h2>

          {savedMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
              {savedMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Business Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Currency Symbol</label>
              <input
                required
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Tagline / Store Note</label>
            <input
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200/80">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Critical Expiry Alert (days)
              </label>
              <input
                type="number"
                min="1"
                max="30"
                value={criticalDays}
                onChange={(e) => setCriticalDays(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Warning Expiry Window (days)
              </label>
              <input
                type="number"
                min="2"
                max="90"
                value={warningDays}
                onChange={(e) => setWarningDays(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Slow-Moving Review Period (days)
              </label>
              <input
                type="number"
                min="7"
                max="180"
                value={slowDays}
                onChange={(e) => setSlowDays(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Excess Stock Coverage Threshold (days)
              </label>
              <input
                type="number"
                min="14"
                max="365"
                value={excessDays}
                onChange={(e) => setExcessDays(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Min Acceptable Combo Gross Margin (%)
              </label>
              <input
                type="number"
                min="0"
                max="95"
                value={minMargin}
                onChange={(e) => setMinMargin(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] shadow-xs disabled:opacity-50 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </form>

        {/* Right: Multi-Shop, Cloud Auth & Integration Status */}
        <div className="lg:col-span-5 space-y-5">
          {/* Multi-Shop Locations Card */}
          <div className="bg-white border border-slate-200/80 shadow-xs rounded-xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#064E3B] flex items-center justify-center">
                  <Store className="w-4 h-4" />
                </div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Multi-Shop Locations
                </h2>
              </div>
              <span className="font-mono-num text-xs font-medium text-slate-500">
                {shops.length} location{shops.length === 1 ? '' : 's'}
              </span>
            </div>

            <p className="text-xs text-slate-600">
              Inventory, suppliers, sales, and reports are strictly isolated per shop workspace.
              {isCloudMode && ' Firestore rules verify shop membership on every read and write.'}
            </p>

            {shopActionError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {shopActionError}
              </div>
            )}
            {shopActionMsg && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                {shopActionMsg}
              </div>
            )}

            <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-lg overflow-hidden">
              {shops.map((shop) => {
                const isActive = shop.id === snapshot.business.id;
                return (
                  <div
                    key={shop.id}
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                      isActive ? 'bg-emerald-50/50' : 'bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{shop.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono-num truncate">
                        {shop.currency} · {shop.isDemo ? 'Demo' : 'Live'}
                        {shop.tagline ? ` · ${shop.tagline}` : ''}
                      </p>
                    </div>
                    {isActive ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#064E3B] shrink-0">
                        <Check className="w-3.5 h-3.5 text-[#059669]" />
                        Active
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={shopActionLoading}
                        onClick={() => handleSwitchShopClick(shop.id)}
                        className="px-2.5 py-1 text-xs font-medium text-[#064E3B] border border-slate-200 rounded-md hover:bg-emerald-50 hover:border-emerald-200 disabled:opacity-50 shrink-0 transition-colors"
                      >
                        Switch
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleCreateShopSubmit}
              className="pt-3 border-t border-slate-200/80 space-y-2.5 text-xs"
            >
              <p className="font-semibold text-slate-900">Create New Shop Location</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  required
                  value={newShopName}
                  onChange={(e) => setNewShopName(e.target.value)}
                  placeholder="Branch name (e.g. Koramangala Store)"
                  className="sm:col-span-2 px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B]"
                />
                <input
                  required
                  value={newShopCurrency}
                  onChange={(e) => setNewShopCurrency(e.target.value)}
                  placeholder="₹"
                  className="px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B]"
                />
              </div>
              <input
                value={newShopTagline}
                onChange={(e) => setNewShopTagline(e.target.value)}
                placeholder="Branch tagline or address note (optional)"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B]"
              />
              <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newShopSeedDemo}
                  onChange={(e) => setNewShopSeedDemo(e.target.checked)}
                  className="rounded border-slate-300 accent-[#064E3B]"
                />
                Seed starter sample catalog &amp; suppliers for this location
              </label>
              <button
                type="submit"
                disabled={shopActionLoading}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] disabled:opacity-50 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                {shopActionLoading ? 'Creating Shop...' : 'Add Shop Location'}
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200/80 shadow-xs rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#064E3B] flex items-center justify-center">
                <Cloud className="w-4 h-4" />
              </div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Database &amp; Account Isolation
              </h2>
            </div>

            <div className="text-xs space-y-1.5 text-slate-600">
              <p>
                Mode:{' '}
                <strong className="text-slate-900">
                  {isCloudMode ? 'Cloud Firestore (Authenticated)' : 'Demo Mode (Browser Persistence)'}
                </strong>
              </p>
              <p className="font-mono-num">
                Firebase Project: {fbInfo.projectId} · DB: {fbInfo.databaseId}
              </p>
              <p className="font-mono-num">
                Active Workspace ID: {snapshot.business.id}
              </p>
              <p>
                Gemini AI Backend:{' '}
                <strong className={geminiHealthy ? 'text-emerald-700' : 'text-amber-700'}>
                  {geminiHealthy === null
                    ? 'Checking...'
                    : geminiHealthy
                      ? 'Configured via server environment'
                      : 'GEMINI_API_KEY not configured on server'}
                </strong>
              </p>
              <p>
                Email Alert Webhook:{' '}
                <strong className={emailHealthy ? 'text-emerald-700' : 'text-amber-700'}>
                  {emailHealthy === null
                    ? 'Checking...'
                    : emailHealthy
                      ? 'Configured via EMAIL_WEBHOOK_URL'
                      : 'Not configured (set EMAIL_WEBHOOK_URL in server environment)'}
                </strong>
              </p>
            </div>

            <div className="pt-2 flex flex-wrap gap-2">
              {user ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out ({user.email})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Sign in with Google for Cloud Sync
                </button>
              )}
              <button
                type="button"
                onClick={onResetDemo}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Demo Data
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200/80 shadow-xs rounded-xl p-5 space-y-2.5">
            <h2 className="font-display text-base font-bold text-slate-900">
              Live Feature Walkthrough
            </h2>
            <ol className="text-xs text-slate-600 space-y-1.5 list-decimal list-inside">
              <li>Open <strong>Daily Intelligence</strong> for evidence-backed expiry, slow-stock, and excess alerts.</li>
              <li>Open <strong>Inventory</strong> to scan barcodes via camera/manual entry or test <strong>Invoice OCR</strong>.</li>
              <li>Manage vendor directories, batch costs, and purchase histories inside <strong>Suppliers</strong>.</li>
              <li>Record a sale in <strong>Sales</strong> using barcode scan or manual items with automatic FEFO deduction.</li>
              <li>Inspect <strong>Smart Combo Offers</strong> &rarr; <strong>Purchase Patterns</strong> for co-occurrence rules.</li>
              <li>Switch or create isolated shop locations in the sidebar switcher or above.</li>
              <li>Ask <strong>AI Business Assistant</strong> to compare sales periods or inspect supplier/combo metrics.</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};
