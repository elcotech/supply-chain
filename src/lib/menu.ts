// ===== Role-based main menu (E-SCON 5.4) =====
// Single source of truth for role navigation. The five primary interfaces
// (Administration, Supplier, Customer / Contractor, Logistics / Transporter and
// Guest / Public) mirror the "E-SCON note" portal specification item for item.

import { UserRole } from '../types';

export type MenuKey = 'admin' | 'supplier' | 'customer' | 'guest' | 'transporter';

export interface MenuSection {
  id: string;
  label: string;
  icon: string;
  hint: string;
  page?: string;
}

export interface RoleMenu {
  key: MenuKey;
  title: string;
  subtitle: string;
  sections: MenuSection[];
  page: string;
}

export const MENUS: Record<MenuKey, RoleMenu> = {
  // ===== Portal 01 - Administration (navy) =====
  admin: {
    key: 'admin',
    title: 'Administration',
    subtitle: 'Complete platform management, monitoring and control.',
    page: 'admin-workspace',
    sections: [
      { id: 'home', label: 'Home', icon: '🏠', hint: 'Vision, mission, services of E-SCON, advertisements and graphics.' },
      { id: 'dashboard', label: 'Dashboard', icon: '📊', hint: 'Platform overview, KPIs and recent activity.' },
      { id: 'users', label: 'User Management', icon: '👥', hint: 'Registration, user roles, accounts and permissions.' },
      { id: 'suppliers', label: 'Supplier Management', icon: '🏢', hint: 'Registration, verification, approval and suspension.' },
      { id: 'customers', label: 'Customer Management', icon: '🧑‍💼', hint: 'Customer profiles, projects and activity.' },
      { id: 'materials', label: 'Material Management', icon: '📦', hint: 'Categories, products, units and specifications.' },
      { id: 'gis', label: 'GIS Map & Locations', icon: '🗺️', hint: 'Supplier maps, project locations and GPS coordinates.' },
      { id: 'logistics', label: 'Logistics Management', icon: '🚚', hint: 'Transport providers, vehicles and drivers.' },
      { id: 'orders', label: 'Orders & Procurement', icon: '🧾', hint: 'Orders, RFQs, quotations and order status.' },
      { id: 'finance', label: 'Payment & Finance', icon: '💳', hint: 'Payments, fees, commissions and reconciliation.' },
      { id: 'ai', label: 'AI & Smart Analytics', icon: '🤖', hint: 'Price intelligence, recommendations and forecasting.' },
      { id: 'copilot', label: 'Copilot', icon: '🤖', hint: 'AI assistant for platform insights.' },
      { id: 'insights', label: 'Insight', icon: '💡', hint: 'Key insights and recommendations.' },
      { id: 'marketplace', label: 'Marketplace', icon: '🛍️', hint: 'Browse and manage marketplace listings.' },
      { id: 'reports', label: 'Reports & Analytics', icon: '📑', hint: 'Sales, procurement, logistics and financial reports.' },
      { id: 'verification', label: 'Verification & Approvals', icon: '✅', hint: 'Document verification and approval queues.' },
      { id: 'communications', label: 'Notifications & Communication', icon: '📣', hint: 'SMS, email, push announcements and broadcast.' },
      { id: 'security', label: 'Security & Access Control', icon: '🔒', hint: 'Authentication, audit logs and permissions.' },
      { id: 'settings', label: 'System Settings', icon: '⚙️', hint: 'Platform configuration and integrations.' },
      { id: 'support', label: 'Customer Support', icon: '🎧', hint: 'Complaints, disputes and help desk.' },
      { id: 'notifications', label: 'Notifications', icon: '🔔', hint: 'Orders, quotation and payment alerts.' },
      { id: 'account-settings', label: 'Settings', icon: '🛠️', hint: 'Account and security settings.' },
    ],
  },
  // ===== Portal 02 - Supplier (green) =====
  supplier: {
    key: 'supplier',
    title: 'Supplier',
    subtitle: 'Manage products, prices, inventory, quotations, orders and deliveries.',
    page: 'supplier-workspace',
    sections: [
      { id: 'dashboard', label: 'Dashboard', icon: '📊', hint: 'Sales, orders, quotations and revenue.' },
      { id: 'profile', label: 'Supplier Profile', icon: '🏢', hint: 'Company information, address and contacts.' },
      { id: 'verification', label: 'Business Verification', icon: '✅', hint: 'License, tax documents and verification.' },
      { id: 'products', label: 'Product Management', icon: '📦', hint: 'Add, edit and remove materials.' },
      { id: 'catalogue', label: 'Material Catalogue', icon: '🗂️', hint: 'Cement, sand, aggregate, steel and HCB.' },
      { id: 'prices', label: 'Price Management', icon: '💰', hint: 'Unit prices, price updates and discounts.' },
      { id: 'inventory', label: 'Inventory Management', icon: '🗃️', hint: 'Stock quantity and availability.' },
      { id: 'rfqs', label: 'Customer Requests', icon: '📨', hint: 'RFQs and customer inquiries.' },
      { id: 'quotations', label: 'Quotations', icon: '📄', hint: 'Prepare and submit quotations.' },
      { id: 'orders', label: 'Order Management', icon: '🧾', hint: 'Accept, reject and process orders.' },
      { id: 'logistics', label: 'Logistics Coordination', icon: '🚚', hint: 'Arrange transport and pickup.' },
      { id: 'locations', label: 'GIS Location', icon: '📍', hint: 'Supplier GPS location and service area.' },
      { id: 'payments', label: 'Payments & Earnings', icon: '💳', hint: 'Sales, receipts and settlements.' },
      { id: 'reviews', label: 'Customer Reviews', icon: '⭐', hint: 'Ratings and feedback.' },
      { id: 'messages', label: 'Messages', icon: '💬', hint: 'Customer and transporter communication.' },
      { id: 'reports', label: 'Reports', icon: '📑', hint: 'Sales, inventory and performance.' },
      { id: 'analytics', label: 'Analytics', icon: '📈', hint: 'Sales and performance analytics.' },
      { id: 'copilot', label: 'Copilot', icon: '🤖', hint: 'AI assistant for supplier insights.' },
      { id: 'insights', label: 'Insight', icon: '💡', hint: 'Key insights and recommendations.' },
      { id: 'marketplace', label: 'Marketplace', icon: '🛍️', hint: 'Browse the marketplace.' },
      { id: 'notifications', label: 'Notifications', icon: '🔔', hint: 'Orders, quotation and payment alerts.' },
      { id: 'settings', label: 'Settings', icon: '⚙️', hint: 'Account and security settings.' },
    ],
  },
  // ===== Portal 03 - Customer / Contractor (blue) =====
  customer: {
    key: 'customer',
    title: 'Customer / Contractor',
    subtitle: 'Discover materials, compare prices, request quotations and track deliveries.',
    page: 'customer-workspace',
    sections: [
      { id: 'dashboard', label: 'Dashboard', icon: '📊', hint: 'Orders, quotations and spending.' },
      { id: 'profile', label: 'My Profile', icon: '👤', hint: 'Personal and business information.' },
      { id: 'projects', label: 'My Projects', icon: '🏗️', hint: 'Construction sites and project records.' },
      { id: 'marketplace', label: 'Material Marketplace', icon: '🛍️', hint: 'Browse construction materials.' },
      { id: 'suppliers', label: 'Supplier Directory', icon: '🏢', hint: 'Search and compare suppliers.' },
      { id: 'map', label: 'GIS Map & Locations', icon: '🗺️', hint: 'Nearby suppliers and route maps.' },
      { id: 'compare', label: 'Smart Price Comparison', icon: '⚖️', hint: 'Compare prices and delivery costs.' },
      { id: 'cart', label: 'Cart & Procurement', icon: '🛒', hint: 'Select products and quantities.' },
      { id: 'rfq', label: 'RFQ & Quotations', icon: '📨', hint: 'Request and review quotations.' },
      { id: 'orders', label: 'Orders Management', icon: '📦', hint: 'Place and manage purchases.' },
      { id: 'proforma', label: 'Proforma Invoices', icon: '🧾', hint: 'Create, review and download proformas.' },
      { id: 'delivery', label: 'Logistics & Delivery', icon: '🚚', hint: 'Request transport and track delivery.' },
      { id: 'payments', label: 'Payment & Finance', icon: '💳', hint: 'Telebirr, bank transfer and cash records.' },
      { id: 'documents', label: 'Invoices & Receipts', icon: '📄', hint: 'Financial documents.' },
      { id: 'reviews', label: 'Reviews & Ratings', icon: '⭐', hint: 'Review suppliers and transporters.' },
      { id: 'messages', label: 'Messages', icon: '💬', hint: 'Communicate with providers.' },
      { id: 'notifications', label: 'Notifications', icon: '🔔', hint: 'Order, payment and delivery updates.' },
      { id: 'analytics', label: 'Reports & Analytics', icon: '📈', hint: 'Procurement and expenditure reports.' },
      { id: 'copilot', label: 'Copilot', icon: '🤖', hint: 'AI assistant for procurement insights.' },
      { id: 'insights', label: 'Insight', icon: '💡', hint: 'Key insights and recommendations.' },
      { id: 'help', label: 'Help & Support', icon: '🎧', hint: 'Customer assistance.' },
      { id: 'settings', label: 'Settings', icon: '⚙️', hint: 'Language and preferences.' },
    ],
  },
  // ===== Portal 04 - Logistics / Transporter (purple) =====
  transporter: {
    key: 'transporter',
    title: 'Logistics',
    subtitle: 'Delivery requests, fleet, dispatch, routes and earnings.',
    page: 'transporter-dashboard',
    sections: [
      { id: 'overview', label: 'Logistics Dashboard', icon: '📊', hint: 'Requests, active and completed trips, earnings.' },
      { id: 'profile', label: 'Transport Company Profile', icon: '🏢', hint: 'Business identity, licence and contacts.' },
      { id: 'vehicles', label: 'Vehicle & Fleet', icon: '🚛', hint: 'Trucks, types, capacities and maintenance.' },
      { id: 'drivers', label: 'Driver Management', icon: '👷', hint: 'Driver profiles, licences and assignments.' },
      { id: 'requests', label: 'Delivery Requests', icon: '📨', hint: 'Receive and accept delivery requests.' },
      { id: 'pricing', label: 'Transport Quotations', icon: '💰', hint: 'Preview pricing and submit transport quotes.' },
      { id: 'routes', label: 'Route & Distance', icon: '🧭', hint: 'Route and distance calculation.' },
      { id: 'gps', label: 'Live GPS Tracking', icon: '📍', hint: 'Share vehicle location and delivery progress.' },
      { id: 'dispatch', label: 'Shipment Management', icon: '📦', hint: 'Assign assets and move shipments.' },
      { id: 'pod', label: 'Orders & Proof of Delivery', icon: '🧾', hint: 'Delivery orders and proof of delivery.' },
      { id: 'earnings', label: 'Payments & Earnings', icon: '💳', hint: 'Invoices, earnings and payment status.' },
      { id: 'analytics', label: 'Performance Analytics', icon: '📈', hint: 'Trips, revenue and performance.' },
      { id: 'copilot', label: 'Copilot', icon: '🤖', hint: 'AI assistant for logistics insights.' },
      { id: 'insights', label: 'Insight', icon: '💡', hint: 'Key insights and recommendations.' },
      { id: 'marketplace', label: 'Marketplace', icon: '🛍️', hint: 'Browse marketplace listings.' },
    ],
  },
  // ===== Portal 05 - Guest / Public (orange) =====
  guest: {
    key: 'guest',
    title: 'Guest / Public',
    subtitle: 'Explore materials, prices and suppliers without registration.',
    page: 'guest-workspace',
    sections: [
      { id: 'home', label: 'Guest Homepage', icon: '🏠', hint: 'Featured materials, market trends and supplier highlights.' },
      { id: 'marketplace', label: 'Browse Materials', icon: '🛍️', hint: 'Public products, categories and advertised prices.', page: 'marketplace' },
      { id: 'analytics', label: 'Analytics', icon: '📈', hint: 'Public marketplace analytics.' },
      { id: 'copilot', label: 'Copilot', icon: '🤖', hint: 'AI assistant for market insights.' },
      { id: 'insights', label: 'Insight', icon: '💡', hint: 'Key insights and recommendations.' },
      { id: 'catalogue', label: 'Product Details', icon: '📦', hint: 'Product specs, images, units and advertised prices.', page: 'search-materials' },
      { id: 'directory', label: 'Find Suppliers', icon: '🏢', hint: 'Verified suppliers, profiles and product categories.', page: 'supplier-directory' },
      { id: 'map', label: 'Supplier Location Map', icon: '🗺️', hint: 'Verified supplier locations in Addis Ababa and beyond.', page: 'supplier-directory' },
      { id: 'compare', label: 'Public Price Comparison', icon: '⚖️', hint: 'Compare published prices, suppliers and distances.', page: 'search-materials' },
      { id: 'transport', label: 'Transport Services', icon: '🚛', hint: 'Transport options, routes and delivery services.', page: 'info' },
      { id: 'tracking', label: 'Order Tracking', icon: '📍', hint: 'Track an order and verify a proforma by QR.', page: 'info' },
      { id: 'faq', label: 'FAQs & Contact', icon: '❓', hint: 'Frequently asked questions and support contact.', page: 'info' },
      { id: 'register', label: 'Register', icon: '📝', hint: 'Customer, supplier and logistics registration.', page: 'register' },
      { id: 'contact', label: 'Contact', icon: '📞', hint: 'Contact form, email, telephone and office location.', page: 'info' },
    ],
  },
};

export const MENU_ORDER: MenuKey[] = ['admin', 'supplier', 'customer', 'guest', 'transporter'];

export const menuForRole = (role: UserRole | null | undefined): MenuKey => {
  if (role === 'admin') return 'admin';
  if (role === 'company') return 'supplier';
  if (role === 'customer') return 'customer';
  if (role === 'transporter') return 'transporter';
  return 'guest';
};

export const sectionById = (menu: MenuKey, id: string): MenuSection | undefined =>
  MENUS[menu].sections.find(section => section.id === id);

export const sectionHint = (menu: MenuKey, id: string): string =>
  sectionById(menu, id)?.hint || '';
