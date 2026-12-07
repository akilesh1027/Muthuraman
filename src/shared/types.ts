export type OrderStatus =
  | 'Order Placed'
  | 'Awaiting WhatsApp Confirmation'
  | 'Confirmed'
  | 'Packed'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled';

export const ORDER_STATUS_FLOW: OrderStatus[] = [
  'Order Placed',
  'Awaiting WhatsApp Confirmation',
  'Confirmed',
  'Packed',
  'Shipped',
  'Out for Delivery',
  'Delivered',
];

export const ALL_ORDER_STATUSES: OrderStatus[] = [
  ...ORDER_STATUS_FLOW,
  'Cancelled',
];

export type CustomProjectStatus =
  | 'Requested'
  | 'Quoted'
  | 'Approved'
  | 'Rejected'
  | 'In Progress'
  | 'Review'
  | 'Revision Requested'
  | 'Completed';

export const ALL_PROJECT_STATUSES: CustomProjectStatus[] = [
  'Requested',
  'Quoted',
  'Approved',
  'Rejected',
  'In Progress',
  'Review',
  'Revision Requested',
  'Completed',
];

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  sortOrder: number;
  active: boolean;
  updatedAt: string;
  productCount?: number;
}

export interface ProductSpec {
  label: string;
  value: string;
}

export interface Product {
  id: string;
  sku: string;
  title: string;
  slug: string;
  brand: string;
  categoryId: string;
  categoryName: string;
  description: string;
  priceInr: number;
  mrpInr: number;
  stock: number;
  rating: number;
  reviewCount: number;
  images: string[];
  variants: string[];
  highlights: string[];
  specifications: ProductSpec[];
  deliveryEstimate: string;
  featured: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  userId: string;
  authorName: string;
  rating: number;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  createdAt: string;
}

export interface CartItem {
  productId: string;
  quantity: number;
  selectedVariant?: string;
}

export interface ShippingAddress {
  fullName: string;
  phone: string;
  email?: string;
  street: string;
  city: string;
  state: string;
  pincode: string;
  landmark?: string;
}

export interface OrderItem {
  productId: string;
  sku: string;
  title: string;
  priceInr: number;
  mrpInr: number;
  quantity: number;
  selectedVariant?: string;
  image: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  idempotencyKey?: string;
  buyerId: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  shippingAddress: ShippingAddress;
  items: OrderItem[];
  subtotalInr: number;
  shippingFeeInr: number;
  totalInr: number;
  orderNote?: string;
  status: OrderStatus;
  whatsappUrl: string;
  whatsappMessage: string;
  whatsappOpenedAt?: string;
  whatsappConfirmed: boolean;
  cancellationReason?: string;
  cancelledBy?: 'buyer' | 'owner';
  cancelledAt?: string;
  receiptToken?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrivateFileRecord {
  id: string;
  projectId: string;
  buyerId: string;
  kind: 'reference' | 'deliverable';
  originalName: string;
  storedName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByRole: 'buyer' | 'owner';
  createdAt: string;
}

export interface RevisionEntry {
  id: string;
  notes: string;
  requestedBy: 'buyer' | 'owner';
  status: 'Open' | 'Resolved';
  createdAt: string;
}

export interface CustomProject {
  id: string;
  projectNumber: string;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone?: string;
  title: string;
  category: string;
  material: string;
  dimensions: string;
  description: string;
  targetDate?: string;
  status: CustomProjectStatus;
  quotePriceInr?: number;
  deliveryDate?: string;
  quoteNotes?: string;
  quotedAt?: string;
  paymentStatus: 'Unpaid' | 'Pending Verification' | 'Paid';
  paymentReference?: string;
  paidAt?: string;
  referenceFiles: PrivateFileRecord[];
  deliverableFiles: PrivateFileRecord[];
  revisions: RevisionEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  sourceType: 'order' | 'project';
  sourceId: string;
  referenceNumber: string;
  buyerId: string | null;
  customerName: string;
  amountInr: number;
  method: string;
  transactionRef?: string;
  status: 'Pending' | 'Paid' | 'Refunded';
  createdAt: string;
}

export interface StoreSettings {
  storeName: string;
  tagline: string;
  logoText: string;
  primaryColor: string;
  secondaryColor: string;
  whatsappNumber: string;
  whatsappBusinessName: string;
  contactEmail: string;
  supportPhone: string;
  businessAddress: string;
  freeShippingThresholdInr: number;
  shippingFeeInr: number;
  socialLinks: {
    instagram: string;
    youtube: string;
    linkedin: string;
  };
  currency: 'INR';
  domain: string;
  maintenanceMode: boolean;
  policies: {
    aboutSummary: string;
    privacySummary: string;
    termsSummary: string;
    shippingSummary: string;
    refundSummary: string;
  };
  updatedAt: string;
}

export interface BuyerProfile {
  id: string;
  email: string;
  displayName: string;
  phone?: string;
  defaultAddress?: ShippingAddress;
  wishlistIds?: string[];
  authProvider: 'password' | 'google';
  role: 'buyer';
  sessionVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoredBuyerRecord extends BuyerProfile {
  passwordHash?: string;
  passwordSalt?: string;
}

export interface OwnerAccount {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  passwordSalt: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  twoFactorSecret?: string;
  recoveryCodeHashes: string[];
  sessionVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface OwnerIdentity {
  id: string;
  email: string;
  displayName: string;
  role: 'owner';
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  authMethod: 'password' | 'google';
}

export interface AdminLog {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface ContactInquiry {
  id: string;
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  createdAt: string;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  subscribedAt: string;
}

export interface StoreDatabase {
  storeSettings: StoreSettings;
  ownerAccount: OwnerAccount | null;
  authorizedAdminEmails: string[];
  categories: Category[];
  products: Product[];
  reviews: ProductReview[];
  buyers: StoredBuyerRecord[];
  orders: Order[];
  customProjects: CustomProject[];
  payments: PaymentRecord[];
  adminLogs: AdminLog[];
  subscribers: NewsletterSubscriber[];
  contactMessages: ContactInquiry[];
}
