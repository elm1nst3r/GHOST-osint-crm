// File: frontend/src/App.jsx
import { Activity, Suspense, lazy, useEffect, useLayoutEffect, useRef, useMemo, useState, useEffectEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { BrowserRouter, useNavigate, useLocation } from 'react-router';
import { Home, Users, Wrench, Network, Settings, Shield, Map, Folder, Search, Building2, Wifi, LogOut, Landmark, Package, Receipt, Menu, X, Wallet, Paperclip, ChevronDown, PanelLeftClose, PanelLeftOpen, SlidersHorizontal, AtSign } from 'lucide-react';

import { peopleAPI, businessAPI, filesAPI, saveBlob } from './utils/api';
import { pushRecent } from './utils/palette';
import { formatPersonName } from './utils/personName';
import { accountName } from './utils/onlineAccounts';
import { platformName } from './utils/platforms';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DataProvider, useData } from './contexts/DataContext';
import { UIProvider, useUI } from './contexts/UIContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import FestiveSnow from './components/effects/FestiveSnow';
import { ProjectProvider, useProject } from './contexts/ProjectContext';
import { ScratchpadProvider } from './contexts/ScratchpadContext';
import { ModulesProvider, useModules } from './contexts/ModulesContext';
import { visibleNavGroups, readCollapsedGroups, writeCollapsedGroups, itemsShown, readNavRail, writeNavRail, startSection } from './utils/modules';
import { changeLanguage } from './i18n';
import { useWide } from './utils/useWide';

import UpdateBanner from './components/UpdateBanner';
import ProjectSelector from './components/ProjectSelector';
import ProjectGate from './components/ProjectGate';
import SystemHealth from './components/SystemHealth';
import ErrorBoundary from './components/ErrorBoundary';
import Scratchpad from './components/scratchpad/Scratchpad';
import SessionWait from './components/SessionWait';
import RateLimitNotice from './components/RateLimitNotice';
import Login from './components/Login';
import TwoFactorSetupGate from './components/TwoFactorSetupGate';

// Sections and dialogs load on first use, so the first screen downloads
// only what it needs; the map (Leaflet), the graphs (D3, React Flow) and
// the report export (docx) arrive when someone opens them.
const Dashboard = lazy(() => import('./components/Dashboard'));
const CaseManagement = lazy(() => import('./components/CaseManagement'));
const PeopleList = lazy(() => import('./components/PeopleList'));
const PersonDetailModal = lazy(() => import('./components/PersonDetailModal'));
const AddEditPersonForm = lazy(() => import('./components/AddEditPersonForm'));
const ToolsList = lazy(() => import('./components/ToolsList'));
const AddEditToolForm = lazy(() => import('./components/AddEditToolForm'));
const SettingsPage = lazy(() => import('./components/SettingsPage'));
const GraphView = lazy(() => import('./components/graph/GraphView'));
const GlobalMap = lazy(() => import('./components/GlobalMap'));
const AdvancedSearch = lazy(() => import('./components/AdvancedSearch'));
const BusinessList = lazy(() => import('./components/BusinessList'));
const AddEditBusinessForm = lazy(() => import('./components/AddEditBusinessForm'));
const WirelessNetworks = lazy(() => import('./components/WirelessNetworks'));
const PropertyList = lazy(() => import('./components/PropertyList'));
const AddEditPropertyForm = lazy(() => import('./components/AddEditPropertyForm'));
const PropertyDetailModal = lazy(() => import('./components/PropertyDetailModal'));
const AssetsList = lazy(() => import('./components/AssetsList'));
const AddEditAssetForm = lazy(() => import('./components/AddEditAssetForm'));
const AssetDetailModal = lazy(() => import('./components/AssetDetailModal'));
const CryptoWalletsList = lazy(() => import('./components/CryptoWalletsList'));
const AddEditCryptoWalletForm = lazy(() => import('./components/AddEditCryptoWalletForm'));
const CryptoWalletDetailModal = lazy(() => import('./components/CryptoWalletDetailModal'));
const AccountsPage = lazy(() => import('./components/accounts/AccountsPage'));
const AccountForm = lazy(() => import('./components/accounts/AccountForm'));
const AccountDetailModal = lazy(() => import('./components/accounts/AccountDetailModal'));
const FilesPage = lazy(() => import('./components/files/FilesPage'));
const TransactionsList = lazy(() => import('./components/TransactionsList'));
const AddEditTransactionForm = lazy(() => import('./components/AddEditTransactionForm'));
const TransactionDetailModal = lazy(() => import('./components/TransactionDetailModal'));
const BusinessDetailModal = lazy(() => import('./components/BusinessDetailModal'));
const CommandPalette = lazy(() => import('./components/palette/CommandPalette'));
const FilePreviewModal = lazy(() => import('./components/files/FilePreviewModal'));

