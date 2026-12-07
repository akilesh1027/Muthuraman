import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AdminLog,
  Category,
  Product,
  ProductReview,
  StoreDatabase,
  StoreSettings,
} from '../src/shared/types.js';
import { sanitizeWhatsAppNumber } from '../src/shared/store.js';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const STORE_DB_PATH = path.join(DATA_DIR, 'store.json');
export const PUBLIC_PRODUCT_DIR = path.resolve(process.cwd(), 'public_uploads', 'products');
export const PRIVATE_STORAGE_DIR = path.resolve(process.cwd(), 'private_storage');
export const PRIVATE_REFERENCES_DIR = path.join(PRIVATE_STORAGE_DIR, 'references');
export const PRIVATE_DELIVERABLES_DIR = path.join(PRIVATE_STORAGE_DIR, 'deliverables');

export function ensureDirectories(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(PUBLIC_PRODUCT_DIR, { recursive: true });
  fs.mkdirSync(PRIVATE_REFERENCES_DIR, { recursive: true });
  fs.mkdirSync(PRIVATE_DELIVERABLES_DIR, { recursive: true });
}

function defaultCategories(now: string): Category[] {
  return [
    {
      id: 'cat-printers',
      name: '3D Printers',
      slug: '3d-printers',
      description: 'Ready-to-print desktop FDM 3D printers calibrated for creators and workshops.',
      image: '/src/assets/images/product_desktop_printer_1796298114991.jpg',
      sortOrder: 1,
      active: true,
      updatedAt: now,
    },
    {
      id: 'cat-filaments',
      name: 'Filaments & Resins',
      slug: 'filaments-resins',
      description: 'Precision-wound 1.75mm PLA, matte PLA+, and PETG filament bundles.',
      image: '/src/assets/images/product_pla_filament_1796298114714.jpg',
      sortOrder: 2,
      active: true,
      updatedAt: now,
    },
    {
      id: 'cat-decor',
      name: '3D Printed Decor',
      slug: '3d-printed-decor',
      description: 'Architectural table lamps, fluted planters, and modern home accents.',
      image: '/src/assets/images/product_voronoi_lamp_1796298115855.jpg',
      sortOrder: 3,
      active: true,
      updatedAt: now,
    },
    {
      id: 'cat-desk',
      name: 'Desk & Gaming Gear',
      slug: 'desk-gaming-gear',
      description: 'Modular phone caddies, controller stands, and workspace organizers.',
      image: '/src/assets/images/product_desk_organizer_1796298114996.jpg',
      sortOrder: 4,
      active: true,
      updatedAt: now,
    },
    {
      id: 'cat-collectibles',
      name: 'Collectibles & Helmets',
      slug: 'collectibles-helmets',
      description: 'Display busts, cosplay helmets, and hand-finished collector sculptures.',
      image: '/src/assets/images/product_cyber_helmet_1796298115900.jpg',
      sortOrder: 5,
      active: true,
      updatedAt: now,
    },
    {
      id: 'cat-mechanical',
      name: 'Mechanical & Custom Parts',
      slug: 'mechanical-custom-parts',
      description: 'Gearbox kits, industrial enclosures, and functional engineering prototypes.',
      image: '/src/assets/images/hero_printoo_studio_1796298115902.jpg',
      sortOrder: 6,
      active: true,
      updatedAt: now,
    },
  ];
}

