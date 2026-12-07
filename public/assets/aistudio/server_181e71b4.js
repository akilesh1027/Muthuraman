// server.ts
import "dotenv/config";
import fs3 from "node:fs";
import path4 from "node:path";
import express from "express";
import helmet from "helmet";

// server/routes.ts
import crypto3 from "node:crypto";
import path3 from "node:path";
import rateLimit from "express-rate-limit";
import multer from "multer";

// src/shared/store.ts
function formatInr(amount) {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(safe);
}
function slugify(input) {
  return input.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
}
function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}
function isValidHexColor(hex) {
  return /^#[0-9a-fA-F]{6}$/.test(hex.trim());
}
function sanitizeWhatsAppNumber(raw) {
  const digits = (raw || "").replace(/\D/g, "");
  if (!digits) return "919025394907";
  if (digits.length === 10) return `91${digits}`;
  return digits;
}
function calculateCartTotals(cartItems, products, freeShippingThresholdInr = 999, standardShippingFeeInr = 79) {
  const productMap = new Map(products.map((p) => [p.id, p]));
  let itemCount = 0;
  let subtotalInr = 0;
  let mrpTotalInr = 0;
  for (const item of cartItems) {
    const product = productMap.get(item.productId);
    if (!product || !product.active) continue;
    const qty = Math.max(1, Math.min(99, Math.floor(item.quantity)));
    itemCount += qty;
    subtotalInr += product.priceInr * qty;
    mrpTotalInr += Math.max(product.mrpInr, product.priceInr) * qty;
  }
  const shippingFeeInr = itemCount === 0 ? 0 : subtotalInr >= freeShippingThresholdInr ? 0 : Math.max(0, standardShippingFeeInr);
  const totalInr = subtotalInr + shippingFeeInr;
  const savingsInr = Math.max(0, mrpTotalInr - subtotalInr);
  const freeShippingRemainingInr = itemCount === 0 ? freeShippingThresholdInr : Math.max(0, freeShippingThresholdInr - subtotalInr);
  return {
    itemCount,
    subtotalInr,
    mrpTotalInr,
    savingsInr,
    shippingFeeInr,
    totalInr,
    freeShippingRemainingInr
  };
}
function canCancelOrder(status) {
  return status === "Order Placed" || status === "Confirmed" || status === "Packed";
}
function validateShippingAddress(addr) {
  if (!addr.fullName || addr.fullName.trim().length < 2) {
    return "Please enter your full name.";
  }
  const phoneDigits = (addr.phone || "").replace(/\D/g, "");
  if (phoneDigits.length < 10 || phoneDigits.length > 15) {
    return "Please enter a valid 10-digit WhatsApp / phone number.";
  }
  if (!addr.street || addr.street.trim().length < 5) {
    return "Please enter your complete street / house address.";
  }
  if (!addr.city || addr.city.trim().length < 2) {
    return "Please enter your city.";
  }
  if (!addr.state || addr.state.trim().length < 2) {
    return "Please enter your state.";
  }
  const pincode = (addr.pincode || "").trim();
  if (!/^\d{6}$/.test(pincode)) {
    return "Please enter a valid 6-digit PIN code.";
  }
  if (addr.email && addr.email.trim().length > 0 && !isValidEmail(addr.email)) {
    return "Please enter a valid email address.";
  }
  return null;
}
function buildWhatsAppOrderMessage(order, storeName) {
  const itemLines = order.items.map((item, idx) => {
    const variantSuffix = item.selectedVariant ? ` (${item.selectedVariant})` : "";
    return `${idx + 1}. ${item.title}${variantSuffix} x ${item.quantity} \u2014 ${formatInr(item.priceInr * item.quantity)}`;
  });
  const addr = order.shippingAddress;
  const addressParts = [
    addr.street,
    addr.landmark ? `Near ${addr.landmark}` : "",
    `${addr.city}, ${addr.state} - ${addr.pincode}`
  ].filter(Boolean);
  const lines = [
    `Hello *${storeName}*! I just placed an order on your website.`,
    "",
    `*Order ID:* ${order.orderNumber}`,
    `*Customer:* ${order.customerName}`,
    `*Phone:* ${order.customerPhone}`,
    "",
    "*Ordered Items:*",
    ...itemLines,
    "",
    `Subtotal: ${formatInr(order.subtotalInr)}`,
    `Delivery: ${order.shippingFeeInr === 0 ? "FREE" : formatInr(order.shippingFeeInr)}`,
    `*Total Payable: ${formatInr(order.totalInr)}*`,
    "",
    `*Delivery Address:* ${addressParts.join(", ")}`
  ];
  if (order.orderNote && order.orderNote.trim()) {
    lines.push(`*Order Note:* ${order.orderNote.trim()}`);
  }
  lines.push("", "Please confirm my order and share payment/dispatch details.");
  return lines.join("\n");
}
function buildWhatsAppOrderUrl(whatsappNumber, order, storeName) {
  const digits = sanitizeWhatsAppNumber(whatsappNumber);
  const message = buildWhatsAppOrderMessage(order, storeName);
  return {
    url: `https://wa.me/${digits}?text=${encodeURIComponent(message)}`,
    message
  };
}
function filterAndSortProducts(products, query) {
  let list = products.filter((p) => p.active);
  if (query.category && query.category !== "all") {
    const target = query.category.toLowerCase();
    list = list.filter(
      (p) => p.categoryId.toLowerCase() === target || slugify(p.categoryName) === target
    );
  }
  if (query.search && query.search.trim()) {
    const q = query.search.trim().toLowerCase();
    list = list.filter(
      (p) => p.title.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q) || p.categoryName.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
    );
  }
  if (typeof query.minPrice === "number" && Number.isFinite(query.minPrice)) {
    list = list.filter((p) => p.priceInr >= query.minPrice);
  }
  if (typeof query.maxPrice === "number" && Number.isFinite(query.maxPrice)) {
    list = list.filter((p) => p.priceInr <= query.maxPrice);
  }
  if (typeof query.minRating === "number" && Number.isFinite(query.minRating)) {
    list = list.filter((p) => p.rating >= query.minRating);
  }
  if (query.inStockOnly) {
    list = list.filter((p) => p.stock > 0);
  }
  const sort = query.sort || "featured";
  list = [...list].sort((a, b) => {
    if (sort === "price-asc") return a.priceInr - b.priceInr;
    if (sort === "price-desc") return b.priceInr - a.priceInr;
    if (sort === "rating") return b.rating - a.rating || b.reviewCount - a.reviewCount;
    if (sort === "newest") return b.createdAt.localeCompare(a.createdAt);
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    return b.reviewCount - a.reviewCount;
  });
  const pageSize = Math.max(1, Math.min(48, query.pageSize || 12));
  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(totalPages, query.page || 1));
  const start = (page - 1) * pageSize;
  return {
    items: list.slice(start, start + pageSize),
    total,
    page,
    totalPages
  };
}

// src/shared/types.ts
var ORDER_STATUS_FLOW = [
  "Order Placed",
  "Confirmed",
  "Packed",
  "Shipped",
  "Out for Delivery",
  "Delivered"
];
var ALL_ORDER_STATUSES = [
  ...ORDER_STATUS_FLOW,
  "Cancelled"
];

// server/auth.ts
import crypto2 from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";
import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