// The palette's shortcut, as this keyboard writes it.
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
const PALETTE_SHORTCUT = IS_MAC ? '⌘K' : 'Ctrl K';

const navigationItemIds = [
  { id: 'dashboard',     icon: Home },
  { id: 'cases',         icon: Folder },
  { id: 'people',        icon: Users },
  { id: 'businesses',    icon: Building2 },
  { id: 'properties',    icon: Landmark },
  { id: 'assets',        icon: Package },
  { id: 'crypto-wallets', icon: Wallet },
  { id: 'transactions',  icon: Receipt },
  { id: 'files',         icon: Paperclip },
  { id: 'tools',         icon: Wrench },
  { id: 'relationships', icon: Network },
  { id: 'map',           icon: Map },
  { id: 'wireless',      icon: Wifi },
  { id: 'accounts',      icon: AtSign },
  { id: 'settings',      icon: Settings },
];

// `rail`: the narrow sidebar, icon only; the name is the tooltip and stays
// readable to screen readers.
const NavItem = ({ item, active, onSelect, rail = false }) => {
  const Icon = item.icon;
  return (
    <button
      onClick={() => onSelect(item.id)}
      aria-current={active ? 'page' : undefined}
      title={rail ? item.label : undefined}
      className={`nav-item ${rail ? 'justify-center px-0' : ''} ${
        active
          ? 'bg-accent-primary/10 text-accent-ink'
          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
      }`}
    >
      <Icon className={`shrink-0 transition-colors duration-150 ${active ? 'text-accent-ink' : 'text-slate-500 dark:text-slate-400'}`} style={{ width: 18, height: 18 }} />
      <span className={rail ? 'sr-only' : ''}>{item.label}</span>
    </button>
  );
};

// Square icon buttons in the sidebar header.
const sideIconButton = 'inline-flex items-center justify-center h-9 w-9 shrink-0 rounded-(--radius-control) text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors';



// The graph is the page (graph plan, phase 4): edge to edge in the content
// card (the negative margins undo the scroll area's padding), its title in
// the graph's toolbar.
const EntityNetworkSection = () => {
  const { t } = useTranslation();
  return (
    <div className="-m-4 md:-m-6 h-[calc(100%+2rem)] md:h-[calc(100%+3rem)] relative overflow-hidden">
      <div className="absolute inset-0">
        <GraphView variant="full" title={t('app.entityNetworkTitle')} />
      </div>
    </div>
  );
};

const MapSection = () => <div className="h-full"><GlobalMap /></div>;
const WirelessSection = () => <div className="h-full"><WirelessNetworks /></div>;

const SectionLoading = () => {
  const { t } = useTranslation();
  return <div className="p-6 text-sm text-slate-500 dark:text-slate-400">{t('common.loading')}</div>;
};

// keepAlive: once opened, a section stays mounted but hidden (<Activity>)
// when you go elsewhere, so its filters, search text and open tabs are still
// there when you come back. Its effects stop while hidden and run again when
// it is shown, so data is fetched fresh as before. Sections that drive a
// Leaflet map or a D3 / React Flow graph imperatively are unmounted instead.
const SECTIONS = {
  dashboard:        { Component: Dashboard, keepAlive: false }, // embeds the D3 graph
  cases:            { Component: CaseManagement, keepAlive: true },
  people:           { Component: PeopleList, keepAlive: true },
  businesses:       { Component: BusinessList, keepAlive: true },
  properties:       { Component: PropertyList, keepAlive: true },
  assets:           { Component: AssetsList, keepAlive: true },
  'crypto-wallets': { Component: CryptoWalletsList, keepAlive: true },
  transactions:     { Component: TransactionsList, keepAlive: true },
  files:            { Component: FilesPage, keepAlive: true },
  tools:            { Component: ToolsList, keepAlive: true },
  relationships:    { Component: EntityNetworkSection, keepAlive: false },
  map:              { Component: MapSection, keepAlive: false },
  wireless:         { Component: WirelessSection, keepAlive: false },
  accounts:         { Component: AccountsPage, keepAlive: true },
  settings:         { Component: SettingsPage, keepAlive: true },
};

