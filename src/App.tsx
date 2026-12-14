import { useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Bot,
  BrainCircuit,
  Building2,
  CalendarClock,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Package,
  Plus,
  Search,
  Settings,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { AssistantView } from './components/AssistantView';
import { AuthModal } from './components/AuthModal';
import { CombosView } from './components/CombosView';
import { DailyIntelligenceView } from './components/DailyIntelligenceView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExpiryView } from './components/ExpiryView';
import { ForecastView } from './components/ForecastView';
import { InventoryView } from './components/InventoryView';
import { NotificationDrawer } from './components/NotificationDrawer';
import { ReportsView } from './components/ReportsView';
import { SalesView } from './components/SalesView';
import { SettingsView } from './components/SettingsView';
import { SuppliersView } from './components/SuppliersView';
import { TaazaOpsLogo } from './components/TaazaOpsLogo';
import { useTaazaWorkspace } from './hooks/useTaazaWorkspace';
import type { NavSection } from './types/taaza';

interface NavEntry {
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
  group: 'Operations' | 'Intelligence & Analytics' | 'System';
}

const NAV_ITEMS: NavEntry[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Operations' },
  { id: 'inventory', label: 'Inventory', icon: Package, group: 'Operations' },
  { id: 'suppliers', label: 'Suppliers', icon: Building2, group: 'Operations' },
  { id: 'expiry', label: 'Expiry Management', icon: CalendarClock, group: 'Operations' },
  { id: 'sales', label: 'Sales', icon: ShoppingCart, group: 'Operations' },
  { id: 'intelligence', label: 'Daily Intelligence', icon: BrainCircuit, group: 'Intelligence & Analytics' },
  { id: 'combos', label: 'Smart Combo Offers', icon: Sparkles, group: 'Intelligence & Analytics' },
  { id: 'forecast', label: 'AI Demand Forecast', icon: TrendingUp, group: 'Intelligence & Analytics' },
  { id: 'assistant', label: 'AI Business Assistant', icon: Bot, group: 'Intelligence & Analytics' },
  { id: 'reports', label: 'Reports & Analytics', icon: BarChart3, group: 'Intelligence & Analytics' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'System' },
];

const NAV_GROUPS: Array<NavEntry['group']> = [
  'Operations',
  'Intelligence & Analytics',
  'System',
];

function TaazaOpsApp() {
  const workspace = useTaazaWorkspace();
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  const [newShopModalOpen, setNewShopModalOpen] = useState(false);
  const [newShopName, setNewShopName] = useState('');
  const [newShopTagline, setNewShopTagline] = useState('');
  const [newShopCurrency, setNewShopCurrency] = useState('₹');
  const [newShopSeedDemo, setNewShopSeedDemo] = useState(false);
  const [creatingShop, setCreatingShop] = useState(false);
  const [shopModalError, setShopModalError] = useState<string | null>(null);

  const unreadCount = useMemo(
    () => workspace.liveNotifications.filter((n) => !n.read && n.status === 'open').length,
    [workspace.liveNotifications]
  );

  const activeNavLabel =
    NAV_ITEMS.find((i) => i.id === activeSection)?.label || 'Dashboard';

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (globalSearch.trim()) {
      setActiveSection('inventory');
    }
  };

  const handleCreateShopSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShopName.trim()) {
      setShopModalError('Enter a shop name.');
      return;
    }
    setCreatingShop(true);
    setShopModalError(null);
    try {
      await workspace.createShop({
        name: newShopName.trim(),
        tagline: newShopTagline.trim() || 'Isolated branch inventory & sales workspace',
        currency: newShopCurrency.trim() || '₹',
        seedDemo: newShopSeedDemo,
      });
      setNewShopModalOpen(false);
      setNewShopName('');
      setNewShopTagline('');
      setNewShopSeedDemo(false);
    } catch (err) {
      setShopModalError(err instanceof Error ? err.message : 'Unable to create shop location.');
    } finally {
      setCreatingShop(false);
    }
  };

  const avatarSrc =
    workspace.user?.photoURL || '/src/assets/images/avatar_shop_owner_1797271309225.jpg';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200/80">
      <div className="px-5 py-4 border-b border-slate-200/80">
        <TaazaOpsLogo />
        <p className="mt-1 text-[11px] font-medium text-slate-500">
          SmartStock Retail Operations
        </p>
      </div>

      {/* Multi-Shop Workspace Switcher */}
      <div className="px-4 py-3 border-b border-slate-200/80 bg-slate-50/70 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-600">
            {workspace.isCloudMode ? 'Cloud Synced Shop' : 'Demo Mode Shop'}
          </span>
          <button
            type="button"
            onClick={() => {
              setShopModalError(null);
              setNewShopModalOpen(true);
            }}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#059669] hover:text-[#064E3B] transition-colors"
          >
            <Plus className="w-3 h-3" />
            New Shop
          </button>
        </div>

        <select
          aria-label="Switch active shop location"
          value={workspace.snapshot.business.id}
          onChange={(e) => void workspace.switchShop(e.target.value)}
          className="w-full px-2.5 py-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg shadow-2xs focus:outline-none focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/15"
        >
          {workspace.shops.map((shop) => (
            <option key={shop.id} value={shop.id}>
              {shop.name} ({shop.currency})
            </option>
          ))}
        </select>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3.5 space-y-5" aria-label="Primary Navigation">
        {NAV_GROUPS.map((groupName) => (
          <div key={groupName} className="space-y-0.5">
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {groupName}
            </p>
            {NAV_ITEMS.filter((item) => item.group === groupName).map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium rounded-lg transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-[#064E3B] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-emerald-200' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* User Profile & Auth */}
      <div className="p-4 border-t border-slate-200/80 bg-slate-50/40 space-y-3">
        <div className="flex items-center gap-3">
          <img
            src={avatarSrc}
            alt="Shop owner profile"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0 bg-emerald-50"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 truncate">
              {workspace.user?.displayName || 'Demo Shop Owner'}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {workspace.user?.email || 'Local Demo Session'}
            </p>
          </div>
        </div>
        {workspace.user ? (
          <button
            type="button"
            onClick={workspace.handleSignOut}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg shadow-2xs hover:bg-slate-50 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setAuthModalOpen(true);
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg shadow-xs hover:bg-[#065F46] transition-colors"
          >
            <LogIn className="w-3.5 h-3.5" />
            Sign In / Cloud Sync
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-900/40 backdrop-blur-[1px]"
          />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display text-sm font-bold text-slate-900 truncate whitespace-nowrap">
                {activeNavLabel}
              </span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="hidden sm:inline text-xs font-medium text-slate-500 truncate max-w-[180px]">
                {workspace.snapshot.business.name}
              </span>
            </div>
          </div>

          <form onSubmit={handleGlobalSearchSubmit} className="hidden md:flex flex-1 max-w-md relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Search products, SKUs, or barcodes..."
              className="w-full pl-9 pr-14 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/15 transition-all"
            />
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono-num text-slate-400">
              Enter
            </span>
          </form>

          <div className="flex items-center gap-2 shrink-0">
            {activeSection !== 'sales' && (
              <button
                type="button"
                onClick={() => setActiveSection('sales')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#064E3B] rounded-lg shadow-xs hover:bg-[#065F46] transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                New Sale
              </button>
            )}
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label="Open notifications"
              className="relative inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg shadow-2xs hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Bell className="w-4 h-4 text-[#059669]" />
              <span className="hidden sm:inline">Alerts</span>
              {unreadCount > 0 && (
                <span className="font-mono-num font-bold text-rose-600">({unreadCount})</span>
              )}
            </button>
            {!workspace.user && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg shadow-2xs hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 text-[#064E3B]" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </header>

        {/* Sync Error / Loading Banner */}
        {workspace.syncError && (
          <div className="mx-4 sm:mx-6 mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            Cloud sync notice: {workspace.syncError}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {workspace.loading ? (
            <div className="space-y-4 py-8">
              <div className="h-8 w-64 bg-slate-200/70 rounded-lg animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-28 bg-white border border-slate-200/80 rounded-xl animate-pulse" />
                ))}
              </div>
            </div>
          ) : (
            <>
              {activeSection === 'dashboard' && (
                <DashboardView
                  snapshot={workspace.snapshot}
                  onNavigate={setActiveSection}
                  onResetDemo={workspace.resetDemoData}
                />
              )}
              {activeSection === 'intelligence' && (
                <DailyIntelligenceView
                  snapshot={workspace.snapshot}
                  onNavigate={setActiveSection}
                />
              )}
              {activeSection === 'inventory' && (
                <InventoryView
                  snapshot={workspace.snapshot}
                  globalSearch={globalSearch}
                  onAddProduct={workspace.addProduct}
                  onEditProduct={workspace.editProduct}
                  onDeleteProduct={workspace.deleteProduct}
                  onAddBatch={workspace.addBatch}
                />
              )}
              {activeSection === 'suppliers' && (
                <SuppliersView
                  snapshot={workspace.snapshot}
                  onAddSupplier={workspace.addSupplier}
                  onEditSupplier={workspace.editSupplier}
                  onDeleteSupplier={workspace.deleteSupplier}
                />
              )}
              {activeSection === 'expiry' && (
                <ExpiryView
                  snapshot={workspace.snapshot}
                  onRecordDamage={workspace.recordDamage}
                />
              )}
              {activeSection === 'sales' && (
                <SalesView
                  snapshot={workspace.snapshot}
                  onRecordSale={workspace.recordSale}
                />
              )}
              {activeSection === 'combos' && (
                <CombosView
                  snapshot={workspace.snapshot}
                  onGenerateCombos={workspace.generateCombos}
                  onUpdateCombo={workspace.updateCombo}
                />
              )}
              {activeSection === 'forecast' && (
                <ForecastView snapshot={workspace.snapshot} />
              )}
              {activeSection === 'assistant' && (
                <AssistantView
                  snapshot={workspace.snapshot}
                  onNavigate={setActiveSection}
                  onSearchInventory={(q) => {
                    setGlobalSearch(q);
                    setActiveSection('inventory');
                  }}
                  onGenerateCombos={workspace.generateCombos}
                />
              )}
              {activeSection === 'reports' && (
                <ReportsView snapshot={workspace.snapshot} />
              )}
              {activeSection === 'settings' && (
                <SettingsView
                  snapshot={workspace.snapshot}
                  shops={workspace.shops}
                  user={workspace.user}
                  isCloudMode={workspace.isCloudMode}
                  onUpdateSettings={workspace.updateSettings}
                  onSwitchShop={workspace.switchShop}
                  onCreateShop={workspace.createShop}
                  onResetDemo={workspace.resetDemoData}
                  onSignIn={workspace.handleSignIn}
                  onSignOut={workspace.handleSignOut}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Create Shop Modal */}
      {newShopModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Add New Shop Location
              </h2>
              <button
                type="button"
                onClick={() => setNewShopModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {shopModalError && (
              <div className="mb-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {shopModalError}
              </div>
            )}

            <form onSubmit={handleCreateShopSubmit} className="space-y-3.5 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Shop / Branch Name *
                </label>
                <input
                  required
                  value={newShopName}
                  onChange={(e) => setNewShopName(e.target.value)}
                  placeholder="e.g. TaazaMart Jayanagar Branch"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#059669]"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Tagline / Address Note
                  </label>
                  <input
                    value={newShopTagline}
                    onChange={(e) => setNewShopTagline(e.target.value)}
                    placeholder="Neighborhood fresh store"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Currency
                  </label>
                  <input
                    required
                    value={newShopCurrency}
                    onChange={(e) => setNewShopCurrency(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#059669]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={newShopSeedDemo}
                  onChange={(e) => setNewShopSeedDemo(e.target.checked)}
                  className="rounded border-slate-300 accent-[#064E3B]"
                />
                Seed starter demo catalog, batches, and suppliers for this branch
              </label>

              <p className="text-[11px] text-slate-500">
                Stock, sales invoices, suppliers, and reports remain strictly isolated from your other shop locations.
              </p>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewShopModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingShop}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg shadow-xs hover:bg-[#065F46] disabled:opacity-50"
                >
                  {creatingShop ? 'Creating...' : 'Create & Switch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <NotificationDrawer
        open={notifOpen}
        shopName={workspace.snapshot.business.name}
        defaultEmail={workspace.user?.email || undefined}
        onClose={() => setNotifOpen(false)}
        notifications={workspace.liveNotifications}
        onMarkRead={workspace.markNotificationRead}
        onMarkAllRead={workspace.markAllNotificationsRead}
        onAcknowledge={workspace.acknowledgeNotification}
        onResolve={workspace.resolveNotification}
        onReopen={workspace.reopenNotification}
        onNavigate={setActiveSection}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onGoogleSignIn={workspace.handleSignIn}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TaazaOpsApp />
    </ErrorBoundary>
  );
}
