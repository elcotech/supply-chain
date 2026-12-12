# E-SCON 5.4.1 - Ethio-Supply Chain Optimization Network

> **AI-Powered Integrated Supply Chain Network** - Mobile App + Web Platform + Global Network
>
> Brand: Deep navy, professional blue, white and restrained gold. Clean, modern, professional and consistent across all devices.

A single-page React + TypeScript platform connecting Ethiopian suppliers and customers: live product search, a filterable marketplace, GIS supplier mapping with driving routes, distance & transport-cost calculation, a canonical 10-step order workflow with role-aware tracking, VAT-exclusive product pricing with one configurable VAT calculated on the whole cart at checkout, role-aware analytics, a data-grounded on-device Copilot, editable demo data, an admin data manager, supplier & customer dashboards, product photos, CSV exports for suppliers and admins, and a global live date/time widget with invert-color & transparency toggles.

The platform is organised into **five role portals** — Administration (navy), Supplier (green), Customer / Contractor (blue), Logistics / Transporter (purple) and Guest / Public (orange) — each with the main menu and sub-features defined in the *E-SCON note* specification. The role menus live in one place, `src/lib/menu.ts`.

##  Documentation

| Document | Audience | Contents |
| --- | --- | --- |
| [**TECHNICAL_DOCUMENTATION.md**](./TECHNICAL_DOCUMENTATION.md) | Developers | The single source of truth: architecture, data models, features, integrations, styling, responsive design, deployment, troubleshooting |
| [docs/USER_GUIDE.md](./docs/USER_GUIDE.md) | End users | How to search, order, print proformas, sell, install the app, and troubleshoot |
| [docs/ANDROID_BUILD.md](./docs/ANDROID_BUILD.md) | Developers | Building the debug APK and signed release AAB with Capacitor, JDK 17 and the Android SDK |
| [docs/CLOUD_DATABASE.md](./docs/CLOUD_DATABASE.md) | Developers / admins | Supabase setup, the `schema.sql` + `seed.sql` import, the full shared-data sync module, and security limitations |
| [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) | Developers | Deploying the web app and the Android app |
| [docs/PRIVACY_POLICY.md](./docs/PRIVACY_POLICY.md) | Legal / Play Store | Privacy policy template for the Play Store |
| [docs/PLAY_STORE_LISTING.md](./docs/PLAY_STORE_LISTING.md) | Release managers | Store listing copy, assets, Data safety form and release checklist |



## E-SCON 5.4.1 update (current release)

- **Five-portal navigation:** the role menus are rewritten to match the *E-SCON note* portal specification item for item — **Administration** (19 entries), **Supplier** (18), **Customer / Contractor** (20), **Logistics / Transporter** (12) and **Guest / Public** (11). Labels, order and hints now mirror the note.
- **Administration additions:** new **GIS Map & Locations** register (business coordinates, cities and coverage) and a **Verification & Approvals** queue (pending suppliers and transporters side by side), plus the note's Material Management, Payment & Finance, AI & Smart Analytics and Customer Support entries.
- **Supplier additions:** the note's **Material Catalogue**, **Logistics Coordination**, **Reports**, **Notifications** and **Settings** entries are wired to the existing catalogue, delivery, analytics, messaging and profile views.
- **Customer additions:** **Help & Support** (contact channels and quick links), **Messages**, **Settings** and the full procurement menu (marketplace, supplier directory, GIS map, price comparison, cart, RFQ, orders, proforma, delivery, payments, invoices and reviews).
- **Logistics & Guest:** the transporter menu now exposes the full logistics set (dashboard, company profile, fleet, drivers, delivery requests, transport quotations, route & distance, live GPS, shipment management, proof of delivery, earnings and analytics). The guest menu follows the orange public portal: browse materials, find suppliers, supplier map, price comparison, transport services, order tracking, FAQs and registration.
- **Versioning & release:** everything bumped to **5.4.1** — `versionCode 35`, `versionName "5.4.1"`, service worker `e-scon-v5.4.1`. Verification: `npx tsc --noEmit`, 7 Jest suites / 136 tests, `npm run build`, `npx cap sync android`, Android `assembleDebug` / `assembleRelease` / `bundleRelease`; `aapt` confirms `versionCode 35` / `versionName 5.4.1`; `apksigner` verifies both APKs and `jarsigner` verifies the AAB. All artifacts refreshed at the repo root as `E-SCON-debug.apk`, `E-SCON-release.apk` and `E-SCON-release.aab`.

