export type UserRole = 'customer' | 'company' | 'admin' | 'transporter';

export interface User {
  id: string;
  name: string;
  email: string;
  password: string;
  phone: string;
  address: string;
  city: string;
  userType: UserRole;
  companyName?: string;
  lat: number;
  lng: number;
  registered: string;
  loginAttempts: number;
  lockUntil: number;
  tinNumber: string;
  businessLicense: string;
  vatRegistered: boolean;
  vatNumber: string;
}

export interface Company {
  id: string;
  userId: string;
  name: string;
  description: string;
  location: string;
  city: string;
  lat: number;
  lng: number;
  rating: number;
  totalOrders: number;
  established: string;
  tinNumber: string;
  businessLicense: string;
  vatNumber: string;
  tradeLicenseExpiry: string;
  complianceStatus: 'compliant' | 'pending' | 'non-compliant';
  /** Hide this supplier from public display and search results. */
  hidden?: boolean;
  /** Whether this supplier may appear in display listings. */
  displayable?: boolean;
  /** Whether this supplier may appear in search results. */
  searchable?: boolean;
  logo?: string;
  website?: string;
  workingHours?: string;
  phone?: string;
  email?: string;
}

/**
 * Delivery terms a supplier publishes for a material.
 *
 * When `offered` is true the buyer can tick "include delivery cost" on that cart
 * line and the fee is the supplier's own rate: a flat *delivery service starting
 * fee* plus a *per-kilometre* charge applied to the real supplier  to  buyer
 * distance, which is only known later (at cart/proforma time). When the supplier
 * leaves it off, the platform's admin-configured delivery rules apply instead.
 */
export interface MaterialDelivery {
  offered: boolean;
  /** ETB charged for every kilometre travelled (0 = distance is not billed). */
  perKm: number;
  /** Flat "delivery service starting fee" (ETB) charged once delivery is used. */
  startFee: number;
}

export interface Material {
  id: string;
  companyId: string;
  name: string;
  category: string;
  basePrice: number;
  profitMargin: number;
  price: number;
  quantity: number;
  unit: string;
  minOrder: number;
  description: string;
  transportCost: number;
  rating: number;
  brand?: string;
  model?: string;
  /** Optional per-km delivery terms published by the supplier. */
  delivery?: MaterialDelivery;
  specifications?: {
    weight?: string;
    dimensions?: string;
    grade?: string;
    origin?: string;
    certification?: string[];
    weightPerUnit?: number;
    materialType?: string;
  };
  images: string[];
  taxIncluded: boolean;
  vatPercentage: number;
  lastUpdated: string;
  /** Rolling price-snapshot history used by the AI price-forecast chart. */
  priceHistory?: PricePoint[];
  /** Hide this product from public display and search results. */
  hidden?: boolean;
  /** Whether this product may appear in display listings. */
  displayable?: boolean;
  /** Whether this product may appear in search results. */
  searchable?: boolean;
}

/** A single price snapshot (timestamp + selling price) in a material's history. */
export interface PricePoint {
  date: number;
  price: number;
}

export type WorkflowOrderStatus =
  | 'submitted'
  | 'supplier_reviewing'
  | 'supplier_quotation_received'
  | 'proforma_approved'
  | 'payment_confirmed'
  | 'materials_preparing'
  | 'transporter_assigned'
  | 'delivery_in_transit'
  | 'customer_confirmed_receipt'
  | 'order_completed';

export type LegacyOrderStatus = 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';

export type OrderStatus = WorkflowOrderStatus | LegacyOrderStatus;

export interface Order {
  id: string;
  customerId: string;
  companyId: string;
  materialId: string;
  quantity: number;
  unitPrice: number;
  transportCost: number;
  totalAmount: number;
  status: OrderStatus;
  workflowStatus?: WorkflowOrderStatus;
  orderDate: string;
  deliveryDate?: string;
  address: string;
  notes?: string;
  invoiceNumber: string;
  /** Human-readable unique order reference generated when the order is placed. */
  orderNumber?: string;
  /** Exact road distance captured for delivery pricing (km). */
  deliveryDistanceKm?: number;
  taxAmount: number;
  vatAmount: number;
  paymentMethod: string;
  paymentStatus: 'pending' | 'paid' | 'failed' | 'refunded';
  /** True when the buyer ticked "include delivery cost" for this order line. */
  deliveryIncluded?: boolean;
  /** True when this order was settled from the buyer's E-SCON wallet. */
  walletPayment?: boolean;
  /** True once the supplier's wallet has been credited for a paid order. */
  revenueCredited?: boolean;
  /** Transporter account currently responsible for the delivery. */
  transporterId?: string;
  /** Operational delivery state, separate from the commercial order status. */
  transportStatus?: TransportJobStatus;
  /** Fee quoted/accepted for the transport job (ETB). */
  transportFee?: number;
  transportAcceptedAt?: string;
  transportDeliveredAt?: string;
  assignedVehicleId?: string;
  assignedDriverId?: string;
  /** Proof-of-delivery captured when the transporter completes the job. */
  transportPod?: TransportProof;
}