function defaultProducts(now: string): Product[] {
  return [
    {
      id: 'prod-volt-mk1-printer',
      sku: 'P3D-PRT-001',
      title: 'Printoo Volt MK1 Auto-Leveling Desktop 3D Printer',
      slug: 'printoo-volt-mk1-desktop-3d-printer',
      brand: 'Printoo Hardware',
      categoryId: 'cat-printers',
      categoryName: '3D Printers',
      description:
        'Pre-tuned desktop FDM 3D printer featuring a rigid charcoal aluminum gantry, direct-drive high-flow extruder, magnetic PEI print bed, and touchscreen controller. Ideal for home makers, students, and rapid prototyping.',
      priceInr: 18999,
      mrpInr: 24999,
      stock: 9,
      rating: 4.8,
      reviewCount: 46,
      images: [
        '/src/assets/images/product_desktop_printer_1796298114991.jpg',
        '/src/assets/images/hero_printoo_studio_1796298115902.jpg',
      ],
      variants: ['Standard Kit (220mm Bed)', 'Pro Kit + 2kg PLA Bundle'],
      highlights: [
        '220 × 220 × 250 mm build volume with automatic bed leveling',
        'Direct-drive extruder rated up to 260°C for PLA, PETG & TPU',
        'Includes 1-year warranty and WhatsApp setup assistance',
      ],
      specifications: [
        { label: 'Print Technology', value: 'FDM Direct Drive' },
        { label: 'Build Volume', value: '220 × 220 × 250 mm' },
        { label: 'Nozzle Diameter', value: '0.4 mm Brass (Interchangeable)' },
        { label: 'Connectivity', value: 'USB-C & MicroSD Card' },
      ],
      deliveryEstimate: '2–4 business days',
      featured: true,
      active: true,
      createdAt: '2026-11-20T10:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'prod-pla-combo-4pack',
      sku: 'P3D-FIL-004',
      title: 'Printoo Matte PLA 1.75mm Filament Combo (4 × 1 kg Spools)',
      slug: 'printoo-matte-pla-filament-combo-4kg',
      brand: 'Printoo Materials',
      categoryId: 'cat-filaments',
      categoryName: 'Filaments & Resins',
      description:
        'Tangle-free precision-wound 1.75mm Matte PLA filament pack in Burnt Orange, Matte Black, Pure White, and Slate Gray. Vacuum-sealed with desiccant for crisp surface finishes.',
      priceInr: 3299,
      mrpInr: 4396,
      stock: 28,
      rating: 4.7,
      reviewCount: 84,
      images: ['/src/assets/images/product_pla_filament_1796298114714.jpg'],
      variants: ['4-Color Studio Pack (4 kg)', '2-Color Starter Pack (Orange + Black)'],
      highlights: [
        '±0.02 mm diameter accuracy for jam-free extrusion',
        'Low-warp matte finish hides layer lines cleanly',
        'Compatible with all standard 1.75mm FDM 3D printers',
      ],
      specifications: [
        { label: 'Diameter', value: '1.75 mm (±0.02 mm)' },
        { label: 'Recommended Temp', value: '195°C – 215°C' },
        { label: 'Net Weight', value: '4 kg Total (4 × 1 kg)' },
        { label: 'Spool Type', value: 'Reusable Clear Spool' },
      ],
      deliveryEstimate: '2–3 business days',
      featured: true,
      active: true,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'prod-hex-desk-organizer',
      sku: 'P3D-DSK-012',
      title: 'HexaGrid Modular Phone Dock & Pen Organizer Caddy',
      slug: 'hexagrid-modular-phone-dock-pen-organizer',
      brand: 'Printoo Living',
      categoryId: 'cat-desk',
      categoryName: 'Desk & Gaming Gear',
      description:
        'Clean geometric desk organizer featuring angled cable-pass smartphone dock and dual hexagonal stationery cups. Printed in durable carbon-matte PLA with subtle burnt-orange chamfer trim.',
      priceInr: 799,
      mrpInr: 1199,
      stock: 34,
      rating: 4.6,
      reviewCount: 52,
      images: ['/src/assets/images/product_desk_organizer_1796298114996.jpg'],
      variants: ['Charcoal + Burnt Orange', 'All Matte Black', 'Stone White + Copper'],
      highlights: [
        'Bottom charging cable cutout fits MagSafe & USB-C cords',
        'Anti-slip silicone base pads pre-installed',
        'Custom name engraving available via WhatsApp after order',
      ],
      specifications: [
        { label: 'Dimensions', value: '210 × 125 × 105 mm' },
        { label: 'Material', value: 'Matte Bio-PLA+' },
        { label: 'Weight', value: '260 g' },
      ],
      deliveryEstimate: '3–4 business days',
      featured: true,
      active: true,
      createdAt: '2026-11-22T10:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'prod-voronoi-table-lamp',
      sku: 'P3D-DEC-021',
      title: 'Voronoi Lattice Architectural LED Table Lamp',
      slug: 'voronoi-lattice-architectural-table-lamp',
      brand: 'Printoo Living',
      categoryId: 'cat-decor',
      categoryName: '3D Printed Decor',
      description:
        'Sculptural Voronoi-patterned table lamp that casts soft geometric ambient shadows across bedrooms and living rooms. Comes ready-to-plug with a warm 2700K E27 LED bulb and braided cord.',
      priceInr: 1499,
      mrpInr: 2199,
      stock: 15,
      rating: 4.8,
      reviewCount: 39,
      images: ['/src/assets/images/product_voronoi_lamp_1796298115855.jpg'],
      variants: ['Matte Charcoal + Warm Bulb', 'Sunset Amber + Warm Bulb'],
      highlights: [
        'Includes energy-saving warm LED bulb & inline switch cord',
        'Heat-safe PETG core keeps shade cool during long use',
        'Seamless single-piece architectural lattice print',
      ],
      specifications: [
        { label: 'Dimensions', value: '240 × 240 × 210 mm' },
        { label: 'Socket & Plug', value: 'E27 Holder, Indian 2-Pin Plug' },
        { label: 'Cord Length', value: '1.5 m Braided Switch Cable' },
      ],
      deliveryEstimate: '3–5 business days',
      featured: true,
      active: true,
      createdAt: '2026-11-24T10:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'prod-tactical-visor-helmet',
      sku: 'P3D-COL-031',
      title: 'Vanguard Modular Cosplay Helmet (Full-Scale Display Edition)',
      slug: 'vanguard-modular-cosplay-helmet',
      brand: 'Printoo Collectibles',
      categoryId: 'cat-collectibles',
      categoryName: 'Collectibles & Helmets',
      description:
        'Life-size 1:1 wearable and shelf-ready sci-fi visor helmet printed in tough ABS-like resin and PETG shell with magnetic faceplate latches and cushioned interior pads.',
      priceInr: 4499,
      mrpInr: 5999,
      stock: 5,
      rating: 4.9,
      reviewCount: 24,
      images: ['/src/assets/images/product_cyber_helmet_1796298115900.jpg'],
      variants: ['Titanium + Burnt Orange', 'Primed Matte Gray (Ready to Paint)'],
      highlights: [
        'Magnetic quick-release front visor assembly',
        'Fits head circumferences 56–61 cm comfortably',
        'Includes weighted desktop display pedestal',
      ],
      specifications: [
        { label: 'Scale', value: '1:1 Full Wearable Size' },
        { label: 'Weight', value: '890 g' },
        { label: 'Shell Thickness', value: '3.2 mm Reinforced PETG' },
      ],
      deliveryEstimate: '5–7 business days',
      featured: true,
      active: true,
      createdAt: '2026-11-26T10:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'prod-planetary-gearbox-kit',
      sku: 'P3D-MEC-041',
      title: '12:1 Compound Planetary Gearbox Working STEM Kit',
      slug: 'compound-planetary-gearbox-working-kit',
      brand: 'Printoo Engineering',
      categoryId: 'cat-mechanical',
      categoryName: 'Mechanical & Custom Parts',
      description:
        'Pre-printed precision helical planetary gearbox kit with genuine 608ZZ steel bearings and M3 stainless fasteners. Ideal for robotics joints, classrooms, and mechanical demos.',
      priceInr: 1599,
      mrpInr: 2199,
      stock: 14,
      rating: 4.7,
      reviewCount: 22,
      images: ['/src/assets/images/product_cyber_helmet_1796298115900.jpg'],
      variants: ['Carbon PETG + Bearings Kit', 'Pre-Assembled Ready Unit'],
      highlights: [
        'Smooth 12:1 torque reduction with helical involute gears',
        'NEMA-17 motor mount compatibility included',
        'All steel bearings and M3 bolts supplied in box',
      ],
      specifications: [
        { label: 'Gear Ratio', value: '12:1 Reduction' },
        { label: 'Dimensions', value: '115 × 115 × 96 mm' },
        { label: 'Material', value: 'Carbon-Reinforced PETG' },
      ],
      deliveryEstimate: '3–5 business days',
      featured: true,
      active: true,
      createdAt: '2026-11-28T10:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'prod-studio-enclosure-service',
      sku: 'P3D-MEC-045',
      title: 'Custom Electronics & IoT Project Enclosure (Made to Order)',
      slug: 'custom-electronics-iot-enclosure-print',
      brand: 'Printoo Engineering',
      categoryId: 'cat-mechanical',
      categoryName: 'Mechanical & Custom Parts',
      description:
        'Custom-sized 3D printed ABS/PETG hardware enclosure for Arduino, Raspberry Pi, or custom PCBs. Place your order and share dimensions or STL files directly with us on WhatsApp or your Buyer Dashboard.',
      priceInr: 999,
      mrpInr: 1499,
      stock: 50,
      rating: 4.9,
      reviewCount: 37,
      images: ['/src/assets/images/hero_printoo_studio_1796298115902.jpg'],
      variants: ['Compact (Up to 120mm)', 'Medium (Up to 200mm)'],
      highlights: [
        'Share PCB measurements or STL file directly on WhatsApp after ordering',
        'Brass threaded heat-set inserts installed on request',
        'Industrial matte black PETG or heat-resistant ABS',
      ],
      specifications: [
        { label: 'Tolerance', value: '±0.15 mm Precision' },
        { label: 'Lead Time', value: '2–4 Days Custom Print' },
      ],
      deliveryEstimate: '4–6 business days',
      featured: false,
      active: true,
      createdAt: '2026-11-29T10:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'prod-faceted-cable-dock',
      sku: 'P3D-DSK-048',
      title: 'Studio Dual-Bay Tablet & Laptop Vertical Desk Stand',
      slug: 'studio-dual-bay-laptop-desk-stand',
      brand: 'Printoo Living',
      categoryId: 'cat-desk',
      categoryName: 'Desk & Gaming Gear',
      description:
        'Heavy-base low-poly aluminum-reinforced 3D printed vertical cradle holding one laptop and one tablet upright to keep studio desks clutter-free.',
      priceInr: 1199,
      mrpInr: 1699,
      stock: 20,
      rating: 4.7,
      reviewCount: 19,
      images: ['/src/assets/images/product_desk_organizer_1796298114996.jpg'],
      variants: ['Charcoal + Burnt Orange', 'All Matte Black'],
      highlights: [
        'Soft felt-lined interior grooves protect anodized laptops',
        'Weighted internal infill for zero tipping',
      ],
      specifications: [
        { label: 'Slot Width', value: 'Adjustable 14–24 mm' },
        { label: 'Material', value: 'Matte PLA+' },
      ],
      deliveryEstimate: '3–4 business days',
      featured: false,
      active: true,
      createdAt: '2026-11-30T10:00:00.000Z',
      updatedAt: now,
    },
  ];
}