// ── Inner component (has access to all context hooks) ───────────────────────

const AppShell = () => {
  const { t, i18n } = useTranslation();
  const { authenticated, currentUser, authLoading, sessionWait, retrySessionNow, mfaSetupRequired, handleLogin, handleLogout } = useAuth();
  const { refreshAll, appSettings, brandingKnown, fetchBusinesses, fetchTools } = useData();
  const { refetchProjects, activeProjectId } = useProject();
  const {
    activeSection, setActiveSection,
    selectedPersonForDetail, setSelectedPersonForDetail,
    editingPerson,
    showAddPersonForm,
    editingTool, setEditingTool,
    showAddToolForm, setShowAddToolForm,
    editingBusiness, setEditingBusiness,
    showAddBusinessForm, setShowAddBusinessForm,
    selectedPropertyForDetail, setSelectedPropertyForDetail,
    editingProperty, setEditingProperty,
    showAddPropertyForm, setShowAddPropertyForm,
    selectedAssetForDetail, setSelectedAssetForDetail,
    editingAsset, setEditingAsset,
    showAddAssetForm, setShowAddAssetForm,
    selectedCryptoWalletForDetail, setSelectedCryptoWalletForDetail,
    editingCryptoWallet, setEditingCryptoWallet,
    showAddCryptoWalletForm, setShowAddCryptoWalletForm,
    selectedOnlineAccountForDetail, setSelectedOnlineAccountForDetail,
    editingOnlineAccount, setEditingOnlineAccount,
    showAddOnlineAccountForm, setShowAddOnlineAccountForm,
    selectedTransactionForDetail, setSelectedTransactionForDetail,
    editingTransaction, setEditingTransaction,
    showAddTransactionForm, setShowAddTransactionForm,
    selectedBusinessForDetail, setSelectedBusinessForDetail,
    showAdvancedSearch, setShowAdvancedSearch,
  } = useUI();

  // ── Global-default / per-user-override reconciliation (issue #91) ─────────
  // localStorage (read synchronously by i18n.js / ThemeContext on first
  // paint, to avoid a flash) is only a cache. The source of truth is: this
  // user's own override (currentUser.language / .theme_mode, set in
  // General/Appearance) if they have one, else the admin's global default
  // (appSettings.defaultLanguage / .defaultThemeMode), else the hardcoded
  // fallback. Reconcile once both pieces are known, so a second device (no
  // local cache yet) or an admin's changed default picks up the right value
  // without the user having to touch anything.
  const { setThemeMode } = useTheme();
  const applyUserPreferences = useEffectEvent(() => {
    if (!currentUser) return;
    const effectiveLanguage = currentUser.language || appSettings.defaultLanguage;
    if (effectiveLanguage && effectiveLanguage !== i18n.language) {
      changeLanguage(effectiveLanguage);
    }
    const effectiveThemeMode = currentUser.theme_mode || appSettings.defaultThemeMode;
    if (effectiveThemeMode) {
      setThemeMode(effectiveThemeMode);
    }
  });
  useEffect(() => applyUserPreferences(), [currentUser, appSettings.defaultLanguage, appSettings.defaultThemeMode]);

  const navigationItems = useMemo(() => navigationItemIds.map(item => ({
    ...item,
    label: t(`app.nav.${item.id}`),
  })), [t]);
  // Menu groups without the sections an admin switched off.
  const { disabled: disabledModules, isOn: moduleOn } = useModules();
  const navGroups = useMemo(() => {
    const byId = Object.fromEntries(navigationItems.map((item) => [item.id, item]));
    return visibleNavGroups(disabledModules).map((g) => ({ ...g, items: g.items.map((id) => byId[id]) }));
  }, [navigationItems, disabledModules]);
  const settingsItem = navigationItems.find((item) => item.id === 'settings');
  // Collapsed group headings, remembered in this browser.
  const [collapsedGroups, setCollapsedGroups] = useState(readCollapsedGroups);
  const toggleGroup = (heading) => setCollapsedGroups((list) => {
    const next = list.includes(heading) ? list.filter((h) => h !== heading) : [...list, heading];
    writeCollapsedGroups(next);
    return next;
  });

  // ── URL ↔ section sync (issue #52) ────────────────────────────────────────
  // The URL is the source of truth for which section is shown, so browser
  // back/forward and deep links work. activeSection stays in UIContext because
  // many components read/set it; the two effects below keep them consistent.
  // Mobile nav drawer. Desktop (md+) ignores this entirely: the sidebar is
  // statically positioned there, so this only governs the off-canvas panel.
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const selectSection = (id) => { setActiveSection(id); setMobileNavOpen(false); };
  // The sidebar folded to its icons (desktop), remembered in this browser.
  const [navRail, setNavRail] = useState(readNavRail);
  const wide = useWide(); // phones always get the full drawer
  const rail = navRail && wide;
  const toggleRail = () => setNavRail((on) => { writeNavRail(!on); return !on; });

  // ── Command palette (search-and-command-palette plan) ──────────────────────
  // Ctrl/⌘+K anywhere once signed in; also the sidebar's search box and the
  // phone top bar. A file picked in it opens in the file preview.
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteFile, setPaletteFile] = useState(null);
  const openPalette = () => { setPaletteOpen(true); setMobileNavOpen(false); };
  // Load the palette's code once signed in, so the first Ctrl/⌘+K doesn't
  // lose the letters typed while it arrives.
  useEffect(() => {
    if (!authenticated) return undefined;
    const handle = setTimeout(() => { import('./components/palette/CommandPalette').catch(() => {}); }, 2000);
    return () => clearTimeout(handle);
  }, [authenticated]);
  useEffect(() => {
    if (!authenticated) return undefined;
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authenticated]);
  if (!authenticated && (paletteOpen || paletteFile)) { setPaletteOpen(false); setPaletteFile(null); }

  // Records opened anywhere become the palette's "Recent" (per user, per browser).
  const recentSource = [
    ['online_account', selectedOnlineAccountForDetail, accountName, (r) => platformName(r.platform)],
    ['person', selectedPersonForDetail, (r) => formatPersonName(r, ''), (r) => r.case_name],
    ['business', selectedBusinessForDetail, (r) => r.name, (r) => r.type],
    ['crypto_wallet', selectedCryptoWalletForDetail, (r) => r.label || r.address, (r) => r.network],
    ['asset', selectedAssetForDetail, (r) => r.name, (r) => r.category],
    ['property', selectedPropertyForDetail, (r) => r.name, (r) => r.property_type],
  ].find(([, record]) => record?.id != null);
  const recentKey = recentSource ? `${recentSource[0]}:${recentSource[1].id}` : null;
  const rememberOpened = useEffectEvent(() => {
    if (!recentSource || !currentUser) return;
    const [type, record, title, subtitle] = recentSource;
    pushRecent(currentUser.id, { type, id: record.id, title: title(record), subtitle: subtitle(record), project_id: record.project_id });
  });
  useEffect(() => { if (recentKey) rememberOpened(); }, [recentKey]);

  // Sections opened since sign-in (see SECTIONS). Cleared on sign-out, so
  // nothing one user had open survives into the next session.
  const [visitedSections, setVisitedSections] = useState([]);
  if (!authenticated && visitedSections.length) setVisitedSections([]);
  if (authenticated && !visitedSections.includes(activeSection)) {
    setVisitedSections((v) => (v.includes(activeSection) ? v : [...v, activeSection]));
  }

  // One scroll area holds every section; each kept-alive section gets its own
  // scroll position back when you return to it.
  const scrollRoot = useRef(null);
  const scrollPositions = useRef({});
  useLayoutEffect(() => {
    if (!scrollRoot.current) return;
    scrollRoot.current.scrollTop = SECTIONS[activeSection]?.keepAlive ? (scrollPositions.current[activeSection] ?? 0) : 0;
  }, [activeSection]);

  const navigate = useNavigate();
  const location = useLocation();
  const lastDeepLink = useRef(null);
  const urlSection = useRef(null); // last section applied FROM the URL
  const urlSynced = useRef(false); // state has caught up with the initial URL

  // URL → state (also handles back/forward and initial deep links)
  const syncFromUrl = useEffectEvent(() => {
    const [, seg, id] = location.pathname.split('/');
    // "/" opens the user's start page (graph plan, phase 4).
    if (!seg && authenticated) {
      const start = startSection(currentUser?.start_page, disabledModules);
      if (start !== 'dashboard') { navigate(`/${start}`, { replace: true }); return; }
    }
    // A switched-off module's address opens the dashboard instead, and the
    // address bar says so.
    const known = navigationItemIds.some(item => item.id === seg);
    if (known && !moduleOn(seg)) {
      navigate('/dashboard', { replace: true });
      return;
    }
    const section = known ? seg : 'dashboard';
    urlSection.current = section;
    setActiveSection(section);
    setMobileNavOpen(false);

    // Deep links: /people/:id and /businesses/:id open the detail modal
    const deepLink = id && /^\d+$/.test(id) ? `${seg}/${id}` : null;
    if (deepLink && deepLink !== lastDeepLink.current && authenticated) {
      lastDeepLink.current = deepLink;
      if (seg === 'people') {
        peopleAPI.getById(Number(id)).then(setSelectedPersonForDetail).catch(() => {});
      } else if (seg === 'businesses') {
        businessAPI.getById(Number(id)).then(setSelectedBusinessForDetail).catch(() => {});
      }
    }
  });
  useEffect(() => syncFromUrl(), [location.pathname, authenticated, disabledModules]);

  // state → URL (covers setActiveSection calls from any component). Must not
  // fire before state has absorbed the initial URL, or a deep link like
  // /people/5 would be clobbered back to /dashboard on mount.
  const syncToUrl = useEffectEvent(() => {
    if (!urlSynced.current) {
      if (activeSection === urlSection.current) urlSynced.current = true;
      return;
    }
    if (activeSection !== urlSection.current) {
      urlSection.current = activeSection;
      navigate(`/${activeSection}`);
    }
  });
  useEffect(() => syncToUrl(), [activeSection]);

  // Projects once signed in; the shared lists once a project is chosen
  // (and again when it changes: refreshAll depends on activeProjectId).
  useEffect(() => {
    if (authenticated) refetchProjects();
  }, [authenticated, refetchProjects]);
  useEffect(() => {
    if (authenticated && activeProjectId != null) refreshAll();
  }, [authenticated, activeProjectId, refreshAll]);

  // Escape closes the mobile drawer
  useEffect(() => {
    if (!mobileNavOpen) return undefined;
    const onKeyDown = (e) => { if (e.key === 'Escape') setMobileNavOpen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen]);

  if (authLoading && sessionWait) return <SessionWait wait={sessionWait} onRetry={retrySessionNow} />;
  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-dvh bg-slate-50 dark:bg-slate-900">
        <div className="text-slate-600 dark:text-slate-400">{t('common.loading')}</div>
      </div>
    );
  }

  if (!authenticated) {
    if (mfaSetupRequired) return <TwoFactorSetupGate />;
    return (
      <Login
        onLogin={handleLogin}
        appName={brandingKnown ? appSettings.appName : ''}
        appLogo={brandingKnown ? appSettings.appLogo : null}
      />
    );
  }

  return (
    <ProjectGate>
    {/* h-dvh, not min-h-dvh: the shell is exactly the window, so the sidebar
        and the content panel ([data-scroll-root]) each scroll on their own. With
        min-h-dvh the whole page grew and scrolled, the sidebar footer ended up
        below a long list, and per-section scroll memory had nothing to restore. */}
    <div className="flex h-dvh bg-slate-100 dark:bg-slate-950 relative overflow-hidden transition-colors duration-150">

      {/* Mobile top bar — the only chrome visible below md, since the sidebar
          is off-canvas there. */}
      <div className="md:hidden fixed top-0 inset-x-0 z-30 h-14 flex items-center gap-3 px-4 glass-card rounded-none border-x-0 border-t-0">
        <button
          onClick={() => setMobileNavOpen(true)}
          className="p-2 -ms-2 rounded-(--radius-control) text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label={t('app.openNavigation')}
          aria-expanded={mobileNavOpen}
        >
          <Menu style={{ width: 22, height: 22 }} />
        </button>
        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
          {appSettings.appName}
        </span>
        <div className="ms-auto flex items-center gap-1">
          <button
            type="button"
            onClick={openPalette}
            className="p-2 rounded-(--radius-control) text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label={t('palette.open')}
          >
            <Search style={{ width: 20, height: 20 }} />
          </button>
          <ProjectSelector compact />
        </div>
      </div>

      {/* Scrim — closes the drawer on tap. Below md only. */}
      {mobileNavOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-slate-900/50"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar. Below md it's an off-canvas drawer; at md+ it's the static
          column it has always been. The widths used to be written
          desktop-first (`w-72 lg:w-72 md:w-64 sm:w-56`), which in Tailwind's
          mobile-first system meant the sidebar was at its WIDEST on the
          narrowest screen — 288px of nav on a 375px phone (issue #64). */}
      <div
        className={`fixed inset-y-0 inset-s-0 z-50 w-72 max-w-[85vw] rounded-none border-y-0 border-s-0
          flex flex-col glass-card shrink-0
          transform transition-transform duration-200 ease-out
          ${mobileNavOpen ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full'}
          md:relative md:z-30 md:translate-x-0 md:rtl:translate-x-0 md:max-w-none md:m-4
          md:transition-[width] ${rail ? 'md:w-[4.5rem]' : 'md:w-64 lg:w-72'}
          md:rounded-(--radius-card) md:border`}
      >
        {rail ? (
          <div className="p-3 flex flex-col items-center gap-2 border-b border-slate-200 dark:border-slate-800">
            {appSettings.appLogo ? (
              <img src={appSettings.appLogo} alt={appSettings.appName} title={appSettings.appName} className="h-10 w-10 object-contain rounded-lg" />
            ) : (
              <div className="p-2 rounded-lg bg-accent-primary" title={appSettings.appName}>
                <Shield className="w-6 h-6 text-white" aria-label={appSettings.appName} />
              </div>
            )}
            <button type="button" onClick={toggleRail} className={sideIconButton} aria-label={t('app.expandSidebar')} title={t('app.expandSidebar')} aria-expanded="false">
              <PanelLeftOpen className="rtl:-scale-x-100" style={{ width: 18, height: 18 }} />
            </button>
            <ProjectSelector iconOnly />
            <button
              type="button"
              onClick={openPalette}
              className={sideIconButton}
              aria-label={t('palette.open')}
              title={`${t('palette.open')} (${PALETTE_SHORTCUT})`}
            >
              <Search className="w-4 h-4 text-accent-ink" />
            </button>
            <button
              type="button"
              onClick={() => setShowAdvancedSearch(true)}
              className={sideIconButton}
              aria-label={t('searchFilters.advancedSearch')}
              title={t('searchFilters.advancedSearch')}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          </div>
        ) : (
        <div className="p-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-x-3 min-w-0">
              {appSettings.appLogo ? (
                <img src={appSettings.appLogo} alt={t('app.logoAlt')} className="h-10 w-10 object-contain rounded-lg" />
              ) : (
                <div className="p-2 rounded-lg bg-accent-primary">
                  <Shield className="w-6 h-6 text-white" />
                </div>
              )}
              <div className="min-w-0">
                <h2 className="text-base md:text-lg font-bold text-slate-900 dark:text-slate-100 leading-tight md:leading-7 wrap-break-word">{appSettings.appName}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">{t('app.suiteSubtitle')}</p>
              </div>
            </div>
            <button type="button" onClick={toggleRail} className={`hidden md:inline-flex ${sideIconButton}`} aria-label={t('app.collapseSidebar')} title={t('app.collapseSidebar')} aria-expanded="true">
              <PanelLeftClose className="rtl:-scale-x-100" style={{ width: 18, height: 18 }} />
            </button>
            <button
              onClick={() => setMobileNavOpen(false)}
              className={`md:hidden ${sideIconButton}`}
              aria-label={t('app.closeNavigation')}
            >
              <X style={{ width: 18, height: 18 }} />
            </button>
          </div>
          <div className="mt-4">
            <ProjectSelector />
          </div>
          <div className="mt-2 flex items-stretch gap-2">
            <button
              type="button"
              onClick={openPalette}
              className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2 rounded-(--radius-control) border border-slate-200 dark:border-slate-700 text-sm text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
            >
              <Search className="w-4 h-4 shrink-0 text-accent-ink" />
              <span className="truncate">{t('palette.searchButton')}</span>
              <kbd className="ms-auto hidden md:inline text-[11px] font-sans text-slate-400 dark:text-slate-500">{PALETTE_SHORTCUT}</kbd>
            </button>
            <button
              type="button"
              onClick={() => { setShowAdvancedSearch(true); setMobileNavOpen(false); }}
              className="shrink-0 inline-flex items-center justify-center w-10 rounded-(--radius-control) border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
              aria-label={t('searchFilters.advancedSearch')}
              title={t('searchFilters.advancedSearch')}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>
        )}

        <nav className={`${rail ? 'p-2' : 'p-3'} flex-1 overflow-y-auto`} aria-label={t('app.navigation')}>
          {navGroups.map((group, gi) => {
            // The narrow sidebar has no headings: every item shows, groups
            // are set apart by a line.
            const collapsed = !rail && Boolean(group.heading) && collapsedGroups.includes(group.heading);
            const shownIds = itemsShown(group.items.map((item) => item.id), collapsed, activeSection);
            const listId = `nav-group-${group.heading || 'top'}`;
            return (
              <div key={group.heading || 'top'} className={rail ? (gi > 0 ? 'mt-2 pt-2 border-t border-slate-200 dark:border-slate-800' : '') : (group.heading ? 'pt-3' : '')}>
                {group.heading && !rail && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.heading)}
                    aria-expanded={!collapsed}
                    aria-controls={listId}
                    className="w-full flex items-center justify-between px-3 pb-1 rounded-sm text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent-primary/50"
                  >
                    <span>{t(`app.navGroup.${group.heading}`)}</span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-150 ${collapsed ? '-rotate-90 rtl:rotate-90' : ''}`} aria-hidden="true" />
                  </button>
                )}
                <div id={listId} className="space-y-0.5" role={rail && group.heading ? 'group' : undefined} aria-label={rail && group.heading ? t(`app.navGroup.${group.heading}`) : undefined}>
                  {group.items.filter((item) => shownIds.includes(item.id)).map((item) => (
                    <NavItem key={item.id} item={item} active={activeSection === item.id} onSelect={selectSection} rail={rail} />
                  ))}
                </div>
              </div>
            );
          })}

        </nav>

        {/* Pinned under the menu, so they stay visible when the list scrolls. */}
        <div className={`${rail ? 'p-2 flex-col' : 'p-3'} border-t border-slate-200 dark:border-slate-800 flex items-center gap-1`}>
          <div className={rail ? 'w-full' : 'flex-1 min-w-0'}>
            <NavItem item={settingsItem} active={activeSection === 'settings'} onSelect={selectSection} rail={rail} />
          </div>
          <button
            onClick={handleLogout}
            title={t('app.logoutAs', { name: currentUser?.username || '' })}
            aria-label={t('app.logoutAs', { name: currentUser?.username || '' })}
            className={`shrink-0 flex items-center justify-center gap-2 py-2 rounded-(--radius-control) text-sm text-slate-500 dark:text-slate-400 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-600 dark:hover:text-red-400 transition-colors ${rail ? 'w-full px-0' : 'px-3'}`}
          >
            {!rail && <span className="text-xs max-w-24 truncate">{currentUser?.username}</span>}
            <LogOut className="shrink-0 rtl:-scale-x-100" style={{ width: 18, height: 18 }} />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-w-0 relative flex flex-col m-4 mt-18 md:mt-4 md:ms-0">
        <div className="flex-1 glass-card overflow-hidden flex flex-col">
          <UpdateBanner />
          {/* flex-1 min-h-0 rather than h-full: the banner shares this column,
              so a fixed full height would push the content past the card. */}
          <div
            ref={scrollRoot}
            data-scroll-root
            onScroll={(e) => { scrollPositions.current[activeSection] = e.currentTarget.scrollTop; }}
            className="flex-1 min-h-0 p-4 md:p-6 overflow-auto"
          >
            <div className="max-w-full mx-auto h-full">
              {visitedSections.map((id) => {
                const section = SECTIONS[id];
                const shown = id === activeSection;
                if (!shown && !section.keepAlive) return null;
                return (
                  <Activity key={`${id}:${activeProjectId}`} mode={shown ? 'visible' : 'hidden'}>
                    <ErrorBoundary resetKey={activeSection}>
                      <Suspense fallback={<SectionLoading />}>
                        <section.Component />
                      </Suspense>
                    </ErrorBoundary>
                  </Activity>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Modals (loaded on first open) */}
      <Suspense fallback={null}>
      {showAddPersonForm  && <AddEditPersonForm />}
      {editingPerson      && <AddEditPersonForm />}
      {selectedPersonForDetail && <PersonDetailModal />}
      {showAddToolForm    && <AddEditToolForm tool={null} onSave={() => { setShowAddToolForm(false); fetchTools(); }} onCancel={() => setShowAddToolForm(false)} />}
      {editingTool        && <AddEditToolForm tool={editingTool} onSave={() => { setEditingTool(null); fetchTools(); }} onCancel={() => setEditingTool(null)} />}
      {showAddBusinessForm && <AddEditBusinessForm business={null} onSave={() => { setShowAddBusinessForm(false); fetchBusinesses(); }} onCancel={() => setShowAddBusinessForm(false)} />}
      {editingBusiness    && <AddEditBusinessForm business={editingBusiness} onSave={() => { setEditingBusiness(null); fetchBusinesses(); }} onCancel={() => setEditingBusiness(null)} />}

      {/* Property modals */}
      {showAddPropertyForm && <AddEditPropertyForm property={null} onClose={() => setShowAddPropertyForm(false)} />}
      {editingProperty     && <AddEditPropertyForm property={editingProperty} onClose={() => setEditingProperty(null)} />}
      {selectedPropertyForDetail && <PropertyDetailModal property={selectedPropertyForDetail} onClose={() => setSelectedPropertyForDetail(null)} />}

      {/* Asset modals */}
      {showAddAssetForm && <AddEditAssetForm asset={null} onClose={() => setShowAddAssetForm(false)} />}
      {editingAsset     && <AddEditAssetForm asset={editingAsset} onClose={() => setEditingAsset(null)} />}
      {selectedAssetForDetail && <AssetDetailModal asset={selectedAssetForDetail} onClose={() => setSelectedAssetForDetail(null)} />}

      {showAddCryptoWalletForm && <AddEditCryptoWalletForm wallet={null} onClose={() => setShowAddCryptoWalletForm(false)} />}
      {editingCryptoWallet     && <AddEditCryptoWalletForm wallet={editingCryptoWallet} onClose={() => setEditingCryptoWallet(null)} />}
      {selectedCryptoWalletForDetail && <CryptoWalletDetailModal wallet={selectedCryptoWalletForDetail} onClose={() => setSelectedCryptoWalletForDetail(null)} />}

      {/* Transaction modals */}
      {showAddTransactionForm && <AddEditTransactionForm transaction={null} onClose={() => setShowAddTransactionForm(false)} />}
      {editingTransaction     && <AddEditTransactionForm transaction={editingTransaction} onClose={() => setEditingTransaction(null)} />}
      {selectedTransactionForDetail && <TransactionDetailModal transaction={selectedTransactionForDetail} onClose={() => setSelectedTransactionForDetail(null)} />}

      {/* Business detail (venue activity / ledger) */}
      {selectedBusinessForDetail && <BusinessDetailModal business={selectedBusinessForDetail} onClose={() => setSelectedBusinessForDetail(null)} />}
      {/* After the person and business dialogs: opened from them, on top of them. */}
      {selectedOnlineAccountForDetail && <AccountDetailModal account={selectedOnlineAccountForDetail} onClose={() => setSelectedOnlineAccountForDetail(null)} />}
      {showAddOnlineAccountForm && <AccountForm preset={showAddOnlineAccountForm === true ? null : showAddOnlineAccountForm} onClose={() => setShowAddOnlineAccountForm(false)} />}
      {editingOnlineAccount && <AccountForm key={editingOnlineAccount.id} account={editingOnlineAccount} onClose={() => setEditingOnlineAccount(null)} />}
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} onOpenFile={setPaletteFile} />}
      {paletteFile && (
        <FilePreviewModal
          file={paletteFile}
          onClose={() => setPaletteFile(null)}
          onDownload={(f) => filesAPI.fetchContent(f.id).then((blob) => saveBlob(blob, f.original_name)).catch(() => {})}
        />
      )}
      {showAdvancedSearch && (
        <AdvancedSearch
          onSelectPerson={(person) => { setSelectedPersonForDetail(person); setShowAdvancedSearch(false); }}
          onClose={() => setShowAdvancedSearch(false)}
        />
      )}
      </Suspense>

      {/* Admin-only ops widget — the health endpoint is requireAdmin, and
          rendering it for regular users produced a false "System Offline"
          from the resulting 403s (issue #58). The component also hides
          itself on 403 in case the role is stale. */}
      {currentUser?.role === 'admin' && <SystemHealth />}

      {/* Private floating notepad. Rendered after the modals and above them
          (z-60) so text can be copied out of an open record into it. */}
      <Scratchpad />
      <RateLimitNotice />
    </div>
    </ProjectGate>
  );
};

// ── Root: wrap providers around the shell ────────────────────────────────────

const App = () => (
  <ThemeProvider>
    <FestiveSnow />
    <BrowserRouter>
      <AuthProvider>
        <ProjectProvider>
          <DataProvider>
            <ModulesProvider>
            <UIProvider>
              <ScratchpadProvider>
                <AppShell />
              </ScratchpadProvider>
            </UIProvider>
            </ModulesProvider>
          </DataProvider>
        </ProjectProvider>
      </AuthProvider>
    </BrowserRouter>
  </ThemeProvider>
);

export default App;