export type TransportJobStatus =
  | 'requested'
  | 'accepted'
  | 'picked_up'
  | 'in_transit'
  | 'delivered';

export interface TransportProof {
  receivedBy: string;
  note: string;
  deliveredAt: string;
}

export interface TransportVehicle {
  id: string;
  plate: string;
  type: string;
  capacityTons: number;
  makeModel: string;
  year: string;
  status: 'available' | 'in_service' | 'maintenance';
}

export interface TransportDriver {
  id: string;
  name: string;
  phone: string;
  licenseNumber: string;
  licenseExpiry: string;
  status: 'available' | 'on_trip' | 'off_duty';
}

/**
 * Operational profile for a verified transport company. Kept separate from
 * `Company` because transporters are not product suppliers and must not appear
 * in the supplier directory or marketplace.
 */
export interface TransporterProfile {
  id: string;
  userId: string;
  companyName: string;
  description: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  tinNumber: string;
  licenseNumber: string;
  serviceAreas: string[];
  verified: boolean;
  rating: number;
  completedJobs: number;
  /** Starting fee charged once per job (ETB). */
  startFee: number;
  /** Charge per road kilometre (ETB). */
  ratePerKm: number;
  /** Charge per tonne carried (ETB). */
  ratePerTon: number;
  vehicles: TransportVehicle[];
  drivers: TransportDriver[];
}

export interface Alert {
  message: string;
  type: 'success' | 'danger' | 'warning' | 'info';
}

export interface FormData {
  loginEmail: string;
  loginPassword: string;
  selectedUser: string;
  registerFullName: string;
  registerEmail: string;
  registerPassword: string;
  registerPhone: string;
  registerAddress: string;
  registerCity: string;
  registerLat: number;
  registerLng: number;
  registerCompanyName: string;
  registerUserType: string;
  registerServiceAreas: string;
  registerLicenseNumber: string;
  tinNumber: string;
  businessLicense: string;
  vatNumber: string;
  vatRegistered: boolean;
  materialName: string;
  materialCategory: string;
  materialPrice: string;
  materialQuantity: string;
  materialUnit: string;
  materialMinOrder: string;
  materialDescription: string;
  searchQuery: string;
  searchCategory: string;
  searchMaxPrice: string;
  searchSupplier: string;
  searchCity: string;
  searchSortBy: string;
  orderQuantity: string;
  orderAddress: string;
  materialBrand: string;
  materialModel: string;
  materialWeight: string;
  materialDimensions: string;
  materialGrade: string;
  materialOrigin: string;
  materialCertifications: string;
  materialProfitMargin: string;
  materialTransportCost: string;
  materialVatPercentage: string;
  materialTaxIncluded: boolean;
  materialWeightPerUnit: string;
  materialImages: string[];
  materialDeliveryOffered: boolean;
  materialDeliveryPerKm: string;
  materialDeliveryStartFee: string;
  // Company edit fields
  companyName: string;
  companyDescription: string;
  companyLocation: string;
  companyCity: string;
  companyPhone: string;
  companyEmail: string;
  companyWebsite: string;
  companyWorkingHours: string;
  companyTinNumber: string;
  companyBusinessLicense: string;
  companyVatNumber: string;
  companyTradeLicenseExpiry: string;
}

export interface SearchResult extends Material {
  company?: Company;
  totalCost?: number;
  estimatedTransport?: number;
  distance?: number;
}

export interface CartItem {
  id: string;
  materialId: string;
  materialName: string;
  supplierId: string;
  supplierName: string;
  quantity: number;
  price: number;
  unit: string;
  minOrder: number;
  vatPercentage: number;
  specifications?: Material['specifications'];
  basePrice: number;
  profitMargin: number;
  weightPerUnit: number;
  /**
   * The buyer's "with / without delivery cost" choice for this line. Optional so
   * carts persisted before the option existed still load; `undefined` is read as
   * `true` (delivery included), which is how the cart has always behaved.
   */
  includeDelivery?: boolean;
  /** The supplier's published per-km rate, snapshotted when the line was added. */
  deliveryRate?: MaterialDelivery;
  /**
   * The exact road distance (km) measured on the product page when this line
   * was added. Pricing and the placed order reuse this value verbatim so the
   * cart delivery cost can never disagree with the KM the buyer just saw.
   * Older carts have no value and fall back to a fresh routing lookup.
   */
  distanceKm?: number;
}