## E-SCON 5.3.1 update (previous release)

- **Password security:** new `src/lib/password.ts` stores salted, iterated SHA-256 hashes. Legacy plain-text accounts upgrade on load or first sign-in, and persisted sessions no longer contain the password.
- **Order authorization:** status changes require login, verify customer/supplier/transporter ownership, and only allow the exact next step for the role. Admins keep an override; new orders always start at `submitted`.
- **Payment & transport integrity:** workflow wallet payment is charged at `payment_confirmed`; claiming a transport job assigns the transporter; transit/delivery statuses stay in sync; jobs appear only after `materials_preparing`.
- **Customer Workflow & privacy:** per-material minimum/stock validation, delivery address/date/instructions, live GPS for assigned non-delivered jobs, test-mode payment providers, and guest stock shown only as availability bands.
- **Verification & release:** `npx tsc --noEmit`, 7 Jest suites / 136 tests, `npm run build`, `npx cap sync android`, Android debug/release/AAB builds, `aapt` (`versionCode 33` / `versionName 5.3.1`), `jarsigner` and `apksigner`; service worker `e-scon-v5.3.1`. Artifacts refreshed at the repo root.

## E-SCON 5.3.0 update (previous release)

- **Canonical 10-step order workflow:** submitted, supplier reviewing, supplier quotation received, customer approves proforma, payment confirmed or agreed terms, supplier prepares materials, transporter assigned, delivery in transit, customer confirms receipt, order completed. Legacy `pending` / `confirmed` / `shipped` / `delivered` statuses are mirrored for compatibility. Customer, supplier, admin, transporter and mobile order views now show role-aware **Advance** buttons and 10-step timelines.
- **GPS map tools:** material search, nearby radius filter, explicit warehouse location pins/popups, a customer project-location pin on map click, straight-line distance from a saved/project/map-centre origin, and nearby supplier comparison of up to 3 suppliers with product count, average price and transport estimate. The existing OSRM route line, road distance and automatic transport cost remain.
- **Cart order management:** per-item checkbox selection, quantity steppers, selected-item count and selected subtotal; only selected cart lines are submitted.
- **Payment & tracking dashboards:** item totals, transport cost, grand total, payment method, unique order number, status, live GPS and completion/receipt confirmation.
- **Code & tests:** added `src/lib/orderWorkflow.ts` / `src/lib/orderWorkflow.test.ts`; `OrderTimeline` now renders 10 steps.
- **Verification:** `npx tsc --noEmit` passed; 6 Jest suites / 130 tests passed; `npm run build` compiled successfully; `npx cap sync android` passed; Android `assembleDebug`, `assembleRelease` and `bundleRelease` passed; debug/release APK and AAB copied to the repo root. `aapt` confirms `versionCode 32` / `versionName 5.3.0`; `jarsigner` verified the AAB and `apksigner` verified both APKs. A browser audit at desktop, mobile portrait and mobile landscape reported no document horizontal overflow.

## E-SCON 5.2.0 update (previous release)

