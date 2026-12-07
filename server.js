// server.ts
import "dotenv/config";
import fs4 from "node:fs";
import path4 from "node:path";
import { pathToFileURL } from "node:url";
import express from "express";
import helmet from "helmet";

// server/routes.ts
import crypto5 from "node:crypto";
import fs3 from "node:fs";
import path3 from "node:path";
import rateLimit from "express-rate-limit";
import multer from "multer";

// src/shared/types.ts
var ORDER_STATUS_FLOW = [
  "Order Placed",
  "Awaiting WhatsApp Confirmation",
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
var ALL_PROJECT_STATUSES = [
  "Requested",
  "Quoted",
  "Approved",
  "Rejected",
  "In Progress",
  "Review",
  "Revision Requested",
  "Completed"
];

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
function normalizeWhatsAppNumber(raw) {
  const digits = (raw || "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}
function sanitizeWhatsAppNumber(raw) {
  return normalizeWhatsAppNumber(raw) || "919025394907";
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
  return status === "Order Placed" || status === "Awaiting WhatsApp Confirmation" || status === "Confirmed" || status === "Packed";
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
function resolveWhatsAppImageUrl(imagePath, publicOrigin) {
  const raw = (imagePath || "").trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/") && publicOrigin && /^https?:\/\//i.test(publicOrigin)) {
    return `${publicOrigin.replace(/\/+$/, "")}${raw}`;
  }
  return null;
}
function buildWhatsAppOrderMessage(order, storeName, options) {
  const itemLines = order.items.map((item) => {
    const variantSuffix = item.selectedVariant ? ` (${item.selectedVariant})` : "";
    return `${item.title}${variantSuffix} \xD7 ${item.quantity} \u2014 ${formatInr(item.priceInr * item.quantity)}`;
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
    "",
    `*Customer:* ${order.customerName}`,
    "",
    `*Phone:* ${order.customerPhone}`,
    "",
    "*Ordered Items:*",
    ...itemLines,
    "",
    `*Subtotal:* ${formatInr(order.subtotalInr)}`,
    "",
    `*Delivery:* ${order.shippingFeeInr === 0 ? "FREE" : formatInr(order.shippingFeeInr)}`,
    "",
    `*Total Payable:* ${formatInr(order.totalInr)}`,
    "",
    `*Delivery Address:* ${addressParts.join(", ")}`
  ];
  if (order.orderNote && order.orderNote.trim()) {
    lines.push("", `*Order Note:* ${order.orderNote.trim()}`);
  }
  lines.push("", "Please confirm my order.");
  if (options?.ownerAcceptUrl) {
    lines.push("", `*Accept Order (Owner):* ${options.ownerAcceptUrl}`);
  }
  return lines.join("\n");
}
function buildWhatsAppOrderUrl(ownerWhatsappNumber, order, storeName, options) {
  const recipientNumber = sanitizeWhatsAppNumber(ownerWhatsappNumber);
  const message = buildWhatsAppOrderMessage(order, storeName, options);
  return {
    url: `https://wa.me/${recipientNumber}?text=${encodeURIComponent(message)}`,
    message,
    recipientNumber
  };
}
function buildBuyerThankYouWhatsAppMessage(order, storeName) {
  const itemLines = order.items.map((item) => {
    const variantSuffix = item.selectedVariant ? ` (${item.selectedVariant})` : "";
    return `${item.title}${variantSuffix} \xD7 ${item.quantity} \u2014 ${formatInr(item.priceInr * item.quantity)}`;
  });
  const addr = order.shippingAddress;
  const addressParts = [
    addr.street,
    addr.landmark ? `Near ${addr.landmark}` : "",
    `${addr.city}, ${addr.state} - ${addr.pincode}`
  ].filter(Boolean);
  return [
    `Hello *${order.customerName}*!`,
    "",
    `Thank you for ordering from *${storeName}*! Your order has been *Confirmed*.`,
    "",
    `*Order ID:* ${order.orderNumber}`,
    "*Items:*",
    ...itemLines,
    "",
    `*Total Payable:* ${formatInr(order.totalInr)}`,
    `*Delivery To:* ${addressParts.join(", ")}`,
    "",
    "We will notify you once your order is packed and shipped!"
  ].join("\n");
}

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
var PRIVATE_STORAGE_DIR = path.resolve(process.cwd(), "private_storage");
var PRIVATE_REFERENCES_DIR = path.join(PRIVATE_STORAGE_DIR, "references");
var PRIVATE_DELIVERABLES_DIR = path.join(PRIVATE_STORAGE_DIR, "deliverables");
function ensureDirectories() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(PUBLIC_PRODUCT_DIR, { recursive: true });
  fs.mkdirSync(PRIVATE_REFERENCES_DIR, { recursive: true });
  fs.mkdirSync(PRIVATE_DELIVERABLES_DIR, { recursive: true });
}
function defaultCategories(now) {
  return [
    {
      id: "cat-printers",
      name: "3D Printers",
      slug: "3d-printers",
      description: "Ready-to-print desktop FDM 3D printers calibrated for creators and workshops.",
      image: "/src/assets/images/product_desktop_printer_1796298114991.jpg",
      sortOrder: 1,
      active: true,
      updatedAt: now
    },
    {
      id: "cat-filaments",
      name: "Filaments & Resins",
      slug: "filaments-resins",
      description: "Precision-wound 1.75mm PLA, matte PLA+, and PETG filament bundles.",
      image: "/src/assets/images/product_pla_filament_1796298114714.jpg",
      sortOrder: 2,
      active: true,
      updatedAt: now
    },
    {
      id: "cat-decor",
      name: "3D Printed Decor",
      slug: "3d-printed-decor",
      description: "Architectural table lamps, fluted planters, and modern home accents.",
      image: "/src/assets/images/product_voronoi_lamp_1796298115855.jpg",
      sortOrder: 3,
      active: true,
      updatedAt: now
    },
    {
      id: "cat-desk",
      name: "Desk & Gaming Gear",
      slug: "desk-gaming-gear",
      description: "Modular phone caddies, controller stands, and workspace organizers.",
      image: "/src/assets/images/product_desk_organizer_1796298114996.jpg",
      sortOrder: 4,
      active: true,
      updatedAt: now
    },
    {
      id: "cat-collectibles",
      name: "Collectibles & Helmets",
      slug: "collectibles-helmets",
      description: "Display busts, cosplay helmets, and hand-finished collector sculptures.",
      image: "/src/assets/images/product_cyber_helmet_1796298115900.jpg",
      sortOrder: 5,
      active: true,
      updatedAt: now
    },
    {
      id: "cat-mechanical",
      name: "Mechanical & Custom Parts",
      slug: "mechanical-custom-parts",
      description: "Gearbox kits, industrial enclosures, and functional engineering prototypes.",
      image: "/src/assets/images/hero_printoo_studio_1796298115902.jpg",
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
        "/src/assets/images/product_desktop_printer_1796298114991.jpg",
        "/src/assets/images/hero_printoo_studio_1796298115902.jpg"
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
      images: ["/src/assets/images/product_pla_filament_1796298114714.jpg"],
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
      images: ["/src/assets/images/product_desk_organizer_1796298114996.jpg"],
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
      images: ["/src/assets/images/product_voronoi_lamp_1796298115855.jpg"],
      variants: ["Matte Charcoal + Warm Bulb", "Sunset Amber + Warm Bulb"],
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
      images: ["/src/assets/images/product_cyber_helmet_1796298115900.jpg"],
      variants: ["Titanium + Burnt Orange", "Primed Matte Gray (Ready to Paint)"],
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
      images: ["/src/assets/images/product_cyber_helmet_1796298115900.jpg"],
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
      featured: true,
      active: true,
      createdAt: "2026-11-28T10:00:00.000Z",
      updatedAt: now
    },
    {
      id: "prod-studio-enclosure-service",
      sku: "P3D-MEC-045",
      title: "Custom Electronics & IoT Project Enclosure (Made to Order)",
      slug: "custom-electronics-iot-enclosure-print",
      brand: "Printoo Engineering",
      categoryId: "cat-mechanical",
      categoryName: "Mechanical & Custom Parts",
      description: "Custom-sized 3D printed ABS/PETG hardware enclosure for Arduino, Raspberry Pi, or custom PCBs. Place your order and share dimensions or STL files directly with us on WhatsApp or your Buyer Dashboard.",
      priceInr: 999,
      mrpInr: 1499,
      stock: 50,
      rating: 4.9,
      reviewCount: 37,
      images: ["/src/assets/images/hero_printoo_studio_1796298115902.jpg"],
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
      id: "prod-faceted-cable-dock",
      sku: "P3D-DSK-048",
      title: "Studio Dual-Bay Tablet & Laptop Vertical Desk Stand",
      slug: "studio-dual-bay-laptop-desk-stand",
      brand: "Printoo Living",
      categoryId: "cat-desk",
      categoryName: "Desk & Gaming Gear",
      description: "Heavy-base low-poly aluminum-reinforced 3D printed vertical cradle holding one laptop and one tablet upright to keep studio desks clutter-free.",
      priceInr: 1199,
      mrpInr: 1699,
      stock: 20,
      rating: 4.7,
      reviewCount: 19,
      images: ["/src/assets/images/product_desk_organizer_1796298114996.jpg"],
      variants: ["Charcoal + Burnt Orange", "All Matte Black"],
      highlights: [
        "Soft felt-lined interior grooves protect anodized laptops",
        "Weighted internal infill for zero tipping"
      ],
      specifications: [
        { label: "Slot Width", value: "Adjustable 14\u201324 mm" },
        { label: "Material", value: "Matte PLA+" }
      ],
      deliveryEstimate: "3\u20134 business days",
      featured: false,
      active: true,
      createdAt: "2026-11-30T10:00:00.000Z",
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
      comment: "Asked for my initials on WhatsApp after placing the order and they printed it neatly on the front edge.",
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
    tagline: "3D Printers, Matte Filaments & Custom 3D Modelling \u2014 Order Online & Confirm Directly on WhatsApp.",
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
      aboutSummary: "Printoo.3D_27 makes buying 3D printers, precision filaments, ready-to-use 3D printed gear, and custom 3D modelling effortless. Browse the store, place your order in seconds, and confirm directly with the owner on WhatsApp.",
      privacySummary: "Your delivery address, phone number, reference files, and order details are stored securely and used strictly to fulfill your orders and custom 3D projects.",
      termsSummary: "Orders placed on Printoo.3D_27 are confirmed directly with the store owner on WhatsApp before dispatch. Early-stage orders can be cancelled from your Buyer Dashboard.",
      shippingSummary: "Free pan-India delivery on orders \u20B9999 and above. Orders below \u20B9999 carry a flat \u20B979 shipping fee. Most items ship within 24\u201348 hours after WhatsApp confirmation.",
      refundSummary: "Orders in Placed, Awaiting WhatsApp Confirmation, Confirmed, or Packed stages can be cancelled with one click. Transit-damaged items are replaced free upon unboxing verification."
    },
    updatedAt: now
  };
}
function createInitialDatabase() {
  const now = (/* @__PURE__ */ new Date()).toISOString();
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
        actorId: "system",
        actorEmail: "system@printoo3d.local",
        action: "STOREFRONT_INITIALIZED",
        targetType: "store",
        targetId: "default",
        summary: "Printoo.3D_27 initialized with catalog products, WhatsApp checkout routing, and role-separated Buyer/Owner auth.",
        createdAt: now
      }
    ],
    subscribers: [],
    contactMessages: []
  };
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
      if (parsed && Array.isArray(parsed.products) && parsed.storeSettings) {
        parsed.customProjects = Array.isArray(parsed.customProjects) ? parsed.customProjects : [];
        parsed.payments = Array.isArray(parsed.payments) ? parsed.payments : [];
        parsed.authorizedAdminEmails = Array.isArray(parsed.authorizedAdminEmails) ? parsed.authorizedAdminEmails : [];
        if (parsed.ownerAccount === void 0) parsed.ownerAccount = null;
        cachedDb = parsed;
        return cachedDb;
      }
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
function hashRecoveryCode(code) {
  return crypto2.createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
}
function timingSafeStringEqual(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto2.timingSafeEqual(bufA, bufB);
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
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (parsed.scope !== expectedScope) return null;
    if (typeof parsed.exp !== "number" || parsed.exp < Math.floor(Date.now() / 1e3)) return null;
    return parsed;
  } catch {
    return null;
  }
}
function signPrivateFileToken(fileId, uid, role, ttlSeconds = 300) {
  const payload = {
    fileId,
    uid,
    role,
    exp: Math.floor(Date.now() / 1e3) + ttlSeconds
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto2.createHmac("sha256", getSigningSecret()).update(`file:${encoded}`).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifyPrivateFileToken(token) {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expectedSig = crypto2.createHmac("sha256", getSigningSecret()).update(`file:${encoded}`).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto2.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (typeof parsed.exp !== "number" || parsed.exp < Math.floor(Date.now() / 1e3)) return null;
    if (!parsed.fileId || !parsed.uid || parsed.role !== "buyer" && parsed.role !== "owner") {
      return null;
    }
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
      if (buyer && buyer.sessionVersion === session.ver) {
        const { passwordHash: _h, passwordSalt: _s, ...safeBuyer } = buyer;
        return safeBuyer;
      }
    }
  }
  if (bearer) {
    const decoded = await verifyFirebaseToken(bearer);
    if (decoded && decoded.email) {
      const db = getDb();
      const emailLower = decoded.email.toLowerCase();
      let existing = db.buyers.find((b) => b.id === decoded.uid || b.email === emailLower);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      if (!existing) {
        existing = {
          id: decoded.uid,
          email: emailLower,
          displayName: (decoded.name || emailLower.split("@")[0]).slice(0, 120),
          wishlistIds: [],
          authProvider: "google",
          role: "buyer",
          sessionVersion: 1,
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
      const db = getDb();
      const owner = db.ownerAccount;
      if (owner && owner.id === session.sub && owner.sessionVersion === session.ver) {
        return {
          id: owner.id,
          email: owner.email,
          displayName: owner.displayName,
          role: "owner",
          emailVerified: owner.emailVerified,
          twoFactorEnabled: owner.twoFactorEnabled,
          authMethod: session.authMethod === "google" ? "google" : "password"
        };
      }
    }
  }
  if (bearer) {
    const decoded = await verifyFirebaseToken(bearer);
    if (decoded && decoded.email && decoded.email_verified === true) {
      const db = getDb();
      const emailLower = decoded.email.toLowerCase();
      const owner = db.ownerAccount;
      if (owner && owner.email === emailLower && db.authorizedAdminEmails.includes(emailLower)) {
        return {
          id: owner.id,
          email: owner.email,
          displayName: owner.displayName,
          role: "owner",
          emailVerified: true,
          twoFactorEnabled: owner.twoFactorEnabled,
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

// server/totp.ts
import crypto3 from "node:crypto";
var BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function generateBase32Secret(byteLength = 20) {
  const bytes = crypto3.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = "";
  for (const b of bytes) {
    value = value << 8 | b;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[value >>> bits - 5 & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[value << 5 - bits & 31];
  }
  return output;
}
function decodeBase32(secret) {
  const cleaned = secret.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = value << 5 | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push(value >>> bits - 8 & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}
function generateTotpCode(secret, timeMs = Date.now(), stepSeconds = 30) {
  const key = decodeBase32(secret);
  const counter = Math.floor(timeMs / 1e3 / stepSeconds);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto3.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const code = (hmac[offset] & 127) << 24 | (hmac[offset + 1] & 255) << 16 | (hmac[offset + 2] & 255) << 8 | hmac[offset + 3] & 255;
  return String(code % 1e6).padStart(6, "0");
}
function verifyTotpCode(secret, candidate, windowSteps = 1) {
  const clean = (candidate || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  const now = Date.now();
  for (let w = -windowSteps; w <= windowSteps; w++) {
    const expected = generateTotpCode(secret, now + w * 3e4);
    const a = Buffer.from(clean);
    const b = Buffer.from(expected);
    if (a.length === b.length && crypto3.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}
function buildOtpAuthUri(email, issuer, secret) {
  const label = encodeURIComponent(`${issuer}:${email}`);
  const iss = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${iss}&digits=6&period=30`;
}

// server/whatsappCloud.ts
import crypto4 from "node:crypto";
function getCloudConfig() {
  const accessToken = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim() || "";
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || "";
  const webhookVerifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() || "";
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim() || "";
  const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || "v21.0";
  const ownerTemplateName = process.env.WHATSAPP_OWNER_TEMPLATE_NAME?.trim() || "";
  const buyerTemplateName = process.env.WHATSAPP_BUYER_TEMPLATE_NAME?.trim() || "";
  return {
    accessToken,
    phoneNumberId,
    webhookVerifyToken,
    appSecret,
    apiVersion,
    ownerTemplateName,
    buyerTemplateName
  };
}
function getWhatsAppCloudStatus() {
  const cfg = getCloudConfig();
  return {
    enabled: Boolean(cfg.accessToken && cfg.phoneNumberId),
    webhookVerifyConfigured: Boolean(cfg.webhookVerifyToken),
    appSecretConfigured: Boolean(cfg.appSecret),
    ownerTemplateConfigured: Boolean(cfg.ownerTemplateName),
    buyerTemplateConfigured: Boolean(cfg.buyerTemplateName),
    apiVersion: cfg.apiVersion
  };
}
function getWebhookVerifyToken() {
  return getCloudConfig().webhookVerifyToken;
}
function verifyMetaWebhookSignature(rawBody, signatureHeader) {
  const { appSecret } = getCloudConfig();
  if (!appSecret) return true;
  if (!rawBody || !signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const expectedHex = crypto4.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const providedHex = signatureHeader.slice("sha256=".length).trim();
  const a = Buffer.from(expectedHex, "utf8");
  const b = Buffer.from(providedHex, "utf8");
  if (a.length !== b.length) return false;
  return crypto4.timingSafeEqual(a, b);
}
async function postCloudMessage(payload) {
  const cfg = getCloudConfig();
  if (!cfg.accessToken || !cfg.phoneNumberId) {
    return { attempted: false, sent: false };
  }
  try {
    const endpoint = `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        attempted: true,
        sent: false,
        error: data.error?.message || `WhatsApp API error (${response.status})`
      };
    }
    return {
      attempted: true,
      sent: true,
      messageId: data.messages?.[0]?.id
    };
  } catch (err) {
    return {
      attempted: true,
      sent: false,
      error: err instanceof Error ? err.message : "Network error calling WhatsApp Cloud API."
    };
  }
}
async function sendOwnerOrderInteractiveAlert(ownerWhatsappNumber, order, storeName, ownerAcceptUrl, publicOrigin) {
  const cfg = getCloudConfig();
  if (!cfg.accessToken || !cfg.phoneNumberId) {
    return { attempted: false, sent: false };
  }
  const recipient = normalizeWhatsAppNumber(ownerWhatsappNumber);
  if (!recipient) {
    return { attempted: true, sent: false, error: "Invalid owner WhatsApp number." };
  }
  const primaryImageUrl = resolveWhatsAppImageUrl(order.items[0]?.image, publicOrigin);
  const isPublicHttpsImage = Boolean(primaryImageUrl) && /^https:\/\//i.test(primaryImageUrl) && !/^https:\/\/(?:localhost|127\.0\.0\.1)/i.test(primaryImageUrl);
  const itemsText = order.items.map((item) => {
    const imgUrl = resolveWhatsAppImageUrl(item.image, publicOrigin);
    const line = `\u2022 ${item.title} \xD7 ${item.quantity} (${formatInr(item.priceInr * item.quantity)})`;
    return imgUrl ? `${line}
  Image: ${imgUrl}` : line;
  }).join("\n");
  const bodyText = [
    `New order placed on ${storeName}!`,
    `Order ID: ${order.orderNumber}`,
    `Customer: ${order.customerName} (${order.customerPhone})`,
    "",
    itemsText,
    "",
    `Total Payable: ${formatInr(order.totalInr)}`,
    `Address: ${order.shippingAddress.street}, ${order.shippingAddress.city} - ${order.shippingAddress.pincode}`,
    ownerAcceptUrl ? `
Dashboard Link: ${ownerAcceptUrl}` : ""
  ].filter(Boolean).join("\n").slice(0, 1e3);
  const interactiveResult = await postCloudMessage({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: recipient,
    type: "interactive",
    interactive: {
      type: "button",
      header: isPublicHttpsImage ? {
        type: "image",
        image: { link: primaryImageUrl }
      } : {
        type: "text",
        text: `New Order \xB7 ${order.orderNumber}`
      },
      body: {
        text: bodyText
      },
      footer: {
        text: "Tap Accept Order to auto-thank the buyer"
      },
      action: {
        buttons: [
          {
            type: "reply",
            reply: {
              id: `ACCEPT_ORDER:${order.id}`,
              title: "Accept Order"
            }
          },
          {
            type: "reply",
            reply: {
              id: `CANCEL_ORDER:${order.id}`,
              title: "Decline Order"
            }
          }
        ]
      }
    }
  });
  if (interactiveResult.sent || !cfg.ownerTemplateName) {
    return interactiveResult;
  }
  return postCloudMessage({
    messaging_product: "whatsapp",
    to: recipient,
    type: "template",
    template: {
      name: cfg.ownerTemplateName,
      language: { code: "en" },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: order.orderNumber },
            { type: "text", text: order.customerName },
            { type: "text", text: formatInr(order.totalInr) }
          ]
        }
      ]
    }
  });
}
async function sendBuyerThankYouCloudMessage(order, storeName) {
  const cfg = getCloudConfig();
  if (!cfg.accessToken || !cfg.phoneNumberId) {
    return { attempted: false, sent: false };
  }
  const recipient = normalizeWhatsAppNumber(order.customerPhone);
  if (!recipient) {
    return { attempted: true, sent: false, error: "Customer phone number invalid for WhatsApp." };
  }
  const textBody = buildBuyerThankYouWhatsAppMessage(order, storeName);
  const directTextResult = await postCloudMessage({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: recipient,
    type: "text",
    text: {
      preview_url: false,
      body: textBody
    }
  });
  if (directTextResult.sent || !cfg.buyerTemplateName) {
    return directTextResult;
  }
  return postCloudMessage({
    messaging_product: "whatsapp",
    to: recipient,
    type: "template",
    template: {
      name: cfg.buyerTemplateName,
      language: { code: "en" },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: order.customerName },
            { type: "text", text: storeName },
            { type: "text", text: order.orderNumber },
            { type: "text", text: formatInr(order.totalInr) }
          ]
        }
      ]
    }
  });
}
function extractWhatsAppWebhookActions(payload) {
  const actions = [];
  if (!payload || typeof payload !== "object") return actions;
  const entries = payload.entry;
  if (!Array.isArray(entries)) return actions;
  for (const entry of entries) {
    const changes = entry.changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const messages = change.value?.messages;
      if (!Array.isArray(messages)) continue;
      for (const msg of messages) {
        if (!msg || typeof msg !== "object") continue;
        const m = msg;
        const senderPhone = normalizeWhatsAppNumber(String(m.from || "")) || "";
        if (!senderPhone) continue;
        const buttonId = m.interactive?.button_reply?.id || m.button?.payload || "";
        if (buttonId.startsWith("ACCEPT_ORDER:")) {
          const orderIdentifier = buttonId.slice("ACCEPT_ORDER:".length).trim();
          if (orderIdentifier) {
            actions.push({ senderPhone, action: "accept", orderIdentifier });
          }
          continue;
        }
        if (buttonId.startsWith("CANCEL_ORDER:")) {
          const orderIdentifier = buttonId.slice("CANCEL_ORDER:".length).trim();
          if (orderIdentifier) {
            actions.push({ senderPhone, action: "cancel", orderIdentifier });
          }
          continue;
        }
        const textBody = String(m.text?.body || "").trim();
        const acceptMatch = /^accept\s+(P3D-\d+|ord-[a-z0-9-]+)$/i.exec(textBody);
        if (acceptMatch?.[1]) {
          actions.push({ senderPhone, action: "accept", orderIdentifier: acceptMatch[1].trim() });
          continue;
        }
        const cancelMatch = /^(?:cancel|decline)\s+(P3D-\d+|ord-[a-z0-9-]+)$/i.exec(textBody);
        if (cancelMatch?.[1]) {
          actions.push({ senderPhone, action: "cancel", orderIdentifier: cancelMatch[1].trim() });
        }
      }
    }
  }
  return actions;
}