/** How a supplier's delivery fee was priced for one cart/order. */
export type DeliveryMode = 'supplier' | 'platform' | 'none';

export interface CartSupplier {
  supplierId: string;
  supplierName: string;
  supplierCity: string;
  distanceKm: number;
  transportCost: number;
  items: CartItem[];
  /** Whether this supplier's fee came from its own per-km rate, the platform, or nowhere. */
  deliveryMode?: DeliveryMode;
  /** Short human-readable pricing basis, e.g. "15 ETB/km + 300 ETB start". */
  deliveryBasis?: string;
}

export interface CartReport {
  items: CartItem[];
  subtotal: number;
  vatAmount: number;
  /** VAT rate (%) applied once to the aggregate goods subtotal. */
  vatRate?: number;
  transportCost: number;
  total: number;
  distanceKm: number;
  suppliers: CartSupplier[];
  supplierName: string;
  supplierCity: string;
  itemCount: number;
  uniqueItems: number;
  currency: string;
  reportDate: string;
  /* Delivery & minimum-order metadata resolved against system settings */
  freeDeliveryApplied?: boolean;
  minOrderEnabled?: boolean;
  minOrderAmount?: number;
  belowMinOrder?: boolean;
}

/**
 * Platform configuration that administrators can change at runtime.
 * Persisted in localStorage under the `system_settings` key.
 */
export interface DeliveryZone {
  id: string;
  name: string;
  /** Ethiopian cities covered by this zone (see ETHIOPIAN_CITIES). */
  cities: string[];
  /** Flat delivery fee (ETB) applied when the customer's city matches. */
  fee: number;
}

export interface DeliverySettings {
  /** 'distance-based' calculates from OSRM distance; 'fixed' uses a flat fee. */
  mode: 'distance-based' | 'fixed';
  /** Flat fee used when mode === 'fixed'. */
  fixedFee: number;
  /** Base fee before distance/variable additions (ETB). */
  distanceBaseFee: number;
  /** Added cost per km per tonne (ETB). */
  distancePerKmPerTon: number;
  /** Orders with a goods subtotal >= this amount ship free (0 disables). */
  freeDeliveryThreshold: number;
  /** Per-city/zone overrides. When a customer's city matches, its fee wins. */
  zones: DeliveryZone[];
}

export interface MinOrderSettings {
  /** Whether the minimum-order rule is enforced. */
  enabled: boolean;
  /** Minimum cart goods subtotal (ETB) before VAT/delivery. */
  amount: number;
}

export interface VatSettings {
  /** Whether VAT is charged on the goods subtotal. */
  enabled: boolean;
  /** VAT rate (%) applied once to the whole net goods subtotal. */
  rate: number;
}

export interface SystemSettings {
  version: number;
  currency: 'ETB';
  delivery: DeliverySettings;
  minOrder: MinOrderSettings;
  vat: VatSettings;
}

/**
 * Compact, non-sensitive proforma summary embedded in the printed/spoken QR.
 * Intentionally excludes passwords, full addresses, TIN / VAT numbers, phone
 * numbers and email addresses so that scanning never leaks private data.
 */
export interface ProformaShareData {
  v: number;
  n: string; // proforma number
  d: string; // ISO date
  b: string; // buyer name (display only)
  s: { n: string; c: string }[]; // suppliers: name + city
  i: { n: string; u: string; q: number; p: number; d?: 0 | 1 }[]; // items (d = delivery included)
  /** Per-supplier delivery breakdown: name, distance km, fee. */
  f?: { n: string; k: number; c: number }[];
  /** True line-item count, present only when the QR had to truncate the item list. */
  tc?: number;
  sub: number; // subtotal
  vat: number; // VAT amount
  del: number; // delivery fee
  tot: number; // grand total
  c: 'ETB';
}

/** Platform notification shown in the bell drawer. Persisted per app. */
export interface AppNotification {
  id: string;
  userId: string;
  type: 'order' | 'payment' | 'stock' | 'system' | 'rating' | 'quotation' | 'rfq';
  title: string;
  message: string;
  createdAt: number;
  read: boolean;
  category?: string;
  supplierId?: string;
  supplierName?: string;
}

/** A wallet ledger entry (top-up, payment, income, refund). */
export interface WalletTx {
  id: string;
  userId: string;
  kind: 'topup' | 'payment' | 'income' | 'refund';
  amount: number;
  balanceAfter: number;
  note: string;
  date: number;
}