- **Map basket:** the supplier map's **Available Products** list now has a checkbox and a `-` / number / `+` stepper on every row, plus **Select all**, **Clear**, a running unit/item/goods total and **Add selected to cart**. `onSelectProducts` hands all lines to `addItemsToCart` in one atomic `stageCartSelections` call, carrying the map's measured road distance and preserving the one-supplier-per-cart rule.
- **Smaller location chips:** the distance badge on map/search rows and the mobile category/city chips are more compact, so more of each product row stays visible on phones.
- **Supplier edit permissions:** `canEditCompany` / `canEditMaterial` in `utils.ts` give suppliers full edit access to their own profile, GPS pin, products, prices, stock and delivery terms; cross-supplier edits are refused and admins keep platform-wide access. A supplier viewing their own map marker gets an **Edit my business** shortcut. Unit tests cover owner, foreign-supplier, customer, guest and admin cases.
- **Multi-item supplier cart:** a supplier storefront lets customers tick several products, set each quantity, see a running goods total and add the whole basket to the cart in one action. `stageCartSelections` stages every line atomically and keeps the existing one-supplier-per-cart rule; cart lines now get unique ids so a batch can be edited line by line.
- **Python chart report in the app:** `analytics/analyze.py` now also accepts the JSON exported from the Analytics page and writes a self-contained `public/python-analytics.html` with 11 embedded pandas/matplotlib charts. The **Python charts** button opens that report inside the app (and offline in the APK); **Export Python data** writes the live records in the format the script expects.
- **Map-first supplier locations:** creating or editing a supplier now opens a prominent **Pick on map** / **Use my current location** card; the picker supports click/drag pins, place search, GPS, reverse-geocoded address and city, and a required pin before saving (`src/components/EditCompany.tsx`, `src/components/MapPicker.tsx`).
- **PDF receipts:** the admin per-order **Download summary (CSV)** button was replaced with **Receipt (PDF)**, which opens a receipt-style document to print or save as PDF (`src/lib/receipt.ts`). Bulk reports remain CSV.
- **Python analytics:** `analytics/analyze.py` reads E-SCON CSV or JSON exports with pandas and generates PNG charts and a bundled HTML report (revenue/orders by month, status, payment, top suppliers/products, demand by city, categories, average prices and supplier cities).
- **E-SCON 5.0 UI/theme:** dark navy + gold visual identity (`src/escon-escon5.css`), foldable/responsive workspace shell (collapsible sidebar, mobile drawer, horizontal chips/details nav) with `E-SCON 5.0 - Ethiopia and Beyond` branding.
- **Role menus (spec-aligned):** rewritten `src/lib/menu.ts` section IDs/labels for Administration, Supplier, Customer/Contractor, Guest/Public (transporter retained).
- **Administration workspace:** Home (Vision/Mission/Services/Advertisements/Graphics), Dashboard KPIs (Active Users, Registered Suppliers, Verified Vehicles, RFQs, Total Orders), Platform-wide real-time analytics, Supplier License Approvals/progress, Verification Queue; plus Users, Supplier/Transport verification, Products, RFQ management, Market Intelligence, Finance, Reports (CSV), Complaints, **Notifications ledger** (recorded/grouped by category and supplier with broadcast meta), **Quotations ledger** (separate, by supplier/status, exportable), Orders with detailed buyer-supplier transactions and per-order PDF receipts, Settings/audit.
- **Supplier/Customer/Guest:** section-ID compatibility fallbacks for new menus; Guest public dashboard and existing Supplier/Customer dashboards retained with E-SCON 5.0 shell/theme.
- **Search:** added `Nearest` sort option (distance-aware when location available) alongside existing category/city/supplier filters.
- **Data/compatibility:** extended `AppNotification` (quotation/rfq, category, supplierId/supplierName) and notification broadcast/meta; preserved existing localStorage/Supabase persistence flows.
- **Build & artifacts:** production web build and all 124 tests pass, Capacitor Android assets are synced, and Android artifacts were rebuilt (`versionCode 31`, `versionName 5.2.0`, service worker `e-scon-v5.2.0`) and refreshed at the repo root as `E-SCON-debug.apk`, `E-SCON-release.apk`, and `E-SCON-release.aab`.
- **Readable charts & coordinates:** analytics charts now use clearly labeled X/Y axes with proper units and indexed 90° labels for readability; GPS/coordinate displays show readable WGS84 values with N/S/E/W and degree units in profile, admin, and map views.


## Quick start

```bash
npm install
npm start        # http://localhost:3000
npm test         # test runner
npm run build    # production build  to  ./build
```

### Python chart analysis

The Analytics page has **Export Python data** (JSON) and **Python charts** buttons. The bundled report in the app is generated from `analytics/sample_data.json`; regenerate it from live data with:

```bash
pip install -r analytics/requirements.txt
python analytics/analyze.py --data escon-python-data-YYYY-MM-DD.json --output analytics_charts --html public/python-analytics.html
```