// server/routes.ts
var IMAGE_EXTENSIONS = /* @__PURE__ */ new Set([".jpg", ".jpeg", ".png", ".webp"]);
var REFERENCE_EXTENSIONS = /* @__PURE__ */ new Set([".jpg", ".jpeg", ".png", ".webp", ".pdf", ".stl", ".obj", ".3mf"]);
var DELIVERABLE_EXTENSIONS = /* @__PURE__ */ new Set([".stl", ".obj", ".3mf", ".glb", ".gltf", ".zip", ".pdf", ".png", ".jpg", ".jpeg", ".webp"]);
var productImageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, PUBLIC_PRODUCT_DIR),
    filename: (_req, file, cb) => {
      const ext = path3.extname(file.originalname).toLowerCase();
      cb(null, `product-${crypto5.randomUUID()}${ext}`);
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
var referenceFileUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, PRIVATE_REFERENCES_DIR),
    filename: (_req, file, cb) => {
      const ext = path3.extname(file.originalname).toLowerCase();
      cb(null, `ref-${crypto5.randomUUID()}${ext}`);
    }
  }),
  limits: { fileSize: 15 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    const ext = path3.extname(file.originalname).toLowerCase();
    if (!REFERENCE_EXTENSIONS.has(ext)) {
      return cb(new Error("Unsupported reference file type. Upload JPG, PNG, WEBP, PDF, STL, OBJ, or 3MF."));
    }
    cb(null, true);
  }
});
var deliverableFileUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, PRIVATE_DELIVERABLES_DIR),
    filename: (_req, file, cb) => {
      const ext = path3.extname(file.originalname).toLowerCase();
      cb(null, `deliv-${crypto5.randomUUID()}${ext}`);
    }
  }),
  limits: { fileSize: 50 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    const ext = path3.extname(file.originalname).toLowerCase();
    if (!DELIVERABLE_EXTENSIONS.has(ext)) {
      return cb(new Error("Unsupported deliverable file type."));
    }
    cb(null, true);
  }
});
var authLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many authentication attempts. Please try again shortly." }
});
function sanitizeImagePath(url) {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/src/assets/images/") || trimmed.startsWith("/uploads/products/") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return null;
}
function generateRecoveryCodes(count = 6) {
  const plain = [];
  const hashes = [];
  for (let i = 0; i < count; i++) {
    const code = `${crypto5.randomBytes(2).toString("hex").toUpperCase()}-${crypto5.randomBytes(3).toString("hex").toUpperCase()}`;
    plain.push(code);
    hashes.push(hashRecoveryCode(code));
  }
  return { plain, hashes };
}
function findPrivateFile(fileId) {
  const db = getDb();
  for (const proj of db.customProjects) {
    const ref = proj.referenceFiles.find((f) => f.id === fileId);
    if (ref) return ref;
    const deliv = proj.deliverableFiles.find((f) => f.id === fileId);
    if (deliv) return deliv;
  }
  return null;
}
function resolvePublicAppOrigin(req, domainFallback) {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && envUrl !== "MY_APP_URL") {
    return envUrl.replace(/\/+$/, "");
  }
  const forwardedProto = (req.headers["x-forwarded-proto"] || req.protocol || "https").toString().split(",")[0].trim();
  const forwardedHost = (req.headers["x-forwarded-host"] || req.headers.host || "").toString().split(",")[0].trim();
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  if (/^https?:\/\//i.test(domainFallback)) {
    return domainFallback.replace(/\/+$/, "");
  }
  return `https://${domainFallback.replace(/\/+$/, "")}`;
}
function isGatedPreviewOrigin(origin) {
  return /(?:^https?:\/\/(?:localhost|127\.0\.0\.1)(?::|\/|$))|(?:ais-(?:dev|pre)-[^/]+\.run\.app)/i.test(
    origin
  );
}
function withRefreshedWhatsAppLinks(order, req) {
  const db = getDb();
  const publicOrigin = resolvePublicAppOrigin(req, db.storeSettings.domain);
  const ownerAcceptUrl = isGatedPreviewOrigin(publicOrigin) ? void 0 : `${publicOrigin}/owner-accept?order=${encodeURIComponent(order.orderNumber)}`;
  const { url, message } = buildWhatsAppOrderUrl(
    db.storeSettings.whatsappNumber,
    order,
    db.storeSettings.storeName,
    ownerAcceptUrl ? { ownerAcceptUrl } : void 0
  );
  const { receiptToken: _rt, ...safeOrder } = order;
  return {
    ...safeOrder,
    whatsappUrl: url,
    whatsappMessage: message
  };
}
function registerApiRoutes(app) {
  app.get("/api/webhooks/whatsapp", (req, res) => {
    const mode = typeof req.query["hub.mode"] === "string" ? req.query["hub.mode"] : "";
    const token = typeof req.query["hub.verify_token"] === "string" ? req.query["hub.verify_token"] : "";
    const challenge = typeof req.query["hub.challenge"] === "string" ? req.query["hub.challenge"] : "";
    const expected = getWebhookVerifyToken();
    if (mode === "subscribe" && expected && timingSafeStringEqual(token, expected)) {
      return res.status(200).send(challenge);
    }
    return res.status(403).json({ error: "Webhook verification failed." });
  });
  app.post("/api/webhooks/whatsapp", async (req, res) => {
    const rawBody = req.rawBody;
    const sig = req.header("x-hub-signature-256");
    if (!verifyMetaWebhookSignature(rawBody, sig)) {
      return res.status(403).json({ error: "Invalid webhook signature." });
    }
    const db = getDb();
    const configuredOwnerWa = normalizeWhatsAppNumber(db.storeSettings.whatsappNumber);
    const actions = extractWhatsAppWebhookActions(req.body);
    for (const act of actions) {
      if (!configuredOwnerWa || act.senderPhone !== configuredOwnerWa) {
        continue;
      }
      const order = db.orders.find(
        (o) => o.id === act.orderIdentifier || o.orderNumber === act.orderIdentifier
      );
      if (!order) continue;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      if (act.action === "accept" && order.status !== "Cancelled") {
        const prevStatus = order.status;
        order.status = "Confirmed";
        order.whatsappConfirmed = true;
        order.updatedAt = now;
        appendAdminLog(db, {
          actorId: db.ownerAccount?.id || "whatsapp-webhook",
          actorEmail: db.ownerAccount?.email || "whatsapp@owner",
          action: "WHATSAPP_BUTTON_ACCEPTED",
          targetType: "order",
          targetId: order.id,
          summary: `Owner accepted ${order.orderNumber} via WhatsApp button (${prevStatus} \u2192 Confirmed).`
        });
        saveDb(db);
        const thankYouRes = await sendBuyerThankYouCloudMessage(order, db.storeSettings.storeName);
        if (thankYouRes.sent) {
          appendAdminLog(db, {
            actorId: "system",
            actorEmail: "whatsapp-cloud@printoo3d.local",
            action: "BUYER_WHATSAPP_THANKYOU_SENT",
            targetType: "order",
            targetId: order.id,
            summary: `Automatically sent WhatsApp Thank-You confirmation to ${order.customerName} (${order.customerPhone}).`
          });
          saveDb(db);
        }
      } else if (act.action === "cancel" && order.status !== "Cancelled") {
        for (const item of order.items) {
          const product = db.products.find((p) => p.id === item.productId);
          if (product) {
            product.stock += item.quantity;
            product.updatedAt = now;
          }
        }
        order.status = "Cancelled";
        order.cancelledBy = "owner";
        order.cancelledAt = now;
        order.cancellationReason = "Declined by owner via WhatsApp button";
        order.updatedAt = now;
        appendAdminLog(db, {
          actorId: db.ownerAccount?.id || "whatsapp-webhook",
          actorEmail: db.ownerAccount?.email || "whatsapp@owner",
          action: "WHATSAPP_BUTTON_CANCELLED",
          targetType: "order",
          targetId: order.id,
          summary: `Owner declined ${order.orderNumber} via WhatsApp button.`
        });
        saveDb(db);
      }
    }
    return res.status(200).json({ received: true });
  });
  app.use((req, _res, next) => {
    if (req.url === "/api/admin" || req.url.startsWith("/api/admin/") || req.url.startsWith("/api/admin?")) {
      req.url = `/api/owner${req.url.slice("/api/admin".length)}`;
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
    let list = pool.filter((p) => p.active);
    if (category && category !== "all") {
      const target = category.toLowerCase();
      list = list.filter(
        (p) => p.categoryId.toLowerCase() === target || slugify(p.categoryName) === target
      );
    }
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (p) => p.title.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q) || p.categoryName.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
      );
    }
    if (typeof minPrice === "number" && Number.isFinite(minPrice)) {
      list = list.filter((p) => p.priceInr >= minPrice);
    }
    if (typeof maxPrice === "number" && Number.isFinite(maxPrice)) {
      list = list.filter((p) => p.priceInr <= maxPrice);
    }
    if (typeof minRating === "number" && Number.isFinite(minRating)) {
      list = list.filter((p) => p.rating >= minRating);
    }
    if (inStockOnly) {
      list = list.filter((p) => p.stock > 0);
    }
    list = [...list].sort((a, b) => {
      if (sort === "price-asc") return a.priceInr - b.priceInr;
      if (sort === "price-desc") return b.priceInr - a.priceInr;
      if (sort === "rating") return b.rating - a.rating || b.reviewCount - a.reviewCount;
      if (sort === "newest") return b.createdAt.localeCompare(a.createdAt);
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return b.reviewCount - a.reviewCount;
    });
    const safePageSize = Math.max(1, Math.min(48, pageSize || 12));
    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / safePageSize));
    const safePage = Math.max(1, Math.min(totalPages, page || 1));
    const start = (safePage - 1) * safePageSize;
    res.json({
      items: list.slice(start, start + safePageSize),
      total,
      page: safePage,
      totalPages
    });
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
    const buyer = req.buyer;
    const db = getDb();
    const product = db.products.find((p) => p.id === req.params.id && p.active);
    if (!product) return res.status(404).json({ error: "Product not found." });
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
      (o) => o.buyerId === buyer.id && o.status !== "Cancelled" && o.items.some((item) => item.productId === product.id)
    );
    const review = {
      id: `rev-${crypto5.randomUUID().slice(0, 10)}`,
      productId: product.id,
      userId: buyer.id,
      authorName: buyer.displayName,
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
      id: `msg-${crypto5.randomUUID().slice(0, 10)}`,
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
        id: `sub-${crypto5.randomUUID().slice(0, 10)}`,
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
    if (db.ownerAccount && db.ownerAccount.email === email) {
      return res.status(409).json({ error: "This email is reserved. Please use another email address." });
    }
    const { hash, salt } = hashPassword(password);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const id = `buyer-${crypto5.randomUUID().slice(0, 12)}`;
    const record = {
      id,
      email,
      displayName,
      phone: phone || void 0,
      wishlistIds: [],
      authProvider: "password",
      role: "buyer",
      sessionVersion: 1,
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
      ver: record.sessionVersion,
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
      ver: buyer.sessionVersion || 1,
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
        sessionVersion: 1,
        createdAt: now,
        updatedAt: now
      };
      db.buyers.push(buyer);
    } else {
      buyer.displayName = (decoded.name || buyer.displayName).slice(0, 120);
      buyer.updatedAt = now;
    }
    saveDb(db);
    const token = signSessionToken({
      sub: buyer.id,
      email: buyer.email,
      name: buyer.displayName,
      scope: "buyer",
      ver: buyer.sessionVersion || 1,
      authMethod: "google"
    });
    setAuthCookie(res, "printoo_buyer_session", token, 60 * 60 * 24 * 7);
    const { passwordHash: _h, passwordSalt: _s, ...safeBuyer } = buyer;
    res.json({ token, user: safeBuyer });
  });
  app.post("/api/auth/logout", async (req, res) => {
    const buyer = await resolveBuyerFromRequest(req);
    if (buyer) {
      const db = getDb();
      const stored = db.buyers.find((b) => b.id === buyer.id);
      if (stored) {
        stored.sessionVersion = (stored.sessionVersion || 1) + 1;
        stored.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        saveDb(db);
      }
    }
    clearAuthCookie(res, "printoo_buyer_session");
    res.json({ ok: true });
  });
  app.patch("/api/buyer/profile", requireBuyerAuth, (req, res) => {
    const authBuyer = req.buyer;
    if (req.body && ("role" in req.body || "isAdmin" in req.body || "accountType" in req.body)) {
      return res.status(403).json({ error: "Account role cannot be modified." });
    }
    const db = getDb();
    const buyer = db.buyers.find((b) => b.id === authBuyer.id);
    if (!buyer) return res.status(404).json({ error: "Account not found." });
    if (typeof req.body?.displayName === "string" && req.body.displayName.trim().length >= 2) {
      buyer.displayName = req.body.displayName.trim().slice(0, 120);
    }
    if (typeof req.body?.phone === "string") {
      buyer.phone = req.body.phone.trim().slice(0, 32) || void 0;
    }
    if (req.body?.defaultAddress) {
      const addrErr = validateShippingAddress(req.body.defaultAddress);
      if (addrErr) return res.status(400).json({ error: addrErr });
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
    const authBuyer = req.buyer;
    const db = getDb();
    const buyer = db.buyers.find((b) => b.id === authBuyer.id);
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
    const authBuyer = req.buyer;
    const db = getDb();
    const orders = db.orders.filter((o) => o.buyerId === authBuyer.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((o) => withRefreshedWhatsAppLinks(o, req));
    res.json({ orders });
  });
  app.get("/api/buyer/projects", requireBuyerAuth, (req, res) => {
    const authBuyer = req.buyer;
    const db = getDb();
    const projects = db.customProjects.filter((p) => p.buyerId === authBuyer.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ projects });
  });
  app.get("/api/buyer/projects/:id", requireBuyerAuth, (req, res) => {
    const authBuyer = req.buyer;
    const db = getDb();
    const project = db.customProjects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found." });
    if (project.buyerId !== authBuyer.id) {
      return res.status(403).json({ error: "You are not authorized to view this project." });
    }
    res.json({ project });
  });
  app.post(
    "/api/buyer/projects",
    requireBuyerAuth,
    referenceFileUpload.array("references", 5),
    (req, res) => {
      const authBuyer = req.buyer;
      const title = String(req.body?.title || "").trim().slice(0, 160);
      const description = String(req.body?.description || "").trim().slice(0, 3e3);
      const category = String(req.body?.category || "Custom 3D Model").trim().slice(0, 80);
      const material = String(req.body?.material || "Matte PLA+").trim().slice(0, 80);
      const dimensions = String(req.body?.dimensions || "Standard").trim().slice(0, 120);
      const targetDate = req.body?.targetDate ? String(req.body.targetDate).trim().slice(0, 40) : void 0;
      if (title.length < 3 || description.length < 10) {
        return res.status(400).json({
          error: "Please provide a project title (3+ chars) and detailed description (10+ chars)."
        });
      }
      const db = getDb();
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const projectId = `prj-${crypto5.randomUUID().slice(0, 10)}`;
      const projectNumber = `PRJ-${Math.floor(1e4 + Math.random() * 9e4)}`;
      const uploadedFiles = req.files || [];
      const referenceFiles = uploadedFiles.map((f) => ({
        id: `file-${crypto5.randomUUID().slice(0, 12)}`,
        projectId,
        buyerId: authBuyer.id,
        kind: "reference",
        originalName: path3.basename(f.originalname).slice(0, 160),
        storedName: f.filename,
        mimeType: f.mimetype || "application/octet-stream",
        sizeBytes: f.size,
        uploadedByRole: "buyer",
        createdAt: now
      }));
      const project = {
        id: projectId,
        projectNumber,
        buyerId: authBuyer.id,
        buyerName: authBuyer.displayName,
        buyerEmail: authBuyer.email,
        buyerPhone: authBuyer.phone,
        title,
        category,
        material,
        dimensions,
        description,
        targetDate,
        status: "Requested",
        paymentStatus: "Unpaid",
        referenceFiles,
        deliverableFiles: [],
        revisions: [],
        createdAt: now,
        updatedAt: now
      };
      db.customProjects.unshift(project);
      saveDb(db);
      res.status(201).json({ project });
    }
  );
  app.post("/api/buyer/projects/:id/quote-response", requireBuyerAuth, (req, res) => {
    const authBuyer = req.buyer;
    const db = getDb();
    const project = db.customProjects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found." });
    if (project.buyerId !== authBuyer.id) {
      return res.status(403).json({ error: "Access denied." });
    }
    if (project.status !== "Quoted") {
      return res.status(400).json({ error: "Only quoted projects can be approved or rejected." });
    }
    const action = req.body?.action === "approve" ? "approve" : req.body?.action === "reject" ? "reject" : null;
    if (!action) {
      return res.status(400).json({ error: "Action must be approve or reject." });
    }
    project.status = action === "approve" ? "Approved" : "Rejected";
    project.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    res.json({ project });
  });
  app.post("/api/buyer/projects/:id/payment", requireBuyerAuth, (req, res) => {
    const authBuyer = req.buyer;
    const db = getDb();
    const project = db.customProjects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found." });
    if (project.buyerId !== authBuyer.id) {
      return res.status(403).json({ error: "Access denied." });
    }
    if (!project.quotePriceInr || project.quotePriceInr <= 0) {
      return res.status(400).json({ error: "No quotation amount set for this project." });
    }
    if (!["Approved", "In Progress", "Review", "Revision Requested", "Completed"].includes(project.status)) {
      return res.status(400).json({ error: "Please approve the quotation before paying." });
    }
    const method = String(req.body?.method || "UPI / WhatsApp").trim().slice(0, 60);
    const transactionRef = String(req.body?.transactionRef || "").trim().slice(0, 120);
    if (transactionRef.length < 4) {
      return res.status(400).json({ error: "Please enter a valid UPI / transaction reference ID." });
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    project.paymentStatus = "Paid";
    project.paymentReference = transactionRef;
    project.paidAt = now;
    if (project.status === "Approved") {
      project.status = "In Progress";
    }
    project.updatedAt = now;
    db.payments.unshift({
      id: `pay-${crypto5.randomUUID().slice(0, 10)}`,
      sourceType: "project",
      sourceId: project.id,
      referenceNumber: project.projectNumber,
      buyerId: authBuyer.id,
      customerName: authBuyer.displayName,
      amountInr: project.quotePriceInr,
      method,
      transactionRef,
      status: "Paid",
      createdAt: now
    });
    saveDb(db);
    res.json({ project });
  });
  app.post("/api/buyer/projects/:id/revision", requireBuyerAuth, (req, res) => {
    const authBuyer = req.buyer;
    const db = getDb();
    const project = db.customProjects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found." });
    if (project.buyerId !== authBuyer.id) {
      return res.status(403).json({ error: "Access denied." });
    }
    const notes = String(req.body?.notes || "").trim().slice(0, 1e3);
    if (notes.length < 5) {
      return res.status(400).json({ error: "Please describe the requested revision clearly." });
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    project.revisions.unshift({
      id: `rev-${crypto5.randomUUID().slice(0, 8)}`,
      notes,
      requestedBy: "buyer",
      status: "Open",
      createdAt: now
    });
    project.status = "Revision Requested";
    project.updatedAt = now;
    saveDb(db);
    res.json({ project });
  });
  app.post("/api/files/:fileId/signed-url", async (req, res) => {
    const owner = await resolveOwnerFromRequest(req);
    const buyer = owner ? null : await resolveBuyerFromRequest(req);
    if (!owner && !buyer) {
      return res.status(401).json({ error: "Authentication required for private file access." });
    }
    const fileRecord = findPrivateFile(req.params.fileId);
    if (!fileRecord) {
      return res.status(404).json({ error: "File not found." });
    }
    if (!owner && fileRecord.buyerId !== buyer.id) {
      return res.status(403).json({ error: "You are not authorized to access this file." });
    }
    const token = signPrivateFileToken(
      fileRecord.id,
      owner ? owner.id : buyer.id,
      owner ? "owner" : "buyer",
      300
    );
    res.json({
      url: `/api/files/download?token=${encodeURIComponent(token)}`,
      expiresInSeconds: 300
    });
  });
  app.get("/api/files/download", (req, res) => {
    const token = typeof req.query.token === "string" ? req.query.token : "";
    const payload = verifyPrivateFileToken(token);
    if (!payload) {
      return res.status(403).json({ error: "Download link is invalid or expired." });
    }
    const fileRecord = findPrivateFile(payload.fileId);
    if (!fileRecord) {
      return res.status(404).json({ error: "File not found." });
    }
    if (payload.role === "buyer" && fileRecord.buyerId !== payload.uid) {
      return res.status(403).json({ error: "Unauthorized file download." });
    }
    const baseDir = fileRecord.kind === "reference" ? PRIVATE_REFERENCES_DIR : PRIVATE_DELIVERABLES_DIR;
    const resolvedPath = path3.resolve(baseDir, path3.basename(fileRecord.storedName));
    if (!resolvedPath.startsWith(PRIVATE_STORAGE_DIR + path3.sep) || !resolvedPath.startsWith(baseDir + path3.sep)) {
      return res.status(403).json({ error: "Invalid file path." });
    }
    if (!fs3.existsSync(resolvedPath)) {
      return res.status(404).json({ error: "Stored file missing on disk." });
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    return res.download(resolvedPath, fileRecord.originalName);
  });
  app.post("/api/orders", async (req, res) => {
    const db = getDb();
    if (db.storeSettings.maintenanceMode) {
      return res.status(503).json({
        error: "Store checkout is temporarily paused for maintenance. Please try again shortly."
      });
    }
    const buyer = await resolveBuyerFromRequest(req);
    const idempotencyKey = typeof req.body?.idempotencyKey === "string" && req.body.idempotencyKey.trim() ? req.body.idempotencyKey.trim().slice(0, 80) : void 0;
    if (idempotencyKey) {
      const existingOrder = db.orders.find((o) => o.idempotencyKey === idempotencyKey);
      if (existingOrder) {
        const { receiptToken: receiptToken2, ...safeOrder2 } = existingOrder;
        return res.status(200).json({
          order: safeOrder2,
          whatsappUrl: existingOrder.whatsappUrl,
          whatsappMessage: existingOrder.whatsappMessage,
          receiptToken: receiptToken2,
          deduplicated: true
        });
      }
    }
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
    const orderId = `ord-${crypto5.randomUUID().slice(0, 12)}`;
    const orderNumber = `P3D-${Math.floor(1e5 + Math.random() * 9e5)}`;
    const receiptToken = crypto5.randomBytes(24).toString("hex");
    const orderNote = typeof req.body?.orderNote === "string" ? req.body.orderNote.trim().slice(0, 400) : void 0;
    const publicOrigin = resolvePublicAppOrigin(req, db.storeSettings.domain);
    const ownerAcceptUrl = isGatedPreviewOrigin(publicOrigin) ? void 0 : `${publicOrigin}/owner-accept?order=${encodeURIComponent(orderNumber)}`;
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
      db.storeSettings.storeName,
      ownerAcceptUrl ? { ownerAcceptUrl } : void 0
    );
    const normOrderPhone = shippingAddress.phone.replace(/\D/g, "").slice(-10);
    const matchedRegisteredBuyer = !buyer ? (shippingAddress.email ? db.buyers.find((b) => b.email === shippingAddress.email.toLowerCase()) : void 0) || (normOrderPhone.length === 10 ? (() => {
      const phoneMatches = db.buyers.filter(
        (b) => b.phone && b.phone.replace(/\D/g, "").slice(-10) === normOrderPhone
      );
      return phoneMatches.length === 1 ? phoneMatches[0] : void 0;
    })() : void 0) : void 0;
    const effectiveBuyerId = buyer?.id || matchedRegisteredBuyer?.id || null;
    const order = {
      id: orderId,
      orderNumber,
      idempotencyKey,
      buyerId: effectiveBuyerId,
      customerName: shippingAddress.fullName,
      customerPhone: shippingAddress.phone,
      customerEmail: shippingAddress.email,
      shippingAddress,
      items: orderItems,
      subtotalInr: totals.subtotalInr,
      shippingFeeInr: totals.shippingFeeInr,
      totalInr: totals.totalInr,
      orderNote,
      status: "Awaiting WhatsApp Confirmation",
      whatsappUrl,
      whatsappMessage,
      whatsappConfirmed: false,
      receiptToken,
      createdAt: now,
      updatedAt: now
    };
    db.orders.unshift(order);
    db.payments.unshift({
      id: `pay-${crypto5.randomUUID().slice(0, 10)}`,
      sourceType: "order",
      sourceId: order.id,
      referenceNumber: order.orderNumber,
      buyerId: effectiveBuyerId,
      customerName: order.customerName,
      amountInr: order.totalInr,
      method: "WhatsApp Direct Confirmation",
      status: "Pending",
      createdAt: now
    });
    saveDb(db);
    void sendOwnerOrderInteractiveAlert(
      db.storeSettings.whatsappNumber,
      order,
      db.storeSettings.storeName,
      ownerAcceptUrl,
      publicOrigin
    ).catch(() => void 0);
    const { receiptToken: _rt, ...safeOrder } = order;
    res.status(201).json({
      order: safeOrder,
      whatsappUrl,
      whatsappMessage,
      receiptToken
    });
  });
  app.post("/api/orders/:id/whatsapp-opened", async (req, res) => {
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) return res.status(404).json({ error: "Order not found." });
    const buyer = await resolveBuyerFromRequest(req);
    const tokenParam = typeof req.body?.receiptToken === "string" ? req.body.receiptToken : typeof req.query.token === "string" ? req.query.token : "";
    const isBuyerOwner = Boolean(buyer && order.buyerId && order.buyerId === buyer.id);
    const hasReceiptToken = Boolean(
      order.receiptToken && tokenParam && timingSafeStringEqual(order.receiptToken, tokenParam)
    );
    if (!isBuyerOwner && !hasReceiptToken) {
      return res.status(403).json({ error: "Unauthorized." });
    }
    order.whatsappOpenedAt = (/* @__PURE__ */ new Date()).toISOString();
    order.updatedAt = order.whatsappOpenedAt;
    saveDb(db);
    res.json({ status: order.status, whatsappConfirmed: order.whatsappConfirmed });
  });
  app.get("/api/orders/:idOrNumber", async (req, res) => {
    const db = getDb();
    const key = req.params.idOrNumber;
    const order = db.orders.find((o) => o.id === key || o.orderNumber === key);
    if (!order) return res.status(404).json({ error: "Order not found." });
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
    res.json({ order: withRefreshedWhatsAppLinks(order, req) });
  });
  app.post("/api/orders/:id/cancel", async (req, res) => {
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) return res.status(404).json({ error: "Order not found." });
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
  app.get("/api/owner/setup-status", async (req, res) => {
    const db = getDb();
    const owner = await resolveOwnerFromRequest(req);
    const envSetupSecret = Boolean(process.env.OWNER_SETUP_SECRET?.trim());
    const envRecoverySecret = Boolean(process.env.OWNER_RECOVERY_SECRET?.trim());
    res.json({
      ownerConfigured: Boolean(db.ownerAccount),
      requiresSetupSecret: !db.ownerAccount && envSetupSecret,
      recoverySecretConfigured: envRecoverySecret,
      authenticated: Boolean(owner),
      owner
    });
  });
  app.post("/api/owner/setup", authLimiter, (req, res) => {
    const db = getDb();
    if (db.ownerAccount) {
      return res.status(403).json({
        error: "Initial owner setup has already been completed and is now permanently closed."
      });
    }
    const envSetupSecret = process.env.OWNER_SETUP_SECRET?.trim();
    if (envSetupSecret) {
      const suppliedSecret = String(req.body?.setupSecret || "");
      if (!suppliedSecret || !timingSafeStringEqual(suppliedSecret, envSetupSecret)) {
        return res.status(403).json({ error: "Invalid server setup secret." });
      }
    }
    const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 200);
    const password = String(req.body?.password || "");
    const displayName = String(req.body?.displayName || "Store Owner").trim().slice(0, 120);
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: "Please enter a valid owner email address." });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: "Owner password must be at least 8 characters." });
    }
    if (db.buyers.some((b) => b.email === email)) {
      return res.status(400).json({
        error: "This email is already registered as a buyer. Please use a dedicated owner email."
      });
    }
    const { hash, salt } = hashPassword(password);
    const recovery = generateRecoveryCodes(6);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const ownerId = `owner-${crypto5.randomUUID().slice(0, 10)}`;
    db.ownerAccount = {
      id: ownerId,
      email,
      displayName: displayName || "Store Owner",
      passwordHash: hash,
      passwordSalt: salt,
      emailVerified: true,
      twoFactorEnabled: false,
      recoveryCodeHashes: recovery.hashes,
      sessionVersion: 1,
      createdAt: now,
      updatedAt: now
    };
    if (!db.authorizedAdminEmails.includes(email)) {
      db.authorizedAdminEmails.push(email);
    }
    appendAdminLog(db, {
      actorId: ownerId,
      actorEmail: email,
      action: "INITIAL_OWNER_CREATED",
      targetType: "owner",
      targetId: ownerId,
      summary: `Initial owner account configured for ${email}. Setup endpoint is now locked.`
    });
    saveDb(db);
    const token = signSessionToken(
      {
        sub: ownerId,
        email,
        name: db.ownerAccount.displayName,
        scope: "owner",
        ver: db.ownerAccount.sessionVersion,
        authMethod: "password"
      },
      60 * 60 * 24 * 3
    );
    setAuthCookie(res, "printoo_owner_session", token, 60 * 60 * 24 * 3);
    res.status(201).json({
      token,
      owner: {
        id: ownerId,
        email,
        displayName: db.ownerAccount.displayName,
        role: "owner",
        emailVerified: true,
        twoFactorEnabled: false,
        authMethod: "password"
      },
      recoveryCodes: recovery.plain
    });
  });
  app.post("/api/owner/auth/login", authLimiter, (req, res) => {
    const db = getDb();
    const owner = db.ownerAccount;
    if (!owner) {
      return res.status(401).json({ error: "Invalid owner credentials or verification code." });
    }
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const totpCode = String(req.body?.totpCode || "").trim();
    const recoveryCode = String(req.body?.recoveryCode || "").trim();
    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }
    const emailMatches = timingSafeStringEqual(email, owner.email);
    const passwordMatches = verifyPassword(password, owner.passwordHash, owner.passwordSalt);
    if (!emailMatches || !passwordMatches) {
      return res.status(401).json({ error: "Invalid owner credentials or verification code." });
    }
    if (owner.twoFactorEnabled) {
      let twoFactorOk = false;
      if (totpCode && owner.twoFactorSecret) {
        twoFactorOk = verifyTotpCode(owner.twoFactorSecret, totpCode);
      } else if (recoveryCode) {
        const candidateHash = hashRecoveryCode(recoveryCode);
        const matchIdx = owner.recoveryCodeHashes.findIndex(
          (h) => timingSafeStringEqual(h, candidateHash)
        );
        if (matchIdx !== -1) {
          owner.recoveryCodeHashes.splice(matchIdx, 1);
          twoFactorOk = true;
          saveDb(db);
        }
      }
      if (!twoFactorOk) {
        return res.status(401).json({
          error: "Two-factor authentication code required or invalid.",
          requiresTwoFactor: true
        });
      }
    }
    const token = signSessionToken(
      {
        sub: owner.id,
        email: owner.email,
        name: owner.displayName,
        scope: "owner",
        ver: owner.sessionVersion,
        authMethod: "password"
      },
      60 * 60 * 24 * 3
    );
    setAuthCookie(res, "printoo_owner_session", token, 60 * 60 * 24 * 3);
    res.json({
      token,
      owner: {
        id: owner.id,
        email: owner.email,
        displayName: owner.displayName,
        role: "owner",
        emailVerified: owner.emailVerified,
        twoFactorEnabled: owner.twoFactorEnabled,
        authMethod: "password"
      }
    });
  });
  app.post("/api/owner/auth/recover", authLimiter, (req, res) => {
    const db = getDb();
    const owner = db.ownerAccount;
    if (!owner) {
      return res.status(404).json({ error: "Owner account has not been initialized yet." });
    }
    const email = String(req.body?.email || "").trim().toLowerCase();
    const recoveryCode = String(req.body?.recoveryCode || "").trim();
    const recoverySecret = String(req.body?.recoverySecret || "").trim();
    const newPassword = String(req.body?.newPassword || "");
    if (!isValidEmail(email) || !timingSafeStringEqual(email, owner.email)) {
      return res.status(403).json({ error: "Recovery verification failed." });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: "New password must be at least 8 characters." });
    }
    let authorized = false;
    const envRecoverySecret = process.env.OWNER_RECOVERY_SECRET?.trim();
    if (envRecoverySecret && recoverySecret && timingSafeStringEqual(recoverySecret, envRecoverySecret)) {
      authorized = true;
    } else if (recoveryCode) {
      const hashed = hashRecoveryCode(recoveryCode);
      const idx = owner.recoveryCodeHashes.findIndex((h) => timingSafeStringEqual(h, hashed));
      if (idx !== -1) {
        owner.recoveryCodeHashes.splice(idx, 1);
        authorized = true;
      }
    }
    if (!authorized) {
      return res.status(403).json({ error: "Recovery verification failed." });
    }
    const { hash, salt } = hashPassword(newPassword);
    owner.passwordHash = hash;
    owner.passwordSalt = salt;
    owner.sessionVersion += 1;
    owner.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    appendAdminLog(db, {
      actorId: owner.id,
      actorEmail: owner.email,
      action: "OWNER_PASSWORD_RECOVERED",
      targetType: "owner",
      targetId: owner.id,
      summary: "Owner password reset completed via verified account recovery."
    });
    saveDb(db);
    res.json({ ok: true, message: "Owner password updated. You can now sign in." });
  });
  app.post("/api/owner/auth/google-verify", async (req, res) => {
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
    const owner = db.ownerAccount;
    const emailLower = decoded.email.toLowerCase();
    if (!owner || owner.email !== emailLower) {
      return res.status(403).json({ error: "This Google account is not authorized as the store owner." });
    }
    const token = signSessionToken(
      {
        sub: owner.id,
        email: owner.email,
        name: owner.displayName,
        scope: "owner",
        ver: owner.sessionVersion,
        authMethod: "google"
      },
      60 * 60 * 24 * 3
    );
    setAuthCookie(res, "printoo_owner_session", token, 60 * 60 * 24 * 3);
    res.json({
      token,
      owner: {
        id: owner.id,
        email: owner.email,
        displayName: owner.displayName,
        role: "owner",
        emailVerified: true,
        twoFactorEnabled: owner.twoFactorEnabled,
        authMethod: "google"
      }
    });
  });
  app.post("/api/owner/auth/logout", async (req, res) => {
    const owner = await resolveOwnerFromRequest(req);
    if (owner) {
      const db = getDb();
      if (db.ownerAccount) {
        db.ownerAccount.sessionVersion += 1;
        db.ownerAccount.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        saveDb(db);
      }
    }
    clearAuthCookie(res, "printoo_owner_session");
    res.json({ ok: true });
  });
  app.get("/api/owner/dashboard", requireOwnerAuth, (_req, res) => {
    const db = getDb();
    const totalRevenueInr = db.orders.filter((o) => o.status !== "Cancelled").reduce((sum, o) => sum + o.totalInr, 0);
    const activeOrdersCount = db.orders.filter(
      (o) => o.status !== "Delivered" && o.status !== "Cancelled"
    ).length;
    const activeProjectsCount = db.customProjects.filter(
      (p) => p.status !== "Completed" && p.status !== "Rejected"
    ).length;
    const safeBuyers = db.buyers.map(({ passwordHash: _h, passwordSalt: _s, ...rest }) => ({
      ...rest,
      orderCount: db.orders.filter((o) => o.buyerId === rest.id).length,
      projectCount: db.customProjects.filter((p) => p.buyerId === rest.id).length
    }));
    const safeOrders = db.orders.map(({ receiptToken: _rt, ...rest }) => rest);
    res.json({
      stats: {
        totalRevenueInr,
        totalOrders: db.orders.length,
        activeOrdersCount,
        activeProjectsCount,
        totalProducts: db.products.length,
        lowStockCount: db.products.filter((p) => p.active && p.stock <= 5).length,
        totalCustomers: safeBuyers.length
      },
      settings: db.storeSettings,
      whatsappCloud: getWhatsAppCloudStatus(),
      categories: [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder),
      products: [...db.products].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      orders: safeOrders,
      customProjects: [...db.customProjects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      customers: safeBuyers,
      payments: db.payments.slice(0, 200),
      contactMessages: db.contactMessages,
      adminLogs: db.adminLogs.slice(0, 100)
    });
  });
  app.post("/api/owner/security/2fa/init", requireOwnerAuth, (_req, res) => {
    const db = getDb();
    const owner = db.ownerAccount;
    if (!owner) return res.status(404).json({ error: "Owner not found." });
    const secret = generateBase32Secret();
    owner.twoFactorSecret = secret;
    owner.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    res.json({
      secret,
      otpauthUri: buildOtpAuthUri(owner.email, db.storeSettings.storeName, secret)
    });
  });
  app.post("/api/owner/security/2fa/enable", requireOwnerAuth, (req, res) => {
    const db = getDb();
    const owner = db.ownerAccount;
    if (!owner || !owner.twoFactorSecret) {
      return res.status(400).json({ error: "Initialize 2FA secret first." });
    }
    const code = String(req.body?.code || "").trim();
    if (!verifyTotpCode(owner.twoFactorSecret, code)) {
      return res.status(400).json({ error: "Invalid 6-digit authenticator code." });
    }
    owner.twoFactorEnabled = true;
    owner.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    const recovery = generateRecoveryCodes(6);
    owner.recoveryCodeHashes = recovery.hashes;
    appendAdminLog(db, {
      actorId: owner.id,
      actorEmail: owner.email,
      action: "TWO_FACTOR_ENABLED",
      targetType: "owner",
      targetId: owner.id,
      summary: "Enabled TOTP two-factor authentication for owner account."
    });
    saveDb(db);
    res.json({ twoFactorEnabled: true, recoveryCodes: recovery.plain });
  });
  app.post("/api/owner/security/2fa/disable", requireOwnerAuth, (req, res) => {
    const db = getDb();
    const owner = db.ownerAccount;
    if (!owner) return res.status(404).json({ error: "Owner not found." });
    const password = String(req.body?.password || "");
    if (!verifyPassword(password, owner.passwordHash, owner.passwordSalt)) {
      return res.status(403).json({ error: "Current password is incorrect." });
    }
    owner.twoFactorEnabled = false;
    owner.twoFactorSecret = void 0;
    owner.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    appendAdminLog(db, {
      actorId: owner.id,
      actorEmail: owner.email,
      action: "TWO_FACTOR_DISABLED",
      targetType: "owner",
      targetId: owner.id,
      summary: "Disabled TOTP two-factor authentication for owner account."
    });
    saveDb(db);
    res.json({ twoFactorEnabled: false });
  });
  app.post("/api/owner/security/change-password", requireOwnerAuth, (req, res) => {
    const db = getDb();
    const owner = db.ownerAccount;
    if (!owner) return res.status(404).json({ error: "Owner not found." });
    const currentPassword = String(req.body?.currentPassword || "");
    const newPassword = String(req.body?.newPassword || "");
    if (!verifyPassword(currentPassword, owner.passwordHash, owner.passwordSalt)) {
      return res.status(403).json({ error: "Current password is incorrect." });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: "New password must be at least 8 characters." });
    }
    const { hash, salt } = hashPassword(newPassword);
    owner.passwordHash = hash;
    owner.passwordSalt = salt;
    owner.sessionVersion += 1;
    owner.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    const token = signSessionToken(
      {
        sub: owner.id,
        email: owner.email,
        name: owner.displayName,
        scope: "owner",
        ver: owner.sessionVersion,
        authMethod: "password"
      },
      60 * 60 * 24 * 3
    );
    setAuthCookie(res, "printoo_owner_session", token, 60 * 60 * 24 * 3);
    res.json({ ok: true, token });
  });
  app.post(
    "/api/owner/upload-image",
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
  app.post("/api/owner/categories", requireOwnerAuth, (req, res) => {
    const authOwner = req.owner;
    const name = String(req.body?.name || "").trim().slice(0, 80);
    const description = String(req.body?.description || "").trim().slice(0, 400);
    const imageRaw = String(req.body?.image || "/src/assets/images/product_desk_organizer_1796298114996.jpg");
    const image = sanitizeImagePath(imageRaw) || "/src/assets/images/product_desk_organizer_1796298114996.jpg";
    const sortOrder = Number(req.body?.sortOrder || 10);
    if (name.length < 2) {
      return res.status(400).json({ error: "Category name is required." });
    }
    const db = getDb();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const category = {
      id: `cat-${crypto5.randomUUID().slice(0, 8)}`,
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
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: "CATEGORY_CREATED",
      targetType: "category",
      targetId: category.id,
      summary: `Created category "${category.name}".`
    });
    saveDb(db);
    res.status(201).json({ category });
  });
  app.put("/api/owner/categories/:id", requireOwnerAuth, (req, res) => {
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
  app.delete("/api/owner/categories/:id", requireOwnerAuth, (req, res) => {
    const authOwner = req.owner;
    const db = getDb();
    const idx = db.categories.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: "Category not found." });
    const inUse = db.products.some((p) => p.categoryId === req.params.id);
    if (inUse) {
      return res.status(400).json({ error: "Cannot delete a category that still has products." });
    }
    const [removed] = db.categories.splice(idx, 1);
    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: "CATEGORY_DELETED",
      targetType: "category",
      targetId: removed.id,
      summary: `Deleted category "${removed.name}".`
    });
    saveDb(db);
    res.json({ ok: true });
  });
  app.post("/api/owner/products", requireOwnerAuth, (req, res) => {
    const authOwner = req.owner;
    const db = getDb();
    const title = String(req.body?.title || "").trim().slice(0, 160);
    const categoryId = String(req.body?.categoryId || "").trim();
    const category = db.categories.find((c) => c.id === categoryId);
    const priceInr = Number(req.body?.priceInr);
    const mrpInr = Number(req.body?.mrpInr || priceInr);
    const stock = Math.max(0, Math.floor(Number(req.body?.stock ?? 10)));
    if (title.length < 2) return res.status(400).json({ error: "Product title is required." });
    if (!category) return res.status(400).json({ error: "Please select a valid category." });
    if (!Number.isFinite(priceInr) || priceInr < 1) {
      return res.status(400).json({ error: "Price must be at least \u20B91." });
    }
    const rawImages = Array.isArray(req.body?.images) ? req.body.images.map((u) => sanitizeImagePath(String(u))).filter((u) => Boolean(u)) : [];
    const images = rawImages.length ? rawImages.slice(0, 6) : ["/src/assets/images/product_desk_organizer_1796298114996.jpg"];
    const variants = Array.isArray(req.body?.variants) ? req.body.variants.map((v) => String(v).trim()).filter(Boolean).slice(0, 8) : ["Standard"];
    const highlights = Array.isArray(req.body?.highlights) ? req.body.highlights.map((h) => String(h).trim()).filter(Boolean).slice(0, 8) : [];
    const specifications = Array.isArray(req.body?.specifications) ? req.body.specifications.filter(
      (s) => Boolean(s && typeof s.label === "string" && typeof s.value === "string")
    ).slice(0, 12) : [];
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const id = `prod-${crypto5.randomUUID().slice(0, 8)}`;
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
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: "PRODUCT_CREATED",
      targetType: "product",
      targetId: product.id,
      summary: `Added product "${product.title}" (\u20B9${product.priceInr}).`
    });
    saveDb(db);
    res.status(201).json({ product });
  });
  app.put("/api/owner/products/:id", requireOwnerAuth, (req, res) => {
    const authOwner = req.owner;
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
      product.specifications = req.body.specifications.filter(
        (s) => Boolean(s && typeof s.label === "string" && typeof s.value === "string")
      ).slice(0, 12);
    }
    if (typeof req.body?.deliveryEstimate === "string") {
      product.deliveryEstimate = req.body.deliveryEstimate.trim().slice(0, 60);
    }
    if (typeof req.body?.featured === "boolean") product.featured = req.body.featured;
    if (typeof req.body?.active === "boolean") product.active = req.body.active;
    product.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: "PRODUCT_UPDATED",
      targetType: "product",
      targetId: product.id,
      summary: `Updated product "${product.title}".`
    });
    saveDb(db);
    res.json({ product });
  });
  app.delete("/api/owner/products/:id", requireOwnerAuth, (req, res) => {
    const authOwner = req.owner;
    const db = getDb();
    const idx = db.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: "Product not found." });
    const [removed] = db.products.splice(idx, 1);
    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: "PRODUCT_DELETED",
      targetType: "product",
      targetId: removed.id,
      summary: `Deleted product "${removed.title}".`
    });
    saveDb(db);
    res.json({ ok: true });
  });
  app.get("/api/owner/orders/:idOrNumber", requireOwnerAuth, (req, res) => {
    const db = getDb();
    const target = req.params.idOrNumber;
    const order = db.orders.find((o) => o.id === target || o.orderNumber === target);
    if (!order) return res.status(404).json({ error: "Order not found." });
    const { receiptToken: _rt, ...safeOrder } = order;
    res.json({
      order: safeOrder,
      storeName: db.storeSettings.storeName,
      cloudEnabled: getWhatsAppCloudStatus().enabled
    });
  });
  app.patch("/api/owner/orders/:id/status", requireOwnerAuth, async (req, res) => {
    const authOwner = req.owner;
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
    if (["Confirmed", "Packed", "Shipped", "Out for Delivery", "Delivered"].includes(nextStatus)) {
      order.whatsappConfirmed = true;
      const pay = db.payments.find((p) => p.sourceType === "order" && p.sourceId === order.id);
      if (pay && nextStatus === "Delivered") {
        pay.status = "Paid";
      }
    }
    order.status = nextStatus;
    order.updatedAt = now;
    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: "ORDER_STATUS_UPDATED",
      targetType: "order",
      targetId: order.id,
      summary: `Updated order ${order.orderNumber} from "${prevStatus}" to "${nextStatus}".`
    });
    saveDb(db);
    let cloudNotification = {
      attempted: false,
      sent: false
    };
    if (nextStatus === "Confirmed") {
      cloudNotification = await sendBuyerThankYouCloudMessage(order, db.storeSettings.storeName);
      if (cloudNotification.sent) {
        appendAdminLog(db, {
          actorId: authOwner.id,
          actorEmail: authOwner.email,
          action: "BUYER_WHATSAPP_THANKYOU_SENT",
          targetType: "order",
          targetId: order.id,
          summary: `Sent automated WhatsApp Thank-You message to ${order.customerName} (${order.customerPhone}).`
        });
        saveDb(db);
      }
    }
    const { receiptToken: _rt, ...safeOrder } = order;
    res.json({ order: safeOrder, cloudNotification });
  });
  app.post("/api/owner/projects/:id/quote", requireOwnerAuth, (req, res) => {
    const authOwner = req.owner;
    const db = getDb();
    const project = db.customProjects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found." });
    const quotePriceInr = Number(req.body?.quotePriceInr);
    const deliveryDate = String(req.body?.deliveryDate || "").trim().slice(0, 40);
    const quoteNotes = String(req.body?.quoteNotes || "").trim().slice(0, 1e3);
    if (!Number.isFinite(quotePriceInr) || quotePriceInr < 1) {
      return res.status(400).json({ error: "Quote price must be at least \u20B91." });
    }
    if (!deliveryDate) {
      return res.status(400).json({ error: "Estimated delivery date is required." });
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    project.quotePriceInr = Math.round(quotePriceInr);
    project.deliveryDate = deliveryDate;
    project.quoteNotes = quoteNotes || void 0;
    project.quotedAt = now;
    project.status = "Quoted";
    project.updatedAt = now;
    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: "PROJECT_QUOTED",
      targetType: "project",
      targetId: project.id,
      summary: `Sent \u20B9${project.quotePriceInr} quote for ${project.projectNumber}.`
    });
    saveDb(db);
    res.json({ project });
  });
  app.patch("/api/owner/projects/:id/status", requireOwnerAuth, (req, res) => {
    const authOwner = req.owner;
    const db = getDb();
    const project = db.customProjects.find((p) => p.id === req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found." });
    const nextStatus = String(req.body?.status || "");
    if (!ALL_PROJECT_STATUSES.includes(nextStatus)) {
      return res.status(400).json({ error: "Invalid project status." });
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    project.status = nextStatus;
    if (req.body?.resolveRevisions) {
      for (const rev of project.revisions) rev.status = "Resolved";
    }
    project.updatedAt = now;
    appendAdminLog(db, {
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: "PROJECT_STATUS_UPDATED",
      targetType: "project",
      targetId: project.id,
      summary: `Updated project ${project.projectNumber} status to "${nextStatus}".`
    });
    saveDb(db);
    res.json({ project });
  });
  app.post(
    "/api/owner/projects/:id/deliverables",
    requireOwnerAuth,
    deliverableFileUpload.array("deliverables", 5),
    (req, res) => {
      const authOwner = req.owner;
      const db = getDb();
      const project = db.customProjects.find((p) => p.id === req.params.id);
      if (!project) return res.status(404).json({ error: "Project not found." });
      const uploaded = req.files || [];
      if (!uploaded.length) {
        return res.status(400).json({ error: "Please select at least one deliverable file." });
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const records = uploaded.map((f) => ({
        id: `file-${crypto5.randomUUID().slice(0, 12)}`,
        projectId: project.id,
        buyerId: project.buyerId,
        kind: "deliverable",
        originalName: path3.basename(f.originalname).slice(0, 160),
        storedName: f.filename,
        mimeType: f.mimetype || "application/octet-stream",
        sizeBytes: f.size,
        uploadedByRole: "owner",
        createdAt: now
      }));
      project.deliverableFiles.push(...records);
      if (project.status === "In Progress" || project.status === "Revision Requested") {
        project.status = "Review";
      }
      project.updatedAt = now;
      appendAdminLog(db, {
        actorId: authOwner.id,
        actorEmail: authOwner.email,
        action: "DELIVERABLES_UPLOADED",
        targetType: "project",
        targetId: project.id,
        summary: `Uploaded ${records.length} final deliverable(s) to ${project.projectNumber}.`
      });
      saveDb(db);
      res.status(201).json({ project, uploadedFiles: records });
    }
  );
  app.put("/api/owner/settings", requireOwnerAuth, (req, res) => {
    const authOwner = req.owner;
    const db = getDb();
    const s = db.storeSettings;
    if (typeof req.body?.whatsappNumber === "string") {
      const normalized = normalizeWhatsAppNumber(req.body.whatsappNumber);
      if (!normalized) {
        return res.status(400).json({
          error: "Please enter a valid WhatsApp number with country code (e.g. 919025394907 for India)."
        });
      }
      s.whatsappNumber = normalized;
    }
    if (typeof req.body?.storeName === "string" && req.body.storeName.trim().length >= 2) {
      s.storeName = req.body.storeName.trim().slice(0, 80);
      s.logoText = s.storeName;
    }
    if (typeof req.body?.tagline === "string") {
      s.tagline = req.body.tagline.trim().slice(0, 220);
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
      actorId: authOwner.id,
      actorEmail: authOwner.email,
      action: "SETTINGS_UPDATED",
      targetType: "settings",
      targetId: "default",
      summary: `Updated store settings (Business WhatsApp: ${s.whatsappNumber}, Free delivery \u2265 \u20B9${s.freeShippingThresholdInr}).`
    });
    saveDb(db);
    res.json({ settings: s });
  });
  app.use((err, _req, res, _next) => {
    const message = err instanceof Error ? err.message : "Unexpected server error.";
    if (err instanceof multer.MulterError || message.includes("images are allowed") || message.includes("Unsupported")) {
      return res.status(400).json({ error: message });
    }
    console.error("API Error:", err);
    return res.status(500).json({ error: "An internal server error occurred." });
  });
}

// server.ts
function createApiOnlyApp() {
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
  app.use(
    express.json({
      limit: "2mb",
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      }
    })
  );
  app.use("/uploads/products", express.static(PUBLIC_PRODUCT_DIR, { maxAge: "7d" }));
  app.get("/owner-accept", (req, res, next) => {
    const ua = String(req.headers["user-agent"] || "");
    if (!/(whatsapp|facebookexternalhit|facebot|twitterbot|slackbot)/i.test(ua)) {
      return next();
    }
    const orderNum = typeof req.query.order === "string" ? req.query.order.trim() : "";
    const db = getDb();
    const order = orderNum ? db.orders.find((o) => o.orderNumber === orderNum || o.id === orderNum) : void 0;
    const proto = (req.headers["x-forwarded-proto"] || req.protocol || "https").toString().split(",")[0].trim();
    const host = (req.headers["x-forwarded-host"] || req.headers.host || "").toString().split(",")[0].trim();
    const origin = host ? `${proto}://${host}` : "";
    const rawImg = order?.items[0]?.image || "";
    const ogImg = rawImg.startsWith("http") ? rawImg : rawImg && origin ? `${origin}${rawImg}` : "";
    const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const title = order ? `Accept Order ${order.orderNumber} \xB7 ${db.storeSettings.storeName}` : `Owner Order Acceptance \xB7 ${db.storeSettings.storeName}`;
    const desc = order ? `${order.items[0]?.title || "Order"}${order.items.length > 1 ? ` + ${order.items.length - 1} more` : ""} \u2014 \u20B9${order.totalInr}` : "Review and confirm customer orders on WhatsApp.";
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.send(
      `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>${esc(title)}</title><meta property="og:title" content="${esc(title)}" /><meta property="og:description" content="${esc(desc)}" />` + (ogImg ? `<meta property="og:image" content="${esc(ogImg)}" />` : "") + `<meta property="og:type" content="website" /></head><body></body></html>`
    );
  });
  registerApiRoutes(app);
  return app;
}
var PORT = Number(process.env.PORT || 3e3);
var IS_PROD = process.env.NODE_ENV === "production";
async function startServer() {
  const app = createApiOnlyApp();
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
      if (fs4.existsSync(indexHtml)) {
        return res.sendFile(indexHtml);
      }
      return res.status(404).send("Production build not found.");
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Printoo.3D_27 store server listening on http://localhost:${PORT}`);
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(path4.resolve(process.argv[1])).href) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
export {
  createApiOnlyApp
};
