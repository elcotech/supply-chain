import React, { useState, useEffect, Suspense, useCallback, useRef } from 'react';
import './App.css';
import './escon-v7.css';
import './escon-transport.css';
import './escon-workspace.css';
import './escon-escon5.css';
import { User, Company, Material, Order, Alert, FormData, SearchResult, CartItem, CartReport, CartSupplier, SystemSettings, ProformaShareData, AppNotification, WalletTx, ProductReview, BackupPayload, DeliveryMode, MaterialDelivery, TransporterProfile, TransportProof, Project, Rfq, Quotation, Complaint, AuditEvent, PlatformProfile, WorkflowSelection, WorkflowPaymentMethod, WorkflowDeliveryDetails, DeliveryEstimate, OrderReceipt, LiveGpsPosition } from './types';
import {
  ETHIOPIAN_CITIES, MEASUREMENT_UNITS, DEPARTMENTS
} from './constants';
import {
  safeLocalStorage, formatCurrency, formatDate, amountToWords,
  calculateDistance, roundKm, getCurrentCoordinates, isUserLocked, GeoCoordinates,
  exportToCSV, exportOrdersToCSV,
  geocodeAddress, isGenericCoordinate, computeDeliveryFee, computeLineDeliveryFee, lineDeliveryMode, CITY_CENTERS,
  deliveryBasisLabel, checkMinOrder,
  decodeProformaPayload, genId, generateOrderNumber, forecastPrice, effectiveRating, applyWalletOp,
  deliveryEta, timeAgo, validateBackup, downloadJson, findOtherCartSupplier,
  stageCartLine, stageCartSelections, CartSelectionLine, vatOnSubtotal, allocateVat, cartGrandTotal,
  canEditCompany, canEditMaterial, normalizeEmail, findLoginUser
} from './utils';
import { loadSettings, saveSettings, ADMIN_USERS, ADMIN_EMAIL, LEGACY_ADMIN_EMAILS } from './settings';
import {
  ORDER_WORKFLOW_STATUSES,
  canAdvanceWorkflowStatus,
  legacyOrderStatusOf,
  nextWorkflowStatusForRole,
  workflowStatusIndex,
  workflowStatusLabel,
  workflowStatusOf,
} from './lib/orderWorkflow';
import { hashPassword, isLegacyStoredPassword, protectStoredPassword, verifyPassword } from './lib/password';
import { cloudPush, cloudPushNow, fetchCloudChanges, pullCloudToCache, subscribeToCloud } from './lib/cloudStore';
import EditCompany from './components/EditCompany';
import MapPicker from './components/MapPicker';
import DateTime from './components/DateTime';
import ProformaInvoice from './components/ProformaInvoice';
import PublicProforma from './components/PublicProforma';
import InstallGuide from './components/InstallGuide';
import AdminSettings from './components/AdminSettings';
import OrderTimeline from './components/OrderTimeline';
import AnalyticsPage from './components/AnalyticsPage';
import MarketplacePage from './components/MarketplacePage';
import CopilotPage from './components/CopilotPage';
import TransporterDashboard from './components/TransporterDashboard';
import AdminWorkspace from './components/workspace/AdminWorkspace';
import SupplierWorkspace from './components/workspace/SupplierWorkspace';
import CustomerWorkspace from './components/workspace/CustomerWorkspace';
import GuestWorkspace from './components/workspace/GuestWorkspace';
import SupplierDirectory from './components/SupplierDirectory';
import LanguagePage from './components/LanguagePage';
import InfoPage, { InfoTab } from './components/InfoPage';
import { Sparkline, StarRatingDisplay, StarRatingInput } from './components/Charts';
import {
  canClaimTransportJob, computeTransportFee, createTransporterProfile, jobStatus, nextTransportStatus,
  orderWeightTons,
} from './lib/transport';
import CommandPalette, { CommandItem } from './components/CommandPalette';
import useIsMobile from './hooks/useIsMobile';
import useLocalCollection, { readCollection } from './hooks/useLocalCollection';
import { useLanguage } from './lib/i18n';
import { MENUS, MenuKey, menuForRole } from './lib/menu';
import { APP_VERSION } from './version';

const THEME_KEY = 'escon_theme';
const ESCON_LOGO = process.env.PUBLIC_URL + '/logo512.png';
const PRODUCT_CATEGORY_EMOJIS: Record<string, string> = {
  'Construction': '🏗️',
  'Transport': '🚚',
  'Health': '🏥',
  'Education': '📚',
  'Agriculture': '🌾',
  'Manufacturing': '🏭',
  'Energy': '⚡',
  'Mining': '⛏️',
  'Technology': '💻',
  'Retail': '🛍️',
  'Services': '🛠️',
  'Hospitality': '🏨',
  'Logistics': '📦',
  'Pharmaceutical': '💊',
  'Automotive': '🚗',
  'Environmental': '🌱',
  'Water': '💧',
  'Telecom': '📡',
  'Food & Beverage': '🍽️',
};
const productCategoryEmoji = (category: string) => PRODUCT_CATEGORY_EMOJIS[category] || '📦';

// Upgrade any account still carrying a legacy plain-text password. Keeping the
// original array when nothing changed avoids needless cloud writes.
const PAYMENT_METHOD_LABELS: Record<WorkflowPaymentMethod, string> = {
  wallet: 'E-SCON Wallet',
  bank: 'Bank Transfer',
  cod: 'Cash on Delivery',
  telebirr: 'Telebirr',
  awash: 'Awash Birr',
  cbe: 'CBE Birr',
  card: 'Debit/Credit Card',
  pss: 'PSS',
  paypal: 'PayPal',
};

const protectUserPasswords = (list: User[]): User[] => {
  let changed = false;
  const next = list.map(user => {
    const upgraded = protectStoredPassword(user);
    if (upgraded !== user) changed = true;
    return upgraded;
  });
  return changed ? next : list;
};

// Live date & time shown on the shopping cart. The cart is a transient view so
// a ticking clock here is desirable (unlike the proforma, which freezes a
// timestamp once for a stable invoice number/date).
function LiveClock() {
  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const date = now.toLocaleDateString('en-GB', {
    weekday: 'short', day: '2-digit', month: 'long', year: 'numeric',
  });
  const time = now.toLocaleTimeString('en-GB', {
    hour: '2-digit', minute: '2-digit', hour12: true,
  });
  return (
    <span className="cart-live-clock">
      ... {date} - - {time}
    </span>
  );
}

// Demo wallet welcome balance given to every account for the in-app wallet.
const WELCOME_BONUS = 25000;
const LOW_STOCK_THRESHOLD = 10;

// Rebuild a missing supplier profile from the account that owns it. Older
// builds dropped companies that were not part of the demo seed on startup, and
// a cloud merge can leave a company user without a matching profile; either way
// the supplier must be able to open and save their business details.
const companyFromUser = (user: User): Company => {
  const registered = user.registered ? new Date(user.registered) : new Date();
  const established = isNaN(registered.getTime())
    ? new Date().getFullYear().toString()
    : registered.getFullYear().toString();
  return {
    id: genId('comp'),
    userId: user.id,
    name: user.companyName || user.name,
    description: '',
    location: user.address || '',
    city: user.city || 'Addis Ababa',
    lat: typeof user.lat === 'number' && isFinite(user.lat) ? user.lat : 9.032,
    lng: typeof user.lng === 'number' && isFinite(user.lng) ? user.lng : 38.7469,
    rating: 0,
    totalOrders: 0,
    established,
    tinNumber: user.tinNumber || '',
    businessLicense: user.businessLicense || '',
    vatNumber: user.vatRegistered ? user.vatNumber || '' : '',
    tradeLicenseExpiry: new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString().split('T')[0],
    complianceStatus: 'compliant',
  };
};

// Last-resort supplier record for a cart line whose profile cannot be rebuilt
// from an account. The goods value of the line must still be priced, grouped
// and ordered - it is never dropped just because the profile record is gone.
const stubCompany = (id: string, name: string): Company => ({
  id,
  userId: '',
  name: name || 'Unknown supplier',
  description: '',
  location: '',
  city: '',
  lat: 9.032,
  lng: 38.7469,
  rating: 0,
  totalOrders: 0,
  established: '',
  tinNumber: '',
  businessLicense: '',
  vatNumber: '',
  tradeLicenseExpiry: '',
  complianceStatus: 'compliant',
});

// One-time upgrade flag: older releases kept business data on-device, so the
// first cloud-enabled start merges the local copy with whatever is in Supabase
// before the cloud becomes authoritative. Local items win on duplicate IDs, so
// products added just before upgrading are never lost.
const CLOUD_MERGE_KEY = 'escon_cloud_merge_v2';
const MIGRATED_COLLECTIONS = [
  'users', 'companies', 'materials', 'orders', 'notifications',
  'wallets', 'wallet_transactions', 'reviews', 'system_settings',
  'transporter_profiles',
];

const mergeById = <T extends { id: string }>(local: T[], cloud: T[]): T[] => {
  if (!Array.isArray(local)) return Array.isArray(cloud) ? cloud : [];
  if (!Array.isArray(cloud)) return local;
  const localIds = new Set(local.map(item => item && item.id));
  return [...local, ...cloud.filter(item => item && item.id && !localIds.has(item.id))];
};

const snapshotLegacyLocal = (): Array<[string, string]> => {
  const snapshot: Array<[string, string]> = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const shared = MIGRATED_COLLECTIONS.indexOf(key) >= 0 ||
        key.startsWith('cart_') || key.startsWith('favs_');
      if (!shared) continue;
      const raw = localStorage.getItem(key);
      if (raw !== null) snapshot.push([key, raw]);
    }
  } catch {
    /* storage unavailable  nothing to merge */
  }
  return snapshot;
};

// Key-order-independent JSON so a row echoed back by Realtime compares equal to
// the copy already in localStorage (Postgres jsonb does not preserve key order).
const canonicalJson = (value: unknown): string => {
  const normalise = (input: any): any => {
    if (Array.isArray(input)) return input.map(normalise);
    if (input && typeof input === 'object') {
      return Object.keys(input).sort().reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = normalise(input[key]);
        return acc;
      }, {});
    }
    return input;
  };
  try { return JSON.stringify(normalise(value)); } catch { return ''; }
};

const MapComponent = React.lazy(() => import('./components/MapComponent'));

// The new single-page cart renders quantity via inline +/ stepper buttons
// next to the With delivery choice, so the buyer commits quantity and delivery
// on the same card. This comment is retained above the shared line-delivery
// resolver.

// Resolve the delivery fee for one cart line, shared by the cart summary and the
// order it produces so the two can never disagree. The buyer's checkbox is the
// master switch; when it is on, the supplier's published rate (starting fee +
// per km over the measured distance) wins, and the platform's admin rules are
// only consulted when the supplier has no rate of its own.
const resolveLineDelivery = async (
  item: CartItem,
  supplier: Company,
  distanceKm: number,
  orderSubtotal: number,
  customer: User,
  settings: SystemSettings
): Promise<{ fee: number; mode: DeliveryMode }> => {
  const includeDelivery = item.includeDelivery !== false;
  const rate = item.deliveryRate;
  // Prefer the exact distance measured when this line was added to the cart
  // (e.g. on the product page) so the charged KM matches what the buyer saw.
  const measured = typeof item.distanceKm === 'number' && isFinite(item.distanceKm) && item.distanceKm > 0
    ? item.distanceKm
    : distanceKm;
  if (!includeDelivery) return { fee: 0, mode: 'none' };
  let platformFee = 0;
  if (!(rate && rate.offered)) {
    platformFee = await computeDeliveryFee({
      supplierLat: supplier.lat,
      supplierLng: supplier.lng,
      customerLat: customer.lat,
      customerLng: customer.lng,
      customerCity: customer.city || null,
      weightTons: (item.weightPerUnit || 0.001) * item.quantity,
      orderSubtotal,
      distanceKm: measured,
      settings,
    });
  }
  return {
    fee: computeLineDeliveryFee({ includeDelivery, rate, distanceKm: measured, platformFee }),
    mode: lineDeliveryMode({ includeDelivery, rate }),
  };
};

// Two lines from the same supplier can be billed differently (one with delivery
// at the supplier's rate, one collected by the buyer). Fold their modes into the
// single badge the cart group and the proforma show.
// A cart line keeps the exact KM measured on the product page. When it is
// present, pricing and the placed order reuse it instead of asking the routing
// server again (which could answer from a different GPS fix).
const measuredLineDistance = (item: CartItem): number | null =>
  typeof item.distanceKm === 'number' && isFinite(item.distanceKm) && item.distanceKm > 0
    ? item.distanceKm
    : null;

const combineDeliveryModes = (a?: DeliveryMode, b?: DeliveryMode): DeliveryMode => {
  if (!a) return b || 'none';
  if (!b) return a;
  if (a === b) return a;
  if (a === 'none') return b;
  if (b === 'none') return a;
  return 'platform'; // a genuine mix of supplier-rate and platform-rate lines
};

// Read a supplier's delivery terms out of the add/edit product form. The rate is
// only kept when the supplier ticks the box AND supplies a non-zero number,
// otherwise the platform's admin-configured delivery rules apply instead.
const buildMaterialDelivery = (form: FormData): MaterialDelivery | undefined => {
  if (!form.materialDeliveryOffered) return undefined;
  const perKm = Math.max(0, parseFloat(form.materialDeliveryPerKm) || 0);
  const startFee = Math.max(0, parseFloat(form.materialDeliveryStartFee) || 0);
  if (perKm <= 0 && startFee <= 0) return { offered: false, perKm: 0, startFee: 0 };
  return { offered: true, perKm, startFee };
};

// Order-quantity picker on the product details page. The number is a real input,
// not a read-only label: the customer can tap  / + OR type any whole number and
// press Enter (or click away). Same draft-string trick as CartQuantityInput, so
// clearing the field never pushes NaN into the order total. Module scope on
// purpose  defined inside App() it would remount on every render and drop the
// draft while the customer is typing.
const QuantityStepper = ({ value, min, unit, onChange }: { value: number; min: number; unit: string; onChange: (v: number) => void }) => {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { setDraft(String(value)); }, [value]);

  const commit = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= min) {
      setDraft(String(parsed));
      onChange(parsed);
      return;
    }
    // Empty or below the minimum while editing  resync silently, never NaN.
    setDraft(String(value));
  };

  return (
    <div className="qty-stepper" role="group" aria-label="Quantity">
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} aria-label="Decrease quantity" disabled={value <= min}></button>
      <input
        className="qty-value"
        type="number"
        inputMode="numeric"
        value={draft}
        min={min}
        step={1}
        onChange={e => setDraft(e.target.value)}
        onBlur={e => commit(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit((e.target as HTMLInputElement).value); } }}
        aria-label={'Quantity in ' + (unit || 'units')}
      />
      <span className="qty-unit">{unit || 'units'}</span>
      <button type="button" onClick={() => onChange(value + 1)} aria-label="Increase quantity">+</button>
    </div>
  );
};