CSV exports are still supported:

```bash
python analytics/analyze.py --orders orders_export.csv --products materials_export.csv --companies suppliers.csv --output charts
```

The script prints summary figures, writes PNG charts into `charts/`, and (with `--html`) a single portable HTML report that also works offline inside the Android app.

### Demo login

| Role          | Email example                     | Password |
| ------------- | --------------------------------- | -------- |
| Admin         | `admin@escon.et`                  | `admin123` |
| Admin (owner) | `naodmyb@gmail.com`               | `0909`   |
| Supplier      | `zhiruyanduamlak062@gmail.com`    | `0909`   |
| Customer      | pick any seeded user              | `0909`   |

The **Admin** account configures the delivery-fee model, delivery zones, free-delivery threshold, minimum-order rule and VAT rate on the  Settings page, and can edit or delete accounts, suppliers and products there. A fresh install starts with only the admin account; to load the demo suppliers, products and orders into Supabase, run `supabase/schema.sql` and then `supabase/seed.sql` in the Supabase SQL editor (see [docs/CLOUD_DATABASE.md](./docs/CLOUD_DATABASE.md)). The seed is an upsert, so edits and deletions made in the app are never re-seeded by the build.

## Key features

-  Live search & filtering (department, **supplier listbox**, city, price, sort)
-  Leaflet supplier map with **OSRM driving routes**, distance & delivery cost
-  **Click a product  to  map opens with the route & distance immediately**
-  **Locate Me** button on the maps (with friendly handling of denied/unavailable GPS)
-  **Product photos** (up to 6 per product, base64 stored locally)
-  **Global cloud sync** - with Supabase configured, products added or edited on one device appear on every other device (startup pull, live Realtime updates and a 10-second polling fallback); accounts, companies, orders, wallets, reviews and carts travel too
-  **Global live date/time widget** on every screen (invert color + transparency)
-  **One supplier per cart** - a proforma is a legal document issued by a single seller, so a cart can only hold one supplier's goods. Adding from a second supplier is refused with a warning that names both suppliers and leaves your cart untouched; clear the cart or remove the other supplier's lines first
-  Single-supplier cart with **professional proforma** (single E-SCON branding, **ETB** currency), **VAT-exclusive prices** and **VAT added only when the order is placed** (the cart shows goods + delivery plus a clear "VAT added when you place the order" note), configurable delivery fees & minimum order, checkout  to  orders
-  **One-page proforma on every device** - `ProformaInvoice` measures the document at A4 width and auto-scales it before printing, so the invoice, totals, signatures and footer always stay on a single page
-  **Editable locations & live GPS ordering** - customers set their real position from **My Location** on the dashboard (or in the map picker), suppliers edit the company pin in their profile (or with **Edit my business** on their own map marker), and admins can correct any account's coordinates from **Settings**. Every mobile product card has a **GPS** button beside **Order**; the product page measures the OSRM road distance for its route card and Order Summary, and ** Place Order** reuses that exact KM (a fresh high-accuracy fix is taken only when a line has no measurement yet)
-  **Order from the product view** - the `+ / -` quantity control appears only in the product details (steps of 1, live total, **any quantity** - no per-product minimum); results rows, product cards and the compare view just open the product
-  **Product page in the Sample Layout order** - **Product Details  to  Supplier Information  to  Customer Reviews  to  Order Summary**, exactly as in `Sample Layout.jpg`: photo gallery with stock badge, price cards, quantity row with a live Material Subtotal, supplier route card with ETA, reviews, then an **Order Summary** that prices subtotal, delivery, VAT and **Total Payable** on the page. ** Place Order** stages the line with the exact measured KM and places the order; ** Add to Cart & Review** stores the line without waiting for GPS and opens the cart, which asks for a location only when it needs to price delivery. When it cannot price, the summary says why and offers the action that fixes it - ** Use my current location** when no pin is available, **Retry calculating** for a failed quote, or **Clear cart & order this product** for another supplier's goods - instead of a dead button
-  **Cart first, location when pricing (v6.10)** - adding to the cart never depends on GPS: the product line is stored first, and the open cart requests one location fix to price delivery. If permission is denied the cart keeps every line and offers **Use my current location** or **Retry calculating** instead of an endless "Calculating your order..." spinner. Place Order also stages the line before taking a fix, so a failed fix lands on the cart, not an unchanged product page.
-  **The exact KM from the product page carries into the cart & checkout (v6.11)** - every cart line snapshots the road distance the product page displayed (`CartItem.distanceKm`), and cart totals, the Delivery Cost row, the proforma and the placed orders all reuse that number verbatim instead of re-routing from a new GPS fix - so the distance you saw is the distance you pay for. Switching products clears the old measurement, and while every line carries one the cart takes no location fix at all
-  **Cart rebuilt in the new Sample Layout style (v6.12)** - the cart modal follows the new `Sample Layout.jpg`: a full single-page proforma-style order document with supplier & buyer details, a product photo banner per line, a numbered order-items table, a Delivery Cost block that prints the exact road km and the per-km rate (and a clear note when the platform fee applies), financial totals, the amount in words, terms & conditions, payment-method choices, supplier & buyer signature lines, and bottom actions. Sized to fit one page on desktop, tablet and phone.
-  **Accurate map pins and live cart delivery (v6.13)** - supplier addresses now resolve through an OSM neighbourhood gazetteer before Nominatim (Bole, Bole Gerji, CMC, Kazanchis, Kality, Akaki, Piazza, Megenagna, Sar Bet, Gofa, Lebanon, Lideta, Mexico, Adama); startup geocoding is sequential and only alerts when a pin moves. The cart Delivery Cost block shows the selected supplier's real Starting Point, the buyer's Destination, the measured Total Distance and rate, with a working **GPS MAP** route and **Refresh** that takes a fresh fix and re-prices every line. Amount in words is shared with the proforma, and map routing falls back to a second OSRM server before drawing a straight line.
-  **One KM everywhere (v6.15)** - search results, the product page, the cart, the proforma and the placed order all measure from the buyer's current pin and round to the same 0.1 km. The map now reports its real GPS fix back to the app, the cart re-measures saved lines when that pin moves (including after a reload), and the proforma no longer prints a separate delivery breakdown: the **Delivery Cost** row is the single, consistent total.
-  **Centred A4-width cart on desktop (v6.16)** - on computers and tablets the cart is presented as a centred 794px A4-width sheet that hugs its content instead of stretching edge to edge, with the wasted padding removed and the clock on its own line. The supplier map now measures from the same saved buyer pin as search and the product page (before and after a refresh), never from a hidden Addis default. Phones keep their full-screen cart unchanged.
-  **Marketplace (v6.17, compact chips in v5.2.0)** - a storefront view of the same catalogue: hero search, smaller category/city chips, price/rating/newest sorting, supplier storefront profiles, route shortcuts, favourites, compare and one-tap cart. Adding an item uses the existing cart and pricing path, so there is no duplicate data.
-  **Analytics & Insights (v6.17, guest-safe in v6.19, transporter-aware in v6.20)** - role-scoped KPIs and charts for admins (whole platform), suppliers (own company), transporters (assigned delivery jobs, earnings and average job fee) and customers (own orders): 30/90/365-day and all-time periods, growth vs the previous period, revenue/GMV, active and delivered orders, delivery and VAT, stock value and low-stock counts, six-month trends, status/category/city charts, top products/suppliers/customers, price forecasts and plain-language insights. Guests see only public catalogue data (products, suppliers, cities, ratings and price ranges) - no revenue, orders, customers, margin, stock, forecasts, CSV export or Copilot. Suppliers and admins can export CSV and feed those exports into the Python chart generator in `analytics/`.
-  **Copilot AI (v6.17)** - ask questions in natural language ("How is revenue this month?", "What should I restock?") and get answers built only from your own role-scoped analytics. It is deterministic and on-device (no API key, no data leaves the phone), renders metric cards and mini-charts, suggests follow-ups and keeps a per-tab conversation history.
-  **Quick Search command palette (v6.18)** - press **Ctrl/ + K**, the  header button, or **More  to  Quick Search** on a phone to jump to any page, action or product. It learns your most-used commands, ranks by relevance, supports ^/v/Enter/Esc, and adds a one-tap **Search all products for "..."** hand-off to the catalogue.
-  **Online/offline awareness (v6.18)** - a clear banner appears while the device is offline, explaining that saved data stays available and cloud sync resumes on reconnect. The theme choice now persists and updates the mobile browser theme colour.
-  **Admin control room (v6.18)** - the Insights page gains an admin-only panel with account/role counts, pending orders, accounts missing a GPS pin, suppliers needing compliance review, one-tap jumps to the data manager and supplier map, plus Accounts / Suppliers / Order-book CSV exports.
-  **Role-scoped actions (v6.18)** - admins onboard suppliers from Settings, the header/More menu, the mobile FAB and Quick Search; product creation is supplier-only. Admin and supplier order pages now show their real order book, and CSV export follows the signed-in role.
-  **Delivery arithmetic on every document (v6.18)** - the cart and proforma print the exact delivery equation per supplier (`12.4 km x 25.00 ETB/km + start fee = ...`) instead of only a final fee, so the charge is always auditable.
-  **Dedicated Transporter network (v6.20)** - transport companies register with a business licence and service areas, then use their own dashboard to claim delivery requests, advance job status, capture proof of delivery, manage vehicles and drivers, preview pricing, track earnings and maintain verification details. Transport profiles sync to the cloud and are included in backup/restore.
-  **Public information pages (v6.20)** - guests and signed-in users can open About E-SCON, How it works, Transport services and Help & support from the header, mobile More sheet, footer, home page or Quick Search, with clear calls to browse, register, sign in, view the map or install the app.
-  **Polished on every device (v6.20)** - dedicated responsive styles cover desktop, tablet, phone, landscape phone and small 380px screens, with touch-friendly controls, safe-area spacing, reduced-motion support and clear empty/verification states.
-  **Reference role dashboards (v5.0.0)** - Administration, Supplier, Customer and Guest workspaces now lead with the supplied dashboard designs: platform-wide analytics and supplier-licence approvals, sales/revenue analytics with incoming RFQs and stock alerts, purchasing analytics with marketplace/RFQ comparison and live GPS delivery tracking, and a public guest view with featured materials, price comparison, market insights and a supplier map. Values come from live app data, not hardcoded screenshot numbers.
-  **Map products add to cart with exact km (v6.19, multi-select in v5.2.0)** - the supplier map's **Available Products** list has a checkbox and a `-` / `+` amount stepper per row; **Select all**, **Clear** and **Add selected to cart** stage the whole basket in one atomic add with the measured route distance. The supplier card can still filter the catalogue to that supplier. Selecting a supplier keeps the map open; **View All Products** is the explicit catalogue hand-off.
-  **Smarter sign-in (v6.18)** - e-mail matching is case- and whitespace-insensitive, duplicate e-mails resolve to the account whose password matches (highest privilege when reporting a failure), and the login form no longer exposes the account list. The built-in administrators are re-seeded safely on upgrade, including the renamed owner account.
- **Stock levels stay private** - "In stock", stock counts and low-stock warnings are visible only to suppliers and admins, never to customers or visitors
-  **Automatic supplier routing** - the map always draws the route from the customer's real GPS position to the selected supplier, and re-draws it the moment GPS locks in; selecting another supplier (marker, list or re-opening) replaces the previous route instead of leaving it on screen
-  **Three order actions in the cart, in order** - `1 To Purchase` places the order, `2 To Proforma` opens the proforma on screen for review or sharing, `3 To Preview` opens the same document with the browser print preview for printing or saving as PDF; the Sample Layout bottom row repeats the primary action as a **To Purchase** pill beside **Clear**, through the same code path. Cart CSV export and the old "Print Report" are gone: the proforma is the buyer's only order document
-  **"Back to To Purchase" on the proforma** - reviewed the document and want to order it? The proforma's second button drops you straight back onto step 1 of the cart (re-priced, in case a delivery distance moved) and pulses the **To Purchase** button, so nobody is stranded behind a full-screen invoice. On an empty cart it returns you to product search
-  **No export for customers** - CSV export is a supplier/admin tool: it is gone from the header, the customer dashboard, "My Orders" and the mobile "More" sheet. The proforma is the buyer's only order document
-  **One proforma for the whole cart** - every selected item is on a single document, so the verification QR always sits in the document header no matter how many items are selected
-  **QR pinned to the top right** - the verification QR is a fixed third column of the proforma header grid, opposite the logo, on desktop, phone and print. A long supplier name or a long items table can never push it down the page or wrap it below the header
-  **Per-item delivery column** - each line is marked "Included" or "-" and the supplier's signature block sits next to the buyer's; the proforma shows one **Delivery Cost** total instead of a separate breakdown
-  **Supplier-set delivery rate** - a supplier ticks "this item is delivered by me" and publishes a price per km plus a starting service fee; buyers see a "With delivery" checkbox beside every quantity and the fee is worked out from the real road distance at checkout
-  **Scannable QR proforma** - scanning the invoice QR opens a mobile-friendly view of the order (works from paper); very long carts truncate the QR item list but record the true count, while the printed document always lists everything
-  **Two ways into the cart, no more** - the header cart icon on desktop and the cart button in the mobile tab bar; the mobile top bar, the home quick-action tile, the results-row button and the product-card button are gone
-  **Consistent "Welcome" headings** - every page-level heading starts with **Welcome**, and the supplier dashboard still leads with the supplier's company name
-  **Admin platform settings** - delivery pricing, zones, free delivery & minimum order, no code changes needed
-  **Installable PWA** with offline support and a device-specific install guide - every release bumps the service-worker version, so all users' cached assets are purged automatically while their accounts, products and orders stay untouched
-  Supplier & customer dashboards, order management
-  **Mobile banking-style app** - a dedicated mobile shell (bottom tab bar, centre cart button, "More" sheet, greeting home, trending-products carousel, card-based search, order cards with a shipment progress stepper) automatically appears on phones; the desktop layout stays untouched
-  **Tap-to-explore** - the product photo on the trending carousel and the mobile search grid opens the description, and says so with a pulsing "View details" pill (motion is skipped for reduced-motion users)
-  **App icon = the logo** - the Android launcher icon, the PWA icon and the browser favicon are all generated from `public/logo512.png`, so the phone icon, browser tab and Play Store icon match the in-app logo
-  **Screenshots are allowed in the Android app** - the Android screenshot and screen-recording shortcuts work normally, and store screenshots can be captured from the shipped build
-  **Clearer search results (v6.0)** - the Find bar spans the full width of the screen; product name, supplier and price are bold on both the mobile card and desktop table, and the department/category is no longer shown on search results; each card keeps the compact  **Order** button and the  **Map** route button
-  **Readable proforma** - supplier and buyer details always sit side by side (phones and print included), the authorization block does too (supplier name + date beside buyer name + date), and the amount in words sits directly under the totals
- [OK] TIN / VAT / business-license compliance fields
-  CSV exports & printable reports (suppliers and admins only)
- [OK] Unit tests for fees, formatting, settings, QR payloads, per-line delivery pricing, multi-item proforma payloads, analytics role scoping and Copilot answers
-  **Light-blue interface in every theme** - soft blue page, frosted-white cards, deep navy text; the / toggle switches between two blue tints (nothing navy or black),  fully responsive & touch-friendly
-  **Centered sign-in & create-account forms** - a frosted, centered card with styled inputs, a Customer/Supplier switch and checkboxes that sit on the same line as their text
-  **Editable quantities** - change the amount of any line straight in the cart with a number field plus `-` / `+` keys, and on a product page tap the quantity to type a custom number instead of tapping `+` over and over
-  **Supplier stock overview** - a "My stock" panel with units on hand, stock value, low-stock and out-of-stock counts, plus an in-stock column, a status pill and a stock value per product (supplier-only, never shown to customers)
-  **Supplier-owned edit rights (v5.2.0)** - suppliers can edit their own business profile, map pin, products, prices, stock and delivery terms from the dashboard, workspace or their own map marker; editing another supplier's record is refused, while admins retain platform-wide maintenance access

---

*Bootstrapped with [Create React App](https://github.com/facebook/create-react-app).*