// server/storage.ts
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
var DATA_DIR = path.resolve(process.cwd(), "data");
var STORE_DB_PATH = path.join(DATA_DIR, "store.json");
var PUBLIC_PRODUCT_DIR = path.resolve(process.cwd(), "public_uploads", "products");
function ensureDirectories() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(PUBLIC_PRODUCT_DIR, { recursive: true });
}
function defaultCategories(now) {
  return [
    {
      id: "cat-printers",
      name: "3D Printers",
      slug: "3d-printers",
      description: "Ready-to-print desktop FDM 3D printers calibrated for creators and workshops.",
      image: "/src/assets/images/product_desktop_printer_1796296313160.jpg",
      sortOrder: 1,
      active: true,
      updatedAt: now
    },
    {
      id: "cat-filaments",
      name: "Filaments & Resins",
      slug: "filaments-resins",
      description: "Precision-wound 1.75mm PLA, matte PLA+, and PETG filament bundles.",
      image: "/src/assets/images/product_pla_filament_pack_1796296312487.jpg",
      sortOrder: 2,
      active: true,
      updatedAt: now
    },
    {
      id: "cat-decor",
      name: "3D Printed Decor",
      slug: "3d-printed-decor",
      description: "Architectural table lamps, fluted planters, and modern home accents.",
      image: "/src/assets/images/model_voronoi_lamp_1796105055532.jpg",
      sortOrder: 3,
      active: true,
      updatedAt: now
    },
    {
      id: "cat-desk",
      name: "Desk & Gaming Gear",
      slug: "desk-gaming-gear",
      description: "Modular phone caddies, controller stands, and workspace organizers.",
      image: "/src/assets/images/product_desk_organizer_1796296312999.jpg",
      sortOrder: 4,
      active: true,
      updatedAt: now
    },
    {
      id: "cat-collectibles",
      name: "Collectibles & Helmets",
      slug: "collectibles-helmets",
      description: "Display busts, cosplay helmets, and hand-finished collector sculptures.",
      image: "/src/assets/images/model_cyber_helmet_1796105058434.jpg",
      sortOrder: 5,
      active: true,
      updatedAt: now
    },
    {
      id: "cat-mechanical",
      name: "Mechanical & Custom Parts",
      slug: "mechanical-custom-parts",
      description: "Gearbox kits, industrial enclosures, and functional engineering prototypes.",
      image: "/src/assets/images/model_planetary_gearbox_1796105056774.jpg",
      sortOrder: 6,
      active: true,
      updatedAt: now
    }
  ];
}
function defaultProducts(now) {
  return [
    {
      id: "prod-volt-mk1-printer",
      sku: "P3D-PRT-001",
      title: "Printoo Volt MK1 Auto-Leveling Desktop 3D Printer",
      slug: "printoo-volt-mk1-desktop-3d-printer",
      brand: "Printoo Hardware",
      categoryId: "cat-printers",
      categoryName: "3D Printers",
      description: "Pre-tuned desktop FDM 3D printer featuring a rigid charcoal aluminum gantry, direct-drive high-flow extruder, magnetic PEI print bed, and touchscreen controller. Ideal for home makers, students, and rapid prototyping.",
      priceInr: 18999,
      mrpInr: 24999,
      stock: 9,
      rating: 4.8,
      reviewCount: 46,
      images: [
        "/src/assets/images/product_desktop_printer_1796296313160.jpg",
        "/src/assets/images/hero_custom_modelling_studio_1796109272482.jpg"
      ],
      variants: ["Standard Kit (220mm Bed)", "Pro Kit + 2kg PLA Bundle"],
      highlights: [
        "220 \xD7 220 \xD7 250 mm build volume with automatic bed leveling",
        "Direct-drive extruder rated up to 260\xB0C for PLA, PETG & TPU",
        "Includes 1-year warranty and WhatsApp setup assistance"
      ],
      specifications: [
        { label: "Print Technology", value: "FDM Direct Drive" },
        { label: "Build Volume", value: "220 \xD7 220 \xD7 250 mm" },
        { label: "Nozzle Diameter", value: "0.4 mm Brass (Interchangeable)" },
        { label: "Connectivity", value: "USB-C & MicroSD Card" }
      ],
      deliveryEstimate: "2\u20134 business days",
      featured: true,
      active: true,
      createdAt: "2026-11-20T10:00:00.000Z",
      updatedAt: now
    },
    {
      id: "prod-pla-combo-4pack",
      sku: "P3D-FIL-004",
      title: "Printoo Matte PLA 1.75mm Filament Combo (4 \xD7 1 kg Spools)",
      slug: "printoo-matte-pla-filament-combo-4kg",
      brand: "Printoo Materials",
      categoryId: "cat-filaments",
      categoryName: "Filaments & Resins",
      description: "Tangle-free precision-wound 1.75mm Matte PLA filament pack in Burnt Orange, Matte Black, Pure White, and Slate Gray. Vacuum-sealed with desiccant for crisp surface finishes.",
      priceInr: 3299,
      mrpInr: 4396,
      stock: 28,
      rating: 4.7,
      reviewCount: 84,
      images: ["/src/assets/images/product_pla_filament_pack_1796296312487.jpg"],
      variants: ["4-Color Studio Pack (4 kg)", "2-Color Starter Pack (Orange + Black)"],
      highlights: [
        "\xB10.02 mm diameter accuracy for jam-free extrusion",
        "Low-warp matte finish hides layer lines cleanly",
        "Compatible with all standard 1.75mm FDM 3D printers"
      ],
      specifications: [
        { label: "Diameter", value: "1.75 mm (\xB10.02 mm)" },
        { label: "Recommended Temp", value: "195\xB0C \u2013 215\xB0C" },
        { label: "Net Weight", value: "4 kg Total (4 \xD7 1 kg)" },
        { label: "Spool Type", value: "Reusable Clear Spool" }
      ],
      deliveryEstimate: "2\u20133 business days",
      featured: true,
      active: true,
      createdAt: "2026-11-21T10:00:00.000Z",
      updatedAt: now
    },
    {
      id: "prod-hex-desk-organizer",
      sku: "P3D-DSK-012",
      title: "HexaGrid Modular Phone Dock & Pen Organizer Caddy",
      slug: "hexagrid-modular-phone-dock-pen-organizer",
      brand: "Printoo Living",
      categoryId: "cat-desk",
      categoryName: "Desk & Gaming Gear",
      description: "Clean geometric desk organizer featuring angled cable-pass smartphone dock and dual hexagonal stationery cups. Printed in durable carbon-matte PLA with subtle burnt-orange chamfer trim.",
      priceInr: 799,
      mrpInr: 1199,
      stock: 34,
      rating: 4.6,
      reviewCount: 52,
      images: ["/src/assets/images/product_desk_organizer_1796296312999.jpg"],
      variants: ["Charcoal + Burnt Orange", "All Matte Black", "Stone White + Copper"],
      highlights: [
        "Bottom charging cable cutout fits MagSafe & USB-C cords",
        "Anti-slip silicone base pads pre-installed",
        "Custom name engraving available via WhatsApp after order"
      ],
      specifications: [
        { label: "Dimensions", value: "210 \xD7 125 \xD7 105 mm" },
        { label: "Material", value: "Matte Bio-PLA+" },
        { label: "Weight", value: "260 g" }
      ],
      deliveryEstimate: "3\u20134 business days",
      featured: true,
      active: true,
      createdAt: "2026-11-22T10:00:00.000Z",
      updatedAt: now
    },
    {
      id: "prod-faceted-controller-stand",
      sku: "P3D-GAM-018",
      title: "Faceted Dual Gaming Controller & Headset Desk Stand",
      slug: "faceted-dual-controller-headset-stand",
      brand: "Printoo Gear",
      categoryId: "cat-desk",
      categoryName: "Desk & Gaming Gear",
      description: "Heavy-base low-poly gaming display stand engineered to hold one over-ear gaming headset and two PS5 / Xbox controllers simultaneously without tipping.",
      priceInr: 1299,
      mrpInr: 1899,
      stock: 19,
      rating: 4.9,
      reviewCount: 67,
      images: ["/src/assets/images/product_controller_stand_1796296313157.jpg"],
      variants: ["Black & Burnt Orange", "Midnight Black", "Arctic White & Slate"],
      highlights: [
        "Holds 2 full-size controllers + 1 headset",
        "Weighted internal infill for rock-solid desk stability",
        "Rear cable routing channel keeps desk clutter-free"
      ],
      specifications: [
        { label: "Dimensions", value: "185 \xD7 160 \xD7 255 mm" },
        { label: "Compatibility", value: "PS5, Xbox Series, Switch Pro & Headsets" },
        { label: "Finish", value: "Satin Faceted Polymer" }
      ],
      deliveryEstimate: "3\u20135 business days",
      featured: true,
      active: true,
      createdAt: "2026-11-23T10:00:00.000Z",
      updatedAt: now
    },
    {
      id: "prod-voronoi-table-lamp",
      sku: "P3D-DEC-021",
      title: "Voronoi Lattice Architectural LED Table Lamp",
      slug: "voronoi-lattice-architectural-table-lamp",
      brand: "Printoo Living",
      categoryId: "cat-decor",
      categoryName: "3D Printed Decor",
      description: "Sculptural Voronoi-patterned table lamp that casts soft geometric ambient shadows across bedrooms and living rooms. Comes ready-to-plug with a warm 2700K E27 LED bulb and braided cord.",
      priceInr: 1499,
      mrpInr: 2199,
      stock: 15,
      rating: 4.8,
      reviewCount: 39,
      images: ["/src/assets/images/model_voronoi_lamp_1796105055532.jpg"],
      variants: ["Warm Ivory (With LED Bulb)", "Sunset Amber (With LED Bulb)"],
      highlights: [
        "Includes energy-saving warm LED bulb & inline switch cord",
        "Heat-safe PETG core keeps shade cool during long use",
        "Seamless single-piece architectural lattice print"
      ],
      specifications: [
        { label: "Dimensions", value: "240 \xD7 240 \xD7 210 mm" },
        { label: "Socket & Plug", value: "E27 Holder, Indian 2-Pin Plug" },
        { label: "Cord Length", value: "1.5 m Braided Switch Cable" }
      ],
      deliveryEstimate: "3\u20135 business days",
      featured: true,
      active: true,
      createdAt: "2026-11-24T10:00:00.000Z",
      updatedAt: now
    },
    {
      id: "prod-fluted-drainage-planter",
      sku: "P3D-DEC-025",
      title: "Fluted Architectural Self-Draining Indoor Planter (Set of 2)",
      slug: "fluted-architectural-drainage-planter-set",
      brand: "Printoo Living",
      categoryId: "cat-decor",
      categoryName: "3D Printed Decor",
      description: "Minimalist fluted desktop planter duo with snap-fit hidden drip saucers for succulents, pothos, and indoor bonsai. Waterproof PETG inner liner prevents moisture seepage.",
      priceInr: 649,
      mrpInr: 999,
      stock: 42,
      rating: 4.5,
      reviewCount: 31,
      images: ["/src/assets/images/model_botanical_planter_1796105057604.jpg"],
      variants: ["Matte Stone Gray (Set of 2)", "Terracotta & Ivory (Set of 2)"],
      highlights: [
        "Integrated twist-lock drainage tray keeps desks dry",
        "UV-resistant PETG suitable for balconies & windowsills",
        "Includes 12 cm medium pot + 9 cm compact pot"
      ],
      specifications: [
        { label: "Pot Diameters", value: "120 mm & 90 mm" },
        { label: "Material", value: "Waterproof Matte PETG" }
      ],
      deliveryEstimate: "2\u20134 business days",
      featured: false,
      active: true,
      createdAt: "2026-11-25T10:00:00.000Z",
      updatedAt: now
    },
    {
      id: "prod-tactical-visor-helmet",
      sku: "P3D-COL-031",
      title: "Vanguard Modular Cosplay Helmet (Full-Scale Display Edition)",
      slug: "vanguard-modular-cosplay-helmet",
      brand: "Printoo Collectibles",
      categoryId: "cat-collectibles",
      categoryName: "Collectibles & Helmets",
      description: "Life-size 1:1 wearable and shelf-ready sci-fi visor helmet printed in tough ABS-like resin and PETG shell with magnetic faceplate latches and cushioned interior pads.",
      priceInr: 4499,
      mrpInr: 5999,
      stock: 5,
      rating: 4.9,
      reviewCount: 24,
      images: ["/src/assets/images/model_cyber_helmet_1796105058434.jpg"],
      variants: ["Primed Matte Gray (Ready to Paint)", "Painted Titanium + Orange"],
      highlights: [
        "Magnetic quick-release front visor assembly",
        "Fits head circumferences 56\u201361 cm comfortably",
        "Includes weighted desktop display pedestal"
      ],
      specifications: [
        { label: "Scale", value: "1:1 Full Wearable Size" },
        { label: "Weight", value: "890 g" },
        { label: "Shell Thickness", value: "3.2 mm Reinforced PETG" }
      ],
      deliveryEstimate: "5\u20137 business days",
      featured: true,
      active: true,
      createdAt: "2026-11-26T10:00:00.000Z",
      updatedAt: now
    },
    {
      id: "prod-mecha-guardian-bust",
      sku: "P3D-COL-034",
      title: "Orbital Mecha Guardian Collector Bust (21 cm)",
      slug: "orbital-mecha-guardian-collector-bust",
      brand: "Printoo Collectibles",
      categoryId: "cat-collectibles",
      categoryName: "Collectibles & Helmets",
      description: "Ultra-high-resolution 8K MSLA resin collector bust featuring intricate armor panel lines, keyed shoulder thrusters, and museum-grade matte finish.",
      priceInr: 2299,
      mrpInr: 2999,
      stock: 11,
      rating: 4.8,
      reviewCount: 28,
      images: ["/src/assets/images/model_mecha_guardian_1796105055646.jpg"],
      variants: ["Raw Ceramic Gray Resin", "Hand-Shaded Bronze Edition"],
      highlights: [
        "Printed at 0.03 mm layer height on 8K resin printer",
        "UV cured and ultrasonic washed for crisp detail",
        "Gift-ready foam-lined collector box"
      ],
      specifications: [
        { label: "Height", value: "210 mm" },
        { label: "Material", value: "Tough 8K Photopolymer Resin" }
      ],
      deliveryEstimate: "4\u20136 business days",
      featured: false,
      active: true,
      createdAt: "2026-11-27T10:00:00.000Z",
      updatedAt: now
    },
    {
      id: "prod-planetary-gearbox-kit",
      sku: "P3D-MEC-041",
      title: "12:1 Compound Planetary Gearbox Working STEM Kit",
      slug: "compound-planetary-gearbox-working-kit",
      brand: "Printoo Engineering",
      categoryId: "cat-mechanical",
      categoryName: "Mechanical & Custom Parts",
      description: "Pre-printed precision helical planetary gearbox kit with genuine 608ZZ steel bearings and M3 stainless fasteners. Ideal for robotics joints, classrooms, and mechanical demos.",
      priceInr: 1599,
      mrpInr: 2199,
      stock: 14,
      rating: 4.7,
      reviewCount: 22,
      images: ["/src/assets/images/model_planetary_gearbox_1796105056774.jpg"],
      variants: ["Carbon PETG + Bearings Kit", "Pre-Assembled Ready Unit"],
      highlights: [
        "Smooth 12:1 torque reduction with helical involute gears",
        "NEMA-17 motor mount compatibility included",
        "All steel bearings and M3 bolts supplied in box"
      ],
      specifications: [
        { label: "Gear Ratio", value: "12:1 Reduction" },
        { label: "Dimensions", value: "115 \xD7 115 \xD7 96 mm" },
        { label: "Material", value: "Carbon-Reinforced PETG" }
      ],
      deliveryEstimate: "3\u20135 business days",
      featured: false,
      active: true,
      createdAt: "2026-11-28T10:00:00.000Z",
      updatedAt: now
    },
    {
      id: "prod-industrial-enclosure-service",
      sku: "P3D-MEC-045",
      title: "Custom Electronics & IoT Project Enclosure (Made to Order)",
      slug: "custom-electronics-iot-enclosure-print",
      brand: "Printoo Engineering",
      categoryId: "cat-mechanical",
      categoryName: "Mechanical & Custom Parts",
      description: "Custom-sized 3D printed ABS/PETG hardware enclosure for Arduino, Raspberry Pi, or custom PCBs. Place your order and share dimensions or STL files directly with us on WhatsApp.",
      priceInr: 999,
      mrpInr: 1499,
      stock: 50,
      rating: 4.9,
      reviewCount: 37,
      images: ["/src/assets/images/portfolio_industrial_enclosure_1796109273531.jpg"],
      variants: ["Compact (Up to 120mm)", "Medium (Up to 200mm)"],
      highlights: [
        "Share PCB measurements or STL file directly on WhatsApp after ordering",
        "Brass threaded heat-set inserts installed on request",
        "Industrial matte black PETG or heat-resistant ABS"
      ],
      specifications: [
        { label: "Tolerance", value: "\xB10.15 mm Precision" },
        { label: "Lead Time", value: "2\u20134 Days Custom Print" }
      ],
      deliveryEstimate: "4\u20136 business days",
      featured: false,
      active: true,
      createdAt: "2026-11-29T10:00:00.000Z",
      updatedAt: now
    },
    {
      id: "prod-acoustic-headphone-dock",
      sku: "P3D-DSK-048",
      title: "Studio Curved Earcup & Headphone Desk Cradle",
      slug: "studio-curved-headphone-desk-cradle",
      brand: "Printoo Living",
      categoryId: "cat-desk",
      categoryName: "Desk & Gaming Gear",
      description: "Sweeping minimalist headphone stand designed to protect leather headband cushions while doubling as a compact earbud tray at the base.",
      priceInr: 899,
      mrpInr: 1299,
      stock: 22,
      rating: 4.6,
      reviewCount: 19,
      images: ["/src/assets/images/portfolio_product_earbuds_1796109273668.jpg"],
      variants: ["Matte Charcoal", "Pearl White"],
      highlights: [
        "Wide contoured arch prevents headband creasing",
        "Recessed tray holds TWS earbuds, rings, or dongles"
      ],
      specifications: [
        { label: "Height", value: "240 mm" },
        { label: "Material", value: "Matte PLA+" }
      ],
      deliveryEstimate: "3\u20134 business days",
      featured: false,
      active: true,
      createdAt: "2026-11-30T10:00:00.000Z",
      updatedAt: now
    },
    {
      id: "prod-architectural-miniature-chair",
      sku: "P3D-DEC-052",
      title: "1:6 Scale Designer Lounge Chair Desk Sculpture",
      slug: "scale-designer-lounge-chair-desk-sculpture",
      brand: "Printoo Living",
      categoryId: "cat-decor",
      categoryName: "3D Printed Decor",
      description: "Collectible 1:6 scale architectural miniature lounge chair printed in warm wood-fill PLA and brushed metallic silver resin frame.",
      priceInr: 1149,
      mrpInr: 1599,
      stock: 12,
      rating: 4.7,
      reviewCount: 15,
      images: ["/src/assets/images/portfolio_furniture_chair_1796109272871.jpg"],
      variants: ["Wood-Fill + Brushed Silver", "All Matte Espresso"],
      highlights: [
        "Authentic wood-fiber PLA grain feel",
        "Ideal gift for architects, interior designers & studios"
      ],
      specifications: [
        { label: "Scale", value: "1:6 Miniature (135 mm tall)" },
        { label: "Material", value: "Wood Composite PLA + Resin" }
      ],
      deliveryEstimate: "3\u20135 business days",
      featured: false,
      active: true,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: now
    }
  ];
}
function defaultReviews(now) {
  return [
    {
      id: "rev-1",
      productId: "prod-volt-mk1-printer",
      userId: "seed-user-1",
      authorName: "Karthik Rajan",
      rating: 5,
      title: "Super clean first prints right out of the box",
      comment: "Ordered through the site and confirmed delivery details on WhatsApp in two minutes. Auto-leveling worked great on my very first benchy print.",
      verifiedPurchase: true,
      createdAt: "2026-11-28T09:30:00.000Z"
    },
    {
      id: "rev-2",
      productId: "prod-pla-combo-4pack",
      userId: "seed-user-2",
      authorName: "Sneha Nair",
      rating: 5,
      title: "Zero stringing and rich matte colors",
      comment: "The burnt orange and matte black spools look phenomenal for desk accessories. Vacuum seal arrived intact.",
      verifiedPurchase: true,
      createdAt: "2026-11-29T14:15:00.000Z"
    },
    {
      id: "rev-3",
      productId: "prod-hex-desk-organizer",
      userId: "seed-user-3",
      authorName: "Rohan Mehta",
      rating: 5,
      title: "Cleanest desk organizer under 1000 rupees",
      comment: "Asked for my initials on WhatsApp after placing the order and they printed it neatly on the front edge!",
      verifiedPurchase: true,
      createdAt: now
    }
  ];
}
function defaultStoreSettings(now) {
  const storeName = process.env.STORE_NAME?.trim() || "Printoo.3D_27";
  const contactEmail = process.env.STORE_CONTACT_EMAIL?.trim() || "support@printoo3d.example";
  const domain = process.env.STORE_DOMAIN?.trim() || process.env.APP_URL?.trim() || "localhost:3000";
  const whatsappNumber = sanitizeWhatsAppNumber(
    process.env.STORE_WHATSAPP_NUMBER?.trim() || "919025394907"
  );
  return {
    storeName,
    tagline: "3D Printers, Matte Filaments & Custom 3D Printed Products \u2014 Order Online & Confirm Instantly on WhatsApp.",
    logoText: storeName,
    primaryColor: "#F97316",
    secondaryColor: "#111827",
    whatsappNumber,
    whatsappBusinessName: storeName,
    contactEmail,
    supportPhone: "+91 90253 94907",
    businessAddress: "Studio 27, Indiranagar Design District, Bengaluru 560038, India",
    freeShippingThresholdInr: 999,
    shippingFeeInr: 79,
    socialLinks: {
      instagram: "https://instagram.com/printoo.3d_27",
      youtube: "https://youtube.com/@printoo3d27",
      linkedin: "https://linkedin.com/company/printoo-3d-27"
    },
    currency: "INR",
    domain,
    maintenanceMode: false,
    policies: {
      aboutSummary: "Printoo.3D_27 makes buying 3D printers, premium filaments, and ready-to-use 3D printed gear effortless. Browse like your favorite online store, place an order in seconds, and talk directly to our team on WhatsApp for payment, customization, and fast dispatch.",
      privacySummary: "Your delivery address, phone number, and order preferences are used strictly to confirm and ship your orders via WhatsApp and courier partners.",
      termsSummary: "Orders placed on Printoo.3D_27 are confirmed directly with our store team on WhatsApp before dispatch. You can cancel early-stage orders anytime from your account.",
      shippingSummary: "Free pan-India delivery on all orders \u20B9999 and above. Orders below \u20B9999 carry a flat \u20B979 shipping fee. Most items ship within 24\u201348 hours after WhatsApp confirmation.",
      refundSummary: "Orders in Placed, Confirmed, or Packed stages can be cancelled with one click. Damaged or defective items in transit are replaced free of charge upon unboxing photo verification on WhatsApp."
    },
    updatedAt: now
  };
}
function createInitialDatabase() {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const primaryOwnerEmail = (process.env.ADMIN_EMAIL?.trim() || "akilan1027@gmail.com").toLowerCase();
  return {
    storeSettings: defaultStoreSettings(now),
    adminCredential: null,
    authorizedAdminEmails: [primaryOwnerEmail],
    maintenanceGrants: [],
    categories: defaultCategories(now),
    products: defaultProducts(now),
    reviews: defaultReviews(now),
    buyers: [],
    orders: [],
    adminLogs: [
      {
        id: `log-${crypto.randomUUID().slice(0, 8)}`,
        actorId: "system",
        actorEmail: primaryOwnerEmail,
        action: "STOREFRONT_INITIALIZED",
        targetType: "store",
        targetId: "default",
        summary: "Printoo.3D_27 e-commerce storefront initialized with 6 categories, 12 products, and WhatsApp direct order checkout.",
        createdAt: now
      }
    ],
    subscribers: [],
    contactMessages: []
  };
}
function migrateDatabaseIfNeeded(rawParsed) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (Array.isArray(rawParsed.categories) && Array.isArray(rawParsed.products) && Array.isArray(rawParsed.orders) && rawParsed.storeSettings && typeof rawParsed.storeSettings.whatsappNumber === "string") {
    return { db: rawParsed, migrated: false };
  }
  const base = createInitialDatabase();
  const existingBuyers = Array.isArray(rawParsed.buyers) ? rawParsed.buyers : Array.isArray(rawParsed.customers) ? rawParsed.customers : [];
  base.buyers = existingBuyers.map((b) => ({
    id: String(b.id),
    email: String(b.email || "").toLowerCase(),
    displayName: String(b.displayName || "Customer"),
    phone: typeof b.phone === "string" ? b.phone : void 0,
    wishlistIds: Array.isArray(b.wishlistIds) ? b.wishlistIds : [],
    authProvider: b.authProvider === "password" ? "password" : "google",
    role: "buyer",
    createdAt: typeof b.createdAt === "string" ? b.createdAt : now,
    updatedAt: typeof b.updatedAt === "string" ? b.updatedAt : now,
    passwordHash: typeof b.passwordHash === "string" ? b.passwordHash : void 0,
    passwordSalt: typeof b.passwordSalt === "string" ? b.passwordSalt : void 0
  }));
  if (rawParsed.adminCredential && typeof rawParsed.adminCredential === "object") {
    base.adminCredential = rawParsed.adminCredential;
  }
  if (Array.isArray(rawParsed.authorizedAdminEmails)) {
    const emails = rawParsed.authorizedAdminEmails.map((e) => e.toLowerCase());
    if (!emails.includes("akilan1027@gmail.com")) {
      emails.push("akilan1027@gmail.com");
    }
    base.authorizedAdminEmails = emails;
  }
  if (Array.isArray(rawParsed.maintenanceGrants)) {
    base.maintenanceGrants = rawParsed.maintenanceGrants;
  }
  if (Array.isArray(rawParsed.contactMessages)) {
    base.contactMessages = rawParsed.contactMessages;
  }
  if (Array.isArray(rawParsed.subscribers)) {
    base.subscribers = rawParsed.subscribers;
  }
  if (Array.isArray(rawParsed.legacyOrders)) {
    base.legacyOrders = rawParsed.legacyOrders;
  }
  if (Array.isArray(rawParsed.adminLogs)) {
    base.adminLogs = [
      {
        id: `log-${crypto.randomUUID().slice(0, 8)}`,
        actorId: "system",
        actorEmail: base.authorizedAdminEmails[0] || "akilan1027@gmail.com",
        action: "STOREFRONT_REBUILT",
        targetType: "store",
        targetId: "default",
        summary: "Rebuilt storefront into simple e-commerce catalog with direct WhatsApp order checkout while preserving accounts.",
        createdAt: now
      },
      ...rawParsed.adminLogs.slice(0, 50)
    ];
  }
  return { db: base, migrated: true };
}
var cachedDb = null;
function getDb() {
  ensureDirectories();
  if (cachedDb) {
    return cachedDb;
  }
  if (fs.existsSync(STORE_DB_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_DB_PATH, "utf8");
      const parsed = JSON.parse(raw);
      const { db, migrated } = migrateDatabaseIfNeeded(parsed);
      cachedDb = db;
      if (migrated) {
        saveDb(cachedDb);
      }
      return cachedDb;
    } catch {
    }
  }
  cachedDb = createInitialDatabase();
  saveDb(cachedDb);
  return cachedDb;
}
function saveDb(db) {
  ensureDirectories();
  const tmpPath = `${STORE_DB_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tmpPath, STORE_DB_PATH);
  cachedDb = db;
}
function appendAdminLog(db, entry) {
  db.adminLogs.unshift({
    id: `log-${crypto.randomUUID().slice(0, 12)}`,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    ...entry
  });
  if (db.adminLogs.length > 500) {
    db.adminLogs = db.adminLogs.slice(0, 500);
  }
}

// server/auth.ts
var EPHEMERAL_FALLBACK_SECRET = crypto2.randomBytes(32).toString("hex");
function getSigningSecret() {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_FALLBACK_SECRET;
}
var firebaseProjectId = null;
try {
  const configPath = path2.resolve(process.cwd(), "firebase-applet-config.json");
  if (fs2.existsSync(configPath)) {
    const cfg = JSON.parse(fs2.readFileSync(configPath, "utf8"));
    if (cfg.projectId && cfg.projectId !== "remixed-project-id") {
      firebaseProjectId = cfg.projectId;
    }
  }
} catch {
  firebaseProjectId = null;
}
function getFirebaseAdminAuth() {
  if (!firebaseProjectId) return null;
  const app = getApps().length ? getApp() : initializeApp({ projectId: firebaseProjectId });
  return getAuth(app);
}
function hashPassword(password, existingSalt) {
  const salt = existingSalt || crypto2.randomBytes(16).toString("hex");
  const derived = crypto2.scryptSync(password, salt, 64).toString("hex");
  return { hash: derived, salt };
}
function verifyPassword(password, hash, salt) {
  const derived = crypto2.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  if (derived.length !== expected.length) return false;
  return crypto2.timingSafeEqual(derived, expected);
}
function signSessionToken(payload, ttlSeconds = 60 * 60 * 24 * 7) {
  const fullPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1e3) + ttlSeconds
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString("base64url");
  const sig = crypto2.createHmac("sha256", getSigningSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifySessionToken(token, expectedScope) {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expectedSig = crypto2.createHmac("sha256", getSigningSecret()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto2.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    );
    if (parsed.scope !== expectedScope) return null;
    if (typeof parsed.exp !== "number" || parsed.exp < Math.floor(Date.now() / 1e3)) return null;
    return parsed;
  } catch {
    return null;
  }
}
function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    cookies[key] = val;
  }
  return cookies;
}
function setAuthCookie(res, name, value, maxAgeSeconds) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
    "HttpOnly",
    "Secure",
    "SameSite=None",
    "Partitioned"
  ];
  res.append("Set-Cookie", parts.join("; "));
}
function clearAuthCookie(res, name) {
  const parts = [
    `${name}=`,
    "Path=/",
    "Max-Age=0",
    "HttpOnly",
    "Secure",
    "SameSite=None",
    "Partitioned"
  ];
  res.append("Set-Cookie", parts.join("; "));
}
async function verifyFirebaseToken(token) {
  const adminAuth = getFirebaseAdminAuth();
  if (!adminAuth) return null;
  try {
    return await adminAuth.verifyIdToken(token);
  } catch {
    return null;
  }
}
async function resolveBuyerFromRequest(req) {
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies["printoo_buyer_session"];
  const tokenToCheck = bearer || cookieToken;
  if (tokenToCheck) {
    const session = verifySessionToken(tokenToCheck, "buyer");
    if (session) {
      const db = getDb();
      const buyer = db.buyers.find((b) => b.id === session.sub);
      if (buyer) {
        const { passwordHash: _h, passwordSalt: _s, ...safeBuyer } = buyer;
        return safeBuyer;
      }
    }
  }
  if (bearer) {
    const decoded = await verifyFirebaseToken(bearer);
    if (decoded && decoded.email) {
      const db = getDb();
      let existing = db.buyers.find((b) => b.id === decoded.uid);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      if (!existing) {
        existing = {
          id: decoded.uid,
          email: decoded.email.toLowerCase(),
          displayName: decoded.name || decoded.email.split("@")[0],
          authProvider: "google",
          role: "buyer",
          createdAt: now,
          updatedAt: now
        };
        db.buyers.push(existing);
        saveDb(db);
      }
      const { passwordHash: _h, passwordSalt: _s, ...safeBuyer } = existing;
      return safeBuyer;
    }
  }
  return null;
}
async function resolveOwnerFromRequest(req) {
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies["printoo_owner_session"];
  const tokenToCheck = bearer || cookieToken;
  if (tokenToCheck) {
    const session = verifySessionToken(tokenToCheck, "owner");
    if (session) {
      return {
        id: session.sub,
        email: session.email,
        displayName: session.name,
        role: "owner",
        authMethod: session.authMethod === "maintenance_grant" ? "maintenance_grant" : "passcode"
      };
    }
  }
  if (bearer) {
    const decoded = await verifyFirebaseToken(bearer);
    if (decoded && decoded.email && decoded.email_verified === true) {
      const db = getDb();
      const emailLower = decoded.email.toLowerCase();
      if (db.authorizedAdminEmails.includes(emailLower)) {
        return {
          id: decoded.uid,
          email: emailLower,
          displayName: decoded.name || "Studio Owner",
          role: "owner",
          authMethod: "google"
        };
      }
    }
  }
  return null;
}
function requireSameOriginOrCustomHeader(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return next();
  }
  const hasCustomHeader = req.headers["x-requested-with"] === "Printoo3D";
  const origin = req.headers.origin;
  const host = (req.headers["x-forwarded-host"] || req.headers.host || "").toString();
  if (hasCustomHeader) return next();
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return next();
    } catch {
    }
  }
  return res.status(403).json({ error: "Cross-site request validation failed." });
}
async function requireBuyerAuth(req, res, next) {
  const buyer = await resolveBuyerFromRequest(req);
  if (!buyer) {
    return res.status(401).json({ error: "Authentication required. Please sign in to continue." });
  }
  req.buyer = buyer;
  return next();
}
async function requireOwnerAuth(req, res, next) {
  const owner = await resolveOwnerFromRequest(req);
  if (!owner) {
    return res.status(403).json({ error: "Owner authorization required." });
  }
  req.owner = owner;
  return next();
}

// server/routes.ts
var IMAGE_EXTENSIONS = /* @__PURE__ */ new Set([".jpg", ".jpeg", ".png", ".webp"]);
var productImageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, PUBLIC_PRODUCT_DIR),
    filename: (_req, file, cb) => {
      const ext = path3.extname(file.originalname).toLowerCase();
      cb(null, `product-${crypto3.randomUUID()}${ext}`);
    }
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: 6 },
  fileFilter: (_req, file, cb) => {
    const ext = path3.extname(file.originalname).toLowerCase();
    if (!IMAGE_EXTENSIONS.has(ext)) {
      return cb(new Error("Only JPG, PNG, and WEBP product images are allowed."));
    }
    cb(null, true);
  }
});
var authLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many authentication attempts. Please try again shortly." }
});
function timingSafeStringEqual(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto3.timingSafeEqual(bufA, bufB);
}
function getEffectiveOwnerPasscode() {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) return { mode: "env" };
  const db = getDb();
  if (db.adminCredential?.passwordHash) return { mode: "claimed" };
  return { mode: "unconfigured" };
}
function sanitizeImagePath(url) {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/src/assets/images/") || trimmed.startsWith("/uploads/products/") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return null;
}
function registerApiRoutes(app) {
  app.use((req, _res, next) => {
    if (req.url === "/api/owner" || req.url.startsWith("/api/owner/") || req.url.startsWith("/api/owner?")) {
      req.url = `/api/admin${req.url.slice("/api/owner".length)}`;
    }
    next();
  });
  app.use("/api", requireSameOriginOrCustomHeader);
  app.get("/api/store/public", (_req, res) => {
    const db = getDb();
    const activeCategories = [...db.categories].filter((c) => c.active).sort((a, b) => a.sortOrder - b.sortOrder).map((cat) => ({
      ...cat,
      productCount: db.products.filter((p) => p.active && p.categoryId === cat.id).length
    }));
    res.json({
      settings: db.storeSettings,
      categories: activeCategories
    });
  });
  app.get("/api/products", (req, res) => {
    const db = getDb();
    const search = typeof req.query.search === "string" ? req.query.search : void 0;
    const category = typeof req.query.category === "string" ? req.query.category : void 0;
    const minPrice = req.query.minPrice ? Number(req.query.minPrice) : void 0;
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : void 0;
    const minRating = req.query.minRating ? Number(req.query.minRating) : void 0;
    const inStockOnly = req.query.inStockOnly === "true";
    const featuredOnly = req.query.featured === "true";
    const sort = typeof req.query.sort === "string" ? req.query.sort : "featured";
    const page = req.query.page ? Number(req.query.page) : 1;
    const pageSize = req.query.pageSize ? Number(req.query.pageSize) : 12;
    const pool = featuredOnly ? db.products.filter((p) => p.featured) : db.products;
    const result = filterAndSortProducts(pool, {
      search,
      category,
      minPrice,
      maxPrice,
      minRating,
      inStockOnly,
      sort,
      page,
      pageSize
    });
    res.json(result);
  });
  app.get("/api/products/:slugOrId", (req, res) => {
    const db = getDb();
    const target = req.params.slugOrId;
    const product = db.products.find(
      (p) => p.active && (p.id === target || p.slug === target)
    );
    if (!product) {
      return res.status(404).json({ error: "Product not found." });
    }
    const reviews = db.reviews.filter((r) => r.productId === product.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const related = db.products.filter((p) => p.active && p.id !== product.id && p.categoryId === product.categoryId).slice(0, 4);
    res.json({ product, reviews, related });
  });
  app.post("/api/products/:id/reviews", requireBuyerAuth, (req, res) => {
    const db = getDb();
    const product = db.products.find((p) => p.id === req.params.id && p.active);
    if (!product) {
      return res.status(404).json({ error: "Product not found." });
    }
    const rating = Number(req.body?.rating);
    const title = String(req.body?.title || "").trim().slice(0, 120);
    const comment = String(req.body?.comment || "").trim().slice(0, 1e3);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: "Please select a star rating from 1 to 5." });
    }
    if (title.length < 2 || comment.length < 5) {
      return res.status(400).json({ error: "Please write a short review title and comment." });
    }
    const verifiedPurchase = db.orders.some(
      (o) => o.buyerId === req.buyer.id && o.status !== "Cancelled" && o.items.some((item) => item.productId === product.id)
    );
    const review = {
      id: `rev-${crypto3.randomUUID().slice(0, 10)}`,
      productId: product.id,
      userId: req.buyer.id,
      authorName: req.buyer.displayName,
      rating: Math.round(rating),
      title,
      comment,
      verifiedPurchase,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.reviews.unshift(review);
    const productReviews = db.reviews.filter((r) => r.productId === product.id);
    const avgRating = productReviews.reduce((acc, r) => acc + r.rating, 0) / Math.max(1, productReviews.length);
    product.rating = Number(avgRating.toFixed(1));
    product.reviewCount = Math.max(product.reviewCount, productReviews.length);
    product.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    res.status(201).json({ review, product });
  });
  app.post("/api/contact", (req, res) => {
    const name = String(req.body?.name || "").trim().slice(0, 120);
    const email = String(req.body?.email || "").trim().slice(0, 200);
    const phone = String(req.body?.phone || "").trim().slice(0, 32);
    const subject = String(req.body?.subject || "").trim().slice(0, 160);
    const message = String(req.body?.message || "").trim().slice(0, 3e3);
    if (name.length < 2 || !isValidEmail(email) || subject.length < 2 || message.length < 10) {
      return res.status(400).json({ error: "Please complete all required contact fields." });
    }
    const db = getDb();
    db.contactMessages.unshift({
      id: `msg-${crypto3.randomUUID().slice(0, 10)}`,
      name,
      email,
      phone: phone || void 0,
      subject,
      message,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    saveDb(db);
    res.status(201).json({ message: "Thank you! Your message has been sent to our team." });
  });
  app.post("/api/newsletter", (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 200);
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }
    const db = getDb();
    if (!db.subscribers.some((s) => s.email === email)) {
      db.subscribers.unshift({
        id: `sub-${crypto3.randomUUID().slice(0, 10)}`,
        email,
        subscribedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      saveDb(db);
    }
    res.json({ message: "Subscribed for Printoo.3D_27 product drops and deals." });
  });
  app.get("/api/auth/me", async (req, res) => {
    const buyer = await resolveBuyerFromRequest(req);
    res.json({ user: buyer });
  });
  app.post("/api/auth/register", authLimiter, (req, res) => {
    const displayName = String(req.body?.displayName || "").trim().slice(0, 120);
    const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 200);
    const password = String(req.body?.password || "");
    const phone = String(req.body?.phone || "").trim().slice(0, 32);
    if (displayName.length < 2) {
      return res.status(400).json({ error: "Please enter your full name." });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters." });
    }
    const db = getDb();
    if (db.buyers.some((b) => b.email === email)) {
      return res.status(409).json({ error: "An account with this email already exists. Please sign in." });
    }
    const { hash, salt } = hashPassword(password);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const id = `buyer-${crypto3.randomUUID().slice(0, 12)}`;
    const record = {
      id,
      email,
      displayName,
      phone: phone || void 0,
      wishlistIds: [],
      authProvider: "password",
      role: "buyer",
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: now,
      updatedAt: now
    };
    db.buyers.push(record);
    saveDb(db);
    const token = signSessionToken({
      sub: id,
      email,
      name: displayName,
      scope: "buyer",
      authMethod: "password"
    });
    setAuthCookie(res, "printoo_buyer_session", token, 60 * 60 * 24 * 7);
    const { passwordHash: _h, passwordSalt: _s, ...safeBuyer } = record;
    res.status(201).json({ token, user: safeBuyer });
  });
  app.post("/api/auth/login", authLimiter, (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }
    const db = getDb();
    const buyer = db.buyers.find((b) => b.email === email);
    if (!buyer || !buyer.passwordHash || !buyer.passwordSalt) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    if (!verifyPassword(password, buyer.passwordHash, buyer.passwordSalt)) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    const token = signSessionToken({
      sub: buyer.id,
      email: buyer.email,
      name: buyer.displayName,
      scope: "buyer",
      authMethod: "password"
    });
    setAuthCookie(res, "printoo_buyer_session", token, 60 * 60 * 24 * 7);
    const { passwordHash: _h, passwordSalt: _s, ...safeBuyer } = buyer;
    res.json({ token, user: safeBuyer });
  });
  app.post("/api/auth/google-sync", async (req, res) => {
    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!bearer) {
      return res.status(401).json({ error: "Firebase ID token is required." });
    }
    const decoded = await verifyFirebaseToken(bearer);
    if (!decoded || !decoded.email) {
      return res.status(401).json({ error: "Invalid Google authentication token." });
    }
    const db = getDb();
    const emailLower = decoded.email.toLowerCase();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let buyer = db.buyers.find((b) => b.id === decoded.uid || b.email === emailLower);
    if (!buyer) {
      buyer = {
        id: decoded.uid,
        email: emailLower,
        displayName: (decoded.name || emailLower.split("@")[0]).slice(0, 120),
        wishlistIds: [],
        authProvider: "google",
        role: "buyer",
        createdAt: now,
        updatedAt: now
      };
      db.buyers.push(buyer);
    } else {
      buyer.displayName = (decoded.name || buyer.displayName).slice(0, 120);
      buyer.updatedAt = now;
    }
    saveDb(db);
    const { passwordHash: _h, passwordSalt: _s, ...safeBuyer } = buyer;
    res.json({ user: safeBuyer });
  });
  app.post("/api/auth/logout", (_req, res) => {
    clearAuthCookie(res, "printoo_buyer_session");
    res.json({ ok: true });
  });
  app.patch("/api/buyer/profile", requireBuyerAuth, (req, res) => {
    const db = getDb();
    const buyer = db.buyers.find((b) => b.id === req.buyer.id);
    if (!buyer) {
      return res.status(404).json({ error: "Account not found." });
    }
    if (typeof req.body?.displayName === "string" && req.body.displayName.trim().length >= 2) {
      buyer.displayName = req.body.displayName.trim().slice(0, 120);
    }
    if (typeof req.body?.phone === "string") {
      buyer.phone = req.body.phone.trim().slice(0, 32) || void 0;
    }
    if (req.body?.defaultAddress) {
      const addrErr = validateShippingAddress(req.body.defaultAddress);
      if (addrErr) {
        return res.status(400).json({ error: addrErr });
      }
      buyer.defaultAddress = {
        fullName: String(req.body.defaultAddress.fullName).trim().slice(0, 120),
        phone: String(req.body.defaultAddress.phone).trim().slice(0, 32),
        email: req.body.defaultAddress.email ? String(req.body.defaultAddress.email).trim().slice(0, 200) : buyer.email,
        street: String(req.body.defaultAddress.street).trim().slice(0, 240),
        city: String(req.body.defaultAddress.city).trim().slice(0, 80),
        state: String(req.body.defaultAddress.state).trim().slice(0, 80),
        pincode: String(req.body.defaultAddress.pincode).trim().slice(0, 10),
        landmark: req.body.defaultAddress.landmark ? String(req.body.defaultAddress.landmark).trim().slice(0, 160) : void 0
      };
    }
    buyer.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    const { passwordHash: _h, passwordSalt: _s, ...safeBuyer } = buyer;
    res.json({ user: safeBuyer });
  });
  app.post("/api/buyer/wishlist/:productId", requireBuyerAuth, (req, res) => {
    const db = getDb();
    const buyer = db.buyers.find((b) => b.id === req.buyer.id);
    if (!buyer) return res.status(404).json({ error: "Account not found." });
    const product = db.products.find((p) => p.id === req.params.productId && p.active);
    if (!product) return res.status(404).json({ error: "Product not found." });
    const list = new Set(buyer.wishlistIds || []);
    let saved = false;
    if (list.has(product.id)) {
      list.delete(product.id);
    } else {
      list.add(product.id);
      saved = true;
    }
    buyer.wishlistIds = Array.from(list);
    buyer.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    res.json({ wishlistIds: buyer.wishlistIds, saved });
  });
  app.get("/api/buyer/orders", requireBuyerAuth, (req, res) => {
    const db = getDb();
    const orders = db.orders.filter((o) => o.buyerId === req.buyer.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(({ receiptToken: _rt, ...safeOrder }) => safeOrder);
    res.json({ orders });
  });
  app.post("/api/orders", async (req, res) => {
    const db = getDb();
    if (db.storeSettings.maintenanceMode) {
      return res.status(503).json({
        error: "Store checkout is temporarily paused for maintenance. Please try again shortly."
      });
    }
    const buyer = await resolveBuyerFromRequest(req);
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0 || rawItems.length > 30) {
      return res.status(400).json({ error: "Your cart is empty." });
    }
    const addressInput = req.body?.shippingAddress || {};
    const addrError = validateShippingAddress(addressInput);
    if (addrError) {
      return res.status(400).json({ error: addrError });
    }
    const normalizedCart = [];
    const orderItems = [];
    for (const rawItem of rawItems) {
      const productId = String(rawItem?.productId || "").trim();
      const quantity = Math.floor(Number(rawItem?.quantity));
      if (!productId || !Number.isFinite(quantity) || quantity < 1 || quantity > 50) {
        return res.status(400).json({ error: "Invalid cart item quantity." });
      }
      const product = db.products.find((p) => p.id === productId && p.active);
      if (!product) {
        return res.status(404).json({ error: "One of the products in your cart is unavailable." });
      }
      if (product.stock < quantity) {
        return res.status(400).json({
          error: `Only ${product.stock} unit(s) left in stock for ${product.title}.`
        });
      }
      const selectedVariant = typeof rawItem.selectedVariant === "string" && product.variants.includes(rawItem.selectedVariant) ? rawItem.selectedVariant : product.variants[0];
      normalizedCart.push({ productId: product.id, quantity, selectedVariant });
      orderItems.push({
        productId: product.id,
        sku: product.sku,
        title: product.title,
        priceInr: product.priceInr,
        mrpInr: product.mrpInr,
        quantity,
        selectedVariant,
        image: product.images[0] || ""
      });
    }
    const totals = calculateCartTotals(
      normalizedCart,
      db.products,
      db.storeSettings.freeShippingThresholdInr,
      db.storeSettings.shippingFeeInr
    );
    const shippingAddress = {
      fullName: String(addressInput.fullName).trim().slice(0, 120),
      phone: String(addressInput.phone).trim().slice(0, 32),
      email: addressInput.email ? String(addressInput.email).trim().toLowerCase().slice(0, 200) : buyer?.email,
      street: String(addressInput.street).trim().slice(0, 240),
      city: String(addressInput.city).trim().slice(0, 80),
      state: String(addressInput.state).trim().slice(0, 80),
      pincode: String(addressInput.pincode).trim().slice(0, 10),
      landmark: addressInput.landmark ? String(addressInput.landmark).trim().slice(0, 160) : void 0
    };
    for (const item of orderItems) {
      const product = db.products.find((p) => p.id === item.productId);
      if (product) {
        product.stock = Math.max(0, product.stock - item.quantity);
        product.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      }
    }
    if (buyer) {
      const storedBuyer = db.buyers.find((b) => b.id === buyer.id);
      if (storedBuyer) {
        storedBuyer.defaultAddress = shippingAddress;
        if (!storedBuyer.phone) storedBuyer.phone = shippingAddress.phone;
        storedBuyer.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      }
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const orderId = `ord-${crypto3.randomUUID().slice(0, 12)}`;
    const orderNumber = `P3D-${Math.floor(1e5 + Math.random() * 9e5)}`;
    const receiptToken = crypto3.randomBytes(24).toString("hex");
    const orderNote = typeof req.body?.orderNote === "string" ? req.body.orderNote.trim().slice(0, 400) : void 0;
    const { url: whatsappUrl, message: whatsappMessage } = buildWhatsAppOrderUrl(
      db.storeSettings.whatsappNumber,
      {
        orderNumber,
        customerName: shippingAddress.fullName,
        customerPhone: shippingAddress.phone,
        shippingAddress,
        items: orderItems,
        subtotalInr: totals.subtotalInr,
        shippingFeeInr: totals.shippingFeeInr,
        totalInr: totals.totalInr,
        orderNote
      },
      db.storeSettings.storeName
    );
    const order = {
      id: orderId,
      orderNumber,
      buyerId: buyer?.id || null,
      customerName: shippingAddress.fullName,
      customerPhone: shippingAddress.phone,
      customerEmail: shippingAddress.email,
      shippingAddress,
      items: orderItems,
      subtotalInr: totals.subtotalInr,
      shippingFeeInr: totals.shippingFeeInr,
      totalInr: totals.totalInr,
      orderNote,
      status: "Order Placed",
      whatsappUrl,
      whatsappMessage,
      receiptToken,
      createdAt: now,
      updatedAt: now
    };
    db.orders.unshift(order);
    saveDb(db);
    const { receiptToken: _rt, ...safeOrder } = order;
    res.status(201).json({
      order: safeOrder,
      whatsappUrl,
      whatsappMessage,
      receiptToken
    });
  });
  app.get("/api/orders/:idOrNumber", async (req, res) => {
    const db = getDb();
    const key = req.params.idOrNumber;
    const order = db.orders.find((o) => o.id === key || o.orderNumber === key);
    if (!order) {
      return res.status(404).json({ error: "Order not found." });
    }
    const owner = await resolveOwnerFromRequest(req);
    const buyer = await resolveBuyerFromRequest(req);
    const tokenParam = typeof req.query.token === "string" ? req.query.token : "";
    const isOwner = Boolean(owner);
    const isBuyerOwner = Boolean(buyer && order.buyerId && order.buyerId === buyer.id);
    const hasReceiptToken = Boolean(
      order.receiptToken && tokenParam && timingSafeStringEqual(order.receiptToken, tokenParam)
    );
    if (!isOwner && !isBuyerOwner && !hasReceiptToken) {
      return res.status(403).json({ error: "You are not authorized to view this order." });
    }
    const { receiptToken: _rt, ...safeOrder } = order;
    res.json({ order: safeOrder });
  });
  app.post("/api/orders/:id/cancel", async (req, res) => {
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) {
      return res.status(404).json({ error: "Order not found." });
    }
    const buyer = await resolveBuyerFromRequest(req);
    const tokenParam = typeof req.body?.receiptToken === "string" ? req.body.receiptToken : typeof req.body?.token === "string" ? req.body.token : typeof req.query.token === "string" ? req.query.token : "";
    const isBuyerOwner = Boolean(buyer && order.buyerId && order.buyerId === buyer.id);
    const hasReceiptToken = Boolean(
      order.receiptToken && tokenParam && timingSafeStringEqual(order.receiptToken, tokenParam)
    );
    if (!isBuyerOwner && !hasReceiptToken) {
      return res.status(403).json({ error: "You are not authorized to cancel this order." });
    }
    if (!canCancelOrder(order.status)) {
      return res.status(400).json({
        error: `Order cannot be cancelled once it is ${order.status}. Please contact us on WhatsApp.`
      });
    }
    const reason = String(req.body?.reason || "Cancelled by customer").trim().slice(0, 300);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    order.status = "Cancelled";
    order.cancellationReason = reason;
    order.cancelledBy = "buyer";
    order.cancelledAt = now;
    order.updatedAt = now;
    for (const item of order.items) {
      const product = db.products.find((p) => p.id === item.productId);
      if (product) {
        product.stock += item.quantity;
        product.updatedAt = now;
      }
    }
    saveDb(db);
    const { receiptToken: _rt, ...safeOrder } = order;
    res.json({ order: safeOrder });
  });
  app.get("/api/admin/auth/status", async (req, res) => {
    const owner = await resolveOwnerFromRequest(req);
    const passStatus = getEffectiveOwnerPasscode();
    res.json({
      authenticated: Boolean(owner),
      owner,
      passcodeMode: passStatus.mode,
      needsFirstRunSetup: passStatus.mode === "unconfigured"
    });
  });
  app.post("/api/admin/auth/setup", authLimiter, (req, res) => {
    const passStatus = getEffectiveOwnerPasscode();
    if (passStatus.mode !== "unconfigured") {
      return res.status(403).json({ error: "Admin passcode is already configured." });
    }
    const email = String(req.body?.email || "").trim().toLowerCase();
    const passcode = String(req.body?.passcode || "");
    const displayName = String(req.body?.displayName || "Store Owner").trim().slice(0, 100);
    const db = getDb();
    if (!db.authorizedAdminEmails.includes(email)) {
      return res.status(403).json({ error: "This email is not authorized for store owner setup." });
    }
    if (passcode.length < 6) {
      return res.status(400).json({ error: "Owner passcode must be at least 6 characters." });
    }
    const { hash, salt } = hashPassword(passcode);
    db.adminCredential = {
      id: `owner-${crypto3.randomUUID().slice(0, 8)}`,
      email,
      displayName,
      passwordHash: hash,
      passwordSalt: salt,
      claimedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    appendAdminLog(db, {
      actorId: db.adminCredential.id,
      actorEmail: email,
      action: "OWNER_PASSCODE_CLAIMED",
      targetType: "admin",
      targetId: db.adminCredential.id,
      summary: "Store owner claimed initial admin passcode."
    });
    saveDb(db);
    const token = signSessionToken({
      sub: db.adminCredential.id,
      email,
      name: displayName,
      scope: "owner",
      authMethod: "passcode"
    });
    setAuthCookie(res, "printoo_owner_session", token, 60 * 60 * 24 * 3);
    res.json({
      token,
      owner: {
        id: db.adminCredential.id,
        email,
        displayName,
        role: "owner",
        authMethod: "passcode"
      }
    });
  });
  app.post("/api/admin/auth/login", authLimiter, (req, res) => {
    const passcode = String(req.body?.passcode || "");
    if (!passcode) {
      return res.status(400).json({ error: "Passcode is required." });
    }
    const db = getDb();
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    if (envPass) {
      if (!timingSafeStringEqual(passcode, envPass)) {
        return res.status(401).json({ error: "Incorrect store owner passcode." });
      }
      const email = db.authorizedAdminEmails[0] || "akilan1027@gmail.com";
      const token = signSessionToken({
        sub: "owner-env",
        email,
        name: "Store Owner",
        scope: "owner",
        authMethod: "passcode"
      });
      setAuthCookie(res, "printoo_owner_session", token, 60 * 60 * 24 * 3);
      return res.json({
        token,
        owner: {
          id: "owner-env",
          email,
          displayName: "Store Owner",
          role: "owner",
          authMethod: "passcode"
        }
      });
    }
    if (db.adminCredential) {
      if (!verifyPassword(passcode, db.adminCredential.passwordHash, db.adminCredential.passwordSalt)) {
        return res.status(401).json({ error: "Incorrect store owner passcode." });
      }
      const token = signSessionToken({
        sub: db.adminCredential.id,
        email: db.adminCredential.email,
        name: db.adminCredential.displayName,
        scope: "owner",
        authMethod: "passcode"
      });
      setAuthCookie(res, "printoo_owner_session", token, 60 * 60 * 24 * 3);
      return res.json({
        token,
        owner: {
          id: db.adminCredential.id,
          email: db.adminCredential.email,
          displayName: db.adminCredential.displayName,
          role: "owner",
          authMethod: "passcode"
        }
      });
    }
    for (const grant of db.maintenanceGrants) {
      if (grant.revokedAt) continue;
      if (new Date(grant.expiresAt).getTime() < Date.now()) continue;
      const incomingHash = crypto3.createHash("sha256").update(passcode).digest("hex");
      if (timingSafeStringEqual(incomingHash, grant.tokenHash)) {
        const token = signSessionToken({
          sub: grant.id,
          email: grant.createdByEmail,
          name: `Support (${grant.label})`,
          scope: "owner",
          authMethod: "maintenance_grant"
        });
        setAuthCookie(res, "printoo_owner_session", token, 60 * 60 * 12);
        return res.json({
          token,
          owner: {
            id: grant.id,
            email: grant.createdByEmail,
            displayName: `Support (${grant.label})`,
            role: "owner",
            authMethod: "maintenance_grant"
          }
        });
      }
    }
    return res.status(401).json({ error: "Owner passcode has not been configured yet." });
  });
  app.post("/api/admin/auth/google-verify", async (req, res) => {
    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!bearer) {
      return res.status(401).json({ error: "Google ID token required." });
    }
    const decoded = await verifyFirebaseToken(bearer);
    if (!decoded || !decoded.email || decoded.email_verified !== true) {
      return res.status(401).json({ error: "Verified Google account required." });
    }
    const db = getDb();
    const emailLower = decoded.email.toLowerCase();
    if (!db.authorizedAdminEmails.includes(emailLower)) {
      return res.status(403).json({
        error: `Account ${emailLower} is not in the authorized store owner list.`
      });
    }
    const owner = {
      id: decoded.uid,
      email: emailLower,
      displayName: decoded.name || "Store Owner",
      role: "owner",
      authMethod: "google"
    };
    const token = signSessionToken({
      sub: owner.id,
      email: owner.email,
      name: owner.displayName,
      scope: "owner",
      authMethod: "passcode"
    });
    setAuthCookie(res, "printoo_owner_session", token, 60 * 60 * 24 * 3);
    res.json({ token, owner });
  });
  app.post("/api/admin/auth/logout", (_req, res) => {
    clearAuthCookie(res, "printoo_owner_session");
    res.json({ ok: true });
  });
  app.get("/api/admin/dashboard", requireOwnerAuth, (_req, res) => {
    const db = getDb();
    const totalRevenueInr = db.orders.filter((o) => o.status !== "Cancelled").reduce((sum, o) => sum + o.totalInr, 0);
    const activeOrdersCount = db.orders.filter(
      (o) => o.status !== "Delivered" && o.status !== "Cancelled"
    ).length;
    const safeBuyers = db.buyers.map(({ passwordHash: _h, passwordSalt: _s, ...rest }) => ({
      ...rest,
      orderCount: db.orders.filter((o) => o.buyerId === rest.id).length
    }));
    const safeOrders = db.orders.map(({ receiptToken: _rt, ...rest }) => rest);
    res.json({
      stats: {
        totalRevenueInr,
        totalOrders: db.orders.length,
        activeOrdersCount,
        totalProducts: db.products.length,
        lowStockCount: db.products.filter((p) => p.active && p.stock <= 5).length,
        totalCustomers: safeBuyers.length
      },
      settings: db.storeSettings,
      categories: [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder),
      products: [...db.products].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      orders: safeOrders,
      customers: safeBuyers,
      contactMessages: db.contactMessages,
      adminLogs: db.adminLogs.slice(0, 100),
      maintenanceGrants: db.maintenanceGrants.map(({ tokenHash: _t, ...g }) => g)
    });
  });
  app.post(
    "/api/admin/upload-image",
    requireOwnerAuth,
    productImageUpload.array("images", 6),
    (req, res) => {
      const files = req.files || [];
      if (!files.length) {
        return res.status(400).json({ error: "Please select at least one image file." });
      }
      const urls = files.map((f) => `/uploads/products/${f.filename}`);
      res.status(201).json({ urls });
    }
  );
  app.post("/api/admin/categories", requireOwnerAuth, (req, res) => {
    const name = String(req.body?.name || "").trim().slice(0, 80);
    const description = String(req.body?.description || "").trim().slice(0, 400);
    const imageRaw = String(req.body?.image || "/src/assets/images/product_desk_organizer_1796296312999.jpg");
    const image = sanitizeImagePath(imageRaw) || "/src/assets/images/product_desk_organizer_1796296312999.jpg";
    const sortOrder = Number(req.body?.sortOrder || 10);
    if (name.length < 2) {
      return res.status(400).json({ error: "Category name is required." });
    }
    const db = getDb();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const category = {
      id: `cat-${crypto3.randomUUID().slice(0, 8)}`,
      name,
      slug: slugify(name),
      description,
      image,
      sortOrder: Number.isFinite(sortOrder) ? sortOrder : 10,
      active: req.body?.active !== false,
      updatedAt: now
    };
    db.categories.push(category);
    appendAdminLog(db, {
      actorId: req.owner.id,
      actorEmail: req.owner.email,
      action: "CATEGORY_CREATED",
      targetType: "category",
      targetId: category.id,
      summary: `Created category "${category.name}".`
    });
    saveDb(db);
    res.status(201).json({ category });
  });
  app.put("/api/admin/categories/:id", requireOwnerAuth, (req, res) => {
    const db = getDb();
    const cat = db.categories.find((c) => c.id === req.params.id);
    if (!cat) return res.status(404).json({ error: "Category not found." });
    if (typeof req.body?.name === "string" && req.body.name.trim().length >= 2) {
      cat.name = req.body.name.trim().slice(0, 80);
      cat.slug = slugify(cat.name);
      for (const p of db.products) {
        if (p.categoryId === cat.id) p.categoryName = cat.name;
      }
    }
    if (typeof req.body?.description === "string") {
      cat.description = req.body.description.trim().slice(0, 400);
    }
    if (typeof req.body?.image === "string") {
      const safe = sanitizeImagePath(req.body.image);
      if (safe) cat.image = safe;
    }
    if (typeof req.body?.sortOrder === "number" && Number.isFinite(req.body.sortOrder)) {
      cat.sortOrder = req.body.sortOrder;
    }
    if (typeof req.body?.active === "boolean") {
      cat.active = req.body.active;
    }
    cat.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    res.json({ category: cat });
  });
  app.delete("/api/admin/categories/:id", requireOwnerAuth, (req, res) => {
    const db = getDb();
    const idx = db.categories.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: "Category not found." });
    const inUse = db.products.some((p) => p.categoryId === req.params.id);
    if (inUse) {
      return res.status(400).json({ error: "Cannot delete a category that still has products. Reassign products first." });
    }
    const [removed] = db.categories.splice(idx, 1);
    appendAdminLog(db, {
      actorId: req.owner.id,
      actorEmail: req.owner.email,
      action: "CATEGORY_DELETED",
      targetType: "category",
      targetId: removed.id,
      summary: `Deleted category "${removed.name}".`
    });
    saveDb(db);
    res.json({ ok: true });
  });
  app.post("/api/admin/products", requireOwnerAuth, (req, res) => {
    const db = getDb();
    const title = String(req.body?.title || "").trim().slice(0, 160);
    const categoryId = String(req.body?.categoryId || "").trim();
    const category = db.categories.find((c) => c.id === categoryId);
    const priceInr = Number(req.body?.priceInr);
    const mrpInr = Number(req.body?.mrpInr || priceInr);
    const stock = Math.max(0, Math.floor(Number(req.body?.stock ?? 10)));
    if (title.length < 2) {
      return res.status(400).json({ error: "Product title is required." });
    }
    if (!category) {
      return res.status(400).json({ error: "Please select a valid category." });
    }
    if (!Number.isFinite(priceInr) || priceInr < 1) {
      return res.status(400).json({ error: "Price must be at least \u20B91." });
    }
    const rawImages = Array.isArray(req.body?.images) ? req.body.images.map((u) => sanitizeImagePath(String(u))).filter((u) => Boolean(u)) : [];
    const images = rawImages.length ? rawImages.slice(0, 6) : ["/src/assets/images/product_desk_organizer_1796296312999.jpg"];
    const variants = Array.isArray(req.body?.variants) ? req.body.variants.map((v) => String(v).trim()).filter(Boolean).slice(0, 8) : ["Standard"];
    const highlights = Array.isArray(req.body?.highlights) ? req.body.highlights.map((h) => String(h).trim()).filter(Boolean).slice(0, 8) : [];
    const specifications = Array.isArray(req.body?.specifications) ? req.body.specifications.filter((s) => s && typeof s.label === "string" && typeof s.value === "string").slice(0, 12) : [];
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const id = `prod-${crypto3.randomUUID().slice(0, 8)}`;
    const product = {
      id,
      sku: String(req.body?.sku || `P3D-${Math.floor(1e3 + Math.random() * 9e3)}`).trim().slice(0, 40),
      title,
      slug: `${slugify(title)}-${id.slice(-4)}`,
      brand: String(req.body?.brand || db.storeSettings.storeName).trim().slice(0, 80),
      categoryId: category.id,
      categoryName: category.name,
      description: String(req.body?.description || title).trim().slice(0, 4e3),
      priceInr: Math.round(priceInr),
      mrpInr: Math.max(Math.round(priceInr), Math.round(mrpInr)),
      stock,
      rating: 4.8,
      reviewCount: 0,
      images,
      variants: variants.length ? variants : ["Standard"],
      highlights,
      specifications,
      deliveryEstimate: String(req.body?.deliveryEstimate || "2\u20134 business days").trim().slice(0, 60),
      featured: Boolean(req.body?.featured),
      active: req.body?.active !== false,
      createdAt: now,
      updatedAt: now
    };
    db.products.unshift(product);
    appendAdminLog(db, {
      actorId: req.owner.id,
      actorEmail: req.owner.email,
      action: "PRODUCT_CREATED",
      targetType: "product",
      targetId: product.id,
      summary: `Added product "${product.title}" (\u20B9${product.priceInr}).`
    });
    saveDb(db);
    res.status(201).json({ product });
  });
  app.put("/api/admin/products/:id", requireOwnerAuth, (req, res) => {
    const db = getDb();
    const product = db.products.find((p) => p.id === req.params.id);
    if (!product) return res.status(404).json({ error: "Product not found." });
    if (typeof req.body?.title === "string" && req.body.title.trim().length >= 2) {
      product.title = req.body.title.trim().slice(0, 160);
    }
    if (typeof req.body?.sku === "string" && req.body.sku.trim()) {
      product.sku = req.body.sku.trim().slice(0, 40);
    }
    if (typeof req.body?.brand === "string" && req.body.brand.trim()) {
      product.brand = req.body.brand.trim().slice(0, 80);
    }
    if (typeof req.body?.categoryId === "string") {
      const cat = db.categories.find((c) => c.id === req.body.categoryId);
      if (cat) {
        product.categoryId = cat.id;
        product.categoryName = cat.name;
      }
    }
    if (typeof req.body?.description === "string") {
      product.description = req.body.description.trim().slice(0, 4e3);
    }
    if (typeof req.body?.priceInr === "number" && Number.isFinite(req.body.priceInr) && req.body.priceInr >= 1) {
      product.priceInr = Math.round(req.body.priceInr);
    }
    if (typeof req.body?.mrpInr === "number" && Number.isFinite(req.body.mrpInr)) {
      product.mrpInr = Math.max(product.priceInr, Math.round(req.body.mrpInr));
    }
    if (typeof req.body?.stock === "number" && Number.isFinite(req.body.stock)) {
      product.stock = Math.max(0, Math.floor(req.body.stock));
    }
    if (Array.isArray(req.body?.images)) {
      const safeImgs = req.body.images.map((u) => sanitizeImagePath(String(u))).filter((u) => Boolean(u));
      if (safeImgs.length) product.images = safeImgs.slice(0, 6);
    }
    if (Array.isArray(req.body?.variants)) {
      const vars = req.body.variants.map((v) => String(v).trim()).filter(Boolean).slice(0, 8);
      if (vars.length) product.variants = vars;
    }
    if (Array.isArray(req.body?.highlights)) {
      product.highlights = req.body.highlights.map((h) => String(h).trim()).filter(Boolean).slice(0, 8);
    }
    if (Array.isArray(req.body?.specifications)) {
      product.specifications = req.body.specifications.filter((s) => s && typeof s.label === "string" && typeof s.value === "string").slice(0, 12);
    }
    if (typeof req.body?.deliveryEstimate === "string") {
      product.deliveryEstimate = req.body.deliveryEstimate.trim().slice(0, 60);
    }
    if (typeof req.body?.featured === "boolean") product.featured = req.body.featured;
    if (typeof req.body?.active === "boolean") product.active = req.body.active;
    product.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    appendAdminLog(db, {
      actorId: req.owner.id,
      actorEmail: req.owner.email,
      action: "PRODUCT_UPDATED",
      targetType: "product",
      targetId: product.id,
      summary: `Updated product "${product.title}".`
    });
    saveDb(db);
    res.json({ product });
  });
  app.delete("/api/admin/products/:id", requireOwnerAuth, (req, res) => {
    const db = getDb();
    const idx = db.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: "Product not found." });
    const [removed] = db.products.splice(idx, 1);
    appendAdminLog(db, {
      actorId: req.owner.id,
      actorEmail: req.owner.email,
      action: "PRODUCT_DELETED",
      targetType: "product",
      targetId: removed.id,
      summary: `Deleted product "${removed.title}".`
    });
    saveDb(db);
    res.json({ ok: true });
  });
  app.patch("/api/admin/orders/:id/status", requireOwnerAuth, (req, res) => {
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) return res.status(404).json({ error: "Order not found." });
    const nextStatus = String(req.body?.status || "");
    if (!ALL_ORDER_STATUSES.includes(nextStatus)) {
      return res.status(400).json({ error: "Invalid order status." });
    }
    const prevStatus = order.status;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (prevStatus !== "Cancelled" && nextStatus === "Cancelled") {
      for (const item of order.items) {
        const product = db.products.find((p) => p.id === item.productId);
        if (product) {
          product.stock += item.quantity;
          product.updatedAt = now;
        }
      }
      order.cancelledBy = "owner";
      order.cancelledAt = now;
      order.cancellationReason = String(req.body?.reason || "Cancelled by store owner").trim().slice(0, 300);
    }
    order.status = nextStatus;
    order.updatedAt = now;
    appendAdminLog(db, {
      actorId: req.owner.id,
      actorEmail: req.owner.email,
      action: "ORDER_STATUS_UPDATED",
      targetType: "order",
      targetId: order.id,
      summary: `Updated order ${order.orderNumber} from "${prevStatus}" to "${nextStatus}".`
    });
    saveDb(db);
    const { receiptToken: _rt, ...safeOrder } = order;
    res.json({ order: safeOrder });
  });
  app.put("/api/admin/settings", requireOwnerAuth, (req, res) => {
    const db = getDb();
    const s = db.storeSettings;
    if (typeof req.body?.storeName === "string" && req.body.storeName.trim().length >= 2) {
      s.storeName = req.body.storeName.trim().slice(0, 80);
      s.logoText = s.storeName;
    }
    if (typeof req.body?.tagline === "string") {
      s.tagline = req.body.tagline.trim().slice(0, 220);
    }
    if (typeof req.body?.whatsappNumber === "string" && req.body.whatsappNumber.trim().length >= 8) {
      s.whatsappNumber = sanitizeWhatsAppNumber(req.body.whatsappNumber);
    }
    if (typeof req.body?.whatsappBusinessName === "string" && req.body.whatsappBusinessName.trim()) {
      s.whatsappBusinessName = req.body.whatsappBusinessName.trim().slice(0, 80);
    }
    if (typeof req.body?.contactEmail === "string" && isValidEmail(req.body.contactEmail)) {
      s.contactEmail = req.body.contactEmail.trim().slice(0, 200);
    }
    if (typeof req.body?.supportPhone === "string") {
      s.supportPhone = req.body.supportPhone.trim().slice(0, 32);
    }
    if (typeof req.body?.businessAddress === "string") {
      s.businessAddress = req.body.businessAddress.trim().slice(0, 240);
    }
    if (typeof req.body?.primaryColor === "string" && isValidHexColor(req.body.primaryColor)) {
      s.primaryColor = req.body.primaryColor.trim();
    }
    if (typeof req.body?.freeShippingThresholdInr === "number" && Number.isFinite(req.body.freeShippingThresholdInr)) {
      s.freeShippingThresholdInr = Math.max(0, Math.round(req.body.freeShippingThresholdInr));
    }
    if (typeof req.body?.shippingFeeInr === "number" && Number.isFinite(req.body.shippingFeeInr)) {
      s.shippingFeeInr = Math.max(0, Math.round(req.body.shippingFeeInr));
    }
    if (typeof req.body?.maintenanceMode === "boolean") {
      s.maintenanceMode = req.body.maintenanceMode;
    }
    if (req.body?.policies && typeof req.body.policies === "object") {
      s.policies = {
        ...s.policies,
        aboutSummary: String(req.body.policies.aboutSummary ?? s.policies.aboutSummary).slice(0, 1200),
        privacySummary: String(req.body.policies.privacySummary ?? s.policies.privacySummary).slice(0, 1200),
        termsSummary: String(req.body.policies.termsSummary ?? s.policies.termsSummary).slice(0, 1200),
        shippingSummary: String(req.body.policies.shippingSummary ?? s.policies.shippingSummary).slice(0, 1200),
        refundSummary: String(req.body.policies.refundSummary ?? s.policies.refundSummary).slice(0, 1200)
      };
    }
    s.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    appendAdminLog(db, {
      actorId: req.owner.id,
      actorEmail: req.owner.email,
      action: "SETTINGS_UPDATED",
      targetType: "settings",
      targetId: "default",
      summary: `Updated store settings (WhatsApp: +${s.whatsappNumber}, Free delivery \u2265 \u20B9${s.freeShippingThresholdInr}).`
    });
    saveDb(db);
    res.json({ settings: s });
  });
  app.post("/api/admin/maintenance-grants", requireOwnerAuth, (req, res) => {
    const label = String(req.body?.label || "Temporary Support Access").trim().slice(0, 80);
    const hours = Math.max(1, Math.min(72, Number(req.body?.hours || 12)));
    const rawToken = `mnt_${crypto3.randomBytes(16).toString("hex")}`;
    const tokenHash = crypto3.createHash("sha256").update(rawToken).digest("hex");
    const now = /* @__PURE__ */ new Date();
    const expiresAt = new Date(now.getTime() + hours * 3600 * 1e3).toISOString();
    const db = getDb();
    const grant = {
      id: `grant-${crypto3.randomUUID().slice(0, 8)}`,
      label,
      createdByEmail: req.owner.email,
      expiresAt,
      createdAt: now.toISOString(),
      tokenHash
    };
    db.maintenanceGrants.unshift(grant);
    appendAdminLog(db, {
      actorId: req.owner.id,
      actorEmail: req.owner.email,
      action: "MAINTENANCE_GRANT_CREATED",
      targetType: "grant",
      targetId: grant.id,
      summary: `Created support grant "${label}" (${hours}h).`
    });
    saveDb(db);
    res.status(201).json({
      grant: { id: grant.id, label, createdByEmail: grant.createdByEmail, expiresAt, createdAt: grant.createdAt },
      oneTimeToken: rawToken
    });
  });
  app.post("/api/admin/maintenance-grants/:id/revoke", requireOwnerAuth, (req, res) => {
    const db = getDb();
    const grant = db.maintenanceGrants.find((g) => g.id === req.params.id);
    if (!grant) return res.status(404).json({ error: "Grant not found." });
    grant.revokedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    res.json({ ok: true });
  });
  app.use((err, _req, res, _next) => {
    const message = err instanceof Error ? err.message : "Unexpected server error.";
    if (err instanceof multer.MulterError || message.includes("images are allowed")) {
      return res.status(400).json({ error: message });
    }
    console.error("API Error:", err);
    return res.status(500).json({ error: "An internal server error occurred." });
  });
}

// server.ts
var PORT = Number(process.env.PORT || 3e3);
var IS_PROD = process.env.NODE_ENV === "production";
async function startServer() {
  getDb();
  const app = express();
  app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
      frameguard: false
    })
  );
  app.use(express.json({ limit: "2mb" }));
  app.use("/uploads/products", express.static(PUBLIC_PRODUCT_DIR, { maxAge: "7d" }));
  registerApiRoutes(app);
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== "true"
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path4.resolve(process.cwd(), "dist");
    app.use(express.static(distDir, { index: false }));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/")) return next();
      const indexHtml = path4.join(distDir, "index.html");
      if (fs3.existsSync(indexHtml)) {
        return res.sendFile(indexHtml);
      }
      return res.status(404).send("Production build not found.");
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Printoo.3D_27 store server listening on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