function App() {
  // ---------- State ----------
  const [showSplash, setShowSplash] = useState(true);
  const [isInitialized, setIsInitialized] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [transporterProfiles, setTransporterProfiles] = useState<TransporterProfile[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearchPerformed, setIsSearchPerformed] = useState(false);
  const [alert, setAlert] = useState<Alert | null>(null);
  const [selectedMaterial, setSelectedMaterial] = useState<Material | null>(null);
  // Product-details ordering (the Sample Layout's Order Summary). These live
  // here rather than inside the order box because the summary, the quantity row
  // and the Place Order button are three separate sections of that layout and
  // must read the same figures.
  const [detailsQty, setDetailsQty] = useState(1);
  const [detailsDelivery, setDetailsDelivery] = useState(true);
  const [detailsQuote, setDetailsQuote] = useState<CartReport | null>(null);
  // Why the summary cannot quote. `null` means "still pricing"; any other value
  // is a reason the buyer can read and act on, so Place Order never sits on a
  // permanent "Calculating" with nothing explaining it. `location` means the
  // buyer has no usable pin yet, so the summary offers to take a GPS fix instead
  // of a Retry that can never succeed.
  const [detailsQuoteBlock, setDetailsQuoteBlock] = useState<{ kind: 'conflict' | 'error' | 'location'; message: string } | null>(null);
  // Bumped by the summary's Retry button to re-price the very same lines.
  const [detailsQuoteRetry, setDetailsQuoteRetry] = useState(0);
  // One automatic GPS attempt per product. Without this, a buyer who denies the
  // permission would be prompted every time the summary re-rendered; the Retry
  // button clears it so they can try again deliberately.
  const detailsLocationTried = useRef('');
  // Held here, not inside `DetailsOrderBox`: that component is declared inside
  // `App`, so React sees a new type on every render and would remount it,
  // discarding any state it owned mid-order.
  const [isDetailsOrdering, setIsDetailsOrdering] = useState(false);
  // Which photo the product page is showing, and whether every review is open.
  // Both belong to the Sample Layout's gallery dots and "See all reviews" link.
  const [detailsImageIndex, setDetailsImageIndex] = useState(0);
  const [showAllReviews, setShowAllReviews] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [showCartSummary, setShowCartSummary] = useState(false);
  const [cartDetails, setCartDetails] = useState<CartReport | null>(null);
  const [selectedCartItemIds, setSelectedCartItemIds] = useState<Record<string, boolean>>({});
  // Optional buyer-set delivery fee. null = use the automatic fee computed from
  // system settings; a number overrides it everywhere (cart, proforma, orders).
  const [deliveryFeeOverride, setDeliveryFeeOverride] = useState<number | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  // True only while `confirmOrder` is committing. `isCalculating` is toggled by
  // `priceCartItems` too, so it cannot be used as a re-entrancy lock: pricing
  // finishes (and flips it back to false) while the order is still being written.
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  // Set when the open cart could not be priced. The re-pricing effect releases
  // its own guard in that case, so this flag drives a visible Retry button rather
  // than leaving the buyer on a spinner that never resolves.
  const [cartPriceFailed, setCartPriceFailed] = useState(false);
  // Bumped by the Retry button to re-run the re-pricing effect on the same cart.
  const [cartPriceRetry, setCartPriceRetry] = useState(0);
  // Signature of the cart lines currently priced into `cartDetails`. The
  // re-pricing effect uses it to skip redundant work, so it MUST be cleared the
  // moment `cartDetails` is discarded  otherwise clearing the cart and adding
  // the same product again produces an identical signature, the effect returns
  // early, `cartDetails` stays null and the cart modal can never render.
  const repricedCart = useRef('');
  // One automatic location request per open cart. A denied permission should not
  // re-prompt on every render; the failure state offers a deliberate retry.
  const cartLocationTried = useRef(false);
  const [showSupplierMap, setShowSupplierMap] = useState(false);
  const [showEditCompany, setShowEditCompany] = useState(false);
  const [showMyLocationPicker, setShowMyLocationPicker] = useState(false);
  const [adminCompanyTarget, setAdminCompanyTarget] = useState<{ company: Company; user: User; isNew?: boolean } | null>(null);
  const [adminEditingMaterial, setAdminEditingMaterial] = useState(false);
  const [currentPage, setCurrentPage] = useState<string>('splash');
  const [infoTab, setInfoTab] = useState<InfoTab>('about');
  const [copilotSeed, setCopilotSeed] = useState<string>('');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = safeLocalStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved === 'dark';
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return true;
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [autoRouteSupplierId, setAutoRouteSupplierId] = useState<string | null>(null);
  // Bumped on every explicit route request so the map redraws the route even when
  // the same supplier is clicked twice in a row.
  const [routeRequestId, setRouteRequestId] = useState(0);
  const [showProforma, setShowProforma] = useState(false);
  // "To Proforma" opens the document on screen. "To Preview" opens the same
  // document and queues the browser print preview. Both use identical figures.
  const [proformaAutoPrint, setProformaAutoPrint] = useState(false);
  // Report the proforma is rendered from. Kept apart from cartDetails because a
  // proforma always covers the whole cart - one supplier, every selected line.
  const [proformaDetails, setProformaDetails] = useState<CartReport | null>(null);
  // True for a few seconds after the buyer comes back from the proforma, so the
  // cart can pulse its "To Purchase" step and make clear where they landed.
  const [highlightPurchaseStep, setHighlightPurchaseStep] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [navMoreOpen, setNavMoreOpen] = useState(false);
  const [compareItems, setCompareItems] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showInstallBanner, setShowInstallBanner] = useState(true);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [publicProformaData, setPublicProformaData] = useState<ProformaShareData | null>(null);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(() => loadSettings());

  // ---------- v6 state: notifications, wallets, reviews ----------
  const [notifications, setNotifications] = useState<AppNotification[]>(() => {
    const saved = safeLocalStorage.getItem('notifications');
    return saved ? JSON.parse(saved) : [];
  });
  const [wallets, setWallets] = useState<Record<string, number>>(() => {
    const saved = safeLocalStorage.getItem('wallets');
    return saved ? JSON.parse(saved) : {};
  });
  const [transactions, setTransactions] = useState<WalletTx[]>(() => {
    const saved = safeLocalStorage.getItem('wallet_transactions');
    return saved ? JSON.parse(saved) : [];
  });
  const [reviews, setReviews] = useState<ProductReview[]>(() => {
    const saved = safeLocalStorage.getItem('reviews');
    return saved ? JSON.parse(saved) : [];
  });
  const [showNotifications, setShowNotifications] = useState(false);
  const [showWallet, setShowWallet] = useState(false);
  const [showDataCenter, setShowDataCenter] = useState(false);
  const [showTopUp, setShowTopUp] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState(10000);
  const [topUpMethod, setTopUpMethod] = useState('Telebirr');
  const [reviewDraft, setReviewDraft] = useState<{ rating: number; comment: string }>({ rating: 5, comment: '' });
  const [paymentMethod, setPaymentMethod] = useState<'bank' | 'cod' | 'wallet'>('bank');

  // ---------- v7 workspace collections (spec 2-7) ----------
  // Persisted to localStorage and mirrored to Supabase through the same
  // `useLocalCollection` hook, so the new menus behave like the v6 data.
  const [projects, setProjects] = useLocalCollection<Project[]>('projects', []);
  const [rfqs, setRfqs] = useLocalCollection<Rfq[]>('rfqs', []);
  const [quotations, setQuotations] = useLocalCollection<Quotation[]>('quotations', []);
  const [complaints, setComplaints] = useLocalCollection<Complaint[]>('complaints', []);
  // Audit events stay device-local on purpose: they can contain security detail
  // that should not be mirrored to every device through the shared KV table.
  const [audit, setAudit] = useLocalCollection<AuditEvent[]>('audit_events', []);
  const [platform, setPlatform] = useLocalCollection<PlatformProfile>('platform_profile', {
    country: 'Ethiopia',
    defaultLanguage: 'en',
    currency: 'ETB',
    taxLabel: 'VAT',
    supportPhone: '+251 900 000 000',
    supportEmail: 'support@escon.et',
    mfaRequired: false,
  });
  // Active submenu for the signed-in role workspace. Reset whenever a workspace
  // is opened from the header so deep links always start on the dashboard.
  const [workspaceSection, setWorkspaceSection] = useState<string>('home');

  const { t } = useLanguage();

  const searchTimeout = useRef<NodeJS.Timeout | null>(null);
  // The realtime listener is installed once; this ref lets it check which
  // per-user cart/favourites row belongs to the signed-in account.
  const currentUserRef = useRef<User | null>(null);
  useEffect(() => { currentUserRef.current = currentUser; }, [currentUser]);

  // ---------- Role visibility ----------
  // Stock levels are internal supplier data: only signed-in suppliers (company
  // accounts) and admins ever see them. Customers and signed-out visitors must
  // not learn how much of a product is left, so every stock number in the UI is
  // gated behind this flag.
  const canSeeStock = currentUser?.userType === 'company' || currentUser?.userType === 'admin';

  // ---------- Mobile / desktop shell ----------
  const isMobile = useIsMobile();
  useEffect(() => {
    if (!isMobile) setMobileMenuOpen(false);
  }, [isMobile]);

  // The "To Purchase" step pulses for a few seconds after the buyer returns from
  // the proforma ("Back to To Purchase"), so it is obvious where they landed.
  useEffect(() => {
    if (!highlightPurchaseStep) return;
    const timer = setTimeout(() => setHighlightPurchaseStep(false), 8000);
    return () => clearTimeout(timer);
  }, [highlightPurchaseStep]);

  // ---------- Proforma QR deep-link (#escon=payload) ----------
  // Decode the compact payload embedded in a QR code and open the
  // mobile-friendly proforma view directly, whatever page the user is on.
  useEffect(() => {
    const handleHash = () => {
      const match = window.location.hash.match(/^#escon=(.+)$/);
      if (match) {
        const data = decodeProformaPayload(match[1]);
        if (data) setPublicProformaData(data);
      }
    };
    handleHash();
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  // ---------- PWA Install prompt ----------
  useEffect(() => {
    const dismissed = safeLocalStorage.getItem('pwa_install_dismissed');
    if (dismissed) { setShowInstallBanner(false); return; }
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPWA = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') { showAlert('App installed! ', 'success'); }
    setDeferredPrompt(null);
    setShowInstallBanner(false);
  };

  const dismissInstallBanner = () => {
    setShowInstallBanner(false);
    safeLocalStorage.setItem('pwa_install_dismissed', 'true');
  };

  const [formData, setFormData] = useState<FormData>({
    loginEmail: '', loginPassword: '', selectedUser: '',
    registerFullName: '', registerEmail: '', registerPassword: '', registerPhone: '',
    registerAddress: '', registerCity: 'Addis Ababa', registerLat: 0, registerLng: 0, registerCompanyName: '', registerUserType: 'customer',
    registerServiceAreas: '', registerLicenseNumber: '',
    tinNumber: '', businessLicense: '', vatNumber: '', vatRegistered: false,
    materialName: '', materialCategory: '', materialPrice: '', materialQuantity: '', materialUnit: '',
    materialMinOrder: '', materialDescription: '', searchQuery: '', searchCategory: 'all',
    searchMaxPrice: '', searchSupplier: 'all', searchCity: 'all', searchSortBy: 'price_asc',
    orderQuantity: '', orderAddress: '', materialBrand: '', materialModel: '', materialWeight: '',
    materialDimensions: '', materialGrade: '', materialOrigin: 'Ethiopia', materialCertifications: '', materialImages: [],
    materialProfitMargin: '15', materialTransportCost: '15', materialVatPercentage: '15', materialTaxIncluded: false, materialWeightPerUnit: '0.001',
    materialDeliveryOffered: false, materialDeliveryPerKm: '', materialDeliveryStartFee: '',
    companyName: '', companyDescription: '', companyLocation: '', companyCity: '',
    companyPhone: '', companyEmail: '', companyWebsite: '', companyWorkingHours: '',
    companyTinNumber: '', companyBusinessLicense: '', companyVatNumber: '', companyTradeLicenseExpiry: '',
  });

  // ---------- Page transition animation ----------
  const [pageAnimating, setPageAnimating] = useState(false);

  useEffect(() => {
    if (currentPage !== 'splash') {
      setPageAnimating(true);
      const t = setTimeout(() => setPageAnimating(false), 500);
      return () => clearTimeout(t);
    }
  }, [currentPage]);

  // ---------- Dark mode & Fullscreen ----------
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', darkMode ? 'dark' : 'light');
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
    safeLocalStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', darkMode ? '#0f2b3d' : '#cbe0f8');
  }, [darkMode]);

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setShowCommandPalette(open => !open);
      }
      if (event.key === 'Escape') {
        setShowCommandPalette(false);
        setNavMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!navMoreOpen) return;
    const closeOnOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Element | null;
      if (!target || !target.closest('.nav-more')) setNavMoreOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutside);
    document.addEventListener('touchstart', closeOnOutside);
    return () => {
      document.removeEventListener('mousedown', closeOnOutside);
      document.removeEventListener('touchstart', closeOnOutside);
    };
  }, [navMoreOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [mobileMenuOpen]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => console.warn(err));
    } else {
      document.exitFullscreen().catch(err => console.warn(err));
    }
  };

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  // ---------- Close map on page change ----------
  useEffect(() => {
    setShowSupplierMap(false);
  }, [currentPage]);

  // ---------- Helpers ----------
  const showAlert = useCallback((message: string, type: Alert['type'] = 'info', duration = 5000): void => {
    setAlert({ message, type });
    if (duration > 0) setTimeout(() => setAlert(null), duration);
  }, []);

  const getCompanyById = useCallback((id: string): Company | undefined => {
    return companies.find(c => c.id === id);
  }, [companies]);

  const getMaterialById = useCallback((id: string): Material | undefined => {
    return materials.find(m => m.id === id);
  }, [materials]);

  const getCompanyByUserId = useCallback((userId: string): Company | undefined => {
    return companies.find(c => c.userId === userId);
  }, [companies]);

  // A cart line must always keep its supplier. Profiles go missing when an older
  // build dropped them or a cloud row arrives without them; pricing or ordering
  // must never silently skip such a line, because its goods value would vanish
  // from the total while still being shown on screen. Rebuild the record from the
  // owning account under its original id and keep it from then on.
  const ensureSupplierCompany = useCallback((supplierId: string, supplierName: string): Company => {
    const existing = companies.find(c => c.id === supplierId);
    if (existing) return existing;
    const name = (supplierName || '').trim().toLowerCase();
    const owner = name
      ? users.find(u => u.userType === 'company' && (u.companyName || '').trim().toLowerCase() === name)
      : undefined;
    const rebuilt = owner ? { ...companyFromUser(owner), id: supplierId } : stubCompany(supplierId, supplierName);
    setCompanies(prev => prev.some(c => c.id === rebuilt.id) ? prev : [...prev, rebuilt]);
    return rebuilt;
  }, [companies, users]);

  const getUserById = useCallback((id: string): User | undefined => {
    return users.find(u => u.id === id);
  }, [users]);

  const navigateTo = useCallback((page: string): void => {
    setCurrentPage(page);
    setMobileMenuOpen(false);
    setNavMoreOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Open Copilot and optionally pre-ask a question. The seed is cleared once the
  // page consumes it so the same prompt can be sent again later.
  const openCopilot = useCallback((prompt?: string): void => {
    setCopilotSeed(prompt || '');
    navigateTo('copilot');
  }, [navigateTo]);

  const openInfo = useCallback((tab: InfoTab = 'about'): void => {
    setInfoTab(tab);
    navigateTo('info');
  }, [navigateTo]);

  // ---------- Workspace helpers ----------
  // Open a role workspace on a specific submenu. Every menu entry in the header,
  // mobile sheet and command palette routes through here so the same section id
  // is used everywhere.
  const openWorkspace = useCallback((menu: MenuKey, sectionId = menu === 'guest' ? 'home' : 'dashboard'): void => {
    setWorkspaceSection(sectionId);
    navigateTo(MENUS[menu].page);
  }, [navigateTo]);

  // Append-only audit trail shown in Administration  Security & Audit.
  const logEvent = useCallback((action: string, detail: string): void => {
    const actor = currentUserRef.current;
    if (!actor) return;
    setAudit(prev => [
      { id: genId('aud'), at: Date.now(), actorId: actor.id, actorName: actor.name, action, detail },
      ...prev,
    ].slice(0, 500));
  }, [setAudit]);

  // Admin announcement to one role or everyone. One notification per account so
  // each recipient can mark it read independently.
  const broadcastNotification = useCallback((
    type: AppNotification['type'],
    title: string,
    message: string,
    role: 'all' | User['userType'] = 'all',
    meta?: { category?: string; supplierId?: string; supplierName?: string }
  ): void => {
    const audience = role === 'all' ? users : users.filter(account => account.userType === role);
    if (!audience.length) return;
    setNotifications(prev => [
      ...audience.map(account => ({
        id: genId('ntf'), userId: account.id, type, title, message,
        createdAt: Date.now(), read: false,
      })),
      ...prev,
    ].slice(0, 200));
  }, [users, setNotifications]);

  // Every page heading greets the signed-in user by name, so the word the
  // requirement asks for ("Welcome") is present on every heading, on desktop
  // and mobile alike.
  const welcomeTitle = useCallback((title: string): string => {
    const firstName = currentUser?.name?.trim().split(/\s+/)[0];
    return firstName ? `Welcome, ${firstName}  ${title}` : `Welcome  ${title}`;
  }, [currentUser]);

  // Apply one cloud row to the React state. Echoes of our own pushes are ignored
  // by comparing with the local copy first, so devices cannot ping-pong writes.
  const applyCloudRow = useCallback((key: string, data: unknown): void => {
    const uid = currentUserRef.current?.id || '';
    if (key.startsWith('cart_') && key !== `cart_${uid}`) return;
    if (key.startsWith('favs_') && key !== `favs_${uid}`) return;

    const localRaw = safeLocalStorage.getItem(key);
    if (localRaw !== null) {
      try {
        if (canonicalJson(JSON.parse(localRaw)) === canonicalJson(data)) return;
      } catch {
        /* corrupt local value  let the cloud copy replace it */
      }
    }
    try {
      safeLocalStorage.setItem(key, JSON.stringify(data));
    } catch {
      return; // storage quota  keep the in-memory state as it is
    }

    const asArray = <T,>(value: unknown): T[] => (Array.isArray(value) ? value as T[] : []);
    switch (key) {
      case 'users': {
        const list = protectUserPasswords(asArray<User>(data));
        setUsers(list);
        // Persist the protected copy instead of the raw cloud payload so a
        // legacy plain-text password never lingers in local storage.
        safeLocalStorage.setItem('users', JSON.stringify(list));
        setCurrentUser(prev => prev ? (list.find(u => u.id === prev.id) || prev) : prev);
        break;
      }
      case 'companies': {
        const cloudList = asArray<Company>(data);
        // A cloud row must never drop a supplier profile this device already
        // has (an older build or another device can push a list without it),
        // and every company account must end up with a profile. Merge both
        // ways, then keep the healed list in the cache so the local copy and
        // the cloud converge on the same data.
        const prevLocal: Company[] = (() => {
          try { return localRaw ? JSON.parse(localRaw) as Company[] : []; } catch { return []; }
        })();
        const merged = [...cloudList];
        const mergedIds = new Set(merged.map(c => c.id));
        const mergedUserIds = new Set(merged.map(c => c.userId));
        prevLocal.forEach(c => {
          if (!mergedIds.has(c.id) && !mergedUserIds.has(c.userId)) merged.push(c);
        });
        try {
          const parsedUsers = JSON.parse(safeLocalStorage.getItem('users') || '[]') as User[];
          const owned = new Set(merged.map(c => c.userId));
          parsedUsers.forEach(u => {
            if (u.userType !== 'company' || owned.has(u.id)) return;
            // Same recovery as startup: re-attach a name-matching orphan first
            // so products already pointing at that profile keep their id.
            const companyName = (u.companyName || '').trim().toLowerCase();
            const orphan = companyName
              ? merged.find(c =>
                  c.name.trim().toLowerCase() === companyName &&
                  !parsedUsers.some(other => other.id === c.userId))
              : undefined;
            if (orphan) {
              const idx = merged.indexOf(orphan);
              merged[idx] = { ...orphan, userId: u.id };
              owned.add(u.id);
            } else {
              const rebuilt = companyFromUser(u);
              merged.push(rebuilt);
              owned.add(u.id);
            }
          });
        } catch {
          /* unreadable user list - keep whatever profiles we already have */
        }
        setCompanies(merged);
        safeLocalStorage.setItem('companies', JSON.stringify(merged));
        break;
      }
      case 'materials': {
        const list = asArray<Material>(data);
        setMaterials(list);
        setEditingMaterial(prev => prev ? (list.find(m => m.id === prev.id) || prev) : prev);
        break;
      }
      case 'transporter_profiles':
        setTransporterProfiles(asArray<TransporterProfile>(data));
        break;
      case 'orders':
        setOrders(asArray<Order>(data));
        break;
      case 'notifications':
        setNotifications(asArray<AppNotification>(data));
        break;
      case 'wallets':
        setWallets(data && typeof data === 'object' ? data as Record<string, number> : {});
        break;
      case 'wallet_transactions':
        setTransactions(asArray<WalletTx>(data));
        break;
      case 'reviews':
        setReviews(asArray<ProductReview>(data));
        break;
      case 'system_settings':
        setSystemSettings(data as SystemSettings);
        break;
      case 'projects':
        setProjects(asArray<Project>(data));
        break;
      case 'rfqs':
        setRfqs(asArray<Rfq>(data));
        break;
      case 'quotations':
        setQuotations(asArray<Quotation>(data));
        break;
      case 'complaints':
        setComplaints(asArray<Complaint>(data));
        break;
      case 'platform_profile':
        if (data && typeof data === 'object') setPlatform(data as PlatformProfile);
        break;
      default:
        if (uid && key === `cart_${uid}`) setCart(asArray<CartItem>(data));
        if (uid && key === `favs_${uid}`) setFavorites(asArray<string>(data));
    }
  }, [setProjects, setRfqs, setQuotations, setComplaints, setPlatform]);

  // ---------- v6 core helpers: notifications, wallet, reviews ----------
  const pushNotification = useCallback((userId: string, type: AppNotification['type'], title: string, message: string, meta?: { category?: string; supplierId?: string; supplierName?: string }): void => {
    setNotifications(prev => [
      { id: genId('ntf'), userId, type, title, message, createdAt: Date.now(), read: false, category: meta?.category, supplierId: meta?.supplierId, supplierName: meta?.supplierName },
      ...prev,
    ].slice(0, 2000));
  }, []);

  // Direct message between two accounts: a normal notification on the receiver's
  // drawer, plus an audit entry recording who sent it. Declared after
  // `pushNotification` because it captures that callback.
  const sendWorkspaceMessage = useCallback((userId: string, title: string, message: string): void => {
    pushNotification(userId, 'system', title, message);
    logEvent('message.send', `${currentUserRef.current?.name || 'Account'}  ${getUserById(userId)?.name || userId}: ${title}`);
  }, [pushNotification, logEvent, getUserById]);

  const notifyOrderParties = useCallback((order: Order, title: string, message: string, type: AppNotification['type'] = 'order'): void => {
    pushNotification(order.customerId, type, title, message);
    const supplierUser = getUserById(companies.find(c => c.id === order.companyId)?.userId || '');
    if (supplierUser) pushNotification(supplierUser.id, type, title, message);
  }, [companies, getUserById, pushNotification]);

  const walletBalance = useCallback((userId: string): number => wallets[userId] || 0, [wallets]);

  const applyWalletChange = useCallback((userId: string, kind: WalletTx['kind'], amount: number, note: string): number | null => {
    const current = walletBalance(userId);
    const next = applyWalletOp(current, kind, amount);
    if (next === null) return null;
    setWallets(prev => ({ ...prev, [userId]: next }));
    setTransactions(prev => [
      { id: genId('tx'), userId, kind, amount, balanceAfter: next, note, date: Date.now() },
      ...prev,
    ].slice(0, 300));
    return next;
  }, [walletBalance]);

  const topUpWallet = useCallback((amount: number, method: string): void => {
    if (!currentUser) return;
    // Providers are not connected yet. This is an explicit sandbox simulation:
    // the ledger is updated so the rest of the app can be exercised, but no
    // external payment is requested and the UI says so.
    const next = applyWalletChange(currentUser.id, 'topup', amount, `Test-mode top-up via ${method}`);
    if (next === null) return;
    pushNotification(currentUser.id, 'payment', 'Test-mode wallet top-up',
      `ETB ${amount.toLocaleString()} added via ${method} in test mode. No real funds moved. New balance ${formatCurrency(next)}.`);
    showAlert(`Test-mode top-up complete: ${formatCurrency(next)}. No real payment was taken.`, 'success');
    setShowTopUp(false);
  }, [applyWalletChange, currentUser, showAlert, pushNotification]);

  const reviewForMaterial = useCallback((materialId: string): ProductReview[] =>
    reviews.filter(r => r.materialId === materialId).sort((a, b) => b.date - a.date),
    [reviews]);

  const ratingForMaterial = useCallback((m: Material): number =>
    effectiveRating(m.rating, reviewForMaterial(m.id)),
    [reviewForMaterial]);

  const submitReview = useCallback((materialId: string): void => {
    if (!currentUser || currentUser.userType !== 'customer') return;
    if (reviewDraft.rating < 1 || reviewDraft.rating > 5) { showAlert('Please pick 15 stars', 'warning'); return; }
    const material = getMaterialById(materialId);
    const company = material ? getCompanyById(material.companyId) : undefined;
    setReviews(prev => [
      { id: genId('rv'), materialId, userId: currentUser.id, userName: currentUser.name, rating: reviewDraft.rating, comment: reviewDraft.comment.trim(), date: Date.now() },
      ...prev,
    ]);
    if (company) {
      const supplierUser = getUserById(company.userId);
      if (supplierUser) {
        pushNotification(supplierUser.id, 'rating', 'New customer rating',
          `${currentUser.name} rated ${material?.name || 'a product'} ${reviewDraft.rating}....`);
      }
    }
    setReviewDraft({ rating: 5, comment: '' });
    showAlert('Thanks  your rating was submitted ', 'success');
  }, [currentUser, getCompanyById, getMaterialById, getUserById, pushNotification, reviewDraft, showAlert]);

  const unreadNotifications = useCallback((): number =>
    notifications.filter(n => !n.read).length, [notifications]);

  const markAllNotificationsRead = useCallback((): void => {
    if (currentUser) setNotifications(prev => prev.map(n => n.userId === currentUser.id ? { ...n, read: true } : n));
  }, [currentUser]);

  const markNotificationRead = useCallback((id: string): void => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
  }, []);

  // ---------- Data Center ----------
  const buildBackupPayload = useCallback((): BackupPayload | null => {
    if (!currentUser) return null;
    return {
      app: 'ESCON', version: 6, exportedAt: new Date().toISOString(),
      users, companies, materials, orders,
      notifications, wallets, transactions, reviews,
      settings: systemSettings, transporterProfiles,
      projects, rfqs, quotations, complaints, platform,
    };
  }, [currentUser, users, companies, materials, orders, notifications, wallets, transactions, reviews, systemSettings, transporterProfiles, projects, rfqs, quotations, complaints, platform]);

  const handleBackupExport = useCallback((): void => {
    const payload = buildBackupPayload();
    if (!payload) { showAlert('Login to export a backup', 'warning'); return; }
    downloadJson(payload, `escon-backup-${new Date().toISOString().split('T')[0]}.json`);
    showAlert('Backup downloaded ', 'success');
    setShowDataCenter(false);
  }, [buildBackupPayload, showAlert]);

  const handleBackupRestore = useCallback((file: File): void => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = validateBackup(JSON.parse(String(reader.result)));
        if (!parsed) { showAlert('Invalid backup file', 'danger'); return; }
        setUsers(parsed.users); setCompanies(parsed.companies); setMaterials(parsed.materials);
        setOrders(parsed.orders); setNotifications(parsed.notifications);
        setWallets(parsed.wallets); setTransactions(parsed.transactions); setReviews(parsed.reviews);
        setTransporterProfiles(Array.isArray(parsed.transporterProfiles) ? parsed.transporterProfiles : []);
        setProjects(Array.isArray(parsed.projects) ? parsed.projects : []);
        setRfqs(Array.isArray(parsed.rfqs) ? parsed.rfqs : []);
        setQuotations(Array.isArray(parsed.quotations) ? parsed.quotations : []);
        setComplaints(Array.isArray(parsed.complaints) ? parsed.complaints : []);
        if (parsed.platform) setPlatform(parsed.platform);
        if (parsed.settings) {
          // Older backups predate the VAT block; save then re-load through the
          // normaliser so the restored settings always contain every field.
          saveSettings(parsed.settings);
          const normalized = loadSettings();
          setSystemSettings(normalized);
          saveSettings(normalized);
        }
        showAlert('Backup restored successfully ...', 'success');
        setShowDataCenter(false);
        navigateTo('home');
      } catch (e) {
        showAlert('Could not read backup file', 'danger');
      }
    };
    reader.readAsText(file);
  }, [showAlert, navigateTo, setProjects, setRfqs, setQuotations, setComplaints, setPlatform]);

  // ---------- Geocoding helpers ----------
  // Seeded suppliers historically carried an approximate pin near the city
  // centre. Re-resolve those against the accurate neighbourhood gazetteer (or
  // Nominatim for anything unknown) while leaving pins that already sit on the
  // real address untouched. Lookups run sequentially: Nominatim permits only
  // one request per second, and a parallel burst would be rate-limited.
  const geocodeCompany = useCallback(async (company: Company): Promise<Company> => {
    if (!isGenericCoordinate(company.lat, company.lng, company.location, company.city)) {
      return company;
    }
    const result = await geocodeAddress(company.location, company.city);
    if (!result) return company;
    // Avoid producing a new object (and a needless cloud write) when the
    // resolved point is effectively the pin that was already stored.
    if (Math.abs(company.lat - result.lat) < 1e-6 && Math.abs(company.lng - result.lng) < 1e-6) {
      return company;
    }
    return { ...company, lat: result.lat, lng: result.lng };
  }, []);

  const geocodeAllCompanies = useCallback(async (companiesToGeocode: Company[]): Promise<Company[]> => {
    const resolved: Company[] = [];
    for (const company of companiesToGeocode) {
      resolved.push(await geocodeCompany(company));
    }
    return resolved;
  }, [geocodeCompany]);

  // ---------- Initialisation ----------
  useEffect(() => {
    if (showSplash) {
      const timer = setTimeout(() => { setShowSplash(false); setCurrentPage('home'); }, 3000);
      return () => clearTimeout(timer);
    }
  }, [showSplash, navigateTo]);

  useEffect(() => {
    if (isInitialized) return;
    let cancelled = false;
    const init = async () => {
      // First run of this version: remember local-only data so it can be merged
      // with the cloud instead of being overwritten by an old cloud copy. Do
      // not mark the merge as done when cloud sync is off or the pull failed 
      // otherwise enabling it later would skip this protection.
      const alreadyMerged = Boolean(safeLocalStorage.getItem(CLOUD_MERGE_KEY));
      const legacyLocal = alreadyMerged ? [] : snapshotLegacyLocal();
      // Pull shared data from the cloud BEFORE reading the local cache, so a
      // fresh device (or a device that has been offline) starts from the latest
      // catalogue/accounts instead of its own stale copy.
      const pulled = await pullCloudToCache();
      if (cancelled) return;
      if (pulled && !alreadyMerged) {
        if (legacyLocal.length > 0) {
          legacyLocal.forEach(([key, raw]) => {
            // system_settings was already synced by v6.0, so the cloud copy wins.
            if (key === 'system_settings') return;
            try {
              const localValue = JSON.parse(raw);
              const cloudRaw = safeLocalStorage.getItem(key);
              let cloudValue: any = null;
              if (cloudRaw) {
                try { cloudValue = JSON.parse(cloudRaw); } catch { cloudValue = null; }
              }
              let merged: any;
              if (key === 'wallets') {
                merged = { ...(cloudValue || {}), ...(localValue || {}) };
              } else if (key.startsWith('favs_')) {
                merged = Array.from(new Set([...(localValue || []), ...(cloudValue || [])]));
              } else {
                merged = mergeById(localValue || [], cloudValue || []);
              }
              safeLocalStorage.setItem(key, JSON.stringify(merged));
            } catch {
              /* unreadable local value  leave the cloud copy in place */
            }
          });
        }
        safeLocalStorage.setItem(CLOUD_MERGE_KEY, '1');
      }

      const savedUsers = safeLocalStorage.getItem('users');
      const savedCompanies = safeLocalStorage.getItem('companies');
      const savedMaterials = safeLocalStorage.getItem('materials');
      const savedOrders = safeLocalStorage.getItem('orders');
      const savedTransporterProfiles = safeLocalStorage.getItem('transporter_profiles');
      const savedCurrentUser = safeLocalStorage.getItem('currentUser');

      let parsedUsers: User[] = savedUsers ? JSON.parse(savedUsers) : [];
      // Rename retired built-in administrator e-mails in place so an existing
      // installation does not keep the old login alongside the replacement.
      for (const legacyEmail of LEGACY_ADMIN_EMAILS) {
        const legacyAccounts = parsedUsers.filter(
          u => u.email.toLowerCase() === legacyEmail.toLowerCase()
        );
        if (legacyAccounts.length === 0) continue;
        const replacement = ADMIN_USERS.find(
          a => !LEGACY_ADMIN_EMAILS.some(e => e.toLowerCase() === a.email.toLowerCase())
        );
        if (!replacement) continue;
        const targetExists = parsedUsers.some(
          u => u.email.toLowerCase() === replacement.email.toLowerCase()
        );
        const legacyIds = new Set(legacyAccounts.map(u => u.id));
        if (targetExists) {
          parsedUsers = parsedUsers.filter(u => !legacyIds.has(u.id));
        } else {
          const legacy = legacyAccounts[0];
          parsedUsers = parsedUsers
            .filter(u => !legacyIds.has(u.id) || u.id === legacy.id)
            .map(u => u.id === legacy.id ? { ...u, ...replacement, id: legacy.id } : u);
        }
      }
      // Guarantee every built-in administrator always exists, even for
      // installations that predate the admin role. Existing administrator
      // records are left untouched so their saved passwords remain valid.
      for (const account of ADMIN_USERS) {
        const existing = parsedUsers.find(
          u => u.email.toLowerCase() === account.email.toLowerCase()
        );
        if (!existing) {
          parsedUsers.push(account);
        } else if (existing.userType !== 'admin') {
          parsedUsers = parsedUsers.map(u => u.id === existing.id
            ? { ...u, userType: 'admin', password: account.password }
            : u);
        }
      }

      // Upgrade any plain-text passwords inherited from older builds or the
      // seed data before the account list is used or pushed to the cloud.
      parsedUsers = protectUserPasswords(parsedUsers);

      // Saved data is the authoritative copy after first run. Seed demo
      // companies only when no company collection has ever been stored, and
      // never re-add a sample company that the user has deleted.
      let baseCompanies: Company[] = savedCompanies
        ? JSON.parse(savedCompanies) as Company[]
        : [];

      // Self-heal supplier accounts whose company profile is missing (or was
      // orphaned by an older build / a partial cloud merge).
      for (const user of parsedUsers) {
        if (user.userType !== 'company') continue;
        if (baseCompanies.some(c => c.userId === user.id)) continue;
        const companyName = (user.companyName || '').trim().toLowerCase();
        const orphan = companyName
          ? baseCompanies.find(c =>
              c.name.trim().toLowerCase() === companyName &&
              !parsedUsers.some(u => u.id === c.userId))
          : undefined;
        if (orphan) {
          baseCompanies = baseCompanies.map(c => c.id === orphan.id ? { ...c, userId: user.id } : c);
        } else {
          baseCompanies.push(companyFromUser(user));
        }
      }

      // Publish everything already stored on this device *before* the geocoding
      // pass. Geocoding every supplier is the only part that touches the network
      // and it can take seconds on a slow connection; holding the account list
      // back until it finished meant a buyer who reached the login form during
      // that window was rejected with "Please select a valid user" even though
      // the credentials were right (and the catalogue still read "No products
      // listed yet"). Local data is complete and usable immediately.
      setCompanies(baseCompanies);
      setUsers(parsedUsers);
      safeLocalStorage.setItem('users', JSON.stringify(parsedUsers));
      // v6.4 uses one VAT-exclusive price model for every product. Older sample
      // rows carried taxIncluded: true even though VAT was added at checkout;
      // normalise them without changing the stored price.
      const parsedMaterials: Material[] = (savedMaterials
        ? JSON.parse(savedMaterials)
        : []
      ).map((material: Material) => ({ ...material, taxIncluded: false }));
      setMaterials(parsedMaterials);
      if (!savedMaterials) safeLocalStorage.setItem('materials', JSON.stringify(parsedMaterials));
      const parsedOrders: Order[] = savedOrders ? JSON.parse(savedOrders) : [];
      setOrders(parsedOrders);
      if (!savedOrders) safeLocalStorage.setItem('orders', JSON.stringify(parsedOrders));
      const parsedTransporterProfiles: TransporterProfile[] = savedTransporterProfiles
        ? JSON.parse(savedTransporterProfiles)
        : [];
      setTransporterProfiles(parsedTransporterProfiles);
      if (!savedTransporterProfiles) {
        safeLocalStorage.setItem('transporter_profiles', JSON.stringify(parsedTransporterProfiles));
      }
      if (savedCurrentUser) {
        try {
          const stored = JSON.parse(savedCurrentUser) as User;
          // Rehydrate from the authoritative account list so the session keeps
          // the current (hashed) password and any updated profile fields.
          const fresh = parsedUsers.find(u => u.id === stored.id);
          setCurrentUser(fresh || { ...stored, password: '' });
        } catch {
          safeLocalStorage.removeItem('currentUser');
        }
      }

      // These were initialised before the cloud pull ran; reload them now so a
      // fresh device sees the shared wallet balances, notifications, reviews
      // and platform settings as well.
      const savedNotifications = safeLocalStorage.getItem('notifications');
      if (savedNotifications) setNotifications(JSON.parse(savedNotifications));
      const savedWallets = safeLocalStorage.getItem('wallets');
      if (savedWallets) setWallets(JSON.parse(savedWallets));
      const savedTransactions = safeLocalStorage.getItem('wallet_transactions');
      if (savedTransactions) setTransactions(JSON.parse(savedTransactions));
      const savedReviews = safeLocalStorage.getItem('reviews');
      if (savedReviews) setReviews(JSON.parse(savedReviews));
      setSystemSettings(loadSettings());

      // Positions are the only thing that still needs the network. Swap the
      // enriched list in once it is ready, then open the gates (persistence and
      // cloud pushes) now that every collection holds this device's data.
      const enrichedCompanies = await geocodeAllCompanies(baseCompanies);
      if (cancelled) return;
      const locationsCorrected = enrichedCompanies.some((company, index) =>
        company.lat !== baseCompanies[index]?.lat || company.lng !== baseCompanies[index]?.lng
      );
      setCompanies(enrichedCompanies);
      if (locationsCorrected) {
        safeLocalStorage.setItem('companies', JSON.stringify(enrichedCompanies));
        showAlert('Supplier map locations corrected from their addresses. -', 'success');
      }
      setIsInitialized(true);
    };
    init();
    return () => { cancelled = true; };
  }, [isInitialized, geocodeAllCompanies, showAlert]);

  // Persistence  every shared collection is written locally and mirrored to
  // Supabase so adding/editing a product on one device reaches the others.
  useEffect(() => {
    if (isInitialized) {
      safeLocalStorage.setItem('users', JSON.stringify(users));
      cloudPush('users', users);
    }
  }, [users, isInitialized]);
  useEffect(() => {
    if (isInitialized) {
      safeLocalStorage.setItem('companies', JSON.stringify(companies));
      cloudPush('companies', companies);
    }
  }, [companies, isInitialized]);
  useEffect(() => {
    if (isInitialized) {
      safeLocalStorage.setItem('materials', JSON.stringify(materials));
      cloudPush('materials', materials);
    }
  }, [materials, isInitialized]);
  useEffect(() => {
    if (isInitialized) {
      safeLocalStorage.setItem('orders', JSON.stringify(orders));
      cloudPush('orders', orders);
    }
  }, [orders, isInitialized]);
  useEffect(() => {
    if (isInitialized) {
      safeLocalStorage.setItem('transporter_profiles', JSON.stringify(transporterProfiles));
      cloudPush('transporter_profiles', transporterProfiles);
    }
  }, [transporterProfiles, isInitialized]);
  useEffect(() => {
    if (currentUser && isInitialized) {
      // Never persist the password digest in the session snapshot; the account
      // list is the authoritative copy and the session is rehydrated from it.
      safeLocalStorage.setItem('currentUser', JSON.stringify({ ...currentUser, password: '' }));
    } else if (!currentUser) safeLocalStorage.removeItem('currentUser');
  }, [currentUser, isInitialized]);

  // Cart persistence
  useEffect(() => {
    if (currentUser && isInitialized) {
      const savedCart = safeLocalStorage.getItem(`cart_${currentUser.id}`);
      if (savedCart) setCart(JSON.parse(savedCart));
    }
  }, [currentUser, isInitialized]);
  useEffect(() => {
    if (currentUser && isInitialized) {
      safeLocalStorage.setItem(`cart_${currentUser.id}`, JSON.stringify(cart));
      cloudPush(`cart_${currentUser.id}`, cart);
    }
  }, [cart, currentUser, isInitialized]);

  // Favorites persistence
  useEffect(() => {
    if (currentUser && isInitialized) {
      const savedFavs = safeLocalStorage.getItem(`favs_${currentUser.id}`);
      if (savedFavs) setFavorites(JSON.parse(savedFavs));
    }
  }, [currentUser, isInitialized]);
  useEffect(() => {
    if (currentUser && isInitialized) {
      safeLocalStorage.setItem(`favs_${currentUser.id}`, JSON.stringify(favorites));
      cloudPush(`favs_${currentUser.id}`, favorites);
    }
  }, [favorites, currentUser, isInitialized]);

  // ---------- Notifications / wallet / reviews persistence ----------
  useEffect(() => {
    if (isInitialized) {
      safeLocalStorage.setItem('notifications', JSON.stringify(notifications));
      cloudPush('notifications', notifications);
    }
  }, [notifications, isInitialized]);
  useEffect(() => {
    if (isInitialized) {
      safeLocalStorage.setItem('wallets', JSON.stringify(wallets));
      cloudPush('wallets', wallets);
    }
  }, [wallets, isInitialized]);
  useEffect(() => {
    if (isInitialized) {
      safeLocalStorage.setItem('wallet_transactions', JSON.stringify(transactions));
      cloudPush('wallet_transactions', transactions);
    }
  }, [transactions, isInitialized]);
  useEffect(() => {
    if (isInitialized) {
      safeLocalStorage.setItem('reviews', JSON.stringify(reviews));
      cloudPush('reviews', reviews);
    }
  }, [reviews, isInitialized]);

  // Grant every registered account its welcome wallet balance exactly once.
  useEffect(() => {
    if (!isInitialized || users.length === 0) return;
    setWallets(prev => {
      const missing = users.filter(u => !(u.id in prev));
      if (missing.length === 0) return prev;
      const next = { ...prev };
      missing.forEach(u => { next[u.id] = WELCOME_BONUS; });
      return next;
    });
    setTransactions(prev => {
      const missing = users.filter(u => !prev.some(t => t.userId === u.id && t.note === 'Welcome bonus'));
      if (missing.length === 0) return prev;
      return [
        ...prev,
        ...missing.map(u => ({
          id: genId('tx'), userId: u.id, kind: 'topup' as const, amount: WELCOME_BONUS,
          balanceAfter: WELCOME_BONUS, note: 'Welcome bonus', date: Date.now(),
        })),
      ];
    });
  }, [isInitialized, users]);

  // ---------- Live cloud updates ----------
  // Realtime gives near-instant cross-device updates; the polling fallback
  // (every 10 s while visible) covers projects where the Realtime publication
  // has not been enabled yet, so a product added on one device still appears on
  // every other device without a manual reload.
  useEffect(() => {
    if (!isInitialized) return;
    const unsubscribe = subscribeToCloud(applyCloudRow);
    let stopped = false;

    const poll = async () => {
      if (stopped) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const rows = await fetchCloudChanges();
      if (stopped) return;
      rows.forEach(row => applyCloudRow(row.key, row.data));
    };

    const timer = window.setInterval(() => { void poll(); }, 10000);
    const onVisibility = () => { if (document.visibilityState === 'visible') void poll(); };
    document.addEventListener('visibilitychange', onVisibility);
    void poll();

    return () => {
      stopped = true;
      unsubscribe();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isInitialized, applyCloudRow]);

  // ---------- Distance for selected material ----------
  const [distanceToSelected, setDistanceToSelected] = useState<number | null>(null);
  const [isDistanceLoading, setIsDistanceLoading] = useState(false);

  useEffect(() => {
    if (!selectedMaterial) return;
    const company = getCompanyById(selectedMaterial.companyId);
    const lat = currentUser?.lat;
    const lng = currentUser?.lng;
    if (!company || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      setDistanceToSelected(null);
      setIsDistanceLoading(false);
      return;
    }
    let cancelled = false;
    setIsDistanceLoading(true);
    calculateDistance(company.lat, company.lng, lat as number, lng as number)
      .then(dist => { if (!cancelled) setDistanceToSelected(roundKm(dist)); })
      .catch(() => { if (!cancelled) setDistanceToSelected(null); })
      .finally(() => { if (!cancelled) setIsDistanceLoading(false); });
    return () => { cancelled = true; };
  }, [selectedMaterial, currentUser, getCompanyById]);

  // ---------- Open map with route ----------
  // Opens the map straight onto the route from the customer's current location to
  // the chosen supplier. The destination is remembered, so reopening the map
  // shows the same route, and every new click replaces the previous one.
  const handleOpenMapWithRoute = (companyId: string) => {
    setAutoRouteSupplierId(companyId);
    setRouteRequestId(id => id + 1);
    setShowSupplierMap(true);
  };

  // ---------- Authentication ----------
  const handleLogin = (e: React.FormEvent): void => {
    e.preventDefault();
    const { loginPassword, selectedUser } = formData;
    const user = findLoginUser(users, selectedUser, loginPassword);
    if (!user) {
      showAlert(
        users.length === 0
          ? 'Your account list is still loading  please try again in a moment.'
          : 'No account matches that e-mail address.',
        'danger'
      );
      return;
    }
    if (isUserLocked(user)) {
      const remainingTime = Math.ceil((user.lockUntil! - Date.now()) / 1000);
      showAlert('Account locked. Try again in ' + remainingTime + ' seconds', 'danger');
      return;
    }
    if (verifyPassword(loginPassword, user.password)) {
      // Upgrade a legacy plain-text password at the moment of a successful
      // sign-in; the user never has to reset anything.
      const signedIn: User = {
        ...user,
        password: isLegacyStoredPassword(user.password) ? hashPassword(loginPassword) : user.password,
        loginAttempts: 0,
        lockUntil: 0,
      };
      setUsers(prev => prev.map(u => u.id === user.id ? signedIn : u));
      setCurrentUser(signedIn);
      showAlert('Login successful! ', 'success');
      setCurrentPage('home');
      setFormData(prev => ({ ...prev, loginPassword: '', selectedUser: '' }));
    } else {
      const newAttempts = (user.loginAttempts || 0) + 1;
      let lockUntil = 0;
      if (newAttempts >= 3) { lockUntil = Date.now() + 30000; showAlert('Too many failed attempts. Account locked for 30 seconds.', 'danger'); }
      else { showAlert('Incorrect password. ' + (3 - newAttempts) + ' attempts remaining.', 'danger'); }
      setUsers(prev => prev.map(u => u.id === user.id ? { ...u, loginAttempts: newAttempts, lockUntil } : u));
    }
  };

  const handleRegister = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const { registerFullName, registerEmail, registerPassword, registerPhone, registerAddress, registerCity, registerCompanyName, registerUserType, tinNumber, businessLicense, vatNumber, vatRegistered, registerServiceAreas, registerLicenseNumber } = formData;
    const email = normalizeEmail(registerEmail);
    if (users.some(u => normalizeEmail(u.email) === email)) { showAlert('An account with this e-mail already exists. Try logging in instead.', 'danger'); return; }
    const isBusiness = registerUserType === 'company' || registerUserType === 'transporter';
    if (isBusiness && !registerCompanyName.trim()) {
      showAlert('Please enter your business name.', 'warning');
      return;
    }
    // Geocode the address the user typed so distances are measured from their
    // real location instead of a random point near Addis Ababa. They can refine
    // it later from Dashboard  to  My Location (or on the map picker).
    const coords = await geocodeAddress(registerAddress, registerCity);
    const newUser: User = {
      id: genId('user'), name: registerFullName.trim(), email, password: hashPassword(registerPassword || '0909'),
      phone: registerPhone, address: registerAddress, city: registerCity, userType: registerUserType as User['userType'],
      companyName: isBusiness ? registerCompanyName : '',
      lat: coords?.lat ?? 9.0320, lng: coords?.lng ?? 38.7469,
      registered: new Date().toISOString().split('T')[0], loginAttempts: 0, lockUntil: 0,
      tinNumber: isBusiness ? tinNumber : '',
      businessLicense: isBusiness ? (businessLicense || registerLicenseNumber) : '',
      vatRegistered: isBusiness ? vatRegistered : false,
      vatNumber: isBusiness ? vatNumber : ''
    };
    setUsers(prev => [...prev, newUser]);
    if (registerUserType === 'transporter') {
      setTransporterProfiles(prev => [
        ...prev,
        createTransporterProfile(newUser, {
          tinNumber,
          serviceAreas: registerServiceAreas.split(',').map(area => area.trim()).filter(Boolean),
          licenseNumber: registerLicenseNumber || businessLicense,
        }),
      ]);
    }
    if (registerUserType === 'company') {
      const newCompany: Company = {
        id: genId('comp'), userId: newUser.id, name: registerCompanyName, description: '',
        location: registerAddress, city: registerCity, lat: newUser.lat || 9.0320, lng: newUser.lng || 38.7469,
        rating: 0, totalOrders: 0, established: new Date().getFullYear().toString(), tinNumber, businessLicense,
        vatNumber: vatRegistered ? vatNumber : '',
        tradeLicenseExpiry: new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString().split('T')[0],
        complianceStatus: 'compliant'
      };
      setCompanies(prev => [...prev, newCompany]);
    }
    showAlert('Registration successful! Please login. ...', 'success');
    setCurrentPage('login');
    setFormData(prev => ({ ...prev, registerFullName: '', registerEmail: '', registerPassword: '', registerPhone: '', registerAddress: '', registerCity: 'Addis Ababa', registerCompanyName: '', tinNumber: '', businessLicense: '', vatNumber: '', vatRegistered: false, registerServiceAreas: '', registerLicenseNumber: '' }));
  };

  const transporterProfileFor = useCallback((userId: string): TransporterProfile | undefined =>
    transporterProfiles.find(profile => profile.userId === userId), [transporterProfiles]);

  const handleSaveTransporterProfile = useCallback((profile: TransporterProfile, message?: string): void => {
    setTransporterProfiles(prev => prev.some(item => item.id === profile.id)
      ? prev.map(item => item.id === profile.id ? profile : item)
      : [...prev, profile]);
    if (message) showAlert(message, 'success');
  }, [showAlert]);

  // Claiming a delivery request assigns the transporter, freezes the quoted fee
  // and moves the job to "accepted" so no other company can take it.
  const handleClaimTransportJob = useCallback(async (orderId: string): Promise<void> => {
    if (!currentUser || currentUser.userType !== 'transporter') {
      showAlert('Only a transporter account can accept delivery requests.', 'danger');
      return;
    }
    const order = orders.find(item => item.id === orderId);
    const profile = transporterProfileFor(currentUser.id);
    if (!order || !profile) {
      showAlert('This delivery request is no longer available.', 'warning');
      return;
    }
    if (!canClaimTransportJob(order, currentUser.id)) {
      showAlert('This job cannot be accepted in its current state.', 'warning');
      return;
    }
    const company = companies.find(item => item.id === order.companyId);
    const customer = users.find(item => item.id === order.customerId);
    let distanceKm = 0;
    if (company && customer
      && [company.lat, company.lng, customer.lat, customer.lng].every(Number.isFinite)) {
      try {
        distanceKm = roundKm(await calculateDistance(company.lat, company.lng, customer.lat, customer.lng));
      } catch {
        distanceKm = 0;
      }
    }
    const material = materials.find(item => item.id === order.materialId);
    const fee = computeTransportFee(profile, distanceKm, orderWeightTons(material, order.quantity));
    const acceptedAt = new Date().toISOString();
    setOrders(prev => prev.map(item => {
      if (item.id !== orderId) return item;
      const currentWorkflow = workflowStatusOf(item);
      const currentIndex = workflowStatusIndex(currentWorkflow);
      // Legacy rows have no workflow to preserve; new rows are only claimable
      // once materials are being prepared, so assigning here never skips a step.
      const markAssigned = !item.workflowStatus
        || (currentIndex >= workflowStatusIndex('materials_preparing')
          && currentIndex < workflowStatusIndex('transporter_assigned'));
      return {
        ...item,
        transporterId: currentUser.id,
        transportStatus: 'accepted',
        transportFee: fee,
        transportAcceptedAt: acceptedAt,
        workflowStatus: markAssigned ? 'transporter_assigned' : item.workflowStatus,
        status: markAssigned ? 'shipped' : item.status,
      };
    }));
    const label = `${profile.companyName} accepted delivery for order ${order.invoiceNumber}`;
    pushNotification(order.customerId, 'order', 'Delivery accepted', `${label}  fee ${formatCurrency(fee)}.`);
    const supplierUser = getUserById(company?.userId || '');
    if (supplierUser) pushNotification(supplierUser.id, 'order', 'Delivery accepted', label);
    pushNotification(currentUser.id, 'order', 'Job accepted', `${order.invoiceNumber} is now in your dispatch list.`);
    showAlert(`Job accepted  transport fee ${formatCurrency(fee)}.`, 'success');
  }, [companies, currentUser, getUserById, materials, orders, pushNotification, showAlert, transporterProfileFor, users]);

  const handleAssignTransportAsset = useCallback((orderId: string, vehicleId: string, driverId: string): void => {
    if (!currentUser) return;
    setOrders(prev => prev.map(order => (
      order.id === orderId && order.transporterId === currentUser.id
        ? { ...order, assignedVehicleId: vehicleId || undefined, assignedDriverId: driverId || undefined }
        : order
    )));
  }, [currentUser]);

  const handleAdvanceTransportJob = useCallback((orderId: string, proof?: TransportProof): void => {
    if (!currentUser || currentUser.userType !== 'transporter') return;
    const order = orders.find(item => item.id === orderId);
    if (!order || order.transporterId !== currentUser.id) {
      showAlert('This delivery job is not assigned to you.', 'warning');
      return;
    }
    const next = nextTransportStatus(jobStatus(order));
    if (!next) {
      showAlert('This delivery is already complete.', 'info');
      return;
    }
    const now = new Date().toISOString();
    setOrders(prev => prev.map(item => {
      if (item.id !== orderId) return item;
      const updated: Order = { ...item, transportStatus: next };
      const currentWorkflow = workflowStatusOf(item);
      const currentIndex = workflowStatusIndex(currentWorkflow);
      if (next === 'in_transit') {
        updated.status = 'shipped';
        if (!item.workflowStatus || currentIndex < workflowStatusIndex('delivery_in_transit')) {
          updated.workflowStatus = 'delivery_in_transit';
        }
      }
      if (next === 'delivered') {
        updated.status = 'delivered';
        // Keep the commercial workflow at "in transit" so the customer can
        // confirm receipt and the supplier/admin can then complete the order.
        if (!item.workflowStatus || currentIndex < workflowStatusIndex('customer_confirmed_receipt')) {
          updated.workflowStatus = 'delivery_in_transit';
        }
        updated.deliveryDate = now;
        updated.transportDeliveredAt = now;
        updated.transportPod = proof || {
          receivedBy: item.address || 'Customer',
          note: 'Delivered by transporter',
          deliveredAt: now,
        };
      }
      return updated;
    }));
    if (next === 'delivered') {
      setTransporterProfiles(prev => prev.map(profile => profile.userId === currentUser.id
        ? { ...profile, completedJobs: (profile.completedJobs || 0) + 1 }
        : profile));
    }
    if (next === 'in_transit') {
      notifyOrderParties(order, 'Delivery in transit', `Order ${order.invoiceNumber} is on the way to ${order.address}.`, 'order');
    } else if (next === 'delivered') {
      notifyOrderParties(order, 'Delivery completed', `Order ${order.invoiceNumber} was delivered.`, 'order');
    }
    showAlert(next === 'delivered' ? 'Delivery completed ...' : 'Delivery status updated.', 'success');
  }, [currentUser, notifyOrderParties, orders, showAlert]);

  const handleLogout = (): void => {
    setCurrentUser(null);
    setCart([]);
    setShowCartSummary(false);
    setCartDetails(null);
    setDeliveryFeeOverride(null);
    safeLocalStorage.removeItem('currentUser');
    showAlert('Logged out successfully ', 'info');
    setCurrentPage('home');
  };

  // ---------- Company edit ----------
  const handleEditCompany = () => {
    if (!currentUser || currentUser.userType !== 'company') {
      showAlert('Only company users can edit their profile', 'danger');
      return;
    }
    const existing = getCompanyByUserId(currentUser.id);
    if (existing && !canEditCompany(existing, currentUser)) {
      showAlert('You can only edit your own supplier profile', 'danger');
      return;
    }
    // Never block a supplier from their own profile: rebuild it from the
    // account and open the editor immediately.
    const company = existing || companyFromUser(currentUser);
    if (!existing) setCompanies(prev => [...prev, company]);
    setFormData(prev => ({
      ...prev,
      companyName: company.name,
      companyDescription: company.description,
      companyLocation: company.location,
      companyCity: company.city,
      companyPhone: currentUser.phone,
      companyEmail: currentUser.email,
      companyWebsite: company.website || '',
      companyWorkingHours: company.workingHours || '',
      companyTinNumber: company.tinNumber,
      companyBusinessLicense: company.businessLicense,
      companyVatNumber: company.vatNumber,
      companyTradeLicenseExpiry: company.tradeLicenseExpiry,
    }));
    setShowEditCompany(true);
  };

  const handleSaveCompany = (updatedCompany: Company, updatedUser: User, successMessage = 'Company profile updated successfully! ...') => {
    if (!canEditCompany(updatedCompany, currentUser)) {
      showAlert('You can only save your own supplier profile', 'danger');
      return;
    }
    const nextCompanies = companies.some(c => c.id === updatedCompany.id)
      ? companies.map(c => c.id === updatedCompany.id ? updatedCompany : c)
      : [...companies, updatedCompany];
    const nextUsers = users.some(u => u.id === updatedUser.id)
      ? users.map(u => u.id === updatedUser.id ? updatedUser : u)
      : [...users, updatedUser];
    setCompanies(nextCompanies);
    setUsers(nextUsers);
    if (currentUser && currentUser.id === updatedUser.id) {
      setCurrentUser(updatedUser);
    }
    safeLocalStorage.setItem('companies', JSON.stringify(nextCompanies));
    safeLocalStorage.setItem('users', JSON.stringify(nextUsers));
    setShowEditCompany(false);
    showAlert(successMessage, 'success');
  };

  // ---------- Admin: edit/delete any account, supplier or product ----------
  const handleAdminEditCompany = (company: Company) => {
    const owner = users.find(u => u.id === company.userId);
    if (!owner) {
      showAlert('This supplier profile has no matching account to edit.', 'danger');
      return;
    }
    setAdminCompanyTarget({ company, user: owner });
  };

  const handleAdminAddSupplier = () => {
    const userId = genId('user');
    const today = new Date().toISOString().split('T')[0];
    const draftUser: User = {
      id: userId,
      name: '',
      email: '',
      password: '',
      phone: '',
      address: '',
      city: 'Addis Ababa',
      userType: 'company',
      companyName: '',
      lat: 9.032,
      lng: 38.7469,
      registered: today,
      loginAttempts: 0,
      lockUntil: 0,
      tinNumber: '',
      businessLicense: '',
      vatRegistered: false,
      vatNumber: '',
    };
    const draftCompany: Company = {
      id: genId('comp'),
      userId,
      name: '',
      description: '',
      location: '',
      city: 'Addis Ababa',
      lat: 9.032,
      lng: 38.7469,
      rating: 0,
      totalOrders: 0,
      established: today.slice(0, 4),
      tinNumber: '',
      businessLicense: '',
      vatNumber: '',
      tradeLicenseExpiry: '',
      complianceStatus: 'pending',
    };
    setAdminCompanyTarget({ company: draftCompany, user: draftUser, isNew: true });
  };

  const handleAdminSaveCompany = (updatedCompany: Company, updatedUser: User) => {
    const isNew = !users.some(u => u.id === updatedUser.id);
    const email = normalizeEmail(updatedUser.email);
    if (!email) {
      showAlert('Enter the supplier login e-mail.', 'danger');
      return;
    }
    if (users.some(u => u.id !== updatedUser.id && normalizeEmail(u.email) === email)) {
      showAlert('An account with this e-mail already exists.', 'danger');
      return;
    }
    if (!updatedCompany.name.trim()) {
      showAlert('Enter the supplier or company name.', 'danger');
      return;
    }
    if (isNew && updatedUser.password.trim().length < 4) {
      showAlert('Set a password of at least 4 characters for the new supplier.', 'danger');
      return;
    }
    const nextUser: User = {
      ...updatedUser,
      userType: 'company',
      email,
      companyName: updatedCompany.name.trim(),
    };
    const nextCompany: Company = {
      ...updatedCompany,
      name: updatedCompany.name.trim(),
      userId: nextUser.id,
    };
    handleSaveCompany(
      nextCompany,
      nextUser,
      isNew ? 'Supplier account created successfully! ...' : 'Supplier profile updated successfully! ...'
    );
    setAdminCompanyTarget(null);
  };

  const handleAdminDeleteUser = (userId: string) => {
    const user = users.find(u => u.id === userId);
    if (!user) return;
    if (user.userType === 'admin' || user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
      showAlert('The platform administrator account cannot be deleted.', 'danger');
      return;
    }
    const ownedCompanies = companies.filter(c => c.userId === userId);
    const ownedIds = new Set(ownedCompanies.map(c => c.id));
    const productCount = materials.filter(m => ownedIds.has(m.companyId)).length;
    const label = ownedCompanies.length > 0
      ? `${user.name}, their supplier profile and ${productCount} product${productCount === 1 ? '' : 's'}`
      : user.name;
    if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return;

    setUsers(prev => prev.filter(u => u.id !== userId));
    setCompanies(prev => prev.filter(c => c.userId !== userId));
    setMaterials(prev => prev.filter(m => !ownedIds.has(m.companyId)));
    setCart(prev => prev.filter(item => !ownedIds.has(item.supplierId)));
    setNotifications(prev => prev.filter(n => n.userId !== userId));
    setTransactions(prev => prev.filter(tx => tx.userId !== userId));
    setWallets(prev => {
      const next = { ...prev };
      delete next[userId];
      return next;
    });
    if (currentUser?.id === userId) setCurrentUser(null);
    showAlert('Account deleted permanently.', 'success');
  };

  // Administrators can correct any account's saved location. The owner can do the
  // same from their own dashboard ("My Location"), so GPS distances always start
  // from the user's real position once it has been set.
  const handleAdminUpdateUser = (updatedUser: User, silent = false) => {
    setUsers(prev => prev.map(u => u.id === updatedUser.id ? updatedUser : u));
    setCompanies(prev => prev.map(c => c.userId === updatedUser.id
      ? { ...c, lat: updatedUser.lat, lng: updatedUser.lng, city: updatedUser.city, location: updatedUser.address }
      : c));
    if (currentUser?.id === updatedUser.id) setCurrentUser(updatedUser);
    if (!silent) showAlert('Account location updated ...', 'success');
  };

  const handleSaveMyLocation = (lat: number, lng: number, address: string) => {
    if (!currentUser) return;
    const matchedCity = ETHIOPIAN_CITIES.find(city =>
      address.toLowerCase().includes(city.toLowerCase())
    );
    const updated: User = {
      ...currentUser,
      lat,
      lng,
      address: address || currentUser.address,
      city: matchedCity || currentUser.city,
    };
    setCurrentUser(updated);
    handleAdminUpdateUser(updated);
    setShowMyLocationPicker(false);
  };

  const hasUserCoordinates = (user: User | null): user is User & { lat: number; lng: number } =>
    !!user && Number.isFinite(user.lat) && Number.isFinite(user.lng) && !(user.lat === 0 && user.lng === 0);

  // Delivery distances must start from where the customer is *right now*, not
  // from a pin saved days ago. This asks the device for a fresh high-accuracy
  // fix, saves it to the profile, and falls back to the saved pin only when GPS
  // is unavailable (with a clear warning, never silently).
  const refreshCurrentLocation = async (): Promise<GeoCoordinates | null> => {
    if (!currentUser) return null;
    try {
      const coords = await getCurrentCoordinates();
      const updated: User = { ...currentUser, lat: coords.lat, lng: coords.lng };
      setCurrentUser(updated);
      handleAdminUpdateUser(updated, true);
      return coords;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The current location is unavailable.';
      if (hasUserCoordinates(currentUser)) {
        showAlert(message + ' Using your saved location for this order.', 'warning');
        return { lat: currentUser.lat, lng: currentUser.lng, accuracy: Number.NaN };
      }
      showAlert(message + ' Enable GPS/location access, then press Order again.', 'danger');
      return null;
    }
  };

  // "Refresh" in the cart's Delivery Cost block: take a fresh GPS fix and
  // re-measure every line from it, then persist that exact road distance on the
  // line. This is the same value the order will reuse, so the map/route and the
  // charged delivery cannot drift apart after the buyer has moved.
  const refreshCartDelivery = async (): Promise<void> => {
    if (cart.length === 0) return;
    const coords = await refreshCurrentLocation();
    if (!coords) return;
    let changed = false;
    const updated = await Promise.all(cart.map(async item => {
      const supplier = ensureSupplierCompany(item.supplierId, item.supplierName);
      try {
        const rounded = roundKm(await calculateDistance(supplier.lat, supplier.lng, coords.lat, coords.lng));
        if (item.distanceKm === undefined || Math.abs(item.distanceKm - rounded) > 0.05) changed = true;
        return { ...item, distanceKm: rounded };
      } catch {
        return item;
      }
    }));
    if (changed) setCart(updated);
    repricedCart.current = '';
    setCartPriceRetry(n => n + 1);
  };

  // Keep the stored cart KMs in step with the buyer's current position. The map,
  // "Refresh" and a page reload can all change `currentUser.lat/lng`; without
  // this, the cart would keep charging a distance measured from the old pin
  // while the product page and map show the new one. Only the buyer's origin is
  // re-measured  the supplier pins stay fixed  and the resulting 0.1 km value
  // is exactly what the cart, proforma and order rows display.
  const cartMeasuredOrigin = useRef('');
  useEffect(() => {
    if (!hasUserCoordinates(currentUser) || cart.length === 0) return;
    const originKey = `${currentUser.id}:${currentUser.lat.toFixed(6)},${currentUser.lng.toFixed(6)}`;
    if (cartMeasuredOrigin.current === originKey) return;
    cartMeasuredOrigin.current = originKey;
    let cancelled = false;
    let finished = false;
    void (async () => {
      let changed = false;
      const updated = await Promise.all(cart.map(async item => {
        const supplier = ensureSupplierCompany(item.supplierId, item.supplierName);
        try {
          const km = roundKm(await calculateDistance(supplier.lat, supplier.lng, currentUser.lat, currentUser.lng));
          if (measuredLineDistance(item) === null || Math.abs((item.distanceKm as number) - km) > 0.05) changed = true;
          return { ...item, distanceKm: km };
        } catch {
          return item;
        }
      }));
      finished = true;
      if (cancelled || !changed) return;
      setCart(updated);
      repricedCart.current = '';
      setCartPriceRetry(n => n + 1);
    })();
    return () => {
      cancelled = true;
      // A cart change interrupted the measurement  allow the next render to
      // start it again instead of leaving the lines on the previous origin.
      if (!finished) cartMeasuredOrigin.current = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, currentUser?.lat, currentUser?.lng, cart]);

  const handleAdminDeleteCompany = (companyId: string) => {
    const company = companies.find(c => c.id === companyId);
    if (!company) return;
    const owner = users.find(u => u.id === company.userId);
    if (owner && (owner.userType === 'admin' || owner.email.toLowerCase() === ADMIN_EMAIL.toLowerCase())) {
      showAlert('The platform administrator account cannot be deleted.', 'danger');
      return;
    }
    const productCount = materials.filter(m => m.companyId === companyId).length;
    if (!window.confirm(`Delete ${company.name}, ${productCount} product${productCount === 1 ? '' : 's'} and the supplier account? This cannot be undone.`)) return;

    setCompanies(prev => prev.filter(c => c.id !== companyId));
    setMaterials(prev => prev.filter(m => m.companyId !== companyId));
    setCart(prev => prev.filter(item => item.supplierId !== companyId));
    if (owner) {
      setUsers(prev => prev.filter(u => u.id !== owner.id));
      setNotifications(prev => prev.filter(n => n.userId !== owner.id));
      setTransactions(prev => prev.filter(tx => tx.userId !== owner.id));
      setWallets(prev => {
        const next = { ...prev };
        delete next[owner.id];
        return next;
      });
    }
    showAlert('Supplier and its products deleted.', 'success');
  };

  // ---------- System settings (admin) ----------
  const handleSaveAdminSettings = (nextSettings: SystemSettings): void => {
    setSystemSettings(nextSettings);
    saveSettings(nextSettings);
    showAlert('Platform settings saved and applied ...', 'success');
  };

  // Money carried by a line when the buyer leaves the "with delivery" tick on but
  // the supplier publishes no rate: the platform's own delivery rules apply, and
  // the buyer is told so rather than seeing a fee with no explanation.
  const platformDeliveryHint = (supplierGroups: CartSupplier[]): string | null => {
    const platformGroups = supplierGroups.filter(s => s.deliveryMode === 'platform');
    if (platformGroups.length === 0) return null;
    return platformGroups.length === 1
      ? '  ' + platformGroups[0].supplierName + ' does not publish a delivery rate for this item, so the platform delivery fee applies.'
      : '  ' + platformGroups.length + ' suppliers do not publish a delivery rate for these items, so the platform delivery fee applies to them.';
  };

  // ---------- Material CRUD ----------
  const handleAddMaterial = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!currentUser || currentUser.userType !== 'company') { showAlert('Only company users can add materials', 'danger'); return; }
    const existingCompany = getCompanyByUserId(currentUser.id);
    const company = existingCompany || companyFromUser(currentUser);
    if (!existingCompany) setCompanies(prev => [...prev, company]);
    // Delivery terms are read straight off formData by buildMaterialDelivery().
    const { materialName, materialCategory, materialPrice, materialQuantity, materialUnit, materialMinOrder, materialDescription, materialBrand, materialModel, materialWeight, materialDimensions, materialGrade, materialOrigin, materialCertifications, materialImages } = formData;
    const basePrice = Math.max(0, parseFloat(materialPrice) || 0);
    const profitMargin = Math.max(0, parseFloat(formData.materialProfitMargin) || 0) / 100;
    const transportCost = Math.max(0, parseFloat(formData.materialTransportCost) || 0);
    const weightPerUnit = Math.max(0.001, parseFloat(formData.materialWeightPerUnit) || 0.001);
    const sellingPrice = basePrice * (1 + profitMargin);
    const specs = {
      weight: materialWeight || undefined, dimensions: materialDimensions || undefined, grade: materialGrade || undefined,
      origin: materialOrigin || undefined, certification: materialCertifications.split(',').map(c => c.trim()).filter(c => c),
      weightPerUnit
    };
    const newMaterial: Material = {
      id: genId('mat'), companyId: company.id, name: materialName, category: materialCategory,
      basePrice, profitMargin, price: sellingPrice, quantity: parseInt(materialQuantity), unit: materialUnit,      minOrder: parseInt(materialMinOrder) || 1, description: materialDescription, transportCost, rating: 0,
      brand: materialBrand || undefined, model: materialModel || undefined, specifications: specs, images: materialImages,
      delivery: buildMaterialDelivery(formData),
      taxIncluded: false, vatPercentage: systemSettings.vat.rate, lastUpdated: new Date().toISOString().split('T')[0],
      priceHistory: [{ date: Date.now(), price: sellingPrice }]
    };
    setMaterials(prev => [...prev, newMaterial]);
    if (parseInt(materialQuantity) <= LOW_STOCK_THRESHOLD) {
      pushNotification(currentUser.id, 'stock', 'Low-stock alert',
        `${materialName} has only ${materialQuantity} ${materialUnit || 'units'} left  restock soon.`);
    }
    showAlert('Product added successfully! ', 'success');
    setCurrentPage('company-dashboard');
    setFormData(prev => ({ ...prev, materialName: '', materialCategory: '', materialPrice: '', materialQuantity: '', materialUnit: '', materialMinOrder: '', materialDescription: '', materialBrand: '',       materialModel: '', materialWeight: '', materialDimensions: '', materialGrade: '', materialOrigin: 'Ethiopia', materialCertifications: '', materialImages: [], materialProfitMargin: '15', materialTransportCost: '15', materialVatPercentage: '15', materialTaxIncluded: false, materialWeightPerUnit: '0.001', materialDeliveryOffered: false, materialDeliveryPerKm: '', materialDeliveryStartFee: '' }));
  };

  const handleEditMaterial = (material: Material) => {
    if (!canEditMaterial(material, currentUser, companies)) {
      showAlert('You can only edit products belonging to your own supplier account.', 'danger');
      return;
    }
    setEditingMaterial(material);
    setFormData(prev => ({
      ...prev,
      materialName: material.name,
      materialCategory: material.category,
      materialPrice: material.basePrice.toString(),
      materialQuantity: material.quantity.toString(),
      materialUnit: material.unit,
      materialMinOrder: material.minOrder.toString(),
      materialDescription: material.description,
      materialBrand: material.brand || '',
      materialModel: material.model || '',
      materialWeight: material.specifications?.weight || '',
      materialDimensions: material.specifications?.dimensions || '',
      materialGrade: material.specifications?.grade || '',
      materialOrigin: material.specifications?.origin || 'Ethiopia',
      materialCertifications: material.specifications?.certification?.join(', ') || '',
      materialImages: material.images || [],
      materialProfitMargin: (material.profitMargin * 100).toString(),
      materialTransportCost: String(material.transportCost),
      materialVatPercentage: String(material.vatPercentage),
      materialTaxIncluded: false,
      materialWeightPerUnit: String(material.specifications?.weightPerUnit || 0.001),
      materialDeliveryOffered: Boolean(material.delivery?.offered),
      materialDeliveryPerKm: material.delivery?.perKm ? String(material.delivery.perKm) : '',
      materialDeliveryStartFee: material.delivery?.startFee ? String(material.delivery.startFee) : '',
    }));
    setCurrentPage('edit-material');
  };

  const handleAdminEditMaterial = (material: Material) => {
    setAdminEditingMaterial(true);
    handleEditMaterial(material);
  };

  const handleCancelMaterialEdit = () => {
    setAdminEditingMaterial(false);
    navigateTo(currentUser?.userType === 'admin' ? 'admin-settings' : 'company-dashboard');
  };

  const handleUpdateMaterial = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!editingMaterial) return;
    if (!canEditMaterial(editingMaterial, currentUser, companies)) {
      showAlert('You can only update products belonging to your own supplier account.', 'danger');
      return;
    }
    const basePrice = Math.max(0, parseFloat(formData.materialPrice) || 0);
    const profitMargin = Math.max(0, parseFloat(formData.materialProfitMargin) || 0) / 100;
    const transportCost = Math.max(0, parseFloat(formData.materialTransportCost) || 0);
    const weightPerUnit = Math.max(0.001, parseFloat(formData.materialWeightPerUnit) || 0.001);
    const newPrice = basePrice * (1 + profitMargin);
    const updatedMaterial: Material = {
      ...editingMaterial,
      priceHistory: newPrice !== editingMaterial.price
        ? [...(editingMaterial.priceHistory || []), { date: Date.now(), price: newPrice }].slice(-24)
        : editingMaterial.priceHistory,
      name: formData.materialName,
      category: formData.materialCategory,
      basePrice,
      profitMargin,
      price: newPrice,
      quantity: parseInt(formData.materialQuantity),
      unit: formData.materialUnit,      minOrder: parseInt(formData.materialMinOrder) || 1,
      description: formData.materialDescription,
      transportCost,
      brand: formData.materialBrand || undefined,
      model: formData.materialModel || undefined,
      specifications: {
        ...editingMaterial.specifications,
        weight: formData.materialWeight || undefined,
        dimensions: formData.materialDimensions || undefined,
        grade: formData.materialGrade || undefined,
        origin: formData.materialOrigin || undefined,
        certification: formData.materialCertifications.split(',').map(c => c.trim()).filter(c => c),
        weightPerUnit
      },
      images: formData.materialImages,
      delivery: buildMaterialDelivery(formData),
      taxIncluded: false,
      vatPercentage: systemSettings.vat.rate,
      lastUpdated: new Date().toISOString().split('T')[0]
    };
    setMaterials(prev => prev.map(m => m.id === editingMaterial.id ? updatedMaterial : m));
    // Cart lines snapshot the supplier's rate, so a changed rate must reach the
    // carts that still hold this product or they would be billed on stale terms.
    const rate = updatedMaterial.delivery;
    setCart(prev => prev.map(item => item.materialId === updatedMaterial.id
      ? { ...item, deliveryRate: rate && rate.offered ? rate : undefined }
      : item));
    if (updatedMaterial.quantity <= LOW_STOCK_THRESHOLD) {
      pushNotification(currentUser?.id || '', 'stock', 'Low-stock alert',
        `${updatedMaterial.name} has only ${updatedMaterial.quantity} ${updatedMaterial.unit || 'units'} left  restock soon.`);
    }
    showAlert('Product updated successfully! ', 'success');
    setEditingMaterial(null);
    setCurrentPage(adminEditingMaterial ? 'admin-settings' : currentUser?.userType === 'company' ? 'company-dashboard' : 'search-materials');
    setAdminEditingMaterial(false);
    setFormData(prev => ({ ...prev, materialName: '', materialCategory: '', materialPrice: '', materialQuantity: '', materialUnit: '', materialMinOrder: '', materialDescription: '', materialBrand: '',       materialModel: '', materialWeight: '', materialDimensions: '', materialGrade: '', materialOrigin: 'Ethiopia', materialCertifications: '', materialImages: [], materialProfitMargin: '15', materialTransportCost: '15', materialVatPercentage: '15', materialTaxIncluded: false, materialWeightPerUnit: '0.001', materialDeliveryOffered: false, materialDeliveryPerKm: '', materialDeliveryStartFee: '' }));
  };

  const handleDeleteMaterial = (id: string): void => {
    const material = materials.find(m => m.id === id);
    if (!material || !canEditMaterial(material, currentUser, companies)) {
      showAlert('You can only delete products belonging to your own supplier account.', 'danger');
      return;
    }
    if (window.confirm('Are you sure you want to delete this product?')) {
      setMaterials(prev => prev.filter(m => m.id !== id));
      showAlert('Product deleted successfully -', 'success');
    }
  };

  // ---------- Live Search ----------
  const performSearch = useCallback(async () => {
    const { searchQuery, searchCategory, searchMaxPrice, searchSupplier, searchCity, searchSortBy } = formData;
    let filtered = materials.filter(material => {
      if (material.hidden || material.displayable === false || material.searchable === false) return false;
      const supplierCompany = getCompanyById(material.companyId);
      if (supplierCompany && (supplierCompany.hidden || supplierCompany.displayable === false || supplierCompany.searchable === false)) return false;
      let matches = true;
      if (searchQuery) {
        const lower = searchQuery.toLowerCase();
        matches = matches && (material.name.toLowerCase().includes(lower) ||
          material.description.toLowerCase().includes(lower) ||
          material.brand?.toLowerCase().includes(lower) ||
          material.category.toLowerCase().includes(lower));
      }
      if (searchCategory && searchCategory !== 'all') {
        matches = matches && material.category === searchCategory;
      }
      if (searchMaxPrice) {
        matches = matches && material.price <= parseFloat(searchMaxPrice);
      }
      if (searchSupplier && searchSupplier !== 'all') {
        matches = matches && material.companyId === searchSupplier;
      }
      if (searchCity && searchCity !== 'all') {
        const company = getCompanyById(material.companyId);
        matches = matches && company?.city === searchCity;
      }
      return matches;
    });
    const resultsWithCost = await Promise.all(filtered.map(async material => {
      const company = getCompanyById(material.companyId);
      let estimatedTransport: number | undefined;
      let distance: number | undefined;
      if (company) {
        const weight = (material.specifications?.weightPerUnit || 0.001) * material.minOrder;
        // Measure from the buyer's real pin only. The old hard-coded Addis
        // fallback produced a distance the product page (which refuses to invent
        // a position) could never match; showing no estimate is better than
        // showing a different KM before and after opening the product.
        if (hasUserCoordinates(currentUser)) {
          distance = roundKm(await calculateDistance(
            company.lat, company.lng, currentUser.lat, currentUser.lng
          ));
          // Delivery estimate is driven by SystemSettings (fixed/distance/zones).
          estimatedTransport = await computeDeliveryFee({
            supplierLat: company.lat, supplierLng: company.lng,
            customerLat: currentUser.lat, customerLng: currentUser.lng,
            customerCity: currentUser.city || null,
            weightTons: weight,
            orderSubtotal: material.price * material.minOrder,
            settings: systemSettings,
          });
        }
      }
      const totalCost = material.price + ((estimatedTransport || 0) / material.minOrder);
      return { ...material, company, totalCost, estimatedTransport, distance };
    }));
    resultsWithCost.sort((a, b) => {
      switch (searchSortBy) {
        case 'price_asc': return a.price - b.price;
        case 'price_desc': return b.price - a.price;
        case 'rating_desc': return (b.rating || 0) - (a.rating || 0);
        case 'newest': return new Date(b.lastUpdated).getTime() - new Date(a.lastUpdated).getTime();
        case 'nearest': {
          const da = a.distance ?? 1e9; const db = b.distance ?? 1e9; return da - db;
        }
        default: return (a.totalCost || 0) - (b.totalCost || 0);
      }
    });
    setSearchResults(resultsWithCost);
    setIsSearchPerformed(true);
  }, [formData, materials, currentUser, getCompanyById, systemSettings]);

  useEffect(() => {
    if (currentPage !== 'search-materials') return;
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(() => { performSearch(); }, 300);
    return () => { if (searchTimeout.current) clearTimeout(searchTimeout.current); };
  }, [formData.searchQuery, formData.searchCategory, formData.searchMaxPrice, formData.searchSupplier, formData.searchCity, formData.searchSortBy, performSearch, currentPage]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    performSearch();
  };

  // Reset search state when clearing filters
  const clearFilters = () => {
    setSearchResults([]);
    setIsSearchPerformed(false);
    setFormData(prev => ({ ...prev, searchQuery: '', searchMaxPrice: '', searchCategory: 'all', searchSupplier: 'all', searchCity: 'all' }));
  };

  // Favorites
  const toggleFavorite = (materialId: string) => {
    if (!currentUser) { showAlert('Please login to save favorites', 'info'); return; }
    setFavorites(prev => prev.includes(materialId) ? prev.filter(id => id !== materialId) : [...prev, materialId]);
  };

  // Compare
  const toggleCompare = (materialId: string) => {
    setCompareItems(prev => {
      if (prev.includes(materialId)) return prev.filter(id => id !== materialId);
      if (prev.length >= 4) { showAlert('Maximum 4 items to compare', 'warning'); return prev; }
      return [...prev, materialId];
    });
  };

  const clearCompare = () => {
    setCompareItems([]);
    setShowCompare(false);
  };

  // Quick Reorder from past orders
  const handleQuickReorder = (materialId: string) => {
    const material = getMaterialById(materialId);
    if (!material) return;
    if (!currentUser) { showAlert('Please login', 'danger'); setCurrentPage('login'); return; }
    navigateTo('search-materials');
    setFormData(prev => ({ ...prev, searchQuery: material.name }));
    showAlert('Showing ' + material.name + '  add to cart to reorder', 'info');
  };

  // ---------- Cart ----------
  // One cart belongs to exactly one supplier. A proforma is a legal document
  // issued by a single seller, and every fee, distance, delivery rate and
  // signature on it assumes that - so a buyer cannot mix sellers in one cart.
  // The check lives here (and again inside `addToCartLogic`, against the
  // functional `prev` state) so no other add path can slip past it. The rule
  // itself is the pure, unit-tested `findOtherCartSupplier` in utils.ts.
  const otherSupplierInCart = (supplierId: string, materialId?: string) =>
    findOtherCartSupplier(cart, supplierId, materialId);

  const addToCart = (material: Material, quantity: number, includeDelivery: boolean, distanceKm?: number): boolean => {
    if (!currentUser) { showAlert('Please login to add items to cart', 'danger'); setCurrentPage('login'); return false; }
    if (currentUser.userType !== 'customer') { showAlert('Only customers can add items to cart', 'danger'); return false; }
    // Customers may order any amount: a per-product `minOrder` is supplier
    // reference data only and is never enforced here.
    if (!Number.isFinite(quantity) || quantity < 1) { showAlert('Please enter a quantity of at least 1', 'danger'); return false; }
    const materialCompany = getCompanyById(material.companyId);
    if (!materialCompany) return false;
    return addToCartLogic(material, quantity, materialCompany, includeDelivery, distanceKm);
  };

  const addToCartLogic = (material: Material, quantity: number, company: Company, includeDelivery: boolean, distanceKm?: number): boolean => {
    // Re-adding the same product is always fine, whatever else is in the cart,
    // so `materialId` is passed and findOtherCartSupplier lets that case through.
    const foreign = otherSupplierInCart(material.companyId, material.id);
    if (foreign) {
      showAlert(
        'Your cart can only contain items from one supplier. It currently holds ' +
        foreign.supplierName + '  remove those items or clear the cart before adding ' +
        material.name + ' from ' + company.name + '.',
        'warning'
      );
      return false;
    }
    // Snapshot the supplier's published rate onto the line: the fee is worked out
    // from the distance later, so the cart has to remember which rate applies.
    const alreadyInCart = cart.some(i => i.materialId === material.id);
    setCart(prev => stageCartLine(prev, material, quantity, includeDelivery, company.name, 'increment', distanceKm) || prev);
    showAlert(alreadyInCart ? 'Updated ' + material.name + ' quantity in cart' : 'Added ' + material.name + ' to cart', 'success');
    return true;
  };

  // One action for a whole supplier basket, used by the storefront's multi-item
  // selector. `stageCartSelections` applies every line or none, so a rejected
  // supplier change can never leave a half-filled cart behind.
  const addItemsToCart = (selections: CartSelectionLine[]): boolean => {
    if (!currentUser) { showAlert('Please login to add items to cart', 'danger'); setCurrentPage('login'); return false; }
    if (currentUser.userType !== 'customer') { showAlert('Only customers can add items to cart', 'danger'); return false; }
    if (selections.length === 0) { showAlert('Select at least one item first.', 'warning'); return false; }
    const supplier = getCompanyById(selections[0].material.companyId);
    const foreign = otherSupplierInCart(selections[0].material.companyId);
    if (foreign) {
      showAlert(
        'Your cart can only contain items from one supplier. It currently holds ' +
        foreign.supplierName + '. Remove those items or clear the cart before ordering from ' +
        (supplier?.name || 'this supplier') + '.',
        'warning'
      );
      return false;
    }
    const next = stageCartSelections(cart, selections, 'set');
    if (!next) {
      showAlert('All items in one cart must come from the same supplier.', 'warning');
      return false;
    }
    setCart(next);
    repricedCart.current = '';
    setCartPriceFailed(false);
    setShowCartSummary(true);
    showAlert(`Added ${selections.length} item${selections.length === 1 ? '' : 's'} from ${supplier?.name || 'the supplier'} to cart`, 'success');
    return true;
  };

  const removeFromCart = (itemId: string) => {
    setCart(prev => prev.filter(item => item.id !== itemId));
    showAlert('Item removed from cart', 'info');
  };

  const updateCartQuantity = (itemId: string, newQuantity: number) => {
    const item = cart.find(i => i.id === itemId);
    if (!item) return;
    if (!Number.isFinite(newQuantity) || newQuantity < 1) {
      showAlert('Quantity must be at least 1 ' + (item.unit || 'unit'), 'warning');
      return;
    }
    if (item.quantity === Math.round(newQuantity)) return;
    setCart(prev => prev.map(i => i.id === itemId ? { ...i, quantity: Math.round(newQuantity) } : i));
  };


  const clearCart = (silent = false) => {
    setCart([]);
    setShowCartSummary(false);
    setCartDetails(null);
    setDeliveryFeeOverride(null);
    // Drop the priced signature with the totals. `cartDetails` is now null, so
    // any later cart must be priced again even if it hashes to the same value.
    repricedCart.current = '';
    setCartPriceFailed(false);
    if (!silent) showAlert('Cart cleared', 'info');
  };

  // Price a set of cart lines. Delivery is resolved per line: the buyer's checkbox
  // decides whether anything is charged, the supplier's published per-km rate is
  // applied to the real supplierbuyer distance, and the platform settings are
  // only used for lines whose supplier has no rate of their own.
  const priceCartItems = async (
    items: CartItem[],
    applyVat = false,
    origin?: { lat: number; lng: number }
  ): Promise<CartReport | null> => {
    if (items.length === 0) return null;
    if (!currentUser) return null;
    const buyer: User = origin ? { ...currentUser, lat: origin.lat, lng: origin.lng } : currentUser;
    // A line that kept its exact product-page KM can be priced without a new
    // position. Only ask for coordinates when at least one line has no measured
    // distance to reuse.
    const needsCoordinates = items.some(item => measuredLineDistance(item) === null);
    if (needsCoordinates && !hasUserCoordinates(buyer)) {
      showAlert('Your location is needed to calculate delivery. Enable GPS/location access, then press Retry.', 'warning');
      return null;
    }
    setIsCalculating(true);
    let subtotal = 0, transportCost = 0;
    const supplierMap = new Map<string, CartSupplier>();
    const settings = systemSettings;
    // First pass: value the whole cart. VAT is deliberately not calculated per
    // line; it is applied once below to this aggregate net subtotal  and only
    // when the cart is turned into a proforma / placed order (`applyVat`).
    for (const item of items) {
      subtotal += item.basePrice * (1 + item.profitMargin) * item.quantity;
    }
    subtotal = Math.round(subtotal * 100) / 100;
    const vat = vatOnSubtotal(subtotal, settings.vat.rate, settings.vat.enabled);
    const vatAmount = applyVat ? vat.vatAmount : 0;
    try {
      for (const item of items) {
        // Never skip a line: a missing profile is rebuilt on the spot so the
        // goods value, its VAT and its delivery are always counted.
        const supplierCompany = ensureSupplierCompany(item.supplierId, item.supplierName);
        // Reuse the exact distance captured on the product page. Only fall back
        // to routing for legacy cart lines that have no measurement.
        const captured = measuredLineDistance(item);
        const dist = roundKm(captured !== null
          ? captured
          : await calculateDistance(supplierCompany.lat, supplierCompany.lng, buyer.lat, buyer.lng));
        const { fee, mode } = await resolveLineDelivery(
          item, supplierCompany, dist, subtotal, buyer, settings
        );
        transportCost += fee;
        const existing = supplierMap.get(item.supplierId);
        if (existing) {
          existing.items.push(item);
          existing.transportCost = Math.round((existing.transportCost + fee) * 100) / 100;
          existing.deliveryMode = combineDeliveryModes(existing.deliveryMode, mode);
          if (mode === 'supplier' && !existing.deliveryBasis) {
            existing.deliveryBasis = deliveryBasisLabel(item.deliveryRate, true);
          }
        } else {
          supplierMap.set(item.supplierId, {
            supplierId: supplierCompany.id,
            supplierName: supplierCompany.name,
            supplierCity: supplierCompany.city,
            distanceKm: dist,
            transportCost: fee,
            deliveryMode: mode,
            deliveryBasis: mode === 'supplier' ? deliveryBasisLabel(item.deliveryRate, true) : undefined,
            items: [item]
          });
        }
      }
    } catch (error) {
      console.warn('Cart pricing failed', error);
      showAlert(
        error instanceof Error ? error.message : 'Could not calculate the delivery distance.',
        'danger'
      );
      return null;
    } finally {
      setIsCalculating(false);
    }
    const suppliers = Array.from(supplierMap.values());
    // Honour an optional manually-edited delivery fee. When set, the automatic
    // transport sum is replaced and the per-supplier breakdown is re-scaled so
    // the proforma sub-lines still add up to the grand total.
    if (deliveryFeeOverride !== null && deliveryFeeOverride >= 0) {
      const computed = suppliers.reduce((sum, sup) => sum + sup.transportCost, 0);
      const scale = computed > 0 ? deliveryFeeOverride / computed : 1;
      suppliers.forEach(sup => {
        sup.transportCost = Math.round(sup.transportCost * scale * 100) / 100;
      });
      transportCost = deliveryFeeOverride;
    }
    // `subtotal` is the net goods value; VAT is added once on top, then delivery.
    const total = cartGrandTotal(subtotal, vatAmount, transportCost);
    const multiple = suppliers.length > 1;
    const totalDistance = roundKm(suppliers.reduce((sum, sup) => sum + sup.distanceKm, 0));
    const minOrderCheck = checkMinOrder(settings, subtotal);
    const threshold = settings.delivery.freeDeliveryThreshold;
    return {
      items,
      subtotal,
      vatAmount,
      vatRate: vat.rate,
      transportCost,
      total,
      distanceKm: totalDistance,
      suppliers,
      supplierName: multiple ? 'Multiple Suppliers (' + suppliers.length + ')' : (suppliers[0]?.supplierName || ''),
      supplierCity: multiple ? '' : (suppliers[0]?.supplierCity || ''),
      itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
      uniqueItems: items.length,
      currency: 'ETB',
      reportDate: new Date().toLocaleString(),
      freeDeliveryApplied: transportCost === 0 && threshold > 0 && subtotal >= threshold,
      minOrderEnabled: minOrderCheck.enabled,
      minOrderAmount: minOrderCheck.amount,
      belowMinOrder: minOrderCheck.below,
    };
  };

  const calculateCartTotals = (
    applyVat = false,
    origin?: { lat: number; lng: number }
  ): Promise<CartReport | null> => priceCartItems(cart, applyVat, origin);

  // Capture the exact distance the product page is displaying so the same KM
  // travels with the cart line. If the preview is still loading (or has no
  // position), measure once with the saved pin; only when that is impossible do
  // we leave the line unmeasured for the cart to price later.
  const measureDistanceForMaterial = async (material: Material): Promise<number | undefined> => {
    const company = getCompanyById(material.companyId);
    if (!company) return undefined;
    if (distanceToSelected !== null && Number.isFinite(distanceToSelected) && distanceToSelected > 0) {
      return distanceToSelected;
    }
    if (!hasUserCoordinates(currentUser)) return undefined;
    try {
      const measured = roundKm(await calculateDistance(company.lat, company.lng, currentUser.lat, currentUser.lng));
      setDistanceToSelected(measured);
      return measured;
    } catch {
      return undefined;
    }
  };

  // "Add to cart & review" is a collection action, not a checkout action: the
  // line is stored first, whatever the GPS state, and the cart takes the fresh
  // fix when it prices delivery. The saved profile pin is only used to show the
  // route preview when one already exists.
  const handleDetailsOrder = async (
    material: Material,
    quantity: number,
    includeDelivery: boolean
  ): Promise<boolean> => {
    if (!currentUser) {
      showAlert('Please login to place an order', 'danger');
      return false;
    }
    if (currentUser.userType !== 'customer') {
      showAlert('Only customers can place orders', 'danger');
      return false;
    }
    const company = getCompanyById(material.companyId);
    if (!company) {
      showAlert('The supplier for this product is unavailable.', 'danger');
      return false;
    }
    try {
      // Adding to the cart must never depend on GPS. The buyer can collect a
      // basket first and only capture a fresh fix when the cart needs delivery
      // priced; otherwise a denied/absent location blocks the cart entirely.
      // Capture the exact KM shown on the product page and carry it to the cart
      // so the delivery cost uses that result verbatim.
      const measuredKm = await measureDistanceForMaterial(material);
      // `stageCartLine` also refreshes the quantity when this product is already
      // in the cart, so the page quantity is what gets collected.
      if (!addToCart(material, quantity, includeDelivery, measuredKm)) return false;
      if (measuredKm !== undefined && Number.isFinite(measuredKm)) {
        setDistanceToSelected(measuredKm);
      }
      // Open the cart immediately; the modal shows the collected lines while the
      // road distance is priced, and asks for a location if one is still needed.
      setSelectedMaterial(null);
      setShowCartSummary(true);
      return true;
    } catch (error) {
      showAlert(
        error instanceof Error ? error.message : 'Could not add this item to the cart.',
        'danger'
      );
      return false;
    }
  };

  // The Sample Layout puts the Order Summary and its **Place Order** button on
  // the product page itself, so the order commits from here instead of routing
  // the buyer through the cart modal. It stages exactly the line the summary
  // priced, then hands the whole set to `confirmOrder`  one code path for VAT,
  // delivery, wallet and cloud sync, so the product page and the cart can never
  // disagree about what was charged.
  const handlePlaceOrderFromDetails = async (
    material: Material,
    quantity: number,
    includeDelivery: boolean
  ): Promise<boolean> => {
    if (!currentUser) {
      showAlert('Please login to place an order', 'danger');
      return false;
    }
    if (currentUser.userType !== 'customer') {
      showAlert('Only customers can place orders', 'danger');
      return false;
    }
    if (isPlacingOrder) return false;
    const company = getCompanyById(material.companyId);
    if (!company) {
      showAlert('The supplier for this product is unavailable.', 'danger');
      return false;
    }
    if (material.quantity <= 0) {
      showAlert('This product is currently unavailable.', 'danger');
      return false;
    }
    try {
      // The Order Summary already measured the road distance. Carry that exact
      // KM onto the cart line so checkout charges the same delivery result.
      const measuredKm = await measureDistanceForMaterial(material);
      // Stage the line into the cart *first*, whatever the GPS state. A
      // same-supplier product joins the lines already there, so pressing Place
      // Order always lands the goods in the cart  a denied or slow location
      // can never leave the buyer with nothing on screen. `'set'`  the quantity
      // typed on the page is the quantity ordered.
      const lines = stageCartLine(cart, material, quantity, includeDelivery, company.name, 'set', measuredKm);
      if (!lines) {
        const foreign = otherSupplierInCart(material.companyId, material.id);
        showAlert(
          'Your cart can only contain items from one supplier. It currently holds ' +
          (foreign ? foreign.supplierName : 'another supplier') +
          '  clear the cart before ordering ' + material.name + '.',
          'warning'
        );
        return false;
      }
      // Keep the cart in step with what is about to be bought, so a failure
      // halfway leaves the buyer on a cart they can retry rather than nothing.
      setCart(lines);
      setSelectedMaterial(null);
      // Every line already carries the exact product-page distance, so no new
      // GPS fix is taken here. Only a legacy/unmeasured line still needs a
      // position before it can be priced.
      let coords: GeoCoordinates | undefined;
      if (lines.some(item => measuredLineDistance(item) === null)) {
        coords = (await refreshCurrentLocation()) ?? undefined;
        if (!coords && !hasUserCoordinates(currentUser)) {
          // No usable position, so the order cannot be priced yet  but the
          // goods are safely in the cart. Send the buyer to the cart, which
          // shows the saved lines and offers "Use my current location", instead
          // of leaving the product page with nothing to show for the tap.
          cartLocationTried.current = true;
          setShowCartSummary(true);
          return false;
        }
      }
      const placed = await confirmOrder(lines, true, coords);
      if (placed) setShowCartSummary(false);
      return Boolean(placed);
    } catch (error) {
      showAlert(
        error instanceof Error ? error.message : 'The order could not be placed. Please try again.',
        'danger'
      );
      return false;
    }
  };

  // Reset the quantity and delivery choice whenever a different product is
  // opened, so the summary never quotes the previous product's figures.
  const selectedMaterialId = selectedMaterial ? selectedMaterial.id : '';
  useEffect(() => {
    setDetailsQty(1);
    setDetailsDelivery(true);
    setDetailsQuote(null);
    setDetailsImageIndex(0);
    setShowAllReviews(false);
    detailsLocationTried.current = '';
    // Drop the previous product's measurement so a cart line staged before the
    // new route arrives can never carry the old product's KM. The distance
    // effect above (declared earlier, so it runs first) is already measuring
    // this product's route; until it lands the summary prices from the saved
    // pin  the same endpoints the pill will display.
    setDistanceToSelected(null);
  }, [selectedMaterialId]);

  // Two repricings of the cart are only worth doing when the lines themselves
  // differ, so the effect below keys off a signature of quantity + delivery flag.
  const cartSignature = useCallback((items: CartItem[]) =>
    JSON.stringify(items.map(i => [i.id, i.quantity, i.includeDelivery !== false])), []);

  // A new GPS fix can change every delivery fee even when the cart lines are
  // unchanged, so the buyer's coordinates belong in the re-pricing signature.
  const userLocationSignature = Number.isFinite(currentUser?.lat) && Number.isFinite(currentUser?.lng)
    ? `${currentUser!.lat},${currentUser!.lng}`
    : 'no-location';
  const cartPriceSignature = useCallback((items: CartItem[]) =>
    cartSignature(items) + '|' + deliveryFeeOverride + '|' + userLocationSignature,
    [cartSignature, deliveryFeeOverride, userLocationSignature]);

  // Price what the Order Summary will show. It stages the very lines
  // `handlePlaceOrderFromDetails` will commit and prices them with
  // `priceCartItems(..., true)`  the same call `confirmOrder` makes  so
  // "Total Payable" is the amount that actually leaves the buyer's account.
  const detailsQuoteSignature = [
    selectedMaterialId,
    detailsQty,
    detailsDelivery,
    cartSignature(cart),
    userLocationSignature,
    distanceToSelected,
    deliveryFeeOverride,
    systemSettings.vat.rate,
    systemSettings.vat.enabled,
  ].join('|');

  useEffect(() => {
    if (!selectedMaterial || !currentUser) {
      setDetailsQuote(null);
      setDetailsQuoteBlock(null);
      return;
    }
    // Any reason from the previous product is stale now; the timer below either
    // prices the lines or replaces it with the reason this one cannot be.
    setDetailsQuoteBlock(null);
    const company = getCompanyById(selectedMaterial.companyId);
    if (!company) {
      setDetailsQuote(null);
      setDetailsQuoteBlock({ kind: 'error', message: 'This suppliers profile could not be loaded. Please try again.' });
      return;
    }
    let cancelled = false;
    const priceSummary = async () => {
      // A buyer without a pin cannot be priced from a made-up city centre, and a
      // Retry that only re-runs the same failing maths would leave the Order
      // Summary permanently unpriceable. Ask the device for a fix once per
      // product and price from those exact coordinates. Only when that fails do
      // we show a message with an explicit "Use my current location" action.
      let origin: { lat: number; lng: number } | undefined;
      if (!hasUserCoordinates(currentUser)) {
        if (detailsLocationTried.current === selectedMaterial.id) {
          if (!cancelled) {
            setDetailsQuote(null);
            setDetailsQuoteBlock({
              kind: 'location',
              message: 'Your current location is needed to price delivery for this product. Allow location access, then press Use my current location.',
            });
          }
          return;
        }
        detailsLocationTried.current = selectedMaterial.id;
        origin = (await refreshCurrentLocation()) ?? undefined;
        if (cancelled) return;
        if (!origin) {
          setDetailsQuote(null);
          setDetailsQuoteBlock({
            kind: 'location',
            message: 'Your current location is needed to price delivery for this product. Allow location access, then press Use my current location.',
          });
          return;
        }
      }
      const lines = stageCartLine(
        cart,
        selectedMaterial,
        detailsQty,
        detailsDelivery,
        company.name,
        'set',
        distanceToSelected !== null && Number.isFinite(distanceToSelected) ? distanceToSelected : undefined
      );
      if (!lines) {
        // The cart holds another supplier's goods: a proforma is issued by one
        // seller, so this product cannot be staged on top of them. Name the
        // supplier that is blocking it  an unexplained blank summary looks
        // exactly like an order that refuses to go through.
        const foreign = findOtherCartSupplier(cart, selectedMaterial.companyId, selectedMaterial.id);
        if (!cancelled) {
          setDetailsQuote(null);
          setDetailsQuoteBlock({
            kind: 'conflict',
            message: 'Your cart holds items from ' + (foreign ? foreign.supplierName : 'another supplier') +
              '. One proforma is issued by a single seller, so clear the cart to order ' + selectedMaterial.name + '.',
          });
        }
        return;
      }
      priceCartItems(lines, true, origin)
        .then(report => {
          if (cancelled) return;
          if (report) {
            setDetailsQuote(report);
            setDetailsQuoteBlock(null);
            return;
          }
          // Pricing gave up (no usable location, unreachable routing server,
          // unreadable line). It already raised a specific alert; keep the reason
          // on screen as well and offer a Retry, rather than leaving the buyer on
          // a button that can never be pressed.
          setDetailsQuote(null);
          setDetailsQuoteBlock({
            kind: 'error',
            message: 'We could not calculate this total. Check that location access is enabled, then try again.',
          });
        })
        .catch(error => {
          console.warn('Product summary could not be priced', error);
          if (cancelled) return;
          setDetailsQuote(null);
          setDetailsQuoteBlock({
            kind: 'error',
            message: error instanceof Error ? error.message : 'We could not calculate this total. Please try again.',
          });
        });
    };
    const timer = setTimeout(() => { void priceSummary(); }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailsQuoteSignature, detailsQuoteRetry]);

  const priceCartItemsRef = useRef(priceCartItems);
  priceCartItemsRef.current = priceCartItems;

  // Opening the cart is the moment delivery becomes real, so ask for the buyer's
  // position once here if the profile has none. The cart lines are already stored
  // (adding never waits for GPS); this only unlocks delivery pricing, proforma
  // and print. A denied prompt leaves the cart visible with an explicit action.
  useEffect(() => {
    if (!showCartSummary || cart.length === 0) {
      if (cart.length === 0) cartLocationTried.current = false;
      return;
    }
    // Every line already carries the exact product-page KM, so the cart can be
    // priced from the buyer's saved pin (or even offline) without taking a new
    // fix that would move the distance to a different result.
    if (cart.every(item => measuredLineDistance(item) !== null)) return;
    if (hasUserCoordinates(currentUser) || cartLocationTried.current) return;
    cartLocationTried.current = true;
    void refreshCurrentLocation().then(coords => {
      if (!coords) setCartPriceFailed(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showCartSummary, cart.length, currentUser?.lat, currentUser?.lng]);

  // Re-price the open cart whenever a quantity, a "with delivery" checkbox or the
  // manual delivery override changes, so the totals on screen always match the
  // cart. The pricing helper lives in a ref because it is rebuilt on every render
  // and must not itself be an effect dependency.
  useEffect(() => {
    if (!showCartSummary || cart.length === 0) return;
    const signature = cartPriceSignature(cart);
    if (signature === repricedCart.current) return;
    let cancelled = false;
    setCartPriceFailed(false);
    const timer = setTimeout(() => {
      if (cancelled) return;
      repricedCart.current = signature;
      priceCartItemsRef.current(cart, false).then(totals => {
        if (cancelled) {
          if (repricedCart.current === signature) repricedCart.current = '';
          return;
        }
        if (totals) {
          setCartDetails(totals);
          return;
        }
        // Pricing gave up (no location, unreachable routing, unreadable line).
        // Release the guard so this cart can be priced again  without it the
        // signature would still match and the effect would never run, leaving
        // the buyer stuck on a loading screen with no way to order.
        repricedCart.current = '';
        setCartPriceFailed(true);
      }).catch(error => {
        if (cancelled) {
          if (repricedCart.current === signature) repricedCart.current = '';
          return;
        }
        console.warn('Cart could not be repriced', error);
        repricedCart.current = '';
        setCartPriceFailed(true);
      });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [cart, showCartSummary, deliveryFeeOverride, currentUser?.lat, currentUser?.lng, cartPriceSignature, cartPriceRetry]);

  const handleCheckout = async () => {
    if (cart.length === 0) { showAlert('Your cart is empty', 'warning'); return; }
    const totals = await calculateCartTotals();
    if (!totals) return;
    setCartDetails(totals);
    setShowCartSummary(true);
    // Mark these exact lines as priced so the re-pricing effect above does not
    // immediately recalculate what we just calculated.
    repricedCart.current = cartPriceSignature(cart);
  };

  // "To Proforma"  open the proforma document on screen so the buyer can read
  // every line. Printing is an explicit action from the document itself.
  // The verification QR stays in the document header (10.21).
  const handlePrintProforma = async () => {
    if (cart.length === 0) { showAlert('Your cart is empty', 'warning'); return; }
    const totals = await calculateCartTotals(true);
    if (!totals) return;
    setProformaDetails(totals);
    setProformaAutoPrint(false);
    setShowProforma(true);
  };

  // "To Preview"  the same proforma figures, opened with the browser print
  // preview queued so the buyer can print or save it as a PDF immediately.
  const handlePreviewProforma = async () => {
    if (cart.length === 0) { showAlert('Your cart is empty', 'warning'); return; }
    const totals = await calculateCartTotals(true);
    if (!totals) return;
    setProformaDetails(totals);
    setProformaAutoPrint(true);
    setShowProforma(true);
  }; 

  // "Back to To Purchase"  the buyer read the proforma and wants to place the
  // order, so they must land back on step 1 of the cart, not on the page behind
  // it. Close the document, re-price the cart (delivery distances are live, so
  // the figures may have moved while the proforma was open), reopen the cart
  // modal and pulse the "To Purchase" step so the way forward is obvious.
  const handleBackToPurchase = async () => {
    setShowProforma(false);
    setProformaAutoPrint(false);
    if (cart.length === 0) {
      setShowCartSummary(false);
      showAlert('Your cart is empty. Add products to purchase.', 'warning');
      navigateTo('search-materials');
      return;
    }
    const totals = await calculateCartTotals();
    if (!totals) return;
    setCartDetails(totals);
    setShowCartSummary(true);
    setHighlightPurchaseStep(true);
    repricedCart.current = cartPriceSignature(cart);
  };


  const confirmOrder = async (
    linesOverride?: CartItem[],
    clearAfter = true,
    origin?: { lat: number; lng: number },
    options?: { paymentMethod?: WorkflowPaymentMethod; navigateAfter?: boolean; delivery?: WorkflowDeliveryDetails }
  ): Promise<OrderReceipt | null> => {
    // Normally the whole cart is bought; the product-details Place Order action
    // passes the cart it just staged so it can commit without waiting for a
    // state round-trip.
    const candidateLines = linesOverride || cart;
    const lines = linesOverride
      ? candidateLines
      : candidateLines.filter(item => selectedCartItemIds[item.id] !== false);
    const method = options?.paymentMethod || paymentMethod;
    // Workflow orders are not settled at submission: they still pass through
    // supplier review, quotation and proforma approval, so wallet funds stay
    // untouched until the payment-confirmed step.
    const isWorkflowSubmission = Boolean(options?.paymentMethod);
    const navigateAfter = options?.navigateAfter !== false;
    if (lines.length === 0) {
      showAlert('Select at least one cart item before placing the order.', 'warning');
      return null;
    }
    if (isPlacingOrder) return null;
    // A line with an exact product-page KM does not need a fresh position.
    // Request one only when at least one legacy/unmeasured line still needs it.
    const needsCoordinates = lines.some(item => measuredLineDistance(item) === null);
    // A buyer can reach this point without a saved pin (a legacy account, or one
    // whose location was cleared). Ask the device for a fresh fix here instead
    // of refusing to order, and use those exact coordinates for the whole
    // commit  React state has not re-rendered yet, so reading `currentUser`
    // would still see the old, location-less object.
    let buyerOrigin = origin;
    if (needsCoordinates && !buyerOrigin && !hasUserCoordinates(currentUser)) {
      buyerOrigin = (await refreshCurrentLocation()) ?? undefined;
      if (!buyerOrigin) return null;
    }
    const buyer: User | null = currentUser
      ? (buyerOrigin ? { ...currentUser, lat: buyerOrigin.lat, lng: buyerOrigin.lng } : currentUser)
      : null;
    // Never price a delivery from a made-up city centre. The buyer must now have
    // a real pin (the fresh fix above, an origin passed in by the product page,
    // or a pin saved in My Location). This check runs *before* the totals
    // request so a missing pin produces one clear message.
    if (!buyer || (needsCoordinates && !hasUserCoordinates(buyer))) {
      showAlert('Your current location is required before placing the order. Enable GPS/location access and press Order again.', 'danger');
      setShowCartSummary(true);
      return null;
    }
    // Lock immediately: `priceCartItems` flips `isCalculating` back to false in
    // its own finally while this function is still running, so that flag alone
    // would let a second tap create a duplicate order.
    setIsPlacingOrder(true);
    setIsCalculating(true);
    let walletPaid = 0;
    let orderCommitted = false;
    try {
    // Price exactly the lines being bought  not the `cart` state, which may not
    // have flushed yet when the product-details Place Order action staged them.
    // The fresh origin (when there is one) is the same coordinate set the rows
    // below are recorded from, so summary, delivery fee and order cannot differ.
    const totals = await priceCartItems(lines, true, buyerOrigin);
    if (!totals) return null;
    // Block submission when the configured minimum-order rule is not met so
    // the customer cannot accidentally create an unfulfillable order.
    if (totals.minOrderEnabled && totals.belowMinOrder) {
      showAlert('This order is below the minimum of ' + formatCurrency(totals.minOrderAmount || 0) + '. Please add more items.', 'danger');
      setShowCartSummary(true);
      return null;
    }
    // When paying from the E-SCON wallet, validate and reserve the full total once.
    const wholeTotal = totals.total;
    if (method === 'wallet' && !isWorkflowSubmission) {
      walletPaid = wholeTotal;
      const ok = applyWalletChange(buyer.id, 'payment', wholeTotal, `Payment for cart (${lines.length} item${lines.length > 1 ? 's' : ''})`);
      if (ok === null) {
        showAlert('Insufficient wallet balance. Please top up first.', 'danger');
        setShowCartSummary(true);
        return null;
      }
      pushNotification(buyer.id, 'payment', 'Wallet payment successful',
        `ETB ${wholeTotal.toLocaleString()} paid with your wallet. Balance is now ${formatCurrency(ok)}.`);
    }
    // Allocate the one cart-level VAT amount across the order rows. The sum of
    // the rows therefore always equals the VAT shown on the proforma, even when
    // per-line rounding would otherwise add up to a cent or two more.
    const netByLine = lines.map(item => item.basePrice * (1 + item.profitMargin) * item.quantity);
    const vatByLine = allocateVat(netByLine, totals.vatAmount);
    const createdOrders: Order[] = [];
    const committedAt = Date.now();
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
      const item = lines[lineIndex];
      // The material may have been deleted since the line was added; the order
      // must still be created, otherwise the buyer is charged for goods that
      // never reach the supplier.
      const material = getMaterialById(item.materialId);
      const materialName = material?.name || item.materialName;
      const materialUnit = material?.unit || item.unit || 'units';
      const supplierCompany = ensureSupplierCompany(item.supplierId, item.supplierName);
      const sellingPrice = item.basePrice * (1 + item.profitMargin);
      const materialTotal = sellingPrice * item.quantity;
      // The line total is VAT-exclusive; use its share of the single cart VAT.
      const vatAmountItem = vatByLine[lineIndex] || 0;
      // Delivery must match what the buyer approved on the proforma: the same
      // per-line checkbox, the supplier's per-km rate over the real distance, or
      // the platform fallback when that supplier publishes no rate.
      const capturedDistance = measuredLineDistance(item);
      const distanceKm = roundKm(capturedDistance !== null
        ? capturedDistance
        : await calculateDistance(supplierCompany.lat, supplierCompany.lng, buyer.lat as number, buyer.lng as number));
      const { fee: transportCostItem, mode: deliveryMode } = await resolveLineDelivery(
        item, supplierCompany, distanceKm, totals.subtotal, buyer, systemSettings
      );
      const totalAmount = cartGrandTotal(materialTotal, vatAmountItem, transportCostItem);
      const newOrder: Order = {
        id: 'order' + (orders.length + 1) + '_' + Date.now() + '_' + item.materialId,
        customerId: currentUser!.id,
        companyId: supplierCompany.id,
        materialId: item.materialId,
        quantity: item.quantity,
        unitPrice: sellingPrice,
        transportCost: transportCostItem,
        totalAmount: totalAmount,
        status: 'pending',
        // Every new order enters at step 1 so the supplier review, quotation
        // and customer proforma approval are never skipped.
        workflowStatus: 'submitted',
        orderDate: new Date().toISOString().split('T')[0],
        deliveryDate: options?.delivery?.requiredDate || undefined,
        address: (options?.delivery?.address || '').trim() || currentUser?.address || '',
        notes: [
          'Order from cart - ' + lines.length + ' items total',
          options?.delivery?.instructions?.trim(),
        ].filter(Boolean).join(' - '),
        invoiceNumber: 'INV-' + new Date().getFullYear() + '-' + (orders.length + 1000 + createdOrders.length),
        orderNumber: generateOrderNumber(createdOrders.length, committedAt),
        deliveryDistanceKm: distanceKm,
        taxAmount: 0,
        vatAmount: vatAmountItem,
        paymentMethod: PAYMENT_METHOD_LABELS[method],
        paymentStatus: method === 'wallet' && !isWorkflowSubmission ? 'paid' : 'pending',
        walletPayment: method === 'wallet',
        deliveryIncluded: deliveryMode !== 'none',
        revenueCredited: false
      };
      createdOrders.push(newOrder);
      notifyOrderParties(newOrder, `New order ${newOrder.invoiceNumber}`,
        `${currentUser!.name} ordered ${item.quantity} ${materialUnit} of ${materialName}  ETA ${deliveryEta(distanceKm)}.`);
      const buyerCompany = materialName;
      if (method === 'wallet') {
        pushNotification(currentUser!.id, 'order', 'Order confirmed on the platform',
          `${buyerCompany} purchased and is already marked paid from your wallet.`);
      }
    }
    // If the buyer edited the delivery fee, re-scale each order's transport so
    // the placed orders match the proforma the buyer approved.
    let placedOrders = createdOrders;
    if (deliveryFeeOverride !== null && createdOrders.length > 0) {
      const computedTrans = createdOrders.reduce((s, o) => s + o.transportCost, 0);
      const scale = computedTrans > 0 ? deliveryFeeOverride / computedTrans : 1;
      placedOrders = createdOrders.map(o => {
        const newTrans = Math.round(o.transportCost * scale * 100) / 100;
        const materialTotal = o.unitPrice * o.quantity;
        return {
          ...o,
          transportCost: newTrans,
          totalAmount: cartGrandTotal(materialTotal, o.vatAmount || 0, newTrans)
        };
      });
    }
    // Commit the orders once, then send them to Supabase immediately. The
    // debounced persistence effect will keep them in sync afterwards.
    const nextOrders = [...orders, ...placedOrders];
    setOrders(nextOrders);
    orderCommitted = true;
    void cloudPushNow('orders', nextOrders).catch(error => {
      console.warn('[cloud] immediate order push failed:', error);
    });
    if (walletPaid > 0) {
      pushNotification(currentUser!.id, 'order', 'Wallet orders placed',
        `${createdOrders.length} order(s) totalling ${formatCurrency(walletPaid)} were paid instantly from your wallet.`);
    } else if (isWorkflowSubmission) {
      pushNotification(currentUser!.id, 'order', 'Order submitted for review',
        `${createdOrders.length} order(s) totalling ${formatCurrency(totals.total)} were submitted with ${PAYMENT_METHOD_LABELS[method]}. Payment is collected after the supplier quotation and proforma approval.`);
    } else {
      pushNotification(currentUser!.id, 'payment', 'Payment confirmation',
        `${createdOrders.length} order(s) totalling ${formatCurrency(totals.total)} were submitted with ${PAYMENT_METHOD_LABELS[method]}. Awaiting settlement.`);
    }
    showAlert('Order placed successfully!  Total: ' + formatCurrency(totals.total), 'success');
    if (clearAfter) clearCart(true);
    setShowCartSummary(false);
    if (navigateAfter) setCurrentPage('orders');
    if (!options?.paymentMethod) setPaymentMethod('bank');
    return {
      orderIds: placedOrders.map(order => order.id),
      orderNumbers: placedOrders.map(order => order.orderNumber || order.invoiceNumber),
      total: totals.total,
      transportCost: totals.transportCost,
      paymentMethod: method,
      transactionId: genId('txn'),
      paid: method === 'wallet' && !isWorkflowSubmission,
      createdAt: committedAt,
    };
    } catch (error) {
      // If the wallet was charged but no order was committed, return the money
      // instead of leaving the customer with a silent failure.
      if (walletPaid > 0 && !orderCommitted) {
        applyWalletChange(currentUser!.id, 'topup', walletPaid, 'Refund - order could not be saved');
        pushNotification(currentUser!.id, 'payment', 'Order failed - wallet refunded',
          `${formatCurrency(walletPaid)} was returned to your wallet.`);
      }
      console.error('Order failed', error);
      showAlert(error instanceof Error ? error.message : 'The order could not be placed. Please try again.', 'danger');
      setShowCartSummary(true);
      return null;
    } finally {
      setIsCalculating(false);
      setIsPlacingOrder(false);
    }
  };

  // ---------- Export ----------
  const handleExportMaterials = () => {
    exportToCSV(materials, 'materials_export');
    showAlert('Materials exported! ', 'success');
  };
  const handleExportOrders = () => {
    let userOrders = orders;
    if (currentUser?.userType === 'company') {
      const comp = getCompanyByUserId(currentUser.id);
      userOrders = comp ? orders.filter(o => o.companyId === comp.id) : [];
    } else if (currentUser?.userType === 'customer') {
      userOrders = orders.filter(o => o.customerId === currentUser.id);
    }
    if (userOrders.length === 0) { showAlert('No orders to export.', 'warning'); return; }
    exportOrdersToCSV(userOrders, materials, companies);
    showAlert('Orders exported! ', 'success');
  };

  const handleUpdateOrderStatus = (orderId: string, status: string) => {
    const existing = orders.find(o => o.id === orderId);
    if (!existing) return;
    if (!currentUser) {
      showAlert('Please log in to update an order.', 'danger');
      return;
    }
    const isCancel = status === 'cancelled';
    if (!isCancel && !ORDER_WORKFLOW_STATUSES.includes(status as any)) return;

    const currentStatus = workflowStatusOf(existing);
    const targetStatus = workflowStatusOf(status);
    const currentIndex = workflowStatusIndex(currentStatus);
    const targetIndex = workflowStatusIndex(targetStatus);
    if (currentStatus === targetStatus && existing.status === legacyOrderStatusOf(targetStatus)) return;
    if (currentStatus !== 'cancelled' && targetIndex >= 0 && targetIndex < currentIndex && currentUser.userType !== 'admin') {
      showAlert('An order cannot move backwards in the delivery workflow.', 'warning');
      return;
    }

    const supplierCompany = getCompanyById(existing.companyId);
    const ownsAsSupplier = currentUser.userType === 'company' && supplierCompany?.userId === currentUser.id;
    const ownsAsCustomer = currentUser.userType === 'customer' && existing.customerId === currentUser.id;
    const ownsAsTransporter = currentUser.userType === 'transporter' && existing.transporterId === currentUser.id;
    if (currentUser.userType !== 'admin' && !ownsAsSupplier && !ownsAsCustomer && !ownsAsTransporter) {
      showAlert('You do not have permission to update this order.', 'danger');
      return;
    }

    if (isCancel) {
      const earlyStage = currentStatus === 'submitted' || currentStatus === 'supplier_reviewing';
      const canCancel = currentUser.userType === 'admin'
        || ((ownsAsCustomer || ownsAsSupplier) && earlyStage);
      if (!canCancel) {
        showAlert('This order can no longer be cancelled.', 'warning');
        return;
      }
    } else if (currentUser.userType !== 'admin') {
      if (!canAdvanceWorkflowStatus(currentStatus, targetStatus, currentUser.userType)) {
        showAlert('This workflow step is not available for your role yet.', 'warning');
        return;
      }
    }

    if (targetStatus === 'payment_confirmed' && existing.walletPayment && existing.paymentStatus !== 'paid') {
      const paidBalance = applyWalletChange(existing.customerId, 'payment', existing.totalAmount,
        `Payment for ${existing.invoiceNumber}`);
      if (paidBalance === null) {
        showAlert('The customer wallet does not have enough balance to confirm this payment.', 'danger');
        return;
      }
      pushNotification(existing.customerId, 'payment', 'Payment confirmed',
        `${formatCurrency(existing.totalAmount)} was paid from your wallet for ${existing.invoiceNumber}. New balance ${formatCurrency(paidBalance)}.`);
    }

    const updated: Order = { ...existing, status: legacyOrderStatusOf(targetStatus) };
    if (targetStatus === 'cancelled') delete updated.workflowStatus;
    else updated.workflowStatus = targetStatus;
    if (targetStatus === 'payment_confirmed' && updated.walletPayment && updated.paymentStatus !== 'paid') {
      updated.paymentStatus = 'paid';
    }
    const supplierUser = supplierCompany ? getUserById(supplierCompany.userId) : undefined;

    if (targetStatus === 'supplier_reviewing' && currentIndex < targetIndex) {
      pushNotification(existing.customerId, 'order', 'Supplier reviewing your order',
        `${existing.invoiceNumber} is now being reviewed by ${supplierCompany?.name || 'the supplier'}.`);
    }
    if (targetStatus === 'supplier_quotation_received' && currentIndex < targetIndex) {
      setMaterials(prev => prev.map(m => m.id === existing.materialId
        ? { ...m, quantity: Math.max(0, m.quantity - existing.quantity) } : m));
      const material = getMaterialById(existing.materialId);
      if (material) {
        const remaining = Math.max(0, material.quantity - existing.quantity);
        if (remaining <= LOW_STOCK_THRESHOLD && supplierUser) {
          pushNotification(supplierUser.id, 'stock', 'Low-stock alert',
            `${material.name} now has ${remaining} ${material.unit || 'units'} left  consider restocking.`);
        }
      }
      pushNotification(existing.customerId, 'order', 'Supplier quotation received',
        `${existing.invoiceNumber} (${formatCurrency(existing.totalAmount)}) was quoted by ${supplierCompany?.name || 'the supplier'}.`);
    }
    if (targetStatus === 'proforma_approved' && currentIndex < targetIndex && supplierUser) {
      pushNotification(supplierUser.id, 'order', 'Proforma approved',
        `${existing.invoiceNumber} was approved by the customer.`);
    }
    if (targetStatus === 'payment_confirmed' && currentIndex < targetIndex && supplierUser) {
      pushNotification(supplierUser.id, 'payment', 'Payment confirmed or agreed terms',
        `${existing.invoiceNumber} is ready for preparation.`);
    }
    if (targetStatus === 'materials_preparing' && currentIndex < targetIndex) {
      pushNotification(existing.customerId, 'order', 'Supplier preparing materials',
        `${existing.invoiceNumber} is being prepared by ${supplierCompany?.name || 'the supplier'}.`);
    }
    if (targetStatus === 'transporter_assigned' && currentIndex < targetIndex) {
      if (existing.transporterId) {
        pushNotification(existing.transporterId, 'order', 'Delivery job assigned',
          `You were assigned to deliver ${existing.invoiceNumber}.`);
      }
      pushNotification(existing.customerId, 'order', 'Transporter assigned',
        `A transporter has been assigned to ${existing.invoiceNumber}.`);
    }
    if (targetStatus === 'delivery_in_transit' && currentIndex < targetIndex) {
      updated.deliveryDate = new Date().toISOString().split('T')[0];
      pushNotification(existing.customerId, 'order', 'Delivery in transit',
        `${existing.invoiceNumber} is on its way from ${supplierCompany?.city || 'the supplier'}.`);
      if (supplierUser) {
        pushNotification(supplierUser.id, 'order', 'Shipment confirmed',
          `${existing.invoiceNumber} is in transit.`);
      }
    }
    if (targetStatus === 'customer_confirmed_receipt' && currentIndex < targetIndex) {
      updated.deliveryDate = updated.deliveryDate || new Date().toISOString().split('T')[0];
      if (supplierUser) {
        pushNotification(supplierUser.id, 'order', 'Receipt confirmed',
          `The customer confirmed receipt of ${existing.invoiceNumber}.`);
      }
    }
    if (targetStatus === 'order_completed' && currentIndex < targetIndex) {
      updated.deliveryDate = updated.deliveryDate || new Date().toISOString().split('T')[0];
      updated.paymentStatus = 'paid';
      updated.revenueCredited = true;
      if (supplierUser && !existing.revenueCredited) {
        const gross = existing.totalAmount;
        const commission = Math.round(gross * 0.08 * 100) / 100;
        const net = gross - commission;
        applyWalletChange(supplierUser.id, 'income', net,
          `Invoice ${existing.invoiceNumber} completed  net of 8% platform fee (${formatCurrency(commission)})`);
        pushNotification(supplierUser.id, 'payment', 'Payment received',
          `You earned ${formatCurrency(net)} (after 8% platform fee) for ${existing.invoiceNumber}.`);
      }
      pushNotification(existing.customerId, 'order', 'Order completed',
        `${existing.invoiceNumber} is complete  you can now rate the product.`);
    }
    if (targetStatus === 'cancelled' && existing.status !== 'cancelled') {
      updated.paymentStatus = 'refunded';
      if (existing.walletPayment && existing.paymentStatus === 'paid') {
        const refunded = applyWalletChange(existing.customerId, 'refund', existing.totalAmount,
          `Refund for cancelled ${existing.invoiceNumber}`);
        pushNotification(existing.customerId, 'payment', 'Refund issued',
          `ETB ${existing.totalAmount.toLocaleString()} returned to your wallet${refunded !== null ? '  new balance ' + formatCurrency(refunded) : ''}.`);
      } else {
        pushNotification(existing.customerId, 'order', 'Order cancelled',
          `${existing.invoiceNumber} was cancelled.`);
      }
      if (supplierUser) {
        pushNotification(supplierUser.id, 'order', 'Order cancelled',
          `${existing.invoiceNumber} has been cancelled.`);
      }
    }
    setOrders(prev => prev.map(o => o.id === orderId ? updated : o));
    showAlert('Order status updated to ' + workflowStatusLabel(targetStatus) + ' ', 'success');
  };

  const orderWorkflowLabel = (order: Order): string => workflowStatusLabel(workflowStatusOf(order));

  const handleContactSupplier = (materialId: string) => {
    const material = getMaterialById(materialId);
    if (!material) return;
    const company = getCompanyById(material.companyId);
    if (!company) return;
    const user = getUserById(company.userId);
    if (!user) return;
    const phoneNumber = user.phone.replace(/\s/g, '');
    window.location.href = 'tel:' + phoneNumber;
  };

  const calculateStats = () => {
    const userOrders = currentUser ? orders.filter(o => {
      if (currentUser.userType === 'company') {
        const comp = getCompanyByUserId(currentUser.id);
        return comp && o.companyId === comp.id;
      }
      return o.customerId === currentUser.id;
    }) : [];
    const totalRevenue = userOrders.reduce((sum, order) => sum + order.totalAmount, 0);
    const pendingOrders = userOrders.filter(o => o.status === 'pending').length;
    const deliveredOrders = userOrders.filter(o => o.status === 'delivered').length;
    return { totalRevenue, pendingOrders, deliveredOrders, totalOrders: userOrders.length };
  };

  // ---------- Input handlers ----------
  const switchUserType = (type: string) => {
    setFormData(prev => ({ ...prev, registerUserType: type }));
  };

  // Shared "does this product include delivery, and at what rate?" block used by
  // both the add and the edit product form. The rate fields only matter when the
  // supplier ticks the box, so they are hidden until then.
  const deliveryStartFee = Math.max(0, parseFloat(formData.materialDeliveryStartFee) || 0);
  const deliveryPerKm = Math.max(0, parseFloat(formData.materialDeliveryPerKm) || 0);
  const renderDeliveryTermsFields = () => (
    <div className="delivery-terms">
      <div className="form-group">
        <label className="checkbox-label">
          <input
            type="checkbox"
            name="materialDeliveryOffered"
            checked={formData.materialDeliveryOffered}
            onChange={handleInputChange}
          />
           This item is delivered by me (supplier)
        </label>
        <small className="form-hint">
          Tick this to publish your own delivery rate. Buyers then see a with delivery cost
          option on this item and the fee is calculated from the distance later.
        </small>
      </div>
      {formData.materialDeliveryOffered && (
        <div className="form-row">
          <div className="form-group">
            <label> Delivery Price per km (ETB) *</label>
            <input
              type="number"
              className="form-input"
              name="materialDeliveryPerKm"
              value={formData.materialDeliveryPerKm}
              onChange={handleInputChange}
              step="0.01"
              min="0"
              placeholder="e.g. 12"
            />
          </div>
          <div className="form-group">
            <label> Delivery Service Starting Fee (ETB) *</label>
            <input
              type="number"
              className="form-input"
              name="materialDeliveryStartFee"
              value={formData.materialDeliveryStartFee}
              onChange={handleInputChange}
              step="0.01"
              min="0"
              placeholder="e.g. 300"
            />
          </div>
        </div>
      )}
      {formData.materialDeliveryOffered && (
        <p className="delivery-terms-preview">
           A buyer ordering this item with delivery is charged{' '}
          <strong>{formatCurrency(deliveryStartFee)}</strong> starting fee
          {' + '}
          <strong>{formatCurrency(deliveryPerKm)}</strong> per km
          travelled, worked out from the real road distance when they check out.
        </p>
      )}
    </div>
  );

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;
    if (type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData(prev => ({ ...prev, [name]: checked }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
    }
    // If user modifies search filters, automatically trigger search via useEffect
  };

  const handleDatalistInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setFormData(prev => ({ ...prev, selectedUser: value }));
    const user = findLoginUser(users, value, '');
    if (user && isUserLocked(user)) {
      const remainingTime = Math.ceil((user.lockUntil! - Date.now()) / 1000);
      showAlert('Account locked. Try again in ' + remainingTime + ' seconds.', 'warning', 3000);
    }
  };

  // ---------- Product images (base64) ----------
  const handleMaterialImagesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const MAX_IMAGE_SIZE = 1.5 * 1024 * 1024; // 1.5 MB
    let files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const oversized = files.filter(f => f.size > MAX_IMAGE_SIZE);
    if (oversized.length > 0) {
      showAlert('Some photos exceed 1.5 MB and were skipped to protect storage.', 'warning');
      files = files.filter(f => f.size <= MAX_IMAGE_SIZE);
    }
    if (files.length === 0) return;
    const readers = files.map(file => new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    }));
    Promise.all(readers).then(results => {
      const valid = results.filter(r => r);
      setFormData(prev => ({ ...prev, materialImages: [...prev.materialImages, ...valid].slice(0, 6) }));
    });
    e.target.value = '';
  };

  const removeMaterialImage = (index: number) => {
    setFormData(prev => ({ ...prev, materialImages: prev.materialImages.filter((_, i) => i !== index) }));
  };

  // Render product image (or a category-based placeholder when none uploaded)
  const renderProductImage = (images: string[] | undefined, category: string, size = 'md') => {
    const src = images && images.length > 0 ? images[0] : null;
    const emoji = productCategoryEmoji(category);
    if (src) {
      return <img className={'product-img product-img-' + size} src={src} alt="Product" loading="lazy" />;
    }
    return <div className={'product-img product-img-' + size + ' product-img-placeholder'}>{emoji}</div>;
  };

  // Render product image gallery for the details modal
  // Product image upload section used in add/edit material forms
  const renderMaterialImageUploader = () => (
    <div className="form-group">
      <label>- Product Photos <small className="form-hint">(up to 6, shown in the catalogue &amp; details)</small></label>
      <div className="image-uploader">
        <label className="image-upload-btn">
          - Upload Photos
          <input type="file" accept="image/*" multiple onChange={handleMaterialImagesChange} />
        </label>
        {formData.materialImages.length > 0 && (
          <div className="image-preview-list">
            {formData.materialImages.map((img, i) => (
              <div key={i} className="image-preview-item">
                <img src={img} alt={'Preview ' + (i + 1)} />
                <button type="button" className="image-preview-remove" onClick={() => removeMaterialImage(i)} title="Remove photo">-</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  // ---------- Render helpers ----------
  const ScrollableTable = ({ children, minWidth = '800px' }: { children: React.ReactNode; minWidth?: string }) => (
    <div className="table-responsive-wrapper"><div className="table-scroll-container" style={{ minWidth }}>{children}</div></div>
  );

  // ---------- Page render functions ----------
  const renderSplash = () => (
    <div className="splash-screen">
      <div className="splash-content">
        <img className="splash-logo" src={ESCON_LOGO} alt="E-SCON logo" />
        <h1 className="splash-title">E-SCON</h1>
        <p className="splash-subtitle">Ethio-Supply Chain Optimization Network</p>
        <div className="splash-loader"><div className="loader-bar"></div></div>
        <p className="splash-loading">Loading platform...</p>
      </div>
    </div>
  );

  const renderHeader = () => {
    if (currentPage === 'splash') return null;
    return (
      <header className="header">
        <div className="header-content">
          <div className="logo" onClick={() => navigateTo('home')}>
            <img className="logo-icon" src={ESCON_LOGO} alt="E-SCON logo" />
            <div className="logo-text">
              <h1>E-SCON <span>{APP_VERSION.split('.').slice(0, 2).join('.')}</span></h1>
              <small>Build Smarter. Source Better.</small>
            </div>
          </div>
          <DateTime />
          <button className="mobile-menu-toggle" onClick={() => setMobileMenuOpen(!mobileMenuOpen)} aria-label="Toggle menu">
            {mobileMenuOpen ? 'X' : 'Menu'}
          </button>
          <div className={'header-actions' + (mobileMenuOpen ? ' open' : '')}>
            <button className="icon-btn command-trigger" onClick={() => setShowCommandPalette(true)} title="Quick search (Ctrl+K)" aria-label="Open quick search">
              <span className="command-trigger-hint">Ctrl K</span>
            </button>
            <button className="icon-btn" onClick={() => setDarkMode(!darkMode)} title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'} aria-label="Toggle theme">
              <span className="theme-label">{darkMode ? 'Light' : 'Dark'}</span>
            </button>
            <button className="icon-btn" onClick={toggleFullscreen} title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'} aria-label="Toggle fullscreen">
              <span className="theme-label">{isFullscreen ? 'Exit' : 'Full'}</span>
            </button>
            {currentUser && (
              <button className="icon-btn notif-btn" onClick={() => setShowNotifications(true)} title="Notifications">
                 {unreadNotifications() > 0 && <span className="notif-badge">{unreadNotifications()}</span>}
              </button>
            )}
            {currentUser && (
              <button className="wallet-chip" onClick={() => setShowWallet(true)} title="E-SCON Wallet">
                3 {formatCurrency(walletBalance(currentUser.id))}
              </button>
            )}
            {currentUser ? renderUserNav() : renderGuestNav()}
            {currentUser && currentUser.userType === 'customer' && (
              <button className="cart-icon-btn" onClick={handleCheckout}>
                 {cart.length > 0 && <span className="cart-badge">{cart.reduce((sum, item) => sum + item.quantity, 0)}</span>}
              </button>
            )}
            {/* Customers never export: the proforma is the buyer's only order
                document, and the platform data stays with suppliers and admins. */}
            {currentUser && currentUser.userType !== 'customer' && (
              <button className="export-btn" onClick={() => {
                if (currentPage === 'search-materials') handleExportMaterials();
                else if (currentPage === 'orders') handleExportOrders();
              }}> Export</button>
            )}
          </div>
        </div>
      </header>
    );
  };

  const NavMore = ({ active, items }: {
    active: boolean;
    items: { label: string; icon?: string; active?: boolean; onClick: () => void }[];
  }) => (
    <div className="nav-more">
      <button
        type="button"
        className={'nav-link nav-more-toggle' + (active ? ' active' : '')}
        onClick={() => setNavMoreOpen(open => !open)}
        aria-expanded={navMoreOpen}
        aria-haspopup="menu"
      >
        More <span className="nav-more-caret">-3/4</span>
      </button>
      {navMoreOpen && (
        <div className="nav-more-panel" role="menu">
          {items.map(item => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={'nav-more-link' + (item.active ? ' active' : '')}
              onClick={() => { setNavMoreOpen(false); item.onClick(); }}
            >
              {item.icon && <span className="nav-more-icon">{item.icon}</span>}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const renderGuestNav = () => (
    <>
      <button className={'nav-link ' + (currentPage === 'home' ? 'active' : '')} onClick={() => navigateTo('home')}>Home</button>
      <button className={'nav-link ' + (currentPage === 'guest-workspace' ? 'active' : '')} onClick={() => openWorkspace('guest', 'home')}> {t('Public View')}</button>
      <button className={'nav-link ' + (currentPage === 'marketplace' ? 'active' : '')} onClick={() => navigateTo('marketplace')}>Marketplace</button>
      <button className={'nav-link ' + (currentPage === 'supplier-directory' ? 'active' : '')} onClick={() => navigateTo('supplier-directory')}>{t('Supplier Directory')}</button>
      <button className={'nav-link ' + (currentPage === 'analytics' ? 'active' : '')} onClick={() => navigateTo('analytics')}>Insights</button>
      <button className={'nav-link ' + (currentPage === 'copilot' ? 'active' : '')} onClick={() => openCopilot()}>{''} Copilot</button>
      <NavMore
        active={['search-materials', 'supplier-map', 'login', 'register', 'info', 'language'].includes(currentPage)}
        items={[
          { label: 'Find Products', icon: '🔎', active: currentPage === 'search-materials', onClick: () => navigateTo('search-materials') },
          { label: 'Supplier Map', icon: '🗺️', active: currentPage === 'supplier-map', onClick: () => setShowSupplierMap(true) },
          { label: t('Language Settings'), icon: '🌐', active: currentPage === 'language', onClick: () => navigateTo('language') },
          { label: 'About & Help', icon: 'ℹ️', active: currentPage === 'info', onClick: () => openInfo('about') },
          { label: 'Login', icon: '🔑', active: currentPage === 'login', onClick: () => navigateTo('login') },
          { label: 'Create Account', icon: '📝', active: currentPage === 'register', onClick: () => navigateTo('register') },
        ]}
      />
    </>
  );

  const renderUserNav = () => {
    const isCompany = currentUser?.userType === 'company';
    const isAdmin = currentUser?.userType === 'admin';
    const isTransporter = currentUser?.userType === 'transporter';
    const menuKey = menuForRole(currentUser?.userType);
    const dashboardPage = MENUS[menuKey].page;
    const dashboardLabel = t(MENUS[menuKey].title);
    const inWorkspace = Object.values(MENUS).some(menu => menu.page === currentPage) || currentPage === 'customer-workspace' || currentPage === 'supplier-workspace' || currentPage === 'admin-workspace';
    const secondary = [
      { label: 'Find Products', icon: '🔎', active: currentPage === 'search-materials', onClick: () => navigateTo('search-materials') },
      { label: 'Supplier Map', icon: '🗺️', active: currentPage === 'supplier-map', onClick: () => setShowSupplierMap(true) },
      { label: 'About & Help', icon: 'ℹ️', active: currentPage === 'info', onClick: () => openInfo('about') },
      ...(isCompany ? [
        { label: 'Add Product', icon: '+', active: currentPage === 'add-material', onClick: () => navigateTo('add-material') },
        { label: 'Company Profile', icon: '🏢', active: currentPage === 'edit-company', onClick: handleEditCompany },
      ] : []),
      ...(isAdmin ? [
        { label: 'Add Supplier', icon: '➕', active: false, onClick: handleAdminAddSupplier },
        { label: 'Platform Settings', icon: '⚙️', active: currentPage === 'settings', onClick: () => navigateTo('settings') },
      ] : []),
    ];
    return (
      <>
        <button className={'nav-link ' + (currentPage === 'home' ? 'active' : '')} onClick={() => navigateTo('home')}>Home</button>
        <button className={'nav-link' + (inWorkspace ? ' active' : '')} onClick={() => openWorkspace(menuKey, (menuKey==='admin'||menuKey==='guest') ? 'home' : 'dashboard')}>- {t('Workspace')}</button>
        <button className={'nav-link ' + (currentPage === 'marketplace' ? 'active' : '')} onClick={() => navigateTo('marketplace')}>Marketplace</button>
        <button className={'nav-link ' + (currentPage === 'analytics' ? 'active' : '')} onClick={() => navigateTo('analytics')}>Insights</button>
        <button className={'nav-link ' + (currentPage === 'copilot' ? 'active' : '')} onClick={() => openCopilot()}>{''} Copilot</button>
        <NavMore
          active={['search-materials', 'supplier-map', 'add-material', 'edit-company', 'settings', 'company-dashboard', 'customer-dashboard', 'transporter-dashboard', 'info', 'language'].includes(currentPage)}
          items={[
            { label: dashboardLabel, icon: '📊', active: currentPage === dashboardPage, onClick: () => openWorkspace(menuKey) },
            ...secondary,
            { label: t('Supplier Directory'), icon: '🏢', active: currentPage === 'supplier-directory', onClick: () => navigateTo('supplier-directory') },
            { label: t('Language Settings'), icon: '🌐', active: currentPage === 'language', onClick: () => navigateTo('language') },
          ]}
        />
        <div className="user-info">
          <div className="user-avatar">{currentUser?.name?.charAt(0).toUpperCase()}</div>
          <div><div className="user-name">{currentUser?.name?.split(' ')[0]}</div><div className="user-type">{isAdmin ? 'Admin' : isCompany ? 'Supplier' : isTransporter ? 'Transporter' : 'Customer'}</div></div>
          <button className="btn-logout" onClick={handleLogout}>Logout</button>
        </div>
      </>
    );
  };

  const renderAlert = () => {
    if (!alert) return null;
    const icons: Record<string, string> = { success: '...', danger: ' ', warning: ' ', info: '1' };
    return (
      <div className="alert-stack" role="alert" aria-live="assertive">
        <div className={'alert alert-' + alert.type}><span className="alert-icon">{icons[alert.type] || '1'}</span>{alert.message}</div>
      </div>
    );
  };

  const renderCartSummary = () => {
    if (!showCartSummary) return null;
    if (!cartDetails) {
      return (
        <div className="modal-overlay" onClick={() => setShowCartSummary(false)}>
          <div className="modal-content cart-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{cart.length === 0 || cartPriceFailed ? 'Shopping Cart' : 'Calculating your order...'}</h2>
              <button className="modal-close" onClick={() => setShowCartSummary(false)}>Close</button>
            </div>
            <div className="modal-body">
              {cart.length === 0 ? (
                <div className="empty-cart">
                  <h3>Your cart is empty</h3>
                  <button className="btn btn-primary" onClick={() => { setShowCartSummary(false); navigateTo('search-materials'); }}>Start Shopping</button>
                </div>
              ) : (
                <div className="cart-loading" role="status" aria-live="polite">
                  <span className="dot-pulse"></span>
                  <p>
                    {cartPriceFailed
                      ? 'Your items are saved. Delivery pricing needs your current location.'
                      : 'Measuring the live road distance and calculating delivery...'}
                  </p>
                  <div className="cart-items cart-loading-items">
                    {cart.map(item => (
                      <div key={item.id} className="cart-item">
                        <div className="cart-item-info">
                          <h4>{item.materialName}</h4>
                          <p>
                            {item.supplierName}  {formatCurrency(item.price)} / {item.unit}
                            {item.includeDelivery !== false && '   delivery included'}
                          </p>
                        </div>
                        <div className="cart-item-total"><strong>- {item.quantity}</strong></div>
                        <button className="btn-icon danger" onClick={() => removeFromCart(item.id)} title="Remove item">-</button>
                      </div>
                    ))}
                  </div>
                  <p className="cart-loading-note">You can close this window and reopen the cart at any time.</p>
                  {cartPriceFailed && (
                    <>
                      <p className="cart-loading-error">
                          We could not calculate delivery for this cart.
                        {' '}Allow location access, then try again to view the proforma and place the order.
                      </p>
                      <button
                        className="btn btn-primary"
                        onClick={async () => {
                          // Release the effect's signature guard. Without a pin,
                          // take a fix first; Retry alone can never succeed.
                          repricedCart.current = '';
                          setCartPriceFailed(false);
                          if (hasUserCoordinates(currentUser)) {
                            setCartPriceRetry(n => n + 1);
                            return;
                          }
                          cartLocationTried.current = true;
                          const coords = await refreshCurrentLocation();
                          if (coords) {
                            setCartPriceRetry(n => n + 1);
                          } else {
                            setCartPriceFailed(true);
                          }
                        }}
                      >
                        {hasUserCoordinates(currentUser) ? ' Retry calculating' : ' Use my current location'}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }
    const supplierGroups = cartDetails.suppliers || [];
    const selectedCartLines = cart.filter(item => selectedCartItemIds[item.id] !== false);
    const selectedSubtotal = selectedCartLines.reduce((sum, item) => sum + item.price * item.quantity, 0);
    // The cart shows goods + delivery only. VAT is applied at order time, so the
    // wallet check has to look at the VAT-inclusive amount the buyer will pay.
    const expectedVat = vatOnSubtotal(cartDetails.subtotal, cartDetails.vatRate ?? 0, systemSettings.vat.enabled);
    const payableTotal = cartGrandTotal(cartDetails.subtotal, expectedVat.vatAmount, cartDetails.transportCost);
    const primarySupplier = supplierGroups[0];
    const platformHint = platformDeliveryHint(supplierGroups);
    const primaryDeliveryItem = primarySupplier?.items.find(item => item.includeDelivery !== false);
    const buyer = currentUser;
    const buyerAddress = buyer?.address?.trim() || '';
    const buyerCity = buyer?.city?.trim() || '';
    const destinationLabel = buyerAddress
      ? (buyerCity && !buyerAddress.toLowerCase().includes(buyerCity.toLowerCase())
        ? `${buyerAddress}, ${buyerCity}`
        : buyerAddress)
      : buyerCity || 'Your current location';
    const supplierRate = primaryDeliveryItem?.deliveryRate?.offered
      ? Number(primaryDeliveryItem.deliveryRate.perKm) || 0
      : 0;
    const effectiveRate = primarySupplier && primarySupplier.distanceKm > 0
      ? cartDetails.transportCost / primarySupplier.distanceKm
      : supplierRate;
    // Show the arithmetic behind every delivery charge, not just the final fee.
    // The supplier's published per-km rate is preferred when it reproduces the
    // quoted fee; otherwise the effective rate keeps the equation exact.
    const deliveryFormulaRows = supplierGroups
      .filter(sup => sup.items.some(item => item.includeDelivery !== false))
      .map(sup => {
        const deliveryItem = sup.items.find(item => item.includeDelivery !== false);
        const publishedRate = deliveryItem?.deliveryRate?.offered
          ? Number(deliveryItem.deliveryRate.perKm) || 0
          : 0;
        const startFee = deliveryItem?.deliveryRate?.offered
          ? Number(deliveryItem.deliveryRate.startFee) || 0
          : 0;
        const distanceKm = Number.isFinite(sup.distanceKm) ? sup.distanceKm : 0;
        const publishedTotal = distanceKm * publishedRate + startFee;
        const usePublishedRate = publishedRate > 0 &&
          Math.abs(publishedTotal - sup.transportCost) <= Math.max(0.5, sup.transportCost * 0.01);
        const rate = usePublishedRate
          ? publishedRate
          : distanceKm > 0 ? sup.transportCost / distanceKm : 0;
        const formula = sup.transportCost > 0
          ? `${distanceKm.toFixed(1)} km - ${rate.toFixed(2)} ETB/km`
            + (usePublishedRate && startFee > 0 ? ` + ${formatCurrency(startFee)} start` : '')
            + ` = ${formatCurrency(sup.transportCost)}`
          : distanceKm > 0
            ? `${distanceKm.toFixed(1)} km  no delivery charge`
            : 'No delivery charge';
        return {
          id: sup.supplierId,
          label: supplierGroups.length > 1 ? `${sup.supplierName}: ` : '',
          formula,
        };
      });
    return (
      <div className="modal-overlay cart-overlay-single" onClick={() => setShowCartSummary(false)}>
        <div className="modal-content cart-modal cart-sample-modal cart-single-page" onClick={e => e.stopPropagation()}>
          <div className="modal-header cart-sample-head cart-single-header">
            <div className="cart-sample-head-top">
              <div className="cart-sample-brand">
                <span className="cart-sample-brand-name">E-SCON</span>
                <span className="cart-sample-brand-divider">|</span>
                <span className="cart-sample-brand-title">SHOPPING CART</span>
              </div>
              <button className="modal-close" onClick={() => setShowCartSummary(false)}>-</button>
            </div>
            <div className="cart-sample-clock"><LiveClock /></div>
          </div>
          <div className="modal-body cart-single-body">
            {cart.length === 0 ? (
              <div className="empty-cart"><span className="empty-cart-icon"></span><h3>Your cart is empty</h3><button className="btn btn-primary" onClick={() => { setShowCartSummary(false); navigateTo('search-materials'); }}>Start Shopping</button></div>
            ) : (
              <div className="cart-new-layout">
                <div className="cart-new-steps">
                  <button
                    className={'cart-new-step active' + (highlightPurchaseStep ? ' returned' : '')}
                    onClick={() => { void confirmOrder(); }}
                    disabled={isCalculating || isPlacingOrder || (cartDetails.minOrderEnabled && cartDetails.belowMinOrder)}
                  >
                    <span className="cart-new-step-num">1</span>
                    <span>{isPlacingOrder ? 'Placing...' : 'To Purchase'}</span>
                  </button>
                  <button className="cart-new-step" onClick={handlePrintProforma}>
                    <span className="cart-new-step-num">2</span>
                    <span>To Proforma</span>
                  </button>
                  <button className="cart-new-step" onClick={handlePreviewProforma}>
                    <span className="cart-new-step-num">3</span>
                    <span>To Preview</span>
                  </button>
                </div>

                <div className="cart-new-parties">
                  {supplierGroups.map(sup => {
                    const company = ensureSupplierCompany(sup.supplierId, sup.supplierName);
                    return (
                      <div key={sup.supplierId} className="cart-new-party-box">
                        <div className="cart-new-party-head">
                          <span></span>
                          <span>Supplier Details</span>
                        </div>
                        <div className="cart-new-party-body">
                          <div className="cart-new-party-row"><span>Company Name</span><span>: {company.name}</span></div>
                          <div className="cart-new-party-row"><span>Address</span><span>: {company.location || company.city || sup.supplierCity}</span></div>
                          <div className="cart-new-party-row"><span>TIN</span><span>: {company.tinNumber || '-'}</span></div>
                          <div className="cart-new-party-row"><span>VAT No.</span><span>: {company.vatNumber || '-'}</span></div>
                          <div className="cart-new-party-row"><span>Phone</span><span>: {(company as any).phone || '-'}</span></div>
                          <div className="cart-new-party-row"><span>Email</span><span>: {(company as any).email || '-'}</span></div>
                        </div>
                      </div>
                    );
                  })}
                  <div className="cart-new-party-box">
                    <div className="cart-new-party-head">
                      <span></span>
                      <span>Buyer Details</span>
                    </div>
                    <div className="cart-new-party-body">
                      <div className="cart-new-party-row"><span>Company Name</span><span>: {buyer?.name || '-'}</span></div>
                      <div className="cart-new-party-row"><span>Address</span><span>: {buyer?.address ? buyer.address + (buyer.city ? ', ' + buyer.city : '') : (buyer?.city || '-')}</span></div>
                      <div className="cart-new-party-row"><span>TIN</span><span>: {buyer?.tinNumber || '-'}</span></div>
                      <div className="cart-new-party-row"><span>VAT No.</span><span>: {buyer?.vatNumber || '-'}</span></div>
                      <div className="cart-new-party-row"><span>Contact Person</span><span>: {buyer?.name || '-'}</span></div>
                      <div className="cart-new-party-row"><span>Phone</span><span>: {buyer?.phone || '-'}</span></div>
                      <div className="cart-new-party-row"><span>Email</span><span>: {buyer?.email || '-'}</span></div>
                    </div>
                  </div>
                </div>

                {supplierGroups.map(sup => {
                  const company = ensureSupplierCompany(sup.supplierId, sup.supplierName);
                  return sup.items.map(item => {
                    const material = getMaterialById(item.materialId);
                    const image = material?.images?.[0];
                    return (
                      <div key={item.id} className="cart-new-product-banner">
                        <div className="cart-new-product-img">
                          {image ? <img src={image} alt={item.materialName} /> : <span>-</span>}
                        </div>
                        <div className="cart-new-product-info">
                          <h3>{item.materialName.toUpperCase()}</h3>
                          <div className="cart-new-product-price">{formatCurrency(item.price)} / {item.unit}</div>
                          <div className="cart-new-product-desc">"{material?.description || item.materialName}"</div>
                        </div>
                        <div className="cart-new-product-actions">
                          <button type="button" disabled={!material} onClick={() => { setShowCartSummary(false); if (material) setSelectedMaterial(material); }}> GPS MAP</button>
                          <button type="button" onClick={() => { setShowCartSummary(false); handleOpenMapWithRoute(company.id); }}> Auto Refresh</button>
                          <button type="button" onClick={() => removeFromCart(item.id)} style={{color:'#d33'}}>- Remove</button>
                        </div>
                      </div>
                    );
                  });
                })}

                <div className="cart-new-items-section">
                  <div className="cart-new-items-head">
                    <span> Order Items</span>
                    <span>
                      {selectedCartLines.length} of {cart.length} selected - subtotal {formatCurrency(selectedSubtotal)}
                    </span>
                  </div>
                  <div className="cart-new-table-wrap">
                    <table className="cart-new-table">
                      <thead>
                        <tr>
                          <th>Select</th>
                          <th>No.</th>
                          <th>Item Name</th>
                          <th>Description</th>
                          <th>Unit</th>
                          <th>Qty</th>
                          <th>Unit Price</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cart.map((item, idx) => (
                          <tr key={item.id}>
                            <td>
                              <input
                                type="checkbox"
                                checked={selectedCartItemIds[item.id] !== false}
                                onChange={() => setSelectedCartItemIds(prev => ({ ...prev, [item.id]: prev[item.id] === false }))}
                                aria-label={`Select ${item.materialName}`}
                              />
                            </td>
                            <td>{idx + 1}</td>
                            <td>{item.materialName}</td>
                            <td>{getMaterialById(item.materialId)?.description || item.materialName}</td>
                            <td>{item.unit}</td>
                            <td>
                              <div style={{display:'flex',alignItems:'center',gap:'4px'}}>
                                <button onClick={() => updateCartQuantity(item.id, Math.max(1, item.quantity-1))} style={{borderRadius:'50%',width:'18px',height:'18px',border:'1px solid #005baa',background:'#e6f2ff',color:'#005baa'}}>-</button>
                                <span>{item.quantity}</span>
                                <button onClick={() => updateCartQuantity(item.id, item.quantity+1)} style={{borderRadius:'50%',width:'18px',height:'18px',border:'1px solid #005baa',background:'#e6f2ff',color:'#005baa'}}>+</button>
                              </div>
                            </td>
                            <td>{formatCurrency(item.price)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>                  <div className="cart-new-delivery-section">
                  <div className="cart-new-delivery-head">
                    <span> Delivery Cost (to destination)</span>
                    <div>
                      <button
                        type="button"
                        disabled={!primarySupplier}
                        onClick={() => {
                          if (!primarySupplier) return;
                          setShowCartSummary(false);
                          handleOpenMapWithRoute(primarySupplier.supplierId);
                        }}
                      >
                         GPS MAP
                      </button>
                      <button
                        type="button"
                        disabled={isCalculating}
                        onClick={() => { void refreshCartDelivery(); }}
                        title="Take a fresh GPS fix and re-measure the route"
                      >
                         Refresh
                      </button>
                    </div>
                  </div>
                  <div className="cart-new-delivery-body">
                    <div className="cart-new-delivery-detail">
                      {primarySupplier && primaryDeliveryItem && primarySupplier.deliveryMode !== 'none' && primarySupplier.transportCost > 0
                        ? (primaryDeliveryItem.deliveryRate && primaryDeliveryItem.deliveryRate.offered
                          ? `Distance: ${primarySupplier.distanceKm.toFixed(1)} km` + (primaryDeliveryItem.deliveryRate.perKm > 0 ? ` - ${Number(primaryDeliveryItem.deliveryRate.perKm).toFixed(2)} ETB/km` : '') + (primaryDeliveryItem.deliveryRate.startFee > 0 ? ` + ${Number(primaryDeliveryItem.deliveryRate.startFee).toFixed(2)} ETB start` : '')
                          : `Distance: ${primarySupplier.distanceKm.toFixed(1)} km - platform rate`)
                        : primarySupplier && primarySupplier.transportCost === 0
                          ? '(you arrange transport)'
                          : supplierGroups.length > 1
                            ? `(${supplierGroups.length} suppliers)`
                            : '(you arrange transport)'}
                    </div>
                    <div className="cart-new-delivery-row">
                      <div>
                        <label>Starting Point</label>
                        <select
                          value={primarySupplier?.supplierId || ''}
                          onChange={e => {
                            if (!e.target.value) return;
                            setShowCartSummary(false);
                            handleOpenMapWithRoute(e.target.value);
                          }}
                          aria-label="Delivery starting point"
                        >
                          {supplierGroups.map(sup => {
                            const company = ensureSupplierCompany(sup.supplierId, sup.supplierName);
                            return (
                              <option key={sup.supplierId} value={sup.supplierId}>
                                {company.location || company.city || company.name}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      <div>
                        <label>Destination</label>
                        <select value={destinationLabel} aria-label="Delivery destination">
                          <option value={destinationLabel}>{destinationLabel}</option>
                        </select>
                      </div>
                      <div><label>Total Distance</label><div>{primarySupplier?.distanceKm?.toFixed(1) || '0.0'} km <small>Rate: ETB {effectiveRate.toFixed(2)} / km</small></div></div>
                      <div><label>Delivery Cost</label><div>{formatCurrency(cartDetails.transportCost)}</div></div>
                    </div>
                    {platformHint && <div className="cart-new-platform-hint" role="note">{platformHint}</div>}
                  </div>
                </div>


                <div className="cart-new-financial">
                  <div className="cart-new-fin-row"><span>Amount Before VAT</span><span>ETB {cartDetails.subtotal.toFixed(2)}</span></div>
                  {systemSettings.vat.enabled && <div className="cart-new-fin-row"><span>VAT ({expectedVat.rate}%)</span><span>ETB {expectedVat.vatAmount.toFixed(2)}</span></div>}
                  <div className="cart-new-fin-row"><span>Delivery Cost</span><span>ETB {cartDetails.transportCost.toFixed(2)}</span></div>
                  {deliveryFormulaRows.map(row => (
                    <div key={row.id} className="cart-new-fin-breakdown">
                      <span>{row.label}Delivery</span>
                      <span>{row.formula}</span>
                    </div>
                  ))}
                  <div className="cart-new-fin-row grand"><span>Grand Total</span><span>ETB {payableTotal.toFixed(2)}</span></div>
                </div>

                <div className="cart-new-words">
                  Amount in Words: {amountToWords(payableTotal)}
                </div>

                <div className="cart-new-bottom">
                  <div className="cart-new-terms">
                    <div className="cart-new-terms-head"><span></span><span>Terms, Conditions, Delivery & Remarks</span></div>
                    <div className="cart-new-terms-body">
                      <div> Payment Terms: 50% advance required. Balance due upon delivery.</div>
                      <div> Delivery: Supplier Delivery - 3-5 business days from order confirmation.</div>
                      <div> Subject to stock availability. Priced per line as marked.</div>
                      <div> Warranty: Standard manufacturer warranty applies. Damaged goods must be reported within 48 hours.</div>
                      <div> Returns: Unopened items may be returned within 7 days. Restocking fee of 10%.</div>
                      <div> Pricing: Prices are subject to change without prior notice.</div>
                      <div> Remarks: Please confirm the delivery address and contact number before dispatch.</div>
                    </div>
                  </div>
                  <div className="cart-new-payment">
                    <div className="cart-new-payment-head"><span>3</span><span>Payment Methods</span></div>
                    <div className="cart-new-payment-body">
                      <label className={paymentMethod === 'wallet' ? 'active' : ''}><input type="radio" checked={paymentMethod === 'wallet'} onChange={() => setPaymentMethod('wallet')} /> 3 E-SCON Wallet <small>Balance: {formatCurrency(walletBalance(buyer?.id || ''))}</small></label>
                      <label className={paymentMethod === 'bank' ? 'active' : ''}><input type="radio" checked={paymentMethod === 'bank'} onChange={() => setPaymentMethod('bank')} />  Bank Transfer <small>Pay via bank account</small></label>
                      <label className={paymentMethod === 'cod' ? 'active' : ''}><input type="radio" checked={paymentMethod === 'cod'} onChange={() => setPaymentMethod('cod')} />  Cash on Delivery <small>Pay when goods arrive</small></label>
                    </div>
                  </div>
                </div>

                <div className="cart-new-signatures">
                  {supplierGroups.map(sup => {
                    const company = ensureSupplierCompany(sup.supplierId, sup.supplierName);
                    return (
                      <div key={sup.supplierId} className="cart-new-sig-box">
                        <div>AUTHORIZED SUPPLIER SIGNATURE</div>
                        <div><strong>{company.name}</strong></div>
                        <div className="sig-line"></div>
                        <div>Date: {new Date().toLocaleDateString('en-GB')}</div>
                      </div>
                    );
                  })}
                  <div className="cart-new-sig-box">
                    <div>BUYER'S ACKNOWLEDGMENT</div>
                    <div><strong>{buyer?.name || '-'}</strong></div>
                    <div className="sig-line"></div>
                    <div>Date: {new Date().toLocaleDateString('en-GB')}</div>
                  </div>
                </div>

                <div className="cart-new-actions">
                  <button onClick={() => { void confirmOrder(); }} disabled={isCalculating || isPlacingOrder || (cartDetails.minOrderEnabled && cartDetails.belowMinOrder)}>
                     Place Order
                  </button>
                  <button onClick={handlePrintProforma}> Add to Cart & Review</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderHome = () => {
    if (isMobile) return renderHomeMobile();
    const stats = {
      totalMaterials: materials.length,
      totalCompanies: companies.length,
      totalOrders: orders.length,
      avgRating: (materials.reduce((s, m) => s + (m.rating || 0), 0) / materials.length).toFixed(1) || '4.5'
    };
    return (
      <main className="main-content">
        <section className="home-hero glass">
          <div className="hero-badge">1 Ethiopian Supply Chain Platform</div>
          <h1>Welcome to Ethio-Supply Chain Optimization Network</h1>
          <p>Connecting verified suppliers with buyers across Ethiopia</p>
          <div className="search-center">
            <form onSubmit={(e) => { e.preventDefault(); navigateTo('search-materials'); }}>
              <div className="search-center-input"><input type="text" className="search-input" placeholder="Search products..." value={formData.searchQuery} onChange={(e) => setFormData(prev => ({ ...prev, searchQuery: e.target.value }))} /><button type="submit" className="search-center-btn"> Search</button></div>
            </form>
          </div>
          <div className="cta-buttons">
            {currentUser ? (
              <>
                {currentUser.userType === 'company' ? <button className="btn btn-primary" onClick={() => navigateTo('company-dashboard')}> Dashboard</button> : <button className="btn btn-primary" onClick={() => navigateTo('search-materials')}> Find Products</button>}
                <button className="btn btn-secondary" onClick={() => setShowSupplierMap(true)}>- Supplier Map</button>
              </>
            ) : (
              <>
                <button className="btn btn-primary" onClick={() => navigateTo('register')}> Get Started</button>
                <button className="btn btn-secondary" onClick={() => navigateTo('login')}> Login</button>
              </>
            )}
          </div>
        </section>
        <div className="stats-grid">
          <div className="stat-card glass"><div className="stat-icon"></div><div className="stat-value">{stats.totalMaterials}+</div><div className="stat-label">Products</div></div>
          <div className="stat-card glass"><div className="stat-icon"></div><div className="stat-value">{stats.totalCompanies}</div><div className="stat-label">Suppliers</div></div>
          <div className="stat-card glass"><div className="stat-icon"></div><div className="stat-value">{stats.totalOrders}</div><div className="stat-label">Orders</div></div>
          <div className="stat-card glass"><div className="stat-icon"></div><div className="stat-value">{stats.avgRating}/5</div><div className="stat-label">Rating</div></div>
        </div>
        <h2 className="section-title"> New in E-SCON</h2>
        <div className="home-modules">
          <button type="button" className="home-module marketplace" onClick={() => navigateTo('marketplace')}>
            <span className="home-module-icon"></span>
            <span className="home-module-body">
              <strong>Marketplace</strong>
              <small>Search {materials.length} products from {companies.length} verified suppliers, compare prices and order in one place.</small>
            </span>
            <span className="home-module-cta">Browse </span>
          </button>
          <button type="button" className="home-module analytics" onClick={() => navigateTo('analytics')}>
            <span className="home-module-icon"></span>
            <span className="home-module-body">
              <strong>Analytics &amp; Insights</strong>
              <small>Live KPIs, revenue trends, category charts, price forecasts and CSV export  scoped to your role.</small>
            </span>
            <span className="home-module-cta">View report </span>
          </button>
          <button type="button" className="home-module copilot" onClick={() => openCopilot('Give me an executive summary')}>
            <span className="home-module-icon">-</span>
            <span className="home-module-body">
              <strong>Copilot AI</strong>
              <small>Ask plain-language questions about orders, stock, suppliers and prices. Answers come from your live data.</small>
            </span>
            <span className="home-module-cta">Ask now </span>
          </button>
          <button
            type="button"
            className="home-module transport"
            onClick={() => currentUser?.userType === 'transporter' ? navigateTo('transporter-dashboard') : openInfo('transport')}
          >
            <span className="home-module-icon"></span>
            <span className="home-module-body">
              <strong>Transport network</strong>
              <small>Verified transport companies receive confirmed delivery requests, dispatch their fleet and build a delivery record.</small>
            </span>
            <span className="home-module-cta">{currentUser?.userType === 'transporter' ? 'Open dashboard ' : 'Learn more '}</span>
          </button>
        </div>
        <h2 className="section-title"> Key Features</h2>
        <div className="features-grid">
          <div className="feature-card glass"><div className="feature-icon">-</div><h3>AI Price Forecasting</h3><p>Predict future prices using ML</p></div>
          <div className="feature-card glass"><div className="feature-icon">-</div><h3>GIS Supplier Mapping</h3><p>Interactive map with cost calculation</p></div>
          <div className="feature-card glass"><div className="feature-icon"></div><h3>Logistics Optimization</h3><p>Smart routing & cost minimization</p></div>
          <div className="feature-card glass"><div className="feature-icon"></div><h3>Business Compliance</h3><p>Full TIN & VAT support</p></div>
          <div className="feature-card glass"><div className="feature-icon"></div><h3>Dedicated Transporters</h3><p>Dispatch, fleet, drivers & proof of delivery</p></div>
          <div className="feature-card glass"><div className="feature-icon">+/-</div><h3>Every Device</h3><p>Responsive phone, tablet and desktop layouts</p></div>
        </div>
      </main>
    );
  };

  const renderLogin = () => {
    const selectedUser = findLoginUser(users, formData.selectedUser, '');
    const isLocked = selectedUser ? isUserLocked(selectedUser) : false;
    return (
      <main className="main-content">
        <div className="auth-container">
          <div className="auth-card glass">
            <div className="auth-header"><span className="auth-icon"></span><h2>Welcome Back</h2><p>Sign in with the e-mail address registered with E-SCON.</p></div>
            <div className="auth-body">
              <form onSubmit={handleLogin}>
                <div className="form-group"><label className="form-label" htmlFor="login-email"> Email</label><input id="login-email" type="email" className="form-input" name="selectedUser" value={formData.selectedUser} onChange={handleDatalistInputChange} autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" required disabled={isLocked} /></div>
                <div className="form-group"><label className="form-label" htmlFor="login-password"> Password</label><input id="login-password" type="password" className="form-input" name="loginPassword" value={formData.loginPassword} onChange={handleInputChange} autoComplete="current-password" required disabled={isLocked} /></div>
                {isLocked && <p className="auth-locked" role="status">This account is temporarily locked. Try again in a moment.</p>}
                <button type="submit" className="btn-submit" disabled={isLocked}> Login</button>
              </form>
              <div className="text-center"><p>Don't have an account? <button className="link-btn" onClick={() => navigateTo('register')}>Register here</button></p></div>
            </div>
          </div>
        </div>
      </main>
    );
  };

  const renderRegister = () => (
    <main className="main-content">
      <div className="auth-container">
        <div className="auth-card glass">
          <div className="auth-header"><span className="auth-icon"></span><h2>Welcome  Create Account</h2><p>Join E-SCON Platform</p></div>
          <div className="auth-body">
            <div className="auth-tabs"><button className={'auth-tab ' + (formData.registerUserType === 'customer' ? 'active' : '')} onClick={() => switchUserType('customer')}> Customer</button><button className={'auth-tab ' + (formData.registerUserType === 'company' ? 'active' : '')} onClick={() => switchUserType('company')}> Supplier</button><button className={'auth-tab ' + (formData.registerUserType === 'transporter' ? 'active' : '')} onClick={() => switchUserType('transporter')}> Transporter</button></div>
            <form onSubmit={handleRegister}>
              {formData.registerUserType !== 'customer' && (<>
                <div className="form-group"><label className="form-label"> {formData.registerUserType === 'transporter' ? 'Transport Company Name' : 'Company Name'} *</label><input type="text" className="form-input" name="registerCompanyName" value={formData.registerCompanyName} onChange={handleInputChange} required /></div>
                <div className="form-row"><div className="form-group"><label className="form-label"> TIN Number *</label><input type="text" className="form-input" name="tinNumber" value={formData.tinNumber} onChange={handleInputChange} required /></div><div className="form-group"><label className="form-label"> Business License *</label><input type="text" className="form-input" name="businessLicense" value={formData.businessLicense} onChange={handleInputChange} required /></div></div>
                {formData.registerUserType === 'transporter' && (<div className="form-row"><div className="form-group"><label className="form-label"> Transport Licence Number</label><input type="text" className="form-input" name="registerLicenseNumber" value={formData.registerLicenseNumber} onChange={handleInputChange} /></div><div className="form-group"><label className="form-label">- Service Areas</label><input type="text" className="form-input" name="registerServiceAreas" value={formData.registerServiceAreas} onChange={handleInputChange} placeholder="Addis Ababa, Adama, Hawassa" /></div></div>)}
                <div className="form-group"><label className="checkbox-label"><input type="checkbox" name="vatRegistered" checked={formData.vatRegistered} onChange={handleInputChange} /> ... VAT Registered</label></div>
                {formData.vatRegistered && <div className="form-group"><label className="form-label">VAT Number</label><input type="text" className="form-input" name="vatNumber" value={formData.vatNumber} onChange={handleInputChange} /></div>}
              </>)}
              <div className="form-row"><div className="form-group"><label className="form-label"> Full Name *</label><input type="text" className="form-input" name="registerFullName" value={formData.registerFullName} onChange={handleInputChange} required /></div><div className="form-group"><label className="form-label"> Email *</label><input type="email" className="form-input" name="registerEmail" value={formData.registerEmail} onChange={handleInputChange} required /></div></div>
              <div className="form-row"><div className="form-group"><label className="form-label"> Password *</label><input type="password" className="form-input" name="registerPassword" value={formData.registerPassword} onChange={handleInputChange} required /></div><div className="form-group"><label className="form-label"> Phone *</label><input type="tel" className="form-input" name="registerPhone" value={formData.registerPhone} onChange={handleInputChange} required /></div></div>
              <div className="form-group"><label className="form-label"> Address *</label><input type="text" className="form-input" name="registerAddress" value={formData.registerAddress} onChange={handleInputChange} required /></div>
              <div className="form-group"><label className="form-label"> City *</label><select className="form-select" name="registerCity" value={formData.registerCity} onChange={handleInputChange} required><option value="">Select</option>{ETHIOPIAN_CITIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
              <div className="form-group"><label className="checkbox-label"><input type="checkbox" required /> ... I agree to Ethiopian Trade Regulations</label></div>
              <button type="submit" className="btn-submit"> Create Account</button>
            </form>
            <div className="text-center"><p>Already have an account? <button className="link-btn" onClick={() => navigateTo('login')}>Login here</button></p></div>
          </div>
        </div>
      </div>
    </main>
  );

  const renderCompanyDashboard = () => {
    if (isMobile) return renderMobileDashboard(true);
    if (!currentUser || currentUser.userType !== 'company') return <main className="main-content"><div className="alert alert-danger">  Access denied.</div></main>;
    const company = getCompanyByUserId(currentUser.id);
    const companyMaterials = materials.filter(m => m.companyId === company?.id);
    const stats = calculateStats();
    // A supplier always sees the full picture of their own stock: how many units
    // are on hand, what they are worth, and which lines need restocking.
    const stockSummary = {
      units: companyMaterials.reduce((sum, m) => sum + (m.quantity || 0), 0),
      value: companyMaterials.reduce((sum, m) => sum + (m.quantity || 0) * m.price, 0),
      low: companyMaterials.filter(m => m.quantity > 0 && m.quantity <= LOW_STOCK_THRESHOLD).length,
      out: companyMaterials.filter(m => (m.quantity || 0) <= 0).length,
    };
    return (
      <main className="main-content">
        <div className="dashboard-header dashboard-header-supplier">
          <div className="dashboard-title"><span className="title-icon"></span><h1>{welcomeTitle('Supplier Dashboard')}</h1></div>
          <p className="dashboard-supplier-name">{company?.name}</p>
        </div>
        <div className="dashboard-grid">
          <div className="dashboard-card glass"><div className="card-icon"></div><div className="stat-value">{companyMaterials.length}</div><div className="stat-label">Products</div></div>
          <div className="dashboard-card glass"><div className="card-icon"></div><div className="stat-value">{stats.totalOrders}</div><div className="stat-label">Orders</div></div>
          <div className="dashboard-card glass"><div className="card-icon">3</div><div className="stat-value">{stats.pendingOrders}</div><div className="stat-label">Pending</div></div>
          <div className="dashboard-card glass"><div className="card-icon"></div><div className="stat-value">{formatCurrency(stats.totalRevenue)}</div><div className="stat-label">Revenue</div></div>
        </div>
        <div className="card glass stock-summary-card">
          <div className="card-header"><h3> My stock</h3><span className="stock-summary-hint">Visible to you only  customers never see stock levels</span></div>
          <div className="stock-summary-grid">
            <div className="stock-summary-tile"><span className="stock-tile-icon"></span><strong>{stockSummary.units}</strong><small>Units in stock</small></div>
            <div className="stock-summary-tile"><span className="stock-tile-icon"></span><strong>{formatCurrency(stockSummary.value)}</strong><small>Stock value</small></div>
            <div className={'stock-summary-tile' + (stockSummary.low > 0 ? ' warn' : '')}><span className="stock-tile-icon"> </span><strong>{stockSummary.low}</strong><small>Low stock ( {LOW_STOCK_THRESHOLD})</small></div>
            <div className={'stock-summary-tile' + (stockSummary.out > 0 ? ' danger' : '')}><span className="stock-tile-icon"></span><strong>{stockSummary.out}</strong><small>Out of stock</small></div>
          </div>
        </div>
        <div className="card glass"><div className="card-header"><h3> Your Products</h3><button className="btn btn-primary" onClick={() => navigateTo('add-material')}>- Add Product</button><button className="btn btn-secondary" onClick={handleExportMaterials}> Export</button></div>
          <ScrollableTable minWidth="1000px">
            <table className="data-table"><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Unit</th><th>In Stock</th><th>Stock Status</th><th>Stock Value</th><th>Rating</th><th>Actions</th></tr></thead><tbody>
              {companyMaterials.map(m => {
                const inStock = (m.quantity || 0) > 0;
                const isLow = inStock && m.quantity <= LOW_STOCK_THRESHOLD;
                return (
                <tr key={m.id}>
                  <td className="product-cell">
                    {renderProductImage(m.images, m.category, 'sm')}
                    <div className="product-cell-info"><strong>{m.name}</strong>{m.brand && <small>{m.brand}</small>}</div>
                  </td>
                  <td>{m.category}</td>
                  <td className="price-cell">{formatCurrency(m.price)}</td>
                  <td>{m.unit}</td>
                  <td className="stock-cell"><strong>{m.quantity}</strong> {m.unit}</td>
                  <td>
                    {!inStock
                      ? <span className="stock-chip stock-chip-out"> Out of stock</span>
                      : isLow
                        ? <span className="stock-chip stock-chip-low">  Low stock</span>
                        : <span className="stock-chip stock-chip-in">... In stock</span>}
                  </td>
                  <td className="stock-cell">{formatCurrency((m.quantity || 0) * m.price)}</td>
                  <td> {m.rating || 'N/A'}</td>
                  <td>
                    <button className="btn-icon" title="View details" onClick={() => setSelectedMaterial(m)}></button>
                    <button className="btn-icon edit" title="Edit product" onClick={() => handleEditMaterial(m)}></button>
                    <button className="btn-icon danger" title="Delete product" onClick={() => handleDeleteMaterial(m.id)}>-</button>
                  </td>
                </tr>
                );
              })}
            </tbody></table>
          </ScrollableTable>
        </div>
        <button className="btn btn-secondary" onClick={handleEditCompany}> Edit Company Profile</button>
      </main>
    );
  };

  // ---------- Customer workflow support ----------
  const refreshCatalog = async () => {
    try {
      const rows = await fetchCloudChanges();
      rows.forEach(row => applyCloudRow(row.key, row.data));
    } catch (error) {
      console.warn('Catalogue refresh could not reach the cloud', error);
    }
    setMaterials(readCollection<Material[]>('materials', materials));
    setCompanies(readCollection<Company[]>('companies', companies));
  };

  const estimateWorkflowDelivery = async (
    companyId: string,
    origin?: { lat: number; lng: number }
  ): Promise<DeliveryEstimate | null> => {
    const company = getCompanyById(companyId);
    if (!company) return null;
    let buyerOrigin = origin;
    if (!buyerOrigin && !hasUserCoordinates(currentUser)) {
      buyerOrigin = (await refreshCurrentLocation()) ?? undefined;
    }
    const buyerForEstimate = buyerOrigin && currentUser
      ? { ...currentUser, lat: buyerOrigin.lat, lng: buyerOrigin.lng }
      : currentUser;
    if (!buyerForEstimate || !hasUserCoordinates(buyerForEstimate)) return null;
    const buyerCoords = buyerOrigin!;
    let supplierPoint: { lat: number; lng: number } | null =
      Number.isFinite(company.lat) && Number.isFinite(company.lng) && (company.lat !== 0 || company.lng !== 0)
        ? { lat: company.lat as number, lng: company.lng as number }
        : null;
    if (!supplierPoint) {
      supplierPoint = await geocodeAddress(company.location || '', company.city);
    }
    if (!supplierPoint) {
      const center = CITY_CENTERS[company.city] || CITY_CENTERS['Addis Ababa'];
      supplierPoint = center ? { lat: center.lat, lng: center.lng } : null;
    }
    if (!supplierPoint) return null;
    try {
      const distanceKm = roundKm(await calculateDistance(
        supplierPoint.lat, supplierPoint.lng, buyerCoords.lat, buyerCoords.lng
      ));
      const supplierRates = materials
        .filter(material => material.companyId === companyId && material.delivery?.offered)
        .map(material => material.delivery as MaterialDelivery);
      const supplierFee = supplierRates.length > 0
        ? Math.max(...supplierRates.map(rate => (rate.startFee || 0) + (rate.perKm || 0) * distanceKm))
        : null;
      const platformFee = supplierFee === null
        ? await computeDeliveryFee({
            supplierLat: supplierPoint.lat,
            supplierLng: supplierPoint.lng,
            customerLat: buyerCoords.lat,
            customerLng: buyerCoords.lng,
            customerCity: currentUser?.city || null,
            weightTons: 0.001,
            orderSubtotal: 0,
            distanceKm,
            settings: systemSettings,
          })
        : 0;
      return {
        distanceKm,
        durationMin: Math.max(10, Math.round((distanceKm / 35) * 60)),
        transportCost: Math.round((supplierFee ?? platformFee) * 100) / 100,
        origin: { lat: buyerCoords.lat, lng: buyerCoords.lng },
        destination: supplierPoint,
      };
    } catch (error) {
      console.warn('Workflow delivery estimate failed', error);
      return null;
    }
  };

  const prepareWorkflowOrder = async (selections: WorkflowSelection[]): Promise<CartItem[] | null> => {
    if (!currentUser || currentUser.userType !== 'customer') {
      showAlert('Please login as a customer to place an order.', 'danger');
      return null;
    }
    let staged: CartItem[] = [];
    for (const selection of selections) {
      const material = getMaterialById(selection.materialId);
      const company = material ? getCompanyById(material.companyId) : null;
      if (!material || !company) {
        showAlert('One of the selected items is no longer available.', 'danger');
        return null;
      }
      let distanceKm = selection.distanceKm;
      if (distanceKm === undefined && hasUserCoordinates(currentUser)) {
        try {
          distanceKm = roundKm(await calculateDistance(
            company.lat, company.lng, currentUser.lat, currentUser.lng
          ));
        } catch {
          distanceKm = undefined;
        }
      }
      const next = stageCartLine(
        staged, material, selection.quantity, selection.includeDelivery,
        company.name, 'set', distanceKm
      );
      if (!next) {
        showAlert('All items in one order must come from the same supplier.', 'danger');
        return null;
      }
      staged = next;
    }
    setCart(staged);
    repricedCart.current = '';
    return staged;
  };

  const submitWorkflowOrder = async (
    lines: CartItem[],
    method: WorkflowPaymentMethod,
    delivery?: WorkflowDeliveryDetails
  ): Promise<OrderReceipt | null> =>
    confirmOrder(lines, true, undefined, { paymentMethod: method, navigateAfter: false, delivery });

  const getLiveGpsPosition = (transporterId: string): LiveGpsPosition | null =>
    readCollection<LiveGpsPosition | null>(`transporter_gps_${transporterId}`, null);

  // ---------- v7 role workspaces (spec 2-4) ----------
  // Shared props: every workspace gets the same platform data and the same
  // handlers, so a mutation from any menu goes through the existing single
  // source of truth in this component.
  const workspaceProps = {
    user: currentUser as User,
    users,
    companies,
    materials,
    orders,
    reviews,
    notifications,
    wallets,
    transactions,
    transporterProfiles,
    settings: systemSettings,
    projects,
    setProjects,
    rfqs,
    setRfqs,
    quotations,
    setQuotations,
    complaints,
    setComplaints,
    platform,
    setPlatform,
    audit,
    logEvent,
    cart,
    compare: compareItems,
    onUpdateCartQty: updateCartQuantity,
    onRemoveFromCart: removeFromCart,
    onClearCart: () => clearCart(),
    onSection: setWorkspaceSection,
    onNotify: showAlert,
    onNavigate: navigateTo,
    onBroadcast: broadcastNotification,
    onUpdateOrderStatus: handleUpdateOrderStatus,
    onUpdateUser: (account: User) => handleAdminUpdateUser(account, true),
    onDeleteUser: handleAdminDeleteUser,
    onUpdateCompany: (company: Company) => setCompanies(prev => prev.map(item => (item.id === company.id ? company : item))),
    onUpdateTransporterProfile: (profile: TransporterProfile) => handleSaveTransporterProfile(profile),
    onDeleteCompany: handleAdminDeleteCompany,
    onUpdateMaterial: (material: Material) => {
      if (!canEditMaterial(material, currentUser, companies)) {
        showAlert('You can only update products belonging to your own supplier account.', 'danger');
        return;
      }
      setMaterials(prev => prev.map(item => (item.id === material.id ? material : item)));
    },
    onDeleteMaterial: handleDeleteMaterial,
    onEditMaterial: handleAdminEditMaterial,
    onAdminEditCompany: handleAdminEditCompany,
    onAddProduct: () => navigateTo('add-material'),
    onAddSupplier: handleAdminAddSupplier,
    onEditCompany: handleEditCompany,
    onOpenMap: handleOpenMapWithRoute,
    onOpenProduct: setSelectedMaterial,
    onCheckout: handleCheckout,
    onAddToCart: (material: Material, quantity: number) => addToCart(material, quantity, true),
    onRefreshCatalog: refreshCatalog,
    onPrepareWorkflowOrder: prepareWorkflowOrder,
    onSubmitWorkflowOrder: submitWorkflowOrder,
    onEstimateDelivery: estimateWorkflowDelivery,
    onGetLiveGps: getLiveGpsPosition,
    onToggleCompare: toggleCompare,
    onSaveMyLocation: () => setShowMyLocationPicker(true),
    onOpenMessages: () => setShowNotifications(true),
    onReview: submitReview,
    onSendMessage: sendWorkspaceMessage,
    onEditSettings: () => navigateTo('settings'),
    onOpenDataCenter: () => setShowDataCenter(true),
    onOpenWallet: () => setShowWallet(true),
  };

  const workspaceDenied = (
    <main className="main-content">
      <div className="alert alert-danger">  {t('Access denied')}. {t('Sign in to a verified account and open role-specific functions.')}</div>
    </main>
  );

  const renderAdminWorkspace = () =>
    currentUser?.userType === 'admin'
      ? <AdminWorkspace {...workspaceProps} section={workspaceSection} />
      : workspaceDenied;

  const renderSupplierWorkspace = () =>
    currentUser?.userType === 'company'
      ? <SupplierWorkspace {...workspaceProps} section={workspaceSection} />
      : workspaceDenied;

  const renderCustomerWorkspace = () =>
    currentUser?.userType === 'customer'
      ? <CustomerWorkspace {...workspaceProps} section={workspaceSection} />
      : workspaceDenied;

  const renderGuestWorkspace = () => (
    <GuestWorkspace
      section={workspaceSection}
      companies={companies}
      materials={materials}
      reviews={reviews}
      onSection={setWorkspaceSection}
      onNavigate={navigateTo}
      onOpenProduct={setSelectedMaterial}
    />
  );

  const renderSupplierDirectory = () => (
    <SupplierDirectory
      companies={companies}
      materials={materials}
      reviews={reviews}
      onOpenMap={handleOpenMapWithRoute}
      onOpenProduct={setSelectedMaterial}
      onLogin={() => navigateTo('login')}
      onRegister={() => navigateTo('register')}
      onOpenMarketplace={() => navigateTo('marketplace')}
    />
  );

  const renderTransporterDashboard = () => {
    if (!currentUser || currentUser.userType !== 'transporter') {
      return <main className="main-content"><div className="alert alert-danger">  Access denied.</div></main>;
    }
    const profile = transporterProfileFor(currentUser.id) || createTransporterProfile(currentUser, {
      tinNumber: currentUser.tinNumber,
    });
    return (
      <TransporterDashboard
        user={currentUser}
        profile={profile}
        orders={orders}
        materials={materials}
        companies={companies}
        onSaveProfile={handleSaveTransporterProfile}
        onClaimJob={orderId => { void handleClaimTransportJob(orderId); }}
        onAdvanceJob={handleAdvanceTransportJob}
        onAssignAsset={handleAssignTransportAsset}
        onOpenMap={() => setShowSupplierMap(true)}
        onOpenOrders={() => navigateTo('orders')}
        onNotify={showAlert}
        section={workspaceSection}
        onSection={setWorkspaceSection}
      />
    );
  };

  const renderCustomerDashboard = () => {
    if (isMobile) return renderMobileDashboard(false);
    if (!currentUser || currentUser.userType !== 'customer') return <main className="main-content"><div className="alert alert-danger">  Access denied.</div></main>;
    const userOrders = orders.filter(o => o.customerId === currentUser.id);
    const stats = calculateStats();
    return (
      <main className="main-content">
        <div className="dashboard-header"><div className="dashboard-title"><span className="title-icon"></span><h1>{welcomeTitle('Customer Dashboard')}</h1></div><p> {currentUser.address || currentUser.city}</p></div>
        <div className="dashboard-grid">
          <div className="dashboard-card glass"><div className="card-icon"></div><div className="stat-value">{stats.totalOrders}</div><div className="stat-label">Orders</div></div>
          <div className="dashboard-card glass"><div className="card-icon">3</div><div className="stat-value">{stats.pendingOrders}</div><div className="stat-label">Pending</div></div>
          <div className="dashboard-card glass"><div className="card-icon">...</div><div className="stat-value">{stats.deliveredOrders}</div><div className="stat-label">Delivered</div></div>
          <div className="dashboard-card glass"><div className="card-icon"></div><div className="stat-value">{formatCurrency(stats.totalRevenue)}</div><div className="stat-label">Spent</div></div>
        </div>
        <div className="card glass">
          <div className="card-header">
            <h3> My Location</h3>
            <button className="btn btn-primary" onClick={() => setShowMyLocationPicker(true)}>- Edit / use current location</button>
          </div>
          <p className="my-location-text">
            {currentUser.address || 'No address'}, {currentUser.city || 'No city'} - {Number.isFinite(currentUser.lat) && Number.isFinite(currentUser.lng) ? `Lat ${Number(currentUser.lat).toFixed(5)}, Lng ${Number(currentUser.lng).toFixed(5)}` : 'location not set  tap to pin it'}
          </p>
          <small className="my-location-hint">Every delivery distance is calculated from this point. Update it whenever you move.</small>
        </div>
        <div className="card glass"><div className="card-header"><h3> Recent Orders</h3><button className="btn btn-primary" onClick={() => navigateTo('search-materials')}> Find Products</button></div>
          <ScrollableTable minWidth="800px">
            <table className="data-table"><thead><tr><th>Order ID</th><th>Product</th><th>Quantity</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead><tbody>
              {userOrders.slice(0,5).map(order => {
                const m = getMaterialById(order.materialId);
                return (
                  <tr key={order.id}>
                    <td>{order.id}</td>
                    <td>{m?.name}</td>
                    <td>{order.quantity}</td>
                    <td className="price-cell">{formatCurrency(order.totalAmount)}</td>
                    <td>{orderWorkflowLabel(order)}</td>
                    <td>{formatDate(order.orderDate)}</td>
                  </tr>
                );
              })}
            </tbody></table>
          </ScrollableTable>
        </div>
      </main>
    );
  };

  // Pricing and specification fields that used to be hard-coded in the add /
  // edit handlers. Exposing them here means a supplier can change every value
  // without editing source code.
  const renderMaterialDetailFields = () => (
    <div className="delivery-terms">
      <div className="form-row">
        <div className="form-group"><label> Profit margin (%)</label><input type="number" className="form-input" name="materialProfitMargin" value={formData.materialProfitMargin} onChange={handleInputChange} min="0" step="0.1" /></div>
        <div className="form-group"><label> Transport estimate (ETB)</label><input type="number" className="form-input" name="materialTransportCost" value={formData.materialTransportCost} onChange={handleInputChange} min="0" step="0.01" /></div>
      </div>
      <div className="form-row">
        <div className="form-group"><label>- Weight per unit (tonnes)</label><input type="number" className="form-input" name="materialWeightPerUnit" value={formData.materialWeightPerUnit} onChange={handleInputChange} min="0.001" step="0.001" /></div>
        <div className="form-group"><label>- Model</label><input type="text" className="form-input" name="materialModel" value={formData.materialModel} onChange={handleInputChange} /></div>
      </div>
      <div className="form-row">
        <div className="form-group"><label>- Packed weight</label><input type="text" className="form-input" name="materialWeight" value={formData.materialWeight} onChange={handleInputChange} placeholder="e.g. 50 kg" /></div>
        <div className="form-group"><label> Dimensions</label><input type="text" className="form-input" name="materialDimensions" value={formData.materialDimensions} onChange={handleInputChange} placeholder="e.g. 120 - 80 - 60 cm" /></div>
      </div>
      <div className="form-row">
        <div className="form-group"><label>... Grade</label><input type="text" className="form-input" name="materialGrade" value={formData.materialGrade} onChange={handleInputChange} /></div>
        <div className="form-group"><label> Origin</label><input type="text" className="form-input" name="materialOrigin" value={formData.materialOrigin} onChange={handleInputChange} /></div>
      </div>
      <div className="form-group"><label> Certifications <small className="form-hint">(comma separated)</small></label><input type="text" className="form-input" name="materialCertifications" value={formData.materialCertifications} onChange={handleInputChange} placeholder="e.g. ISO 9001, CE" /></div>
    </div>
  );

  const renderAddMaterial = () => {
    if (currentUser?.userType !== 'company') {
      const isAdmin = currentUser?.userType === 'admin';
      return (
        <main className="main-content">
          <div className="admin-settings glass">
            <h2> Products belong to suppliers</h2>
            <p>
              {isAdmin
                ? 'Administrators onboard suppliers; the supplier account then publishes its own products.'
                : 'Sign in with a supplier account to list products in the marketplace.'}
            </p>
            {isAdmin ? (
              <button type="button" className="btn btn-primary" onClick={handleAdminAddSupplier}>
                - Add Supplier
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => navigateTo(currentUser ? 'marketplace' : 'login')}>
                {currentUser ? ' Browse Marketplace' : ' Sign In'}
              </button>
            )}
          </div>
        </main>
      );
    }
    return (
    <main className="main-content"><div className="form-container glass"><h2>{welcomeTitle('Add New Product')}</h2>
      <form onSubmit={handleAddMaterial}>
        <div className="form-group"><label> Product Name *</label><input type="text" className="form-input" name="materialName" value={formData.materialName} onChange={handleInputChange} required /></div>
        <div className="form-row"><div className="form-group"><label> Category *</label><select className="form-select" name="materialCategory" value={formData.materialCategory} onChange={handleInputChange} required><option value="">Select</option>{DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}</select></div><div className="form-group"><label> Unit *</label><input type="text" className="form-input" name="materialUnit" value={formData.materialUnit} onChange={handleInputChange} required list="unitList" /><datalist id="unitList">{MEASUREMENT_UNITS.map(u => <option key={u} value={u} />)}</datalist></div></div>
        <div className="form-row"><div className="form-group"><label>Base Price (ETB) *</label><input type="number" className="form-input" name="materialPrice" value={formData.materialPrice} onChange={handleInputChange} required step="0.01" /></div><div className="form-group"><label> Quantity *</label><input type="number" className="form-input" name="materialQuantity" value={formData.materialQuantity} onChange={handleInputChange} required /></div></div>
        <div className="form-row"><div className="form-group"><label> Min Order <small className="form-hint">(optional  defaults to 1)</small></label><input type="number" className="form-input" name="materialMinOrder" value={formData.materialMinOrder} onChange={handleInputChange} min="1" placeholder="1" /></div><div className="form-group"><label>- Brand</label><input type="text" className="form-input" name="materialBrand" value={formData.materialBrand} onChange={handleInputChange} /></div></div>
        <div className="form-group"><label> Description *</label><textarea className="form-textarea" name="materialDescription" value={formData.materialDescription} onChange={handleInputChange} required rows={4} /></div>
        {renderMaterialDetailFields()}
        {renderDeliveryTermsFields()}
        {renderMaterialImageUploader()}
        <div className="form-actions"><button type="submit" className="btn-submit">... Add Product</button><button type="button" className="btn-secondary" onClick={() => navigateTo('company-dashboard')}> Cancel</button></div>
      </form>
    </div></main>
    );
  };

  const renderEditMaterial = () => (
    <main className="main-content"><div className="form-container glass"><h2>{welcomeTitle('Edit Product')}</h2>
      <form onSubmit={handleUpdateMaterial}>
        <div className="form-group"><label> Product Name *</label><input type="text" className="form-input" name="materialName" value={formData.materialName} onChange={handleInputChange} required /></div>
        <div className="form-row"><div className="form-group"><label> Category *</label><select className="form-select" name="materialCategory" value={formData.materialCategory} onChange={handleInputChange} required><option value="">Select</option>{DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}</select></div><div className="form-group"><label> Unit *</label><input type="text" className="form-input" name="materialUnit" value={formData.materialUnit} onChange={handleInputChange} required list="unitList" /><datalist id="unitList">{MEASUREMENT_UNITS.map(u => <option key={u} value={u} />)}</datalist></div></div>
        <div className="form-row"><div className="form-group"><label>Base Price (ETB) *</label><input type="number" className="form-input" name="materialPrice" value={formData.materialPrice} onChange={handleInputChange} required step="0.01" /></div><div className="form-group"><label> Quantity *</label><input type="number" className="form-input" name="materialQuantity" value={formData.materialQuantity} onChange={handleInputChange} required /></div></div>
        <div className="form-row"><div className="form-group"><label> Min Order <small className="form-hint">(optional  defaults to 1)</small></label><input type="number" className="form-input" name="materialMinOrder" value={formData.materialMinOrder} onChange={handleInputChange} min="1" placeholder="1" /></div><div className="form-group"><label>- Brand</label><input type="text" className="form-input" name="materialBrand" value={formData.materialBrand} onChange={handleInputChange} /></div></div>
        <div className="form-group"><label> Description *</label><textarea className="form-textarea" name="materialDescription" value={formData.materialDescription} onChange={handleInputChange} required rows={4} /></div>
        {renderMaterialDetailFields()}
        {renderDeliveryTermsFields()}
        {renderMaterialImageUploader()}
        <div className="form-actions"><button type="submit" className="btn-submit">... Update</button><button type="button" className="btn-secondary" onClick={handleCancelMaterialEdit}>Cancel</button></div>
      </form>
    </div></main>
  );

  const renderSearchMaterials = () => {
    // Decide what to display:
    // If search has been performed (isSearchPerformed true), show searchResults (even if empty)
    // Else show all materials
    const displayMaterials = isSearchPerformed ? searchResults : materials;

    // Suppliers that actually list products, used by the supplier filter listbox.
    const supplierOptions = companies
      .filter(company => materials.some(material => material.companyId === company.id))
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name));
    const activeSupplierName = formData.searchSupplier !== 'all'
      ? supplierOptions.find(company => company.id === formData.searchSupplier)?.name
      : undefined;

    return (
      <main className="main-content">
        <div className="search-hero glass">
          <div className="search-hero-heading">
            <img className="search-hero-logo" src={ESCON_LOGO} alt="E-SCON logo" />
            <div className="search-hero-heading-copy">
              <span className="search-hero-eyebrow">🏪 E-SCON Marketplace</span>
              <h1>{welcomeTitle('Find Products')}</h1>
              <p>🔎 Compare verified supplier prices, stock and road distance.</p>
            </div>
          </div>
          <form onSubmit={handleSearch} className="search-form">
            <div className="search-input-group">
              <input type="text" className="search-input-large" placeholder="🔎 Search products, suppliers or brands..." aria-label="Search products" name="searchQuery" value={formData.searchQuery} onChange={handleInputChange} />
              <button type="submit" className="search-btn">🔎 Search</button>
            </div>
            <div className="search-filters">
              <select className="filter-select" name="searchCategory" value={formData.searchCategory} onChange={handleInputChange} aria-label="Filter by department">
                <option value="all">🏷️ All departments</option>
                {DEPARTMENTS.map(d => <option key={d} value={d}>{productCategoryEmoji(d)} {d}</option>)}
              </select>
              <select className="filter-select" name="searchSupplier" value={formData.searchSupplier} onChange={handleInputChange} aria-label="Filter by supplier">
                <option value="all">🏢 All suppliers</option>
                {supplierOptions.map(company => (
                  <option key={company.id} value={company.id}>🏢 {company.name} - {company.city}</option>
                ))}
              </select>
              <select className="filter-select" name="searchCity" value={formData.searchCity} onChange={handleInputChange} aria-label="Filter by city">
                <option value="all">📍 All cities</option>
                {ETHIOPIAN_CITIES.map(c => <option key={c} value={c}>📍 {c}</option>)}
              </select>
              <input type="number" className="filter-input" placeholder="💰 Max price" aria-label="Maximum price" name="searchMaxPrice" value={formData.searchMaxPrice} onChange={handleInputChange} />
              <select className="filter-select" name="searchSortBy" value={formData.searchSortBy} onChange={handleInputChange} aria-label="Sort products">
                <option value="price_asc">💰 Price: low to high</option>
                <option value="price_desc">💰 Price: high to low</option>
                <option value="rating_desc">⭐ Top rated</option>
                <option value="newest">🆕 Newest</option>
                <option value="nearest">📍 Nearest</option>
              </select>
              <button type="button" className="filter-clear" onClick={clearFilters}>🧹 Clear filters</button>
            </div>
          </form>
        </div>
        <div className="search-results">
          <div className="results-header">
            <h2>
              {isSearchPerformed
                ? `🔎 Search results (${displayMaterials.length})`
                : '📦 All products'}
              {activeSupplierName ? ` - 🏢 ${activeSupplierName}` : ''}
            </h2>
          </div>
          {displayMaterials.length === 0 ? (
            <div className="no-results glass">
              <p>🔍 No products found matching your criteria.</p>
              <p style={{ fontSize: '0.9rem', marginTop: '8px' }}>Try another search term or clear your filters.</p>
              <button type="button" className="btn btn-secondary" onClick={clearFilters}>🧹 Clear filters and start again</button>
            </div>
          ) : isMobile ? (
            <div className="m-search-grid">
              {(displayMaterials as SearchResult[]).map(item => {
                const company = getCompanyById(item.companyId);
                return (
                  <div key={item.id} className="m-search-item">
                    <MobileProductCard
                      material={item}
                      company={company}
                      isInCart={cart.some(c => c.materialId === item.id)}
                      isFav={favorites.includes(item.id)}
                      distanceKm={item.distance}
                      onOpen={() => setSelectedMaterial(item)}
                      onToggleFav={() => toggleFavorite(item.id)}
                      variant="list"
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <ScrollableTable minWidth="1000px">
              <table className="data-table">
                <thead><tr><th className="th-sticky">Product</th><th>Supplier</th><th>City</th><th>Price</th><th>Unit</th>{canSeeStock && <th>Stock</th>}<th>Rating</th><th>Distance</th><th>🛠️ Actions</th></tr></thead>
                <tbody>
                  {(displayMaterials as SearchResult[]).map(item => {
                    const company = getCompanyById(item.companyId);
                    return (
                      <tr
                        key={item.id}
                        className="product-row"
                        onClick={() => {
                          if (company) {
                            handleOpenMapWithRoute(company.id);
                          }
                        }}
                        style={{ cursor: 'pointer' }}
                        title="Click to open the route on the map"
                      >
                        <td className="product-cell td-sticky">
                          {renderProductImage(item.images, item.category, 'sm')}
                          <div className="product-cell-info"><strong>{productCategoryEmoji(item.category)} {item.name}</strong>{item.brand && <small>{item.brand}</small>}</div>
                        </td>
                        <td className="supplier-cell">🏢 {company?.name || 'Unknown'}</td>
                        <td>📍 {company?.city || 'N/A'}</td>
                        <td className="price-cell">💰 {formatCurrency(item.price)}</td>
                        <td>{item.unit}</td>
                        {canSeeStock && (
                          <td className={item.quantity > 0 ? 'in-stock' : 'out-stock'}>{item.quantity > 0 ? `📦 ${item.quantity}` : '🚫 Out'}</td>
                        )}
                        <td>⭐ {item.rating || 'N/A'}</td>
                        <td className="distance-cell">
                          <span className="distance-badge" title={hasUserCoordinates(currentUser) ? 'Road distance from your current location' : 'Set your location to see the road distance'}>
                            📍 {item.distance != null ? `${item.distance.toFixed(1)} km away` : 'Add location'}
                          </span>
                        </td>
                        <td>
                          <div className="product-actions">
                            <button className={'btn-icon product-action ' + (favorites.includes(item.id) ? 'fav-active' : '')} title={favorites.includes(item.id) ? 'Remove from saved items' : 'Save for later'} aria-label={favorites.includes(item.id) ? 'Remove from saved items' : 'Save for later'} onClick={(e) => { e.stopPropagation(); toggleFavorite(item.id); }}>{favorites.includes(item.id) ? '❤️ Saved' : '🤍 Save'}</button>
                            <button className={'btn-icon product-action ' + (compareItems.includes(item.id) ? 'compare-active' : '')} title={compareItems.includes(item.id) ? 'Remove from comparison' : 'Compare this product'} aria-label={compareItems.includes(item.id) ? 'Remove from comparison' : 'Compare this product'} onClick={(e) => { e.stopPropagation(); toggleCompare(item.id); }}>{compareItems.includes(item.id) ? '✅ Comparing' : '⚖️ Compare'}</button>
                            <button className="btn-icon product-action map" title="View supplier route on map" aria-label="View supplier route on map" disabled={!company} onClick={(e) => { e.stopPropagation(); if (company) handleOpenMapWithRoute(company.id); }}>🗺️ Route</button>
                            <button className="btn-icon product-action" title="View product details" aria-label="View product details" onClick={(e) => { e.stopPropagation(); setSelectedMaterial(item); }}>📄 Details</button>
                            <button className="btn-icon product-action contact" title="Call supplier" aria-label="Call supplier" onClick={(e) => { e.stopPropagation(); handleContactSupplier(item.id); }}>📞 Call</button>
                            {currentUser?.userType === 'customer' && (
                              <button className="btn-icon product-action add-to-cart" title="Open product to choose quantity and order" aria-label="Open product to choose quantity and order" onClick={(e) => { e.stopPropagation(); setSelectedMaterial(item); }}>🛒 Order</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ScrollableTable>
          )}
        </div>
      </main>
    );
  };

  const renderOrders = () => {
    if (isMobile) return renderOrdersMobile();
    const isCompany = currentUser?.userType === 'company';
    const isAdmin = currentUser?.userType === 'admin';
    const canManage = isCompany || isAdmin;
    const userOrders = isAdmin ? orders : isCompany ? orders.filter(o => {
      const comp = getCompanyByUserId(currentUser!.id);
      return comp && o.companyId === comp.id;
    }) : orders.filter(o => o.customerId === currentUser?.id);
    const totalValue = userOrders.reduce((s, o) => s + o.totalAmount, 0);
    return (
      <main className="main-content">
        <div className="dashboard-header"><div className="dashboard-title"><span className="title-icon"></span><h1>{welcomeTitle(isAdmin ? 'Platform Orders' : isCompany ? 'Order Management' : 'My Orders')}</h1></div><div className="order-summary"><span> Total: {userOrders.length} orders</span><span>Value: {formatCurrency(totalValue)}</span>{canManage && <button className="btn btn-secondary" onClick={handleExportOrders}> Export</button>}</div></div>
        {userOrders.length === 0 ? <div className="no-orders glass">{isAdmin ? 'No orders on the platform yet' : 'No orders yet'}</div> : (
          <ScrollableTable minWidth="900px">
            <table className="data-table"><thead><tr><th>Order ID</th><th>Product</th>{isAdmin && <th>Buyer</th>}<th>Quantity</th><th>Unit Price</th><th>Transport</th><th>Total</th><th>Status</th><th>Date</th>{canManage && <th>Actions</th>}</tr></thead><tbody>
              {userOrders.map(order => {
                const m = getMaterialById(order.materialId);
                return (
                  <tr key={order.id}>
                    <td>{order.id}</td>
                    <td>{m?.name}</td>
                    {isAdmin && <td>{getUserById(order.customerId)?.name || 'Unknown buyer'}</td>}
                    <td>{order.quantity}</td>
                    <td className="price-cell">{formatCurrency(order.unitPrice)}</td>
                    <td className="price-cell">{formatCurrency(order.transportCost)}</td>
                    <td className="price-cell">{formatCurrency(order.totalAmount)}</td>
                    <td>{orderWorkflowLabel(order)}</td>
                    <td>{formatDate(order.orderDate)}</td>
                    {!canManage && (
                      <td><button className="btn-icon" title="Quick Reorder" onClick={() => handleQuickReorder(order.materialId)}></button></td>
                    )}
                    {canManage && (
                      <td>
                        {(() => {
                          const nextStatus = nextWorkflowStatusForRole(workflowStatusOf(order), currentUser?.userType);
                          return nextStatus ? (
                            <button className="btn-icon success" onClick={() => handleUpdateOrderStatus(order.id, nextStatus)}>
                              Advance: {workflowStatusLabel(nextStatus)}
                            </button>
                          ) : '';
                        })()}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody></table>
          </ScrollableTable>
        )}
      </main>
    );
  };

  const handleMapSupplierProducts = (company: Company): void => {
    setShowSupplierMap(false);
    setAutoRouteSupplierId(company.id);
    navigateTo('search-materials');
    setFormData(prev => ({
      ...prev,
      searchQuery: '',
      searchCategory: 'all',
      searchCity: 'all',
      searchSupplier: company.id,
    }));
  };

  // Products ticked in the map's Available Products list go into the cart in
  // one atomic add, carrying the exact road distance shown by the map so the
  // cart and later checkout price the same delivery result the buyer just saw.
  const handleMapProductsToCart = async (
    items: CartSelectionLine[],
    routeKm: number | null,
  ): Promise<void> => {
    setShowSupplierMap(false);
    if (!currentUser) {
      showAlert('Please login to add items to cart', 'danger');
      navigateTo('login');
      return;
    }
    if (currentUser.userType !== 'customer') {
      showAlert('Only customers can add items to cart', 'danger');
      return;
    }
    if (items.length === 0) return;
    const company = getCompanyById(items[0].material.companyId);
    if (!company) {
      showAlert('The supplier for these products is unavailable.', 'danger');
      return;
    }
    const unavailable = items.find(item => (item.material.quantity || 0) <= 0);
    if (unavailable) {
      showAlert(unavailable.material.name + ' is currently unavailable.', 'danger');
      return;
    }
    const measuredKm = routeKm !== null && Number.isFinite(routeKm) && routeKm > 0
      ? roundKm(routeKm)
      : await measureDistanceForMaterial(items[0].material);
    const selections = items.map(item => ({
      ...item,
      includeDelivery: true,
      supplierName: company.name,
      distanceKm: measuredKm ?? item.distanceKm,
    }));
    if (measuredKm !== undefined && Number.isFinite(measuredKm)) {
      setDistanceToSelected(measuredKm);
    }
    addItemsToCart(selections);
  };

  const renderSupplierMap = () => {
    // Route to the destination the map last showed, or to the first supplier
    // when it is opened without one.
    const firstCompanyId = companies.length > 0 ? companies[0].id : null;
    const routeId = autoRouteSupplierId || firstCompanyId;
    return (
      <Suspense fallback={<div className="map-placeholder">Loading map...</div>}>
        <MapComponent
          companies={companies}
          materials={materials}
          currentUser={currentUser}
          onClose={() => setShowSupplierMap(false)}
          onSelectSupplier={handleMapSupplierProducts}
          onEditCompany={() => { setShowSupplierMap(false); handleEditCompany(); }}
          onSelectProducts={(items, distanceKm) => { void handleMapProductsToCart(items, distanceKm); }}
          autoRouteSupplierId={routeId}
          routeRequestId={routeRequestId}
          onRouteShown={(companyId) => setAutoRouteSupplierId(companyId)}
          settings={systemSettings}
          onLocationFix={(fix) => {
            if (!currentUser) return;
            if (hasUserCoordinates(currentUser) &&
              Math.abs(currentUser.lat - fix.lat) < 1e-6 &&
              Math.abs(currentUser.lng - fix.lng) < 1e-6) return;
            // The map just obtained a real GPS fix. Persist it as the buyer's
            // origin so the product page, cart and proforma measure from the
            // exact same point instead of an older saved pin.
            const updated: User = { ...currentUser, lat: fix.lat, lng: fix.lng };
            setCurrentUser(updated);
            handleAdminUpdateUser(updated, true);
          }}
        />
      </Suspense>
    );
  };

  // The quantity +/- control lives ONLY here, in the product details view  the
  // step where a customer has actually seen the product and is ready to order.
  // Search results, product cards and carousels only ever open this view.
  // The Sample Layout's **Order Summary** block: the totals a buyer approves and
  // the button that commits them. Quantity and the delivery choice live in App
  // state so the quantity row further up the page and this summary can never
  // quote different figures.
  const DetailsOrderBox = ({ material, isInCart }: { material: Material; isInCart: boolean }) => {
    const soldOut = material.quantity <= 0;
    const quote = detailsQuote;
    const loading = quote === null;
    const isCustomer = currentUser?.userType === 'customer';
    // Only this product when the cart holds nothing else, otherwise say how many
    // lines are being bought rather than implying a single-line order.
    const subtotalLabel = quote && quote.uniqueItems > 1
      ? `Material Subtotal (${quote.uniqueItems} items)`
      : `Material Subtotal (${detailsQty} ${material.unit} - ${formatCurrency(material.price)})`;
    return (
      <section className="pd-section pd-summary">
        <div className="pd-head">
          <span className="pd-head-icon">3/4</span>
          <h3>Order Summary</h3>
          {isInCart && <span className="pd-in-cart">In your cart</span>}
        </div>
        {!isCustomer ? (
          <p className="pd-summary-note">Sign in with a customer account to place this order.</p>
        ) : soldOut ? (
          <p className="pd-summary-note">Currently unavailable  please contact the supplier.</p>
        ) : (
          <>
            {detailsQuoteBlock ? (
              /* The totals cannot be produced right now. Say why and give the one
                 action that fixes it  a disabled "Calculating" button with no
                 explanation reads as an order that simply will not go through. */
              <div className={'pd-summary-block is-' + detailsQuoteBlock.kind} role="alert">
                <span className="pd-summary-block-icon"> </span>
                <div className="pd-summary-block-body">
                  <p>{detailsQuoteBlock.message}</p>
                  {detailsQuoteBlock.kind === 'conflict' ? (
                    <button className="btn btn-secondary pd-summary-block-btn" onClick={() => clearCart()}>
                      - Clear cart &amp; order this product
                    </button>
                  ) : detailsQuoteBlock.kind === 'location' ? (
                    <button
                      className="btn btn-primary pd-summary-block-btn"
                      onClick={() => {
                        detailsLocationTried.current = '';
                        setDetailsQuoteRetry(n => n + 1);
                      }}
                    >
                       Use my current location
                    </button>
                  ) : (
                    <button
                      className="btn btn-primary pd-summary-block-btn"
                      onClick={() => setDetailsQuoteRetry(n => n + 1)}
                    >
                       Retry calculating
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="pd-summary-rows">
              <div className="pd-summary-row">
                <span>{subtotalLabel}</span>
                <strong>{loading ? '' : formatCurrency(quote!.subtotal)}</strong>
              </div>
              <div className="pd-summary-row">
                <span>
                  Delivery Price
                  {!loading && quote!.transportCost > 0 && (
                    <small className="pd-summary-sub">{deliveryBasisLabel(material.delivery, detailsDelivery)}</small>
                  )}
                </span>
                <strong>{loading ? '' : detailsDelivery ? formatCurrency(quote!.transportCost) : 'Not included'}</strong>
              </div>
              {systemSettings.vat.enabled && !loading && quote!.vatAmount > 0 && (
                <div className="pd-summary-row">
                  <span>VAT ({quote!.vatRate ?? systemSettings.vat.rate}%)</span>
                  <strong>{formatCurrency(quote!.vatAmount)}</strong>
                </div>
              )}
              <div className="pd-summary-divider" />
              <div className="pd-summary-row pd-summary-total">
                <span>Total Payable</span>
                <strong>{loading ? '' : formatCurrency(quote!.total)}</strong>
              </div>
            </div>
            <button
              className="btn btn-primary pd-place-order"
              disabled={loading || isDetailsOrdering || isPlacingOrder}
              onClick={async () => {
                setIsDetailsOrdering(true);
                try {
                  await handlePlaceOrderFromDetails(material, detailsQty, detailsDelivery);
                } finally {
                  setIsDetailsOrdering(false);
                }
              }}
            >
               {isDetailsOrdering || isPlacingOrder
                ? 'Placing your order'
                : loading ? 'Calculating' : 'Place Order'}
            </button>
            <p className="pd-summary-hint">
              Pressing Place Order takes a fresh GPS fix so delivery is measured from where you are now.
            </p>
              </>
            )}
            <button
              className="pd-add-to-cart"
              disabled={isDetailsOrdering || isPlacingOrder}
              onClick={async () => {
                setIsDetailsOrdering(true);
                try {
                  await handleDetailsOrder(material, detailsQty, detailsDelivery);
                } finally {
                  setIsDetailsOrdering(false);
                }
              }}
            >
               Add to Cart &amp; Review
            </button>
            <p className="pd-trust">... Secure Payment &nbsp;&nbsp;  Fast Delivery</p>
            <div className="pd-notice">
              <span className="pd-notice-icon">1</span>
              <span>You will receive an order confirmation with tracking details after payment.</span>
            </div>
          </>
        )}
      </section>
    );
  };

  const renderMaterialDetails = () => {
    if (!selectedMaterial) return null;
    const material = selectedMaterial;
    const company = getCompanyById(material.companyId);
    const isInCart = cart.some(item => item.materialId === material.id);
    const history = material.priceHistory || [];
    const forecast = forecastPrice(history, material.price);
    const productReviews = reviewForMaterial(material.id);
    const avgRating = ratingForMaterial(material);
    const isLowStock = canSeeStock && material.quantity <= LOW_STOCK_THRESHOLD;
    const canReview = currentUser?.userType === 'customer' &&
      orders.some(o => o.customerId === currentUser.id && o.materialId === material.id && o.status === 'delivered');
    const soldOut = material.quantity <= 0;
    const quoteLoading = detailsQuote === null;
    const images = material.images || [];
    const imageIndex = Math.min(detailsImageIndex, Math.max(0, images.length - 1));
    const supplierUser = company ? getUserById(company.userId) : undefined;
    const supplierPhone = company?.phone || supplierUser?.phone || '';
    const orderDate = new Date().toISOString().split('T')[0];
    const visibleReviews = showAllReviews ? productReviews : productReviews.slice(0, 3);

    return (
      <div className="modal-overlay" onClick={() => setSelectedMaterial(null)}>
        <div className="modal-content glass" onClick={e => e.stopPropagation()}>
          <div className="modal-header">
            <h2>{selectedMaterial.name}</h2>
            <button className="modal-close" onClick={() => setSelectedMaterial(null)}>-</button>
          </div>
          <div className="modal-body">
            {isLowStock && <div className="stock-flag stock-flag-low">  Low stock  only {material.quantity} {material.unit || 'units'} left</div>}

            {/* ---------- 1. Product details (Sample Layout 1) ---------- */}
            <section className="pd-section">
              <div className="pd-head"><span className="pd-head-icon"></span><h3>Product Details</h3></div>
              <div className="pd-grid">
                <div className="pd-media">
                  <div className="pd-media-frame">
                    <span className={'pd-stock' + (soldOut ? ' out' : '')}>
                      {soldOut ? 'Out of stock' : ' In Stock'}
                    </span>
                    {images.length > 0 ? (
                      <img
                        className="pd-media-img"
                        src={images[imageIndex]}
                        alt={material.name + ' photo ' + (imageIndex + 1)}
                        loading="lazy"
                      />
                    ) : (
                      renderProductImage([], material.category, 'lg')
                    )}
                  </div>
                  {images.length > 1 && (
                    <div className="pd-dots" role="tablist" aria-label="Product photos">
                      {images.map((_, i) => (
                        <button
                          key={i}
                          type="button"
                          role="tab"
                          aria-selected={i === imageIndex}
                          aria-label={'Show photo ' + (i + 1)}
                          className={'pd-dot' + (i === imageIndex ? ' on' : '')}
                          onClick={() => setDetailsImageIndex(i)}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <div className="pd-info">
                  <span className="pd-category">- {material.category}</span>
                  <h2 className="pd-title">{material.name}</h2>
                  <p className="pd-desc">{material.description}</p>

                  <div className="pd-metrics">
                    <div className="pd-metric">
                      <span className="pd-metric-icon"></span>
                      <div className="pd-metric-text">
                        <small>Unit Price</small>
                        <strong>{formatCurrency(material.price)} / {material.unit}</strong>
                      </div>
                    </div>
                    <label className={'pd-metric pd-metric-delivery' + (detailsDelivery ? ' on' : '')}>
                      <span className="pd-metric-icon"></span>
                      <div className="pd-metric-text">
                        <small>Delivery Price</small>
                        <strong>{quoteLoading ? '' : detailsDelivery ? formatCurrency(detailsQuote!.transportCost) : 'Not included'}</strong>
                        <small className="pd-metric-note">{deliveryBasisLabel(material.delivery, detailsDelivery)}</small>
                      </div>
                      <input
                        type="checkbox"
                        checked={detailsDelivery}
                        onChange={e => setDetailsDelivery(e.target.checked)}
                        aria-label={'Include delivery cost for ' + material.name}
                      />
                    </label>
                  </div>

                  <div className="pd-row">
                    <div className="pd-qty">
                      <span className="pd-row-label">Quantity</span>
                      <div className="pd-qty-control">
                        <QuantityStepper value={detailsQty} min={1} unit={material.unit} onChange={setDetailsQty} />
                      </div>
                      <span className="pd-row-hint">Any quantity  tap the number to type your own</span>
                    </div>
                    <div className="pd-metric pd-subtotal">
                      <span className="pd-metric-icon">3/4</span>
                      <div className="pd-metric-text">
                        <small>Material Subtotal</small>
                        <strong>{formatCurrency(material.price * detailsQty)}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="pd-row pd-row-dates">
                    <div className="pd-date">
                      <span className="pd-metric-icon">...</span>
                      <div className="pd-metric-text"><small>Order Date</small><strong>{orderDate}</strong></div>
                    </div>
                    <div className="pd-date">
                      <span className="pd-metric-icon">-</span>
                      <div className="pd-metric-text">
                        <small>Delivery Time</small>
                        <strong>{distanceToSelected !== null ? '~ ' + deliveryEta(distanceToSelected) : 'Confirmed with the supplier'}</strong>
                      </div>
                    </div>
                  </div>

                  {canSeeStock && (
                    <div className="pd-stockline">
                      Min order: <strong>{material.minOrder} {material.unit}</strong>
                      <span>Stock: <strong>{material.quantity} {material.unit}</strong></span>
                    </div>
                  )}

                  <div className="rating-summary">
                    <StarRatingDisplay value={avgRating} />
                    <span className="rating-num">{avgRating.toFixed(1)}</span>
                    <span className="rating-count">({productReviews.length} review{productReviews.length !== 1 ? 's' : ''})</span>
                  </div>

                  {history.length >= 2 && forecast && (
                    <div className="forecast-panel">
                      <div className="forecast-header">
                        <h3>- AI Price Forecast</h3>
                        <span className={'trend-chip trend-' + forecast.trend}>
                          {forecast.trend === 'up' ? ' Trending up' : forecast.trend === 'down' ? ' Trending down' : ' Stable'}
                        </span>
                      </div>
                      <Sparkline points={history.map(p => p.price)} width={220} height={56} />
                      <div className="forecast-details">
                        <span>Predicted next price: <strong>{formatCurrency(forecast.next)}</strong></span>
                        <span className={forecast.changePct > 0 ? 'forecast-pos' : forecast.changePct < 0 ? 'forecast-neg' : ''}>
                          {forecast.changePct > 0 ? '+' : ''}{forecast.changePct.toFixed(1)}% vs today
                        </span>
                        {material.category === 'Fuel' && (
                          <span className="forecast-note">  Fuel prices are volatile  order at current price when the trend is rising</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* ---------- 2. Supplier information (Sample Layout 2) ---------- */}
            <section className="pd-section">
              <div className="pd-head"><span className="pd-head-icon"></span><h3>Supplier Information</h3></div>
              <div className="pd-supplier">
                <div className="pd-supplier-top">
                  <span className="pd-supplier-avatar">{(company?.name || '?').charAt(0).toUpperCase()}</span>
                  <div className="pd-supplier-id">
                    <strong className="pd-supplier-name">
                      {company?.name}
                      <span className="pd-verified" title="Verified supplier"></span>
                    </strong>
                    <div className="pd-supplier-rating">
                      <StarRatingDisplay value={avgRating} size={13} />
                      <span>{avgRating.toFixed(1)}/5 ({productReviews.length} review{productReviews.length !== 1 ? 's' : ''})</span>
                    </div>
                  </div>
                </div>

                <div className="pd-supplier-meta">
                  <div className="pd-meta">
                    <span className="pd-meta-icon"></span>
                    <div>
                      <small>Address</small>
                      <strong>{company?.location || company?.city || ''}</strong>
                      <span>{company?.city}, Ethiopia</span>
                    </div>
                  </div>
                  <div className="pd-meta">
                    <span className="pd-meta-icon"></span>
                    <div><small>Phone</small><strong>{supplierPhone}</strong></div>
                  </div>
                </div>

                <div className="pd-map-card">
                  <div className="pd-route" aria-hidden="true">
                    <span className="pd-route-node from">Your location</span>
                    <span className="pd-route-line"><i /></span>
                    <span className="pd-route-node to">{company?.name || 'Supplier'}</span>
                  </div>
                  <div className="pd-map-info">
                    <span className="pd-map-pill">- {distanceToSelected !== null ? distanceToSelected.toFixed(1) + ' km' : ''}</span>
                    <span className="pd-map-pill">- {distanceToSelected !== null ? '~ ' + deliveryEta(distanceToSelected) : ''}</span>
                    {company && (
                      <button
                        className="pd-map-open"
                        onClick={() => { handleOpenMapWithRoute(company.id); setSelectedMaterial(null); }}
                      >
                        - View Route on Map 
                      </button>
                    )}
                  </div>
                  {isDistanceLoading && (
                    <p className="pd-map-loading"><span className="distance-loader"><span className="dot-pulse"></span></span> Measuring road distance</p>
                  )}
                </div>
              </div>
            </section>
            {/* ---------- 3. Customer reviews (Sample Layout 3) ---------- */}
            <section className="pd-section">
              <div className="pd-head">
                <span className="pd-head-icon"></span>
                <h3>Customer Reviews</h3>
                {productReviews.length > 3 && (
                  <button className="pd-see-all" onClick={() => setShowAllReviews(v => !v)}>
                    {showAllReviews ? 'Show less 1' : 'See all reviews '}
                  </button>
                )}
              </div>
              {currentUser?.userType === 'customer' && (
                <div className="review-form">
                  <StarRatingInput value={reviewDraft.rating} onChange={(v) => setReviewDraft(prev => ({ ...prev, rating: v }))} />
                  <textarea
                    className="form-input"
                    placeholder={canReview ? 'Share your experience with this product' : 'Only customers who received this product can review it (close & collect after delivery).'}
                    value={reviewDraft.comment}
                    disabled={!canReview}
                    rows={2}
                    onChange={(e) => setReviewDraft(prev => ({ ...prev, comment: e.target.value }))}
                  />
                  <button className="btn btn-primary" disabled={!canReview} onClick={() => submitReview(material.id)}>Post Review</button>
                </div>
              )}
              {productReviews.length === 0 ? (
                <p className="reviews-empty">No reviews yet  be the first to rate this product.</p>
              ) : (
                <div className="pd-reviews-scroll">
                  {visibleReviews.map(r => (
                    <article key={r.id} className="pd-review-card">
                      <div className="pd-review-top">
                        <span className="review-avatar">{r.userName.charAt(0).toUpperCase()}</span>
                        <div className="pd-review-who">
                          <span className="review-name">{r.userName}</span>
                          <div className="pd-review-score">
                            <StarRatingDisplay value={r.rating} size={12} />
                            <span>{r.rating.toFixed(1)}</span>
                          </div>
                        </div>
                        <time className="review-date">{new Date(r.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</time>
                      </div>
                      {r.comment && <p className="review-comment">{r.comment}</p>}
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* ---------- 4. Order summary & checkout (Sample Layout 4) ---------- */}
            <DetailsOrderBox material={material} isInCart={isInCart} />
          </div>
        </div>
      </div>
    );
  };

  const renderFooter = () => {
    if (currentPage === 'splash') return null;
    return (
      <footer className="footer glass">
        <div className="footer-content">
          <div className="footer-section"><h3>E-SCON</h3><p>Ethio-Supply Chain Optimization Network</p><p> Serving all Ethiopian cities</p><p>... Compliant with Ethiopian Trade Regulations</p></div>
          <div className="footer-section"><h3>Quick Links</h3><button onClick={() => navigateTo('home')}>Home</button><button onClick={() => navigateTo('marketplace')}>Marketplace</button><button onClick={() => navigateTo('search-materials')}>Find Products</button><button onClick={() => navigateTo('analytics')}>Analytics &amp; Insights</button><button onClick={() => openCopilot()}>- Copilot</button><button onClick={() => setShowSupplierMap(true)}>Supplier Map</button><button onClick={() => openInfo('about')}>1 About &amp; Help</button><button onClick={() => setShowInstallGuide(true)}>2 Install App</button></div>
          <div className="footer-section"><h3>Cities</h3><div className="city-tags">{ETHIOPIAN_CITIES.slice(0,6).map(c => <span key={c}>{c}</span>)}</div></div>
          <div className="footer-section"><h3>Contact</h3><p> meharinageb@gmail.com</p><p>+/- +251909919154</p></div>
        </div>
        <div className="copyright"><p> 2026 E-SCON | Master's Program Project</p></div>
      </footer>
    );
  };

  // ---------- MOBILE UX (banking-app style; desktop untouched) ----------
  const mobilePageTitle = (): string => {
    const titles: Record<string, string> = {
      home: 'E-SCON',
      'search-materials': 'Find Products',
      marketplace: 'Marketplace',
      analytics: 'Analytics & Insights',
      copilot: 'Copilot AI',
      'company-dashboard': 'Supplier Dashboard',
      'customer-dashboard': 'My Dashboard',
      'transporter-dashboard': 'Transporter Dashboard',
      'admin-workspace': 'Administration',
      'supplier-workspace': 'Supplier Workspace',
      'customer-workspace': 'Customer Workspace',
      'guest-workspace': 'Guest / Public View',
      'supplier-directory': 'Supplier Directory',
      language: 'Language Settings',
      info: 'About & Help',
      orders: 'Orders',
      'add-material': 'New Product',
      'edit-material': 'Edit Product',
      login: 'Login',
      register: 'Create Account',
      settings: 'Platform Settings',
    };
    return titles[currentPage] || 'E-SCON';
  };

  const renderMobileTopBar = () => {
    if (currentPage === 'splash') return null;
    return (
      <header className="mobile-topbar">
        <div className="mobile-topbar-brand" onClick={() => navigateTo('home')}>
          <img className="mobile-topbar-logo" src={ESCON_LOGO} alt="E-SCON logo" />
          <span className="mobile-topbar-title">{mobilePageTitle()}</span>
        </div>
        <div className="mobile-topbar-actions">
          <button className="mobile-icon-btn" onClick={() => setDarkMode(!darkMode)} aria-label="Toggle theme" title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}>
            <span className="theme-label">{darkMode ? 'Light' : 'Dark'}</span>
          </button>
          {currentUser && (
            <button className="mobile-icon-btn" onClick={() => setShowNotifications(true)} aria-label="Notifications">
              
              {unreadNotifications() > 0 && <span className="mobile-badge">{unreadNotifications()}</span>}
            </button>
          )}
          {currentUser && (
            <button className="mobile-icon-btn" onClick={() => setShowWallet(true)} aria-label="Wallet" title="Wallet">
              3
            </button>
          )}
          {currentUser && (
            <button className="mobile-avatar" onClick={() => setMobileMenuOpen(true)} aria-label="Account menu">
              {currentUser.name?.charAt(0).toUpperCase() || '?'}
            </button>
          )}
        </div>
      </header>
    );
  };

  const renderMobileBottomNav = () => {
    if (currentPage === 'splash') return null;
    const isCustomer = currentUser?.userType === 'customer';
    const isAdmin = currentUser?.userType === 'admin';
    const isTransporter = currentUser?.userType === 'transporter';
    const boardPage = MENUS[menuForRole(currentUser?.userType)].page;

    const myOrders = currentUser
      ? orders.filter(o => {
          if (currentUser.userType === 'admin') return true;
          if (currentUser.userType === 'company') {
            const comp = getCompanyByUserId(currentUser.id);
            return comp && o.companyId === comp.id;
          }
          if (currentUser.userType === 'transporter') return o.transporterId === currentUser.id;
          return o.customerId === currentUser.id;
        })
      : [];
    const activeOrders = myOrders.filter(o => o.status !== 'delivered' && o.status !== 'cancelled').length;

    const TabLink = ({ active, onClick, icon, label, badge }: { active: boolean; onClick: () => void; icon: string; label: string; badge?: number }) => (
      <button className={'m-tab' + (active ? ' active' : '')} onClick={onClick}>
        <span className="m-tab-icon">{icon}</span>
        <span className="m-tab-label">{label}</span>
        {badge ? <span className="m-tab-badge">{badge}</span> : null}
      </button>
    );

    return (
      <nav className="mobile-tabbar">
        {!currentUser ? (
          <>
            <TabLink active={currentPage === 'home'} onClick={() => navigateTo('home')} icon=" " label="Home" />
            <TabLink active={currentPage === 'marketplace'} onClick={() => navigateTo('marketplace')} icon="" label="Market" />
            <button className="m-fab" onClick={() => navigateTo('login')} aria-label="Login">
              <span className="m-fab-icon"></span>
              <span className="m-fab-label">Login</span>
            </button>
            <TabLink active={currentPage === 'copilot'} onClick={() => openCopilot()} icon="-" label="Copilot" />
            <button className={'m-tab' + (mobileMenuOpen ? ' active' : '')} onClick={() => setMobileMenuOpen(true)}>
              <span className="m-tab-icon"></span>
              <span className="m-tab-label">More</span>
            </button>
          </>
        ) : (
          <>
            <TabLink active={currentPage === 'home'} onClick={() => navigateTo('home')} icon=" " label="Home" />
            {isCustomer && <TabLink active={currentPage === 'search-materials'} onClick={() => navigateTo('search-materials')} icon="" label="Search" />}
            {!isCustomer && <TabLink active={currentPage === boardPage} onClick={() => navigateTo(boardPage)} icon="" label={isAdmin ? 'Admin' : isTransporter ? 'Jobs' : 'Board'} />}
            {isCustomer ? (
              <button className="m-fab m-fab-cart" onClick={handleCheckout} aria-label="Open cart">
                <span className="m-fab-icon"></span>
                <span className="m-fab-label">Cart</span>
                {cart.length > 0 && <span className="m-fab-badge">{cart.reduce((s, i) => s + i.quantity, 0)}</span>}
              </button>
            ) : isAdmin ? (
              <button className="m-fab" onClick={handleAdminAddSupplier} aria-label="Add supplier">
                <span className="m-fab-icon"></span>
                <span className="m-fab-label">Supplier</span>
              </button>
            ) : isTransporter ? (
              <button className="m-fab" onClick={() => navigateTo('transporter-dashboard')} aria-label="Delivery jobs">
                <span className="m-fab-icon"></span>
                <span className="m-fab-label">Jobs</span>
              </button>
            ) : (
              <button className="m-fab" onClick={() => navigateTo('add-material')} aria-label="Add product">
                <span className="m-fab-icon">-</span>
                <span className="m-fab-label">Add</span>
              </button>
            )}
            <TabLink active={currentPage === 'orders'} onClick={() => navigateTo('orders')} icon="" label="Orders" badge={activeOrders} />
            <button className={'m-tab' + (mobileMenuOpen ? ' active' : '')} onClick={() => setMobileMenuOpen(true)}>
              <span className="m-tab-icon"></span>
              <span className="m-tab-label">More</span>
            </button>
          </>
        )}
      </nav>
    );
  };

  const renderMobileMoreSheet = () => {
    if (!mobileMenuOpen) return null;
    const isCompany = currentUser?.userType === 'company';
    const isAdmin = currentUser?.userType === 'admin';
    const isTransporter = currentUser?.userType === 'transporter';
    const sheetMenu = menuForRole(currentUser?.userType);
    const sheetSections = MENUS[sheetMenu].sections;
    const favouriteMaterials = currentUser
      ? favorites.map(id => getMaterialById(id)).filter((m): m is Material => Boolean(m)).slice(0, 6)
      : [];

    const Action = ({ icon, label, sub, onClick }: { icon: string; label: string; sub?: string; onClick: () => void }) => (
      <button className="m-more-action" onClick={onClick}>
        <span className="m-more-icon">{icon}</span>
        <span className="m-more-text">{label}{sub && <small>{sub}</small>}</span>
        <span className="m-more-chevron"></span>
      </button>
    );

    return (
      <div className="m-sheet-overlay" onClick={() => setMobileMenuOpen(false)}>
        <div className="m-sheet" onClick={e => e.stopPropagation()}>
          <div className="m-sheet-grabber" />
          {currentUser && (
            <div className="m-sheet-profile">
              <div className="m-sheet-avatar">{currentUser.name?.charAt(0).toUpperCase() || '?'}</div>
              <div className="m-sheet-user">
                <strong>{currentUser.name}</strong>
                <small>{currentUser.email}</small>
              </div>
              <button className="m-sheet-logout" onClick={() => { setMobileMenuOpen(false); handleLogout(); }}>Logout</button>
            </div>
          )}
          <div className="m-sheet-actions">
            <Action icon="" label="Quick Search" sub="Jump to a page or product" onClick={() => { setMobileMenuOpen(false); setShowCommandPalette(true); }} />
            <Action icon="" label="Marketplace" sub="Browse every verified product" onClick={() => { setMobileMenuOpen(false); navigateTo('marketplace'); }} />
            <Action icon="" label="Analytics & Insights" sub="KPIs, charts and CSV export" onClick={() => { setMobileMenuOpen(false); navigateTo('analytics'); }} />
            <Action icon="-" label="Copilot AI" sub="Ask about your live data" onClick={() => { setMobileMenuOpen(false); openCopilot(); }} />
            {currentUser && (
              <Action
                icon=""
                label={MENUS[sheetMenu].title}
                sub={isCompany ? 'Supplier' : isAdmin ? 'Admin' : isTransporter ? 'Transporter' : 'Customer'}
                onClick={() => { setMobileMenuOpen(false); openWorkspace(sheetMenu); }}
              />
            )}
            {isAdmin && (
              <Action icon="" label="Add Supplier" sub="Create a supplier login & company profile" onClick={() => { setMobileMenuOpen(false); handleAdminAddSupplier(); }} />
            )}
            <Action icon="-" label="Supplier Map" sub="Show suppliers with routes" onClick={() => { setMobileMenuOpen(false); setShowSupplierMap(true); }} />
            <Action icon="1" label="About & Help" sub="How E-SCON works, transport and support" onClick={() => { setMobileMenuOpen(false); openInfo('about'); }} />
            {currentUser && (
              <Action icon="3" label="E-SCON Wallet" sub={'Balance ' + formatCurrency(walletBalance(currentUser.id))} onClick={() => { setMobileMenuOpen(false); setShowWallet(true); }} />
            )}
            {currentUser && (
              <Action icon="" label="Notifications" sub={unreadNotifications() > 0 ? unreadNotifications() + ' unread' : 'All caught up'} onClick={() => { setMobileMenuOpen(false); setShowNotifications(true); }} />
            )}
            <Action
              icon="-"
              label="Compare Products"
              sub={compareItems.length >= 2 ? compareItems.length + ' selected  tap to compare' : 'Pick 24 products to compare'}
              onClick={() => { setMobileMenuOpen(false); setShowCompare(true); }}
            />
            <Action icon="2" label="Install App" sub="Work offline, home-screen icon" onClick={() => { setMobileMenuOpen(false); setShowInstallGuide(true); }} />
            <Action icon={darkMode ? 'L' : 'D'} label={darkMode ? 'Light Theme' : 'Dark Theme'} onClick={() => setDarkMode(!darkMode)} />
            {currentUser && currentUser.userType !== 'customer' && (
              <Action icon="" label="Export Orders" sub="Download your orders as CSV" onClick={() => { setMobileMenuOpen(false); handleExportOrders(); }} />
            )}
            {currentUser && (
              <Action icon="" label="Data Center" sub="JSON backup & restore" onClick={() => { setMobileMenuOpen(false); setShowDataCenter(true); }} />
            )}
            {isAdmin && <Action icon="" label="Platform Settings" sub="Delivery, VAT, accounts & catalogue" onClick={() => { setMobileMenuOpen(false); navigateTo('settings'); }} />}
          </div>
          <div className="m-sheet-menu">
            <h4>- {t(MENUS[sheetMenu].title)}</h4>
            <div className="m-sheet-menu-grid">
              {sheetSections.map(section => (
                <button
                  key={section.id}
                  className="m-sheet-menu-item"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    if (section.page) {
                      if (section.page === 'home') setWorkspaceSection('dashboard');
                      navigateTo(section.page);
                    } else {
                      openWorkspace(sheetMenu, section.id);
                    }
                  }}
                >
                  <span>{section.icon}</span>
                  {t(section.label)}
                </button>
              ))}
            </div>
          </div>
          {favouriteMaterials.length > 0 && (
            <div className="m-sheet-favs">
              <h4> Saved products</h4>
              <div className="m-sheet-fav-row">
                {favouriteMaterials.map(m => (
                  <button key={m.id} className="m-sheet-fav-chip" onClick={() => { setMobileMenuOpen(false); setSelectedMaterial(m); }}>
                    <span className="m-sheet-fav-emoji">{renderProductImage(m.images, m.category, 'xs')}</span>
                    <span className="m-sheet-fav-name">{m.name.split(' ').slice(0, 3).join(' ')}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const MobileProductCard = ({ material, company, isInCart, isFav, distanceKm, onOpen, onToggleFav, variant }: {
    material: Material;
    company?: Company;
    isInCart: boolean;
    isFav: boolean;
    distanceKm?: number;
    onOpen: () => void;
    onToggleFav: () => void;
    variant: 'list' | 'carousel';
  }) => {
    const outOfStock = material.quantity <= 0;
    return (
      <div className={'m-product-card ' + variant}>
        <button className="m-pc-img" onClick={onOpen} aria-label={'View details of ' + material.name}>
          {renderProductImage(material.images, material.category, 'md')}
          <span className="m-pc-view-hint" aria-hidden="true">
            <span className="m-pc-view-icon">👁️</span>
            <span className="m-pc-view-text">View details</span>
          </span>
        </button>
        {!isFav && (
          <button className="m-pc-fav" onClick={onToggleFav} aria-label="Save for later">🤍</button>
        )}
        <div className="m-pc-body">
          <button className="m-pc-name" onClick={onOpen}>{productCategoryEmoji(material.category)} {material.name}</button>
          {material.brand && <div className="m-pc-brand">🏷️ {material.brand}</div>}
          <div className="m-pc-supplier">🏢 {company?.name || 'Unknown'}{company?.city ? ' - ' + company.city : ''}</div>
          {distanceKm != null && <div className="m-pc-distance">📍 {distanceKm.toFixed(1)} km away</div>}
          <div className="m-pc-price-row">
            <div className="m-pc-price">💰 {formatCurrency(material.price)}<span className="m-pc-unit"> / {material.unit}</span></div>
            {canSeeStock && (
              <span className={outOfStock ? 'm-pc-stock out' : 'm-pc-stock'}>{outOfStock ? '🚫 Out' : '📦 In stock'}</span>
            )}
          </div>
          {currentUser?.userType === 'customer' && (
            <div className="m-pc-buy">
              <button
                type="button"
                className="m-pc-map-btn"
                onClick={() => company && handleOpenMapWithRoute(company.id)}
                disabled={!company}
                aria-label={'Open GPS route to ' + (company?.name || 'supplier')}
              >🗺️ Route</button>
              <button className={'m-pc-add-btn' + (isInCart ? ' ordered' : '')} onClick={onOpen}>
                {isInCart ? '🛒 Edit order' : '🛒 Order now'}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderHomeMobile = () => {
    const isCustomer = currentUser?.userType === 'customer';
    const isCompany = currentUser?.userType === 'company';
    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const stats = calculateStats();
    const myOrders = currentUser
      ? orders.filter(o => {
          if (currentUser.userType === 'company') {
            const comp = getCompanyByUserId(currentUser.id);
            return comp && o.companyId === comp.id;
          }
          return o.customerId === currentUser.id;
        })
      : [];
    const activeOrders = myOrders.filter(o => o.status !== 'delivered' && o.status !== 'cancelled');
    const trending = [...materials].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 8);
    const recentOrders = isCustomer ? myOrders.slice(0, 3) : [];
    const favouriteMaterials = currentUser ? favorites.map(id => getMaterialById(id)).filter((m): m is Material => Boolean(m)).slice(0, 8) : [];

    const Quick = ({ icon, label, sub, onClick, badge }: { icon: string; label: string; sub: string; onClick: () => void; badge?: number }) => (
      <button className="m-quick-item" onClick={onClick}>
        <span className="m-quick-icon">{icon}</span>
        <span className="m-quick-label">{label}</span>
        <span className="m-quick-sub">{sub}</span>
        {badge ? <span className="m-quick-badge">{badge}</span> : null}
      </button>
    );

    return (
      <main className="main-content mobile-home">
        <section className="m-hero">
          <div className="m-hero-top">
            <div>
              <div className="m-hero-greeting">{greeting}{currentUser ? ', ' + currentUser.name.split(' ')[0] : ' '}</div>
              <div className="m-hero-role">
                {currentUser ? (isCompany ? 'Supplier' : isCustomer ? 'Customer' : 'Administrator') : "Explore Ethiopia's materials marketplace"}
              </div>
            </div>
            <span className="m-hero-flag">1</span>
          </div>

          {currentUser ? (
            <div className="m-hero-stats">
              <div className="m-hero-stat">
                <span className="m-hero-stat-val">{activeOrders.length}</span>
                <span className="m-hero-stat-lbl">Active</span>
              </div>
              <div className="m-hero-stat">
                <span className="m-hero-stat-val">{stats.deliveredOrders}</span>
                <span className="m-hero-stat-lbl">Delivered</span>
              </div>
              <div className="m-hero-stat">
                <span className="m-hero-stat-val">{formatCurrency(stats.totalRevenue)}</span>
                <span className="m-hero-stat-lbl">{isCompany ? 'Revenue' : 'Spent'}</span>
              </div>
            </div>
          ) : (
            <div className="m-hero-cta">
              <button className="m-hero-btn ghost" onClick={() => navigateTo('login')}>Login</button>
            </div>
          )}
        </section>

        {!currentUser && (
          <div className="m-quick-grid">
            <Quick icon="" label="Marketplace" sub="All products" onClick={() => navigateTo('marketplace')} />
            <Quick icon="" label="Browse" sub="Compare prices" onClick={() => navigateTo('search-materials')} />
            <Quick icon="" label="Insights" sub="Live analytics" onClick={() => navigateTo('analytics')} />
            <Quick icon="-" label="Copilot" sub="Ask anything" onClick={() => openCopilot('What products are trending?')} />
            <Quick icon="-" label="Supplier Map" sub="Nearby suppliers" onClick={() => setShowSupplierMap(true)} />
          </div>
        )}

        {currentUser && isCustomer && (
          <div className="m-quick-grid">
            <Quick icon="" label="Market" sub="All products" onClick={() => navigateTo('marketplace')} />
            <Quick icon="" label="Find" sub="Materials" onClick={() => navigateTo('search-materials')} />
            <Quick icon="" label="Insights" sub="My spending" onClick={() => navigateTo('analytics')} />
            <Quick icon="-" label="Copilot" sub="Ask my data" onClick={() => openCopilot('How much have I spent?')} />
            <Quick icon="" label="Orders" sub={myOrders.length + ' total'} onClick={() => navigateTo('orders')} />
            <Quick icon="-" label="Map" sub="Suppliers" onClick={() => setShowSupplierMap(true)} />
          </div>
        )}
        {currentUser && isCompany && (
          <div className="m-quick-grid">
            <Quick icon="" label="Products" sub={materials.filter(m => m.companyId === getCompanyByUserId(currentUser.id)?.id).length + ' listed'} onClick={() => navigateTo('company-dashboard')} />
            <Quick icon="-" label="Add Product" sub="List new item" onClick={() => navigateTo('add-material')} />
            <Quick icon="" label="Market" sub="All products" onClick={() => navigateTo('marketplace')} />
            <Quick icon="" label="Insights" sub="My performance" onClick={() => navigateTo('analytics')} />
            <Quick icon="-" label="Copilot" sub="Ask my data" onClick={() => openCopilot('What should I restock?')} />
            <Quick icon="" label="Orders" sub={myOrders.length + ' total'} onClick={() => navigateTo('orders')} />
            <Quick icon="-" label="Map" sub="Suppliers" onClick={() => setShowSupplierMap(true)} />
          </div>
        )}

        {favouriteMaterials.length > 0 && (
          <section className="m-section">
            <div className="m-section-head">
              <h3> Saved for later</h3>
              <button className="m-section-more" onClick={() => navigateTo('search-materials')}>See all</button>
            </div>
            <div className="m-saved-strip">
              {favouriteMaterials.map(m => (
                <button key={m.id} className="m-saved-chip" onClick={() => setSelectedMaterial(m)}>
                  {renderProductImage(m.images, m.category, 'xs')}
                  <span>{m.name.split(' ').slice(0, 3).join(' ')}</span>
                  <strong>{formatCurrency(m.price)}</strong>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="m-section">
          <div className="m-section-head">
            <h3 className="m-trending-title"> Trending products</h3>
            <button className="m-section-more" onClick={() => navigateTo('search-materials')}>Browse all</button>
          </div>
          {trending.length === 0 ? (
            <div className="no-results glass"><p>No products listed yet.</p></div>
          ) : (
            <div className="m-carousel">
              {trending.map(m => {
                const company = getCompanyById(m.companyId);
                return (
                  <div key={m.id} className="m-carousel-item">
                    <MobileProductCard
                      material={m}
                      company={company}
                      isInCart={cart.some(c => c.materialId === m.id)}
                      isFav={favorites.includes(m.id)}
                      onOpen={() => setSelectedMaterial(m)}
                      onToggleFav={() => toggleFavorite(m.id)}
                      variant="carousel"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {recentOrders.length > 0 && (
          <section className="m-section">
            <div className="m-section-head">
              <h3> Recent orders</h3>
              <button className="m-section-more" onClick={() => navigateTo('orders')}>All orders</button>
            </div>
            <div className="m-recent-orders">
              {recentOrders.map(order => {
                const m = getMaterialById(order.materialId);
                return (
                  <div key={order.id} className="m-recent-order">
                    <div className="m-recent-order-icon">{m ? renderProductImage(m.images, m.category, 'xs') : null}</div>
                    <div className="m-recent-order-info">
                      <strong>{m?.name || order.materialId}</strong>
                      <small>{order.quantity} {m?.unit || ''} - {formatCurrency(order.totalAmount)}</small>
                    </div>
                    <span className={'m-status-pill ' + order.status}>{orderWorkflowLabel(order)}</span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {!isCustomer && !isCompany && currentUser && (
          <section className="m-section">
            <div className="m-section-head">
              <h3> Administration</h3>
              <button className="m-section-more" onClick={() => navigateTo('settings')}>Settings</button>
            </div>
            <div className="m-quick-grid">
              <Quick icon="" label="Marketplace" sub="All products" onClick={() => navigateTo('marketplace')} />
              <Quick icon="" label="Insights" sub="Platform analytics" onClick={() => navigateTo('analytics')} />
              <Quick icon="-" label="Copilot" sub="Ask platform data" onClick={() => openCopilot('Give me an executive summary')} />
              <Quick icon="" label="Search" sub="All materials" onClick={() => navigateTo('search-materials')} />
              <Quick icon="" label="Orders" sub="Platform orders" onClick={() => navigateTo('orders')} />
            </div>
          </section>
        )}
      </main>
    );
  };

  const renderOrdersMobile = () => {
    const isCompany = currentUser?.userType === 'company';
    const isAdmin = currentUser?.userType === 'admin';
    const canManage = isCompany || isAdmin;
    const userOrders = isAdmin ? orders : isCompany ? orders.filter(o => {
      const comp = getCompanyByUserId(currentUser!.id);
      return comp && o.companyId === comp.id;
    }) : orders.filter(o => o.customerId === currentUser?.id);
    const totalValue = userOrders.reduce((s, o) => s + o.totalAmount, 0);

    return (
      <main className="main-content mobile-orders">
        <div className="mobile-page-head">
          <h2>{welcomeTitle(isAdmin ? 'Platform Orders' : isCompany ? 'Order Management' : 'My Orders')}</h2>
          <p>{userOrders.length} orders - {formatCurrency(totalValue)}</p>
        </div>
        {userOrders.length === 0 ? (
          <div className="no-orders glass">{isAdmin ? 'No orders on the platform yet' : 'No orders yet'}</div>
        ) : (
          <div className="m-order-list">
            {userOrders.map(order => {
              const m = getMaterialById(order.materialId);
              const customer = getUserById(order.customerId);
              return (
                <div key={order.id} className="m-order-card glass">
                  <div className="m-order-top">
                    <div className="m-order-prod">
                      {m ? renderProductImage(m.images, m.category, 'sm') : null}
                      <div>
                        <strong>{m?.name || order.materialId}</strong>
                        <small>Order {order.id}</small>
                      </div>
                    </div>
                    <span className={'m-status-pill ' + order.status}>
                      {orderWorkflowLabel(order)}
                    </span>
                  </div>
                  <OrderTimeline status={workflowStatusOf(order)} size="sm" />
                  {canManage && customer && (
                    <div className="m-order-customer"> {customer.name} -  {customer.city}</div>
                  )}
                  <div className="m-order-meta">
                    <span>{order.quantity} {m?.unit || ''} - {formatCurrency(order.unitPrice)}</span>
                    <span> {formatCurrency(order.transportCost)}</span>
                    <strong>Total {formatCurrency(order.totalAmount)}</strong>
                    <small>{formatDate(order.orderDate)}</small>
                  </div>
                  <div className="m-order-pay">
                    <span className={'pay-pill pay-' + order.paymentStatus}>
                      {order.paymentStatus === 'paid' ? '3 Paid' : order.paymentStatus === 'refunded' ? ' Refunded' : '3 Payment pending'}
                    </span>
                    <span className="pay-method">{order.paymentMethod}</span>
                  </div>
                  <div className="m-order-actions">
                    {!canManage && (
                      <button className="m-order-btn" onClick={() => handleQuickReorder(order.materialId)}> Reorder</button>
                    )}
                    {!canManage && workflowStatusOf(order) === 'order_completed' && m && (
                      <button className="m-order-btn primary" onClick={() => setSelectedMaterial(m)}> Rate product</button>
                    )}
                    {(() => {
                      const nextStatus = nextWorkflowStatusForRole(workflowStatusOf(order), currentUser?.userType);
                      return nextStatus ? (
                        <button
                          className="m-order-btn primary"
                          onClick={() => handleUpdateOrderStatus(order.id, nextStatus)}
                        >
                          Advance: {workflowStatusLabel(nextStatus)}
                        </button>
                      ) : null;
                    })()}
                    {canManage && ['submitted', 'supplier_reviewing', 'supplier_quotation_received'].includes(workflowStatusOf(order)) && (
                      <button className="m-order-btn danger" onClick={() => handleUpdateOrderStatus(order.id, 'cancelled')}> Cancel</button>
                    )}
                    {canManage && <button className="m-order-btn" onClick={handleExportOrders}> Export</button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    );
  };

  const renderMobileDashboard = (isCompanyPage: boolean) => {
    const stats = calculateStats();
    if (isCompanyPage) {
      if (!currentUser || currentUser.userType !== 'company') {
        return (
          <main className="main-content">
            <div className="alert alert-danger">  Access denied.</div>
          </main>
        );
      }
      const company = getCompanyByUserId(currentUser.id);
      const companyMaterials = materials.filter(m => m.companyId === company?.id);
      const companyOrders = orders.filter(o => company && o.companyId === company.id);
      const mobileStock = {
        units: companyMaterials.reduce((sum, m) => sum + (m.quantity || 0), 0),
        value: companyMaterials.reduce((sum, m) => sum + (m.quantity || 0) * m.price, 0),
        low: companyMaterials.filter(m => m.quantity > 0 && m.quantity <= LOW_STOCK_THRESHOLD).length,
        out: companyMaterials.filter(m => (m.quantity || 0) <= 0).length,
      };
      return (
        <main className="main-content mobile-dashboard">
          <div className="mobile-page-head mobile-page-head-supplier">
            <h2 className="dashboard-supplier-name">{welcomeTitle(company?.name || 'Supplier Dashboard')}</h2>
            <p>Supplier Dashboard</p>
          </div>
          <div className="m-stat-grid">
            <div className="m-stat-tile"><span className="m-stat-icon"></span><strong>{companyMaterials.length}</strong><small>Products</small></div>
            <div className="m-stat-tile"><span className="m-stat-icon"></span><strong>{stats.totalOrders}</strong><small>Orders</small></div>
            <div className="m-stat-tile"><span className="m-stat-icon">3</span><strong>{stats.pendingOrders}</strong><small>Pending</small></div>
            <div className="m-stat-tile"><span className="m-stat-icon"></span><strong>{formatCurrency(stats.totalRevenue)}</strong><small>Revenue</small></div>
          </div>
          <div className="m-section">
            <div className="m-section-head"><h3> My stock</h3></div>
            <div className="m-stock-grid">
              <div className="m-stock-tile"><strong>{mobileStock.units}</strong><small>Units in stock</small></div>
              <div className="m-stock-tile"><strong>{formatCurrency(mobileStock.value)}</strong><small>Stock value</small></div>
              <div className={'m-stock-tile' + (mobileStock.low > 0 ? ' warn' : '')}><strong>{mobileStock.low}</strong><small>Low stock</small></div>
              <div className={'m-stock-tile' + (mobileStock.out > 0 ? ' danger' : '')}><strong>{mobileStock.out}</strong><small>Out of stock</small></div>
            </div>
          </div>
          <div className="m-section">
            <div className="m-section-head">
              <h3> Your products</h3>
              <button className="m-section-more" onClick={() => navigateTo('add-material')}>+ Add</button>
            </div>
            {companyMaterials.length === 0 ? (
              <div className="no-results glass"><p>No products yet  add your first one.</p></div>
            ) : (
              <div className="m-dash-list">
                {companyMaterials.map(m => (
                  <div key={m.id} className="m-dash-row">
                    {renderProductImage(m.images, m.category, 'sm')}
                    <div className="m-dash-row-info">
                      <strong>{m.name}</strong>
                      <small>{m.category} - {m.quantity} {m.unit} in stock - {formatCurrency((m.quantity || 0) * m.price)}</small>
                      {(m.quantity || 0) <= 0
                        ? <span className="stock-chip stock-chip-out"> Out of stock</span>
                        : m.quantity <= LOW_STOCK_THRESHOLD
                          ? <span className="stock-chip stock-chip-low">  Low stock</span>
                          : <span className="stock-chip stock-chip-in">... In stock</span>}
                    </div>
                    <strong className="m-dash-row-price">{formatCurrency(m.price)}</strong>
                    <button className="btn-icon edit" onClick={() => handleEditMaterial(m)}></button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <button className="btn btn-secondary" style={{ width: '100%' }} onClick={handleEditCompany}> Edit Company Profile</button>
          <div className="m-section">
            <div className="m-section-head">
              <h3> Recent orders</h3>
              <button className="m-section-more" onClick={() => navigateTo('orders')}>All</button>
            </div>
            {companyOrders.length === 0 ? (
              <div className="no-results glass"><p>No orders yet.</p></div>
            ) : (
              <div className="m-recent-orders">
                {companyOrders.slice(0, 4).map(order => {
                  const m = getMaterialById(order.materialId);
                  return (
                    <div key={order.id} className="m-recent-order">
                      {m ? renderProductImage(m.images, m.category, 'xs') : null}
                      <div className="m-recent-order-info">
                        <strong>{m?.name || order.materialId}</strong>
                        <small>{order.quantity} {m?.unit || ''} - {formatCurrency(order.totalAmount)}</small>
                      </div>
                      <span className={'m-status-pill ' + order.status}>{order.status}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      );
    }

    if (!currentUser || currentUser.userType !== 'customer') {
      return (
        <main className="main-content">
          <div className="alert alert-danger">  Access denied.</div>
        </main>
      );
    }
    const userOrders = orders.filter(o => o.customerId === currentUser.id);
    return (
      <main className="main-content mobile-dashboard">
        <div className="mobile-page-head">
          <h2> {welcomeTitle('Customer Dashboard')}</h2>
          <p> {currentUser.address || currentUser.city}</p>
        </div>
        <div className="m-stat-grid">
          <div className="m-stat-tile"><span className="m-stat-icon"></span><strong>{stats.totalOrders}</strong><small>Orders</small></div>
          <div className="m-stat-tile"><span className="m-stat-icon">3</span><strong>{stats.pendingOrders}</strong><small>Pending</small></div>
          <div className="m-stat-tile"><span className="m-stat-icon">...</span><strong>{stats.deliveredOrders}</strong><small>Delivered</small></div>
          <div className="m-stat-tile"><span className="m-stat-icon"></span><strong>{formatCurrency(stats.totalRevenue)}</strong><small>Spent</small></div>
        </div>
        <div className="m-section">
          <div className="m-section-head">
            <h3> My location</h3>
            <button className="m-section-more" onClick={() => setShowMyLocationPicker(true)}>Edit</button>
          </div>
          <div className="m-location-card">
            <strong>{currentUser.address || currentUser.city}</strong>
            <small>{Number.isFinite(currentUser.lat) && Number.isFinite(currentUser.lng) ? `Lat ${Number(currentUser.lat).toFixed(5)}, Lng ${Number(currentUser.lng).toFixed(5)}` : 'Location not set'} - distances start here</small>
          </div>
        </div>
        <div className="m-quick-grid">
          <div className="m-section-head" style={{ gridColumn: '1 / -1' }}>
            <h3> Recent orders</h3>
            <button className="m-section-more" onClick={() => navigateTo('orders')}>All</button>
          </div>
        </div>
        {userOrders.length === 0 ? (
          <div className="no-results glass"><p>No orders yet  start shopping!</p></div>
        ) : (
          <div className="m-recent-orders">
            {userOrders.slice(0, 4).map(order => {
              const m = getMaterialById(order.materialId);
              return (
                <div key={order.id} className="m-recent-order">
                  {m ? renderProductImage(m.images, m.category, 'xs') : null}
                  <div className="m-recent-order-info">
                    <strong>{m?.name || order.materialId}</strong>
                    <small>{order.quantity} {m?.unit || ''} - {formatCurrency(order.totalAmount)}</small>
                  </div>
                  <span className={'m-status-pill ' + order.status}>{order.status}</span>
                </div>
              );
            })}
          </div>
        )}
        <button className="m-order-btn primary" style={{ width: '100%' }} onClick={() => navigateTo('search-materials')}> Find Products</button>
      </main>
    );
  };

  // ---------- Current page router ----------
  const renderCurrentPage = () => {
    if (showSplash) return renderSplash();
    if (showSupplierMap) return renderSupplierMap();
    if (showEditCompany) {
      const user = currentUser;
      // The profile record can be missing (older build dropped it, or a cloud
      // row arrived without it) - rebuild it here rather than silently falling
      // back to the previous page, which looked like "profile not found".
      const company = user ? (getCompanyByUserId(user.id) || companyFromUser(user)) : null;
      if (company && user) {
        if (!canEditCompany(company, user)) {
          return <main className="main-content"><div className="alert alert-danger">  Access denied. You can only edit your own supplier profile.</div></main>;
        }
        return <EditCompany company={company} user={user} onSave={handleSaveCompany} onClose={() => setShowEditCompany(false)} />;
      }
      return <main className="main-content"><div className="alert alert-danger">  Access denied. Sign in to edit a supplier profile.</div></main>;
    }
    if (adminCompanyTarget) {
      return (
        <EditCompany
          company={adminCompanyTarget.company}
          user={adminCompanyTarget.user}
          mode={adminCompanyTarget.isNew ? 'create' : 'edit'}
          onSave={handleAdminSaveCompany}
          onClose={() => setAdminCompanyTarget(null)}
        />
      );
    }
    switch (currentPage) {
      case 'home': return renderHome();
      case 'login': return renderLogin();
      case 'register': return renderRegister();
      case 'admin-workspace': return renderAdminWorkspace();
      case 'supplier-workspace': return renderSupplierWorkspace();
      case 'customer-workspace': return renderCustomerWorkspace();
      case 'guest-workspace': return renderGuestWorkspace();
      case 'supplier-directory': return renderSupplierDirectory();
      case 'language': return <LanguagePage onBack={() => navigateTo('home')} />;
      case 'company-dashboard': return renderCompanyDashboard();
      case 'customer-dashboard': return renderCustomerDashboard();
      case 'transporter-dashboard': return renderTransporterDashboard();
      case 'info': return (
        <InfoPage
          initialTab={infoTab}
          onOpenMarketplace={() => navigateTo('marketplace')}
          onOpenSupplierMap={() => setShowSupplierMap(true)}
          onOpenAnalytics={() => navigateTo('analytics')}
          onRegister={() => navigateTo('register')}
          onLogin={() => navigateTo('login')}
          onOpenInstallGuide={() => setShowInstallGuide(true)}
        />
      );
      case 'add-material': return renderAddMaterial();
      case 'edit-material': return renderEditMaterial();
      case 'search-materials': return renderSearchMaterials();
      case 'marketplace': return (
        <MarketplacePage
          materials={materials}
          companies={companies}
          reviews={reviews}
          currentUser={currentUser}
          favorites={favorites}
          compareItems={compareItems}
          cartMaterialIds={cart.map(item => item.materialId)}
          canSeeStock={canSeeStock}
          onOpenProduct={setSelectedMaterial}
          onAddToCart={material => { addToCart(material, material.minOrder || 1, false); }}
          onAddItemsToCart={items => addItemsToCart(items.map(item => ({
            ...item,
            includeDelivery: true,
            supplierName: getCompanyById(item.material.companyId)?.name || '',
          })))}
          onToggleFavorite={toggleFavorite}
          onToggleCompare={toggleCompare}
          onOpenMap={handleOpenMapWithRoute}
          onOpenAnalytics={() => navigateTo('analytics')}
          onAskCopilot={openCopilot}
        />
      );
      case 'analytics': return (
        <AnalyticsPage
          user={currentUser}
          materials={materials}
          companies={companies}
          orders={orders}
          users={users}
          reviews={reviews}
          settings={systemSettings}
          onOpenProduct={setSelectedMaterial}
          onOpenMarketplace={() => navigateTo('marketplace')}
          onOpenSettings={() => navigateTo('settings')}
          onOpenSupplierMap={() => setShowSupplierMap(true)}
          onAskCopilot={openCopilot}
          onNotify={showAlert}
        />
      );
      case 'copilot': return (
        <CopilotPage
          user={currentUser}
          materials={materials}
          companies={companies}
          orders={orders}
          users={users}
          reviews={reviews}
          settings={systemSettings}
          seedPrompt={copilotSeed}
          onSeedConsumed={() => setCopilotSeed('')}
          onOpenAnalytics={() => navigateTo('analytics')}
          onOpenMarketplace={() => navigateTo('marketplace')}
        />
      );
      case 'orders': return renderOrders();
      case 'settings': return (
        currentUser?.userType === 'admin' ? (
          <AdminSettings
            settings={systemSettings}
            onSave={handleSaveAdminSettings}
            users={users}
            companies={companies}
            materials={materials}
            onDeleteUser={handleAdminDeleteUser}
            onUpdateUser={handleAdminUpdateUser}
            onDeleteCompany={handleAdminDeleteCompany}
            onEditCompany={handleAdminEditCompany}
            onAddSupplier={handleAdminAddSupplier}
            onEditMaterial={handleAdminEditMaterial}
            onDeleteMaterial={handleDeleteMaterial}
          />
        ) : (
          <div className="main-content"><div className="admin-settings glass"><h2> Welcome  Access restricted</h2><p>Only platform administrators can change system settings.</p></div></div>
        )
      );
      default: return renderHome();
    }
  };

  const commandItems: CommandItem[] = [
    { id: 'nav-home', group: 'Navigate', label: 'Home', hint: 'Dashboard, trends and quick actions', icon: '🏠', keywords: 'start overview dashboard', run: () => navigateTo('home') },
    { id: 'nav-market', group: 'Navigate', label: 'Marketplace', hint: 'Browse, compare and order verified materials', icon: '🛍️', keywords: 'shop catalogue products store', run: () => navigateTo('marketplace') },
    { id: 'nav-search', group: 'Navigate', label: 'Find Products', hint: 'Search by material, supplier, city or price', icon: '🔎', keywords: 'search filter catalogue', run: () => navigateTo('search-materials') },
    { id: 'nav-analytics', group: 'Navigate', label: 'Analytics & Insights', hint: 'Role-scoped KPIs, charts and reports', icon: '📊', keywords: 'insights reports charts analytics', run: () => navigateTo('analytics') },
    { id: 'nav-copilot', group: 'Navigate', label: 'Copilot AI', hint: 'Ask questions about your live supply-chain data', icon: '🤖', keywords: 'ai assistant ask forecast', run: () => openCopilot() },
    { id: 'nav-map', group: 'Navigate', label: 'Supplier Map', hint: 'Explore suppliers, pins and delivery routes', icon: '🗺️', keywords: 'gps route location map', run: () => setShowSupplierMap(true) },
    { id: 'nav-info', group: 'Navigate', label: 'About & Help', hint: 'How E-SCON works, transport services and support', icon: 'ℹ️', keywords: 'about help faq how it works transport support', run: () => openInfo('about') },
    { id: 'nav-install', group: 'Navigate', label: 'Install App', hint: 'Add E-SCON to your home screen', icon: '📲', keywords: 'pwa offline home screen', run: () => setShowInstallGuide(true) },
    { id: 'pref-theme', group: 'Preferences', label: darkMode ? 'Switch to Light Theme' : 'Switch to Dark Theme', hint: 'Theme is saved on this device', icon: darkMode ? '☀️' : '🌙', keywords: 'appearance dark light mode', run: () => setDarkMode(value => !value) },
  ];
  if (currentUser) {
    const menuKey = menuForRole(currentUser.userType);
    commandItems.push(
      {
        id: 'nav-workspace', group: 'Navigate', label: MENUS[menuKey].title + ' Workspace',
        hint: 'Open the role menu: ' + MENUS[menuKey].subtitle,
        icon: '🧭', keywords: 'workspace dashboard menu ' + menuKey,
        run: () => openWorkspace(menuKey),
      },
      { id: 'nav-directory', group: 'Navigate', label: 'Supplier Directory', hint: 'Browse approved supplier businesses', icon: '🏢', keywords: 'suppliers directory companies', run: () => navigateTo('supplier-directory') },
      { id: 'nav-language', group: 'Preferences', label: 'Language Settings', hint: 'English and Amharic', icon: '🌐', keywords: 'language amharic english translation', run: () => navigateTo('language') },
      { id: 'nav-orders', group: 'Navigate', label: 'Orders', hint: 'Track, inspect and manage orders', icon: '🧾', keywords: 'purchase delivery status', run: () => navigateTo('orders') },
      { id: 'nav-wallet', group: 'Account', label: 'E-SCON Wallet', hint: `Balance ${formatCurrency(walletBalance(currentUser.id))}`, icon: '💳', keywords: 'money balance payment', run: () => setShowWallet(true) },
      { id: 'nav-notifications', group: 'Account', label: 'Notifications', hint: unreadNotifications() > 0 ? `${unreadNotifications()} unread` : 'All caught up', icon: '🔔', keywords: 'alerts messages inbox', run: () => setShowNotifications(true) },
      { id: 'nav-data', group: 'Account', label: 'Data Center', hint: 'Back up or restore your data', icon: '🗄️', keywords: 'backup restore export json', run: () => setShowDataCenter(true) }
    );
  }
  if (currentUser?.userType === 'customer') {
    commandItems.push({ id: 'nav-cart', group: 'Account', label: 'Open Cart', hint: 'Review delivery, VAT and your proforma', icon: '🛒', keywords: 'basket checkout order', run: () => handleCheckout() });
  }
  if (currentUser?.userType === 'company') {
    commandItems.push(
      { id: 'nav-add-product', group: 'Supplier', label: 'Add Product', hint: 'List a new material for buyers', icon: '➕', keywords: 'new listing material', run: () => navigateTo('add-material') },
      { id: 'nav-company', group: 'Supplier', label: 'Company Profile', hint: 'Update your supplier profile and location', icon: '🏢', keywords: 'supplier profile company edit', run: () => handleEditCompany() }
    );
  }
  if (currentUser?.userType === 'transporter') {
    commandItems.push(
      { id: 'nav-transporter', group: 'Transport', label: 'Transporter Dashboard', hint: 'Delivery requests, dispatch, fleet and earnings', icon: '🚛', keywords: 'transport delivery jobs dispatch fleet driver earnings', run: () => navigateTo('transporter-dashboard') },
      { id: 'nav-transport-info', group: 'Transport', label: 'Transport Services', hint: 'How delivery matching and pricing work', icon: '🚚', keywords: 'transport services coverage rates truck', run: () => openInfo('transport') }
    );
  }
  if (currentUser?.userType === 'admin') {
    commandItems.push(
      { id: 'nav-dashboard', group: 'Admin', label: 'Admin Control Room', hint: 'Platform health, compliance and accounts', icon: '🛠️', keywords: 'dashboard overview admin analytics', run: () => navigateTo('analytics') },
      { id: 'admin-add-supplier', group: 'Admin', label: 'Add Supplier', hint: 'Create a supplier login and company profile', icon: '🏢', keywords: 'supplier vendor onboard create account', run: handleAdminAddSupplier },
      { id: 'nav-settings', group: 'Admin', label: 'Platform Settings', hint: 'Delivery, VAT, users and catalogue controls', icon: '⚙️', keywords: 'configuration admin delivery vat', run: () => navigateTo('settings') }
    );
  }
  if (!currentUser) {
    commandItems.push(
      { id: 'auth-login', group: 'Account', label: 'Login', hint: 'Sign in to your E-SCON account', icon: '🔑', keywords: 'sign in account', run: () => navigateTo('login') },
      { id: 'auth-register', group: 'Account', label: 'Create Account', hint: 'Register as a buyer, supplier or transporter', icon: '📝', keywords: 'register sign up new transporter supplier buyer', run: () => navigateTo('register') }
    );
  }
  materials.forEach(material => {
    const company = getCompanyById(material.companyId);
    commandItems.push({
      id: 'product-' + material.id,
      group: 'Products',
      label: material.name,
      hint: `${company?.name || 'Supplier'}${company?.city ? ' - ' + company.city : ''} - ${formatCurrency(material.price)} / ${material.unit}`,
      icon: productCategoryEmoji(material.category),
      keywords: `${material.category} ${material.brand || ''} ${company?.name || ''} ${company?.city || ''}`,
      run: () => setSelectedMaterial(material),
    });
  });

  // ---------- Main render ----------
  return (
    <div className={'app-container ' + (darkMode ? 'dark-mode' : '') + (isMobile ? ' mobile-view' : '')}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      {isMobile ? renderMobileTopBar() : renderHeader()}
      {!isOnline && (
        <div className="offline-banner" role="status">
          <span> You are offline. Saved data stays available; reconnect to sync with the cloud.</span>
        </div>
      )}
      {renderAlert()}

      {/* PWA Install Banner */}
      {showInstallBanner && deferredPrompt && (
        <div className="pwa-install-banner" role="alert">
          <div className="pwa-install-text">
            <span className="pwa-install-icon">2</span>
            <div>
              <strong>Install E-SCON App</strong>
              <p>Add to your home screen for the best experience  works offline!</p>
            </div>
          </div>
          <div className="pwa-install-actions">
            <button className="btn btn-primary btn-sm" onClick={handleInstallPWA}>Install</button>
            <button className="btn btn-secondary btn-sm" onClick={() => setShowInstallGuide(true)}>How to install</button>
            <button className="pwa-install-dismiss" onClick={dismissInstallBanner} title="Dismiss">-</button>
          </div>
        </div>
      )}

      {/* Install guide modal  always reachable via ?install link behaviour */}
      {showInstallGuide && <InstallGuide onClose={() => setShowInstallGuide(false)} />}

      {/* Public proforma opened by scanning a QR code (#escon=...) */}
      {publicProformaData && (
        <PublicProforma
          data={publicProformaData}
          onClose={() => {
            setPublicProformaData(null);
            if (window.location.hash) {
              // Fall back to the app home page without closing the tab
              window.location.hash = '#home';
            }
          }}
        />
      )}

      {showMyLocationPicker && currentUser && (
        <MapPicker
          initialLat={currentUser.lat}
          initialLng={currentUser.lng}
          initialAddress={currentUser.address}
          onLocationSelect={handleSaveMyLocation}
          onClose={() => setShowMyLocationPicker(false)}
        />
      )}

      <div id="main-content" tabIndex={-1} className={'page-transition ' + (pageAnimating ? 'page-enter' : '')}>
      {renderCurrentPage()}
      {renderMaterialDetails()}
      {renderCartSummary()}
      {showProforma && proformaDetails && (
        <ProformaInvoice
          cart={proformaDetails.items}
          report={proformaDetails}
          currentUser={currentUser}
          suppliers={proformaDetails.suppliers
            .map(sup => getCompanyById(sup.supplierId) || null)
            .filter((s): s is Company => s !== null)}
          onClose={() => setShowProforma(false)}
          onBackToPurchase={handleBackToPurchase}
          autoPrint={proformaAutoPrint}
        />
      )}

      {/* Compare Bar */}
      {compareItems.length > 0 && (
        <div className="compare-bar glass">
          <div className="compare-bar-inner">
            <span>- Comparing {compareItems.length} items</span>
            <div className="compare-bar-items">
              {compareItems.map(id => {
                const m = getMaterialById(id);
                return m ? (
                  <span key={id} className="compare-chip">
                    {m.name}
                    <button onClick={() => toggleCompare(id)}>-</button>
                  </span>
                ) : null;
              })}
            </div>
            <div className="compare-bar-actions">
              <button className="btn btn-primary btn-sm" onClick={() => setShowCompare(true)} disabled={compareItems.length < 2}>Compare Now</button>
              <button className="btn btn-secondary btn-sm" onClick={clearCompare}>Clear</button>
            </div>
          </div>
        </div>
      )}

      {/* Compare Modal */}
      {showCompare && compareItems.length >= 2 && (
        <div className="modal-overlay" onClick={() => setShowCompare(false)}>
          <div className="modal-content compare-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h2>- Product Comparison</h2><button className="modal-close" onClick={() => setShowCompare(false)}>-</button></div>
            <div className="modal-body">
              <div className="compare-grid">
                {compareItems.map(id => {
                  const m = getMaterialById(id);
                  if (!m) return null;
                  const company = getCompanyById(m.companyId);
                  return (
                    <div key={id} className="compare-col">
                      <div className="compare-col-header">
                        {renderProductImage(m.images, m.category, 'md')}
                        <h4>{m.name}</h4>
                        <p className="compare-supplier">{company?.name || 'N/A'}</p>
                      </div>
                      <div className="compare-row"><span>Category</span><span>{m.category}</span></div>
                      <div className="compare-row"><span>Price</span><span className="price-cell">{formatCurrency(m.price)}</span></div>
                      <div className="compare-row"><span>Unit</span><span>{m.unit}</span></div>
                      <div className="compare-row"><span>Min Order</span><span>{m.minOrder}</span></div>
                      {canSeeStock && (
                        <div className="compare-row"><span>Stock</span><span className={m.quantity > 0 ? 'in-stock' : 'out-stock'}>{m.quantity}</span></div>
                      )}
                      <div className="compare-row"><span>Rating</span><span> {ratingForMaterial(m)}</span></div>
                      <div className="compare-row"><span>Brand</span><span>{m.brand || ''}</span></div>
                      <div className="compare-row"><span>Weight</span><span>{m.specifications?.weight || ''}</span></div>
                      <div className="compare-row"><span>Origin</span><span>{m.specifications?.origin || 'Ethiopia'}</span></div>
                      {currentUser?.userType === 'customer' && (
                        <button className="btn btn-primary btn-sm" style={{ marginTop: 8, width: '100%' }} onClick={() => {
                          setShowCompare(false);
                          setSelectedMaterial(m);
                        }}>View & Order</button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      </div>
      {isMobile ? renderMobileBottomNav() : renderFooter()}
      {isMobile && renderMobileMoreSheet()}

      {/* ---------- Notifications drawer ---------- */}
      {showNotifications && currentUser && (
        <div className="modal-overlay" onClick={() => setShowNotifications(false)}>
          <div className={'notifications-panel' + (isMobile ? ' notifications-panel-mobile' : '')} onClick={e => e.stopPropagation()}>
            <div className="notifications-header">
              <h3> Notifications</h3>
              <div>
                <button className="btn-secondary btn-sm" onClick={markAllNotificationsRead}>Mark all read</button>
                <button className="modal-close" onClick={() => setShowNotifications(false)}>-</button>
              </div>
            </div>
            <div className="notifications-body">
              {notifications.filter(n => currentUser.userType === 'admin' || n.userId === currentUser.id).length === 0 ? (
                <div className="notif-empty"><span>-</span><p>You're all caught up  no notifications yet.</p></div>
              ) : (
                notifications.filter(n => currentUser.userType === 'admin' || n.userId === currentUser.id).slice().sort((a, b) => b.createdAt - a.createdAt).map(n => (
                  <button key={n.id} className={'notif-item' + (n.read ? '' : ' unread')} onClick={() => markNotificationRead(n.id)}>
                    <span className="notif-icon">
                      {n.type === 'order' ? '' : n.type === 'payment' ? '3' : n.type === 'stock' ? ' ' : n.type === 'rating' ? '' : '1'}
                    </span>
                    <span className="notif-content">
                      {currentUser.userType === 'admin' && n.userId !== currentUser.id && (
                        <span className="notif-recipient">To: {users.find(u => u.id === n.userId)?.name || n.userId}</span>
                      )}
                      <span className="notif-title">{n.title}</span>
                      <span className="notif-msg">{n.message}</span>
                      <span className="notif-time">{(n.category || n.type)}{n.supplierName ? ` - ${n.supplierName}` : ''} - {timeAgo(n.createdAt)}</span>
                    </span>
                    {!n.read && <span className="notif-dot" />}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------- Wallet modal ---------- */}
      {showWallet && currentUser && (
        <div className="modal-overlay" onClick={() => setShowWallet(false)}>
          <div className="modal-content wallet-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h2>3 E-SCON Wallet</h2><button className="modal-close" onClick={() => setShowWallet(false)}>-</button></div>
            <div className="modal-body">
              <div className="wallet-hero">
                <div className="wallet-balance">{formatCurrency(walletBalance(currentUser.id))}</div>
                <div className="wallet-balance-label">Available balance</div>
                <button className="btn btn-primary" onClick={() => setShowTopUp(true)}>- Top Up</button>
              </div>
              <div className="wallet-methods-note">
                 Wallet payments settle instantly. Suppliers are credited automatically on delivery (net of an 8% platform fee).
                 Mobile-money, card, PSS and PayPal top-ups are running in test mode until provider credentials are connected.
              </div>
              {showTopUp && (
                <div className="topup-panel">
                  <h4>Top up your wallet</h4>
                  <div className="topup-quick">
                    {[5000, 10000, 20000, 50000].map(amt => (
                      <button key={amt} className={'topup-quick-btn' + (topUpAmount === amt ? ' active' : '')} onClick={() => setTopUpAmount(amt)}>{formatCurrency(amt)}</button>
                    ))}
                  </div>
                  <input type="number" className="form-input" value={topUpAmount} min={100} onChange={(e) => setTopUpAmount(parseInt(e.target.value))} />
                  <div className="topup-methods">
                    {['Telebirr', 'Awash Birr', 'CBE Birr', 'Card', 'PSS', 'PayPal'].map(m => (
                      <label key={m} className={'topup-method' + (topUpMethod === m ? ' active' : '')}>
                        <input type="radio" name="topupMethod" checked={topUpMethod === m} onChange={() => setTopUpMethod(m)} />
                        {m}
                      </label>
                    ))}
                  </div>
                  <p className="ws-note">
                    Test mode: the wallet ledger is updated locally and synced, but no
                    real provider transaction is created. Add provider keys before going live.
                  </p>
                  <button className="btn btn-primary btn-block" onClick={() => topUpWallet(topUpAmount, topUpMethod)}>
                    Simulate {formatCurrency(topUpAmount)} top-up via {topUpMethod}
                  </button>
                </div>
              )}
              <div className="wallet-ledger">
                <h4>Recent activity</h4>
                {transactions.filter(t => t.userId === currentUser.id).length === 0 ? (
                  <p className="reviews-empty">No transactions yet. Top up or place an order to get started.</p>
                ) : (
                  <div className="ledger-list">
                    {transactions.filter(t => t.userId === currentUser.id).slice(0, 15).map(tx => (
                      <div key={tx.id} className="ledger-item">
                        <span className={'ledger-icon ledger-' + tx.kind}>
                          {tx.kind === 'topup' ? '-' : tx.kind === 'payment' ? '-' : tx.kind === 'income' ? '' : ''}
                        </span>
                        <span className="ledger-info">
                          <strong>{tx.note}</strong>
                          <small>{timeAgo(tx.date)} - Balance {formatCurrency(tx.balanceAfter)}</small>
                        </span>
                        <span className={'ledger-amount ' + (tx.kind === 'topup' || tx.kind === 'income' || tx.kind === 'refund' ? 'positive' : 'negative')}>
                          {tx.kind === 'topup' || tx.kind === 'income' || tx.kind === 'refund' ? '+' : ''}{formatCurrency(tx.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------- Data Center (backup & restore) ---------- */}
      {showDataCenter && currentUser && (
        <div className="modal-overlay" onClick={() => setShowDataCenter(false)}>
          <div className="modal-content data-center-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h2> Data Center</h2><button className="modal-close" onClick={() => setShowDataCenter(false)}>-</button></div>
            <div className="modal-body">
              <div className="dc-card">
                <div className="dc-icon"></div>
                <h4>Export backup</h4>
                <p>Download all products, orders, wallet, notifications and settings as a portable JSON file.</p>
                <button className="btn btn-primary" onClick={handleBackupExport}> Download JSON backup</button>
              </div>
              <div className="dc-card dc-danger">
                <div className="dc-icon"></div>
                <h4>Restore backup</h4>
                <p>Load a previous backup file. This replaces the current app data on this device.</p>
                <label className="btn btn-secondary">
                   Choose backup file
                  <input type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleBackupRestore(file);
                  }} />
                </label>
              </div>
              <p className="dc-note">  Backups are stored locally in your browser. Export regularly to keep a safe copy.</p>
            </div>
          </div>
        </div>
      )}

      <CommandPalette
        open={showCommandPalette}
        items={commandItems}
        onClose={() => setShowCommandPalette(false)}
        onSearch={(term) => {
          navigateTo('search-materials');
          setFormData(prev => ({ ...prev, searchQuery: term }));
        }}
      />
    </div>
  );
}

export default App;