function defaultReviews(now: string): ProductReview[] {
  return [
    {
      id: 'rev-1',
      productId: 'prod-volt-mk1-printer',
      userId: 'seed-user-1',
      authorName: 'Karthik Rajan',
      rating: 5,
      title: 'Super clean first prints right out of the box',
      comment:
        'Ordered through the site and confirmed delivery details on WhatsApp in two minutes. Auto-leveling worked great on my very first benchy print.',
      verifiedPurchase: true,
      createdAt: '2026-11-28T09:30:00.000Z',
    },
    {
      id: 'rev-2',
      productId: 'prod-pla-combo-4pack',
      userId: 'seed-user-2',
      authorName: 'Sneha Nair',
      rating: 5,
      title: 'Zero stringing and rich matte colors',
      comment:
        'The burnt orange and matte black spools look phenomenal for desk accessories. Vacuum seal arrived intact.',
      verifiedPurchase: true,
      createdAt: '2026-11-29T14:15:00.000Z',
    },
    {
      id: 'rev-3',
      productId: 'prod-hex-desk-organizer',
      userId: 'seed-user-3',
      authorName: 'Rohan Mehta',
      rating: 5,
      title: 'Cleanest desk organizer under 1000 rupees',
      comment:
        'Asked for my initials on WhatsApp after placing the order and they printed it neatly on the front edge.',
      verifiedPurchase: true,
      createdAt: now,
    },
  ];
}

function defaultStoreSettings(now: string): StoreSettings {
  const storeName = process.env.STORE_NAME?.trim() || 'Printoo.3D_27';
  const contactEmail = process.env.STORE_CONTACT_EMAIL?.trim() || 'support@printoo3d.example';
  const domain = process.env.STORE_DOMAIN?.trim() || process.env.APP_URL?.trim() || 'localhost:3000';
  const whatsappNumber = sanitizeWhatsAppNumber(
    process.env.STORE_WHATSAPP_NUMBER?.trim() || '919025394907'
  );
  return {
    storeName,
    tagline:
      '3D Printers, Matte Filaments & Custom 3D Modelling — Order Online & Confirm Directly on WhatsApp.',
    logoText: storeName,
    primaryColor: '#F97316',
    secondaryColor: '#111827',
    whatsappNumber,
    whatsappBusinessName: storeName,
    contactEmail,
    supportPhone: '+91 90253 94907',
    businessAddress: 'Studio 27, Indiranagar Design District, Bengaluru 560038, India',
    freeShippingThresholdInr: 999,
    shippingFeeInr: 79,
    socialLinks: {
      instagram: 'https://instagram.com/printoo.3d_27',
      youtube: 'https://youtube.com/@printoo3d27',
      linkedin: 'https://linkedin.com/company/printoo-3d-27',
    },
    currency: 'INR',
    domain,
    maintenanceMode: false,
    policies: {
      aboutSummary:
        'Printoo.3D_27 makes buying 3D printers, precision filaments, ready-to-use 3D printed gear, and custom 3D modelling effortless. Browse the store, place your order in seconds, and confirm directly with the owner on WhatsApp.',
      privacySummary:
        'Your delivery address, phone number, reference files, and order details are stored securely and used strictly to fulfill your orders and custom 3D projects.',
      termsSummary:
        'Orders placed on Printoo.3D_27 are confirmed directly with the store owner on WhatsApp before dispatch. Early-stage orders can be cancelled from your Buyer Dashboard.',
      shippingSummary:
        'Free pan-India delivery on orders ₹999 and above. Orders below ₹999 carry a flat ₹79 shipping fee. Most items ship within 24–48 hours after WhatsApp confirmation.',
      refundSummary:
        'Orders in Placed, Awaiting WhatsApp Confirmation, Confirmed, or Packed stages can be cancelled with one click. Transit-damaged items are replaced free upon unboxing verification.',
    },
    updatedAt: now,
  };
}

export function createInitialDatabase(): StoreDatabase {
  const now = new Date().toISOString();
  return {
    storeSettings: defaultStoreSettings(now),
    ownerAccount: null,
    authorizedAdminEmails: [],
    categories: defaultCategories(now),
    products: defaultProducts(now),
    reviews: defaultReviews(now),
    buyers: [],
    orders: [],
    customProjects: [],
    payments: [],
    adminLogs: [
      {
        id: `log-${crypto.randomUUID().slice(0, 8)}`,
        actorId: 'system',
        actorEmail: 'system@printoo3d.local',
        action: 'STOREFRONT_INITIALIZED',
        targetType: 'store',
        targetId: 'default',
        summary:
          'Printoo.3D_27 initialized with catalog products, WhatsApp checkout routing, and role-separated Buyer/Owner auth.',
        createdAt: now,
      },
    ],
    subscribers: [],
    contactMessages: [],
  };
}

let cachedDb: StoreDatabase | null = null;

export function getDb(): StoreDatabase {
  ensureDirectories();
  if (cachedDb) {
    return cachedDb;
  }
  if (fs.existsSync(STORE_DB_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as StoreDatabase;
      if (parsed && Array.isArray(parsed.products) && parsed.storeSettings) {
        parsed.customProjects = Array.isArray(parsed.customProjects) ? parsed.customProjects : [];
        parsed.payments = Array.isArray(parsed.payments) ? parsed.payments : [];
        parsed.authorizedAdminEmails = Array.isArray(parsed.authorizedAdminEmails)
          ? parsed.authorizedAdminEmails
          : [];
        if (parsed.ownerAccount === undefined) parsed.ownerAccount = null;
        cachedDb = parsed;
        return cachedDb;
      }
    } catch {
      // fall through to fresh init
    }
  }
  cachedDb = createInitialDatabase();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: StoreDatabase): void {
  ensureDirectories();
  const tmpPath = `${STORE_DB_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_DB_PATH);
  cachedDb = db;
}

export function resetDbCacheForTests(): void {
  cachedDb = null;
}

export function appendAdminLog(
  db: StoreDatabase,
  entry: Omit<AdminLog, 'id' | 'createdAt'>
): void {
  db.adminLogs.unshift({
    id: `log-${crypto.randomUUID().slice(0, 12)}`,
    createdAt: new Date().toISOString(),
    ...entry,
  });
  if (db.adminLogs.length > 500) {
    db.adminLogs = db.adminLogs.slice(0, 500);
  }
}