/** Customer rating left on a delivered order / product. */
export interface ProductReview {
  id: string;
  materialId: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  date: number;
  orderId?: string;
}

/**
 * A customer construction project. Groups material requirements, budget and a
 * delivery site so procurement can be tracked per project (spec 4.3).
 */
export interface Project {
  id: string;
  customerId: string;
  name: string;
  description: string;
  budget: number;
  siteAddress: string;
  city: string;
  lat?: number;
  lng?: number;
  managerName: string;
  managerPhone: string;
  startDate: string;
  endDate: string;
  status: 'planning' | 'active' | 'on_hold' | 'completed';
  notes?: string;
}

/** A request for quotation sent by a customer to one or more suppliers. */
export interface Rfq {
  id: string;
  customerId: string;
  customerName: string;
  /** Set when the request targets a catalogue product. */
  materialId?: string;
  materialName: string;
  category: string;
  quantity: number;
  unit: string;
  siteAddress: string;
  city: string;
  requiredBy: string;
  notes: string;
  supplierIds: string[];
  status: 'open' | 'quoted' | 'closed' | 'cancelled';
  createdAt: number;
}

/** A supplier's priced response to an RFQ. */
export interface Quotation {
  id: string;
  rfqId: string;
  supplierId: string;
  supplierName: string;
  unitPrice: number;
  quantity: number;
  deliveryFee: number;
  validUntil: string;
  notes: string;
  status: 'submitted' | 'accepted' | 'declined';
  createdAt: number;
}

/** Complaint or dispute raised by any platform role (spec 2.14, 4.18). */
export interface Complaint {
  id: string;
  userId: string;
  userName: string;
  role: UserRole;
  category: 'product' | 'delivery' | 'payment' | 'quotation' | 'service';
  subject: string;
  message: string;
  againstId?: string;
  againstName?: string;
  orderId?: string;
  status: 'open' | 'investigating' | 'resolved' | 'rejected';
  response?: string;
  createdAt: number;
  updatedAt: number;
}

/** Append-only security/audit entry shown in Administration  to  Security & Audit. */
export interface AuditEvent {
  id: string;
  at: number;
  actorId: string;
  actorName: string;
  action: string;
  detail: string;
}

/** Platform-level localisation and support configuration (spec 2.17). */
export interface PlatformProfile {
  country: string;
  defaultLanguage: 'en' | 'am';
  currency: string;
  taxLabel: string;
  supportPhone: string;
  supportEmail: string;
  /** Security policy surfaced in Administration  to  Security & Audit. */
  mfaRequired: boolean;
}

/** Snapshot serialized to JSON by the Data Center backup/restore. */
export interface BackupPayload {
  app: 'ESCON';
  version: number;
  exportedAt: string;
  users: User[];
  companies: Company[];
  materials: Material[];
  orders: Order[];
  transporterProfiles?: TransporterProfile[];
  notifications: AppNotification[];
  wallets: Record<string, number>;
  transactions: WalletTx[];
  reviews: ProductReview[];
  settings: SystemSettings | null;
  projects?: Project[];
  rfqs?: Rfq[];
  quotations?: Quotation[];
  complaints?: Complaint[];
  platform?: PlatformProfile;
}

/** One line selected in the customer order workflow before it is staged. */
export interface WorkflowSelection {
  materialId: string;
  quantity: number;
  includeDelivery: boolean;
  distanceKm?: number;
}

export type WorkflowPaymentMethod =
  | 'wallet'
  | 'bank'
  | 'cod'
  | 'telebirr'
  | 'awash'
  | 'cbe'
  | 'card'
  | 'pss'
  | 'paypal';

/** Optional delivery instructions captured by the customer workflow. */
export interface WorkflowDeliveryDetails {
  address?: string;
  requiredDate?: string;
  instructions?: string;
}

/** Delivery estimate shared by the GPS and payment stages of the workflow. */
export interface DeliveryEstimate {
  distanceKm: number;
  durationMin: number;
  transportCost: number;
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
}

/** Confirmation returned by the single authoritative order-commit path. */
export interface OrderReceipt {
  orderIds: string[];
  orderNumbers: string[];
  total: number;
  transportCost: number;
  paymentMethod: WorkflowPaymentMethod;
  transactionId: string;
  paid: boolean;
  createdAt: number;
}

/** Live vehicle position published by a transporter and read by the buyer. */
export interface LiveGpsPosition {
  sharing: boolean;
  lat: number | null;
  lng: number | null;
  updatedAt?: number;
}