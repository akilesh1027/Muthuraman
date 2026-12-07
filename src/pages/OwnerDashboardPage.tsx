import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderKanban,
  LayoutDashboard,
  Lock,
  LogOut,
  MessageCircle,
  Package,
  Plus,
  Settings,
  ShoppingBag,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { BrandLogo } from '../components/BrandLogo';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import {
  buildBuyerThankYouWhatsAppUrl,
  formatInr,
  normalizeWhatsAppNumber,
} from '../shared/store';
import {
  ALL_ORDER_STATUSES,
  ALL_PROJECT_STATUSES,
  type AdminLog,
  type BuyerProfile,
  type Category,
  type ContactInquiry,
  type CustomProject,
  type CustomProjectStatus,
  type Order,
  type OrderStatus,
  type PaymentRecord,
  type PrivateFileRecord,
  type Product,
  type StoreSettings,
} from '../shared/types';
import { SafeImage } from '../components/SafeImage';

type OwnerTab =
  | 'overview'
  | 'orders'
  | 'projects'
  | 'products'
  | 'categories'
  | 'customers'
  | 'payments'
  | 'settings';

interface DashboardPayload {
  stats: {
    totalRevenueInr: number;
    totalOrders: number;
    activeOrdersCount: number;
    activeProjectsCount: number;
    totalProducts: number;
    lowStockCount: number;
    totalCustomers: number;
  };
  settings: StoreSettings;
  whatsappCloud?: {
    enabled: boolean;
    webhookVerifyConfigured: boolean;
    appSecretConfigured: boolean;
    ownerTemplateConfigured: boolean;
    buyerTemplateConfigured: boolean;
    apiVersion: string;
  };
  categories: Category[];
  products: Product[];
  orders: Order[];
  customProjects: CustomProject[];
  customers: (BuyerProfile & { orderCount: number; projectCount: number })[];
  payments: PaymentRecord[];
  contactMessages: ContactInquiry[];
  adminLogs: AdminLog[];
}

export function OwnerDashboardPage() {
  const { navigate, owner, buyer, authReady, logoutOwner, refreshStore, showToast } = useStore();
  const [tab, setTab] = useState<OwnerTab>('overview');
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);

  // Settings & Business WhatsApp form
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [whatsappBusinessName, setWhatsappBusinessName] = useState('');
  const [storeName, setStoreName] = useState('');
  const [tagline, setTagline] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [freeThreshold, setFreeThreshold] = useState(999);
  const [shippingFee, setShippingFee] = useState(79);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // 2FA & Password state
  const [twoFaEnabled, setTwoFaEnabled] = useState(false);
  const [twoFaSecret, setTwoFaSecret] = useState<string | null>(null);
  const [twoFaUri, setTwoFaUri] = useState<string | null>(null);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [disableTwoFaPassword, setDisableTwoFaPassword] = useState('');
  const [newRecoveryCodes, setNewRecoveryCodes] = useState<string[] | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Product editor state
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodTitle, setProdTitle] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodCategoryId, setProdCategoryId] = useState('');
  const [prodPrice, setProdPrice] = useState(999);
  const [prodMrp, setProdMrp] = useState(1299);
  const [prodStock, setProdStock] = useState(15);
  const [prodVariants, setProdVariants] = useState('Matte Charcoal');
  const [prodDesc, setProdDesc] = useState('');
  const [prodImageUrl, setProdImageUrl] = useState('/src/assets/images/product_desk_organizer_1796298114996.jpg');
  const [prodFeatured, setProdFeatured] = useState(false);

  // Category editor
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Project quote form map
  const [quoteMap, setQuoteMap] = useState<
    Record<string, { price: string; deliveryDate: string; notes: string }>
  >({});

  // Order ID whose buyer Thank-You WhatsApp banner / modal should display
  const [thankYouBannerOrderId, setThankYouBannerOrderId] = useState<string | null>(null);
  const [thankYouModalOrder, setThankYouModalOrder] = useState<Order | null>(null);

  useEffect(() => {
    if (!authReady) return;
    if (!owner) {
      if (buyer) {
        navigate('/access-denied');
      } else {
        navigate('/owner-login');
      }
    }
  }, [authReady, owner, buyer, navigate]);

  const loadDashboard = useCallback(async () => {
    if (!owner) return;
    setLoading(true);
    try {
      const res = await apiRequest<DashboardPayload>('/api/owner/dashboard', {
        authScope: 'owner',
      });
      setData(res);
      setWhatsappNumber(res.settings.whatsappNumber);
      setWhatsappBusinessName(res.settings.whatsappBusinessName);
      setStoreName(res.settings.storeName);
      setTagline(res.settings.tagline);
      setContactEmail(res.settings.contactEmail);
      setSupportPhone(res.settings.supportPhone);
      setBusinessAddress(res.settings.businessAddress);
      setFreeThreshold(res.settings.freeShippingThresholdInr);
      setShippingFee(res.settings.shippingFeeInr);
      setMaintenanceMode(res.settings.maintenanceMode);
      setTwoFaEnabled(owner.twoFactorEnabled);
      if (!prodCategoryId && res.categories[0]) {
        setProdCategoryId(res.categories[0].id);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load Owner Dashboard.');
    } finally {
      setLoading(false);
    }
  }, [owner, prodCategoryId, showToast]);

  useEffect(() => {
    if (owner) {
      void loadDashboard();
    }
  }, [owner, loadDashboard]);

  function launchBuyerThankYouWhatsAppSync(order: Order): boolean {
    const storeDisplay = data?.settings.storeName || 'Printoo.3D_27';
    const { url } = buildBuyerThankYouWhatsAppUrl(order, storeDisplay);
    if (!url) {
      showToast('Customer phone number is missing or invalid for WhatsApp.');
      return false;
    }
    setThankYouBannerOrderId(order.id);
    setThankYouModalOrder(order);
    try {
      const win = window.open(url, '_blank', 'noopener,noreferrer');
      return Boolean(win && !win.closed);
    } catch {
      return false;
    }
  }

  async function handleOrderStatusChange(
    orderId: string,
    status: OrderStatus,
    promptWhatsApp = false
  ) {
    const existingOrder = data?.orders.find((o) => o.id === orderId);
    const shouldPromptWhatsApp = promptWhatsApp || status === 'Confirmed';

    const cloudEnabled = Boolean(data?.whatsappCloud?.enabled);

    // Open WhatsApp synchronously within the user click gesture when Cloud API isn't configured
    let openedPopup = false;
    if (shouldPromptWhatsApp && existingOrder && !cloudEnabled) {
      openedPopup = launchBuyerThankYouWhatsAppSync({ ...existingOrder, status });
    }

    try {
      const res = await apiRequest<{
        order: Order;
        cloudNotification?: { attempted: boolean; sent: boolean; error?: string };
      }>(`/api/owner/orders/${orderId}/status`, {
        method: 'PATCH',
        authScope: 'owner',
        body: JSON.stringify({ status }),
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              orders: prev.orders.map((o) => (o.id === orderId ? res.order : o)),
            }
          : prev
      );
      if (shouldPromptWhatsApp) {
        if (res.cloudNotification?.sent) {
          showToast(
            `Order ${res.order.orderNumber} confirmed! Thank-You WhatsApp message automatically sent to ${res.order.customerName}.`
          );
        } else {
          setThankYouModalOrder(res.order);
          setThankYouBannerOrderId(res.order.id);
          showToast(
            openedPopup
              ? `Order ${res.order.orderNumber} confirmed! Press Send in WhatsApp to notify ${res.order.customerName}.`
              : `Order ${res.order.orderNumber} confirmed! Click "Open Buyer WhatsApp" in the popup to thank ${res.order.customerName}.`
          );
        }
      } else {
        showToast(`Order ${res.order.orderNumber} updated to ${status}.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update order status.');
    }
  }

  async function handleSendQuote(projectId: string) {
    const entry = quoteMap[projectId];
    if (!entry || !entry.price || !entry.deliveryDate) {
      showToast('Enter quote price (INR) and estimated delivery date.');
      return;
    }
    try {
      const res = await apiRequest<{ project: CustomProject }>(
        `/api/owner/projects/${projectId}/quote`,
        {
          method: 'POST',
          authScope: 'owner',
          body: JSON.stringify({
            quotePriceInr: Number(entry.price),
            deliveryDate: entry.deliveryDate,
            quoteNotes: entry.notes,
          }),
        }
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              customProjects: prev.customProjects.map((p) =>
                p.id === projectId ? res.project : p
              ),
            }
          : prev
      );
      showToast(`Quote sent for ${res.project.projectNumber}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send quote.');
    }
  }

  async function handleProjectStatusChange(
    projectId: string,
    status: CustomProjectStatus,
    resolveRevisions = false
  ) {
    try {
      const res = await apiRequest<{ project: CustomProject }>(
        `/api/owner/projects/${projectId}/status`,
        {
          method: 'PATCH',
          authScope: 'owner',
          body: JSON.stringify({ status, resolveRevisions }),
        }
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              customProjects: prev.customProjects.map((p) =>
                p.id === projectId ? res.project : p
              ),
            }
          : prev
      );
      showToast(`Project ${res.project.projectNumber} status updated.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update project status.');
    }
  }

  async function handleUploadDeliverable(projectId: string, files: FileList | null) {
    if (!files || files.length === 0) return;
    const form = new FormData();
    Array.from(files).forEach((f) => form.append('deliverables', f));
    try {
      const res = await apiRequest<{ project: CustomProject }>(
        `/api/owner/projects/${projectId}/deliverables`,
        {
          method: 'POST',
          authScope: 'owner',
          body: form,
        }
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              customProjects: prev.customProjects.map((p) =>
                p.id === projectId ? res.project : p
              ),
            }
          : prev
      );
      showToast('Final 3D deliverable uploaded to private project storage.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to upload deliverable.');
    }
  }

  async function handleAccessPrivateFile(file: PrivateFileRecord) {
    try {
      const res = await apiRequest<{ url: string }>(`/api/files/${file.id}/signed-url`, {
        method: 'POST',
        authScope: 'owner',
      });
      const a = document.createElement('a');
      a.href = res.url;
      a.download = file.originalName;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to open private file.');
    }
  }

  async function handleUploadProductImage(files: FileList | null) {
    if (!files || files.length === 0) return;
    const form = new FormData();
    Array.from(files).forEach((f) => form.append('images', f));
    try {
      const res = await apiRequest<{ urls: string[] }>('/api/owner/upload-image', {
        method: 'POST',
        authScope: 'owner',
        body: form,
      });
      if (res.urls[0]) setProdImageUrl(res.urls[0]);
      showToast('Product image uploaded.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Image upload failed.');
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      title: prodTitle,
      sku: prodSku || undefined,
      categoryId: prodCategoryId,
      priceInr: Number(prodPrice),
      mrpInr: Number(prodMrp),
      stock: Number(prodStock),
      variants: prodVariants
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
      description: prodDesc || prodTitle,
      images: [prodImageUrl],
      featured: prodFeatured,
      active: true,
    };

    try {
      if (editingProductId) {
        await apiRequest(`/api/owner/products/${editingProductId}`, {
          method: 'PUT',
          authScope: 'owner',
          body: JSON.stringify(payload),
        });
        showToast('Product updated.');
      } else {
        await apiRequest('/api/owner/products', {
          method: 'POST',
          authScope: 'owner',
          body: JSON.stringify(payload),
        });
        showToast('Product added to catalog.');
      }
      setEditingProductId(null);
      setProdTitle('');
      setProdSku('');
      setProdDesc('');
      await Promise.all([loadDashboard(), refreshStore()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save product.');
    }
  }

  async function handleDeleteProduct(id: string) {
    try {
      await apiRequest(`/api/owner/products/${id}`, {
        method: 'DELETE',
        authScope: 'owner',
      });
      showToast('Product removed.');
      await Promise.all([loadDashboard(), refreshStore()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete product.');
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/owner/categories', {
        method: 'POST',
        authScope: 'owner',
        body: JSON.stringify({ name: catName, description: catDesc }),
      });
      setCatName('');
      setCatDesc('');
      showToast('Category added.');
      await Promise.all([loadDashboard(), refreshStore()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create category.');
    }
  }

  async function handleDeleteCategory(id: string) {
    try {
      await apiRequest(`/api/owner/categories/${id}`, {
        method: 'DELETE',
        authScope: 'owner',
      });
      showToast('Category deleted.');
      await Promise.all([loadDashboard(), refreshStore()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete category.');
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const normalizedWa = normalizeWhatsAppNumber(whatsappNumber);
    if (!normalizedWa) {
      showToast('Enter a valid Business WhatsApp number with country code (e.g. 919025394907).');
      return;
    }
    setSavingSettings(true);
    try {
      await apiRequest('/api/owner/settings', {
        method: 'PUT',
        authScope: 'owner',
        body: JSON.stringify({
          whatsappNumber: normalizedWa,
          whatsappBusinessName,
          storeName,
          tagline,
          contactEmail,
          supportPhone,
          businessAddress,
          freeShippingThresholdInr: Number(freeThreshold),
          shippingFeeInr: Number(shippingFee),
          maintenanceMode,
        }),
      });
      setWhatsappNumber(normalizedWa);
      await Promise.all([loadDashboard(), refreshStore()]);
      showToast(`Store settings saved. Customer orders now route to wa.me/${normalizedWa}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleInit2FA() {
    try {
      const res = await apiRequest<{ secret: string; otpauthUri: string }>(
        '/api/owner/security/2fa/init',
        { method: 'POST', authScope: 'owner' }
      );
      setTwoFaSecret(res.secret);
      setTwoFaUri(res.otpauthUri);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to initialize 2FA.');
    }
  }

  async function handleEnable2FA(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest<{ twoFactorEnabled: boolean; recoveryCodes: string[] }>(
        '/api/owner/security/2fa/enable',
        {
          method: 'POST',
          authScope: 'owner',
          body: JSON.stringify({ code: twoFaCode }),
        }
      );
      setTwoFaEnabled(res.twoFactorEnabled);
      setNewRecoveryCodes(res.recoveryCodes);
      setTwoFaSecret(null);
      setTwoFaUri(null);
      setTwoFaCode('');
      showToast('Two-factor authentication enabled.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid authenticator code.');
    }
  }

  async function handleDisable2FA(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/owner/security/2fa/disable', {
        method: 'POST',
        authScope: 'owner',
        body: JSON.stringify({ password: disableTwoFaPassword }),
      });
      setTwoFaEnabled(false);
      setDisableTwoFaPassword('');
      showToast('Two-factor authentication disabled.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to disable 2FA.');
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/owner/security/change-password', {
        method: 'POST',
        authScope: 'owner',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      showToast('Owner password updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to change password.');
    }
  }

  if (!authReady || !owner) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-gray-500">
        Verifying owner session...
      </div>
    );
  }

  const normalizedPreview = normalizeWhatsAppNumber(whatsappNumber);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-gray-200">
        <div className="flex items-center gap-3.5">
          <BrandLogo variant="circle" className="w-12 h-12 shrink-0 border border-gray-200 shadow-xs" />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#F97316]">
              Owner Control Center · {owner.email}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#111827] mt-0.5">
              {data?.settings.storeName || 'Printoo.3D_27'} Owner Dashboard
            </h1>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void logoutOwner().then(() => navigate('/owner-login'))}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-gray-700 border border-gray-300 hover:border-[#111827] rounded-lg cursor-pointer self-start"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        {(
          [
            { id: 'overview', label: 'Overview', icon: LayoutDashboard },
            { id: 'orders', label: `Orders (${data?.orders.length ?? 0})`, icon: Package },
            { id: 'projects', label: `Custom 3D (${data?.customProjects.length ?? 0})`, icon: FolderKanban },
            { id: 'products', label: `Products (${data?.products.length ?? 0})`, icon: ShoppingBag },
            { id: 'categories', label: 'Categories', icon: Plus },
            { id: 'customers', label: `Customers (${data?.customers.length ?? 0})`, icon: Users },
            { id: 'payments', label: 'Payments & Inquiries', icon: Lock },
            { id: 'settings', label: 'WhatsApp & Settings', icon: Settings },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                active
                  ? 'bg-[#111827] text-white'
                  : 'text-gray-600 hover:text-[#111827] hover:bg-gray-100'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {loading || !data ? (
        <p className="text-sm text-gray-500">Loading store telemetry...</p>
      ) : (
        <>
          {/* OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-8">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="border border-gray-200 rounded-xl p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                    Total Order Volume
                  </p>
                  <p className="font-display text-2xl font-bold text-[#111827] mt-1 tabular-nums">
                    {formatInr(data.stats.totalRevenueInr)}
                  </p>
                </div>
                <div className="border border-gray-200 rounded-xl p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                    Active Orders
                  </p>
                  <p className="font-display text-2xl font-bold text-[#111827] mt-1 tabular-nums">
                    {data.stats.activeOrdersCount} / {data.stats.totalOrders}
                  </p>
                </div>
                <div className="border border-gray-200 rounded-xl p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                    Custom 3D Projects
                  </p>
                  <p className="font-display text-2xl font-bold text-[#111827] mt-1 tabular-nums">
                    {data.stats.activeProjectsCount} Active
                  </p>
                </div>
                <div className="border border-gray-200 rounded-xl p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                    Registered Customers
                  </p>
                  <p className="font-display text-2xl font-bold text-[#111827] mt-1 tabular-nums">
                    {data.stats.totalCustomers}
                  </p>
                </div>
              </div>

              <div className="border border-gray-200 rounded-xl p-6 bg-gray-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 uppercase tracking-wider">
                    <MessageCircle className="w-4 h-4" /> Business WhatsApp Order Routing Active
                  </div>
                  <p className="text-sm text-[#111827]">
                    All customer Place Order clicks open{' '}
                    <code className="px-1.5 py-0.5 bg-white border border-gray-200 rounded font-mono text-xs">
                      https://wa.me/{data.settings.whatsappNumber}
                    </code>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('settings')}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer shrink-0"
                >
                  Change Business WhatsApp
                </button>
              </div>

              {/* Clean End-to-End Order Architecture */}
              <div className="border border-gray-200 rounded-xl p-6 space-y-4">
                <div>
                  <h2 className="font-display text-base font-bold text-[#111827]">
                    Store &amp; WhatsApp Order Architecture
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Every order follows a strict 3-stage verified workflow between buyer, database, and owner WhatsApp.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-1.5">
                    <p className="font-bold text-[#F97316] uppercase tracking-wider">1 · Checkout &amp; Save</p>
                    <p className="font-semibold text-[#111827]">Server-Verified Order</p>
                    <p className="text-gray-600 leading-relaxed">
                      Prices and delivery are computed on the server, saved in the database, and opened in WhatsApp with a clean order summary to your Business Number.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-1.5">
                    <p className="font-bold text-[#16A34A] uppercase tracking-wider">2 · Owner Review</p>
                    <p className="font-semibold text-[#111827]">One-Click Acceptance</p>
                    <p className="text-gray-600 leading-relaxed">
                      Open the Orders tab and click <strong>Accept &amp; Thank on WhatsApp</strong> (or configure Meta Cloud API for in-chat WhatsApp buttons).
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-1.5">
                    <p className="font-bold text-[#111827] uppercase tracking-wider">3 · Buyer Confirmation</p>
                    <p className="font-semibold text-[#111827]">Thank-You &amp; Live Tracking</p>
                    <p className="text-gray-600 leading-relaxed">
                      Launches the pre-filled Thank-You WhatsApp chat to the buyer and updates their live 5-step tracker on <strong>My Orders</strong>.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ORDERS */}
          {tab === 'orders' && (
            <div className="space-y-4">
              {data.orders.length === 0 ? (
                <p className="text-sm text-gray-500">No customer orders yet.</p>
              ) : (
                data.orders.map((order) => {
                  const buyerWa = buildBuyerThankYouWhatsAppUrl(
                    order,
                    data.settings.storeName || 'Printoo.3D_27'
                  );
                  return (
                    <div key={order.id} className="border border-gray-200 rounded-xl p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100">
                        <div>
                          <span className="font-display font-bold text-[#111827]">
                            {order.orderNumber}
                          </span>
                          <span className="text-xs text-gray-500 ml-2">
                            {order.customerName} · {order.customerPhone} ·{' '}
                            {new Date(order.createdAt).toLocaleString('en-IN')}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {(order.status === 'Order Placed' ||
                            order.status === 'Awaiting WhatsApp Confirmation') && (
                            <button
                              type="button"
                              onClick={() => void handleOrderStatusChange(order.id, 'Confirmed', true)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg cursor-pointer"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>Accept &amp; Thank on WhatsApp</span>
                            </button>
                          )}

                          {order.status !== 'Cancelled' &&
                            order.status !== 'Order Placed' &&
                            order.status !== 'Awaiting WhatsApp Confirmation' &&
                            buyerWa.url && (
                              <a
                                href={buyerWa.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>Thank Buyer on WhatsApp</span>
                              </a>
                            )}

                          <label className="text-xs font-semibold text-gray-500 ml-1">Status:</label>
                          <select
                            value={order.status}
                            onChange={(e) =>
                              void handleOrderStatusChange(order.id, e.target.value as OrderStatus)
                            }
                            className="px-3 py-1.5 text-xs font-semibold border border-gray-300 rounded-lg bg-white"
                          >
                            {ALL_ORDER_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {thankYouBannerOrderId === order.id && buyerWa.url && (
                        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
                          <span>
                            Order confirmed! Send the Thank-You message to{' '}
                            <strong>{order.customerName}</strong> ({order.customerPhone}):
                          </span>
                          <div className="flex items-center gap-2">
                            <a
                              href={buyerWa.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-1.5 font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-md"
                            >
                              Open Buyer WhatsApp
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard
                                  .writeText(buyerWa.message)
                                  .then(() => showToast('Thank-You message copied.'));
                              }}
                              className="px-3 py-1.5 font-semibold text-emerald-900 bg-white border border-emerald-300 rounded-md cursor-pointer"
                            >
                              Copy Thank-You
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm">
                        <div className="space-y-2.5">
                          {order.items.map((item, idx) => (
                            <div key={item.productId + idx} className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <SafeImage
                                  src={item.image}
                                  alt={item.title}
                                  className="w-12 h-12 rounded-lg object-cover border border-gray-200 shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="font-medium text-[#111827] truncate">{item.title}</p>
                                  <p className="text-xs text-gray-500">
                                    Qty {item.quantity}
                                    {item.selectedVariant ? ` · ${item.selectedVariant}` : ''}
                                  </p>
                                </div>
                              </div>
                              <span className="tabular-nums font-semibold text-[#111827] shrink-0">
                                {formatInr(item.priceInr * item.quantity)}
                              </span>
                            </div>
                          ))}
                          <div className="pt-2.5 border-t border-gray-100 space-y-1 text-xs">
                            <div className="flex justify-between text-gray-600">
                              <span>Subtotal</span>
                              <span className="tabular-nums">{formatInr(order.subtotalInr)}</span>
                            </div>
                            <div className="flex justify-between text-gray-600">
                              <span>Delivery</span>
                              <span className="tabular-nums">
                                {order.shippingFeeInr === 0 ? 'FREE' : formatInr(order.shippingFeeInr)}
                              </span>
                            </div>
                            <div className="flex justify-between font-bold text-sm text-[#111827] pt-1">
                              <span>Total Payable</span>
                              <span className="tabular-nums">{formatInr(order.totalInr)}</span>
                            </div>
                          </div>
                        </div>
                        <div className="text-xs text-gray-600 space-y-1.5 bg-gray-50 rounded-xl p-3.5 border border-gray-100">
                          <p>
                            <strong>Address:</strong> {order.shippingAddress.street},{' '}
                            {order.shippingAddress.city}, {order.shippingAddress.state} -{' '}
                            {order.shippingAddress.pincode}
                          </p>
                          {order.orderNote && (
                            <p>
                              <strong>Note:</strong> {order.orderNote}
                            </p>
                          )}
                          <p>
                            <strong>WhatsApp Confirmed:</strong>{' '}
                            {order.whatsappConfirmed ? 'Yes' : 'Awaiting Confirmation'}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* CUSTOM 3D PROJECTS */}
          {tab === 'projects' && (
            <div className="space-y-4">
              {data.customProjects.length === 0 ? (
                <p className="text-sm text-gray-500">No custom 3D modelling requests yet.</p>
              ) : (
                data.customProjects.map((proj) => {
                  const qEntry = quoteMap[proj.id] || {
                    price: proj.quotePriceInr ? String(proj.quotePriceInr) : '',
                    deliveryDate: proj.deliveryDate || '',
                    notes: proj.quoteNotes || '',
                  };
                  return (
                    <div key={proj.id} className="border border-gray-200 rounded-xl p-5 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-gray-100">
                        <div>
                          <p className="text-xs text-gray-500">
                            {proj.projectNumber} · Customer: {proj.buyerName} ({proj.buyerEmail})
                          </p>
                          <h3 className="font-display text-lg font-bold text-[#111827]">
                            {proj.title}
                          </h3>
                          <p className="text-xs text-gray-600">
                            {proj.category} · {proj.material} · {proj.dimensions}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            value={proj.status}
                            onChange={(e) =>
                              void handleProjectStatusChange(
                                proj.id,
                                e.target.value as CustomProjectStatus,
                                true
                              )
                            }
                            className="px-3 py-1.5 text-xs font-semibold border border-gray-300 rounded-lg bg-white"
                          >
                            {ALL_PROJECT_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <p className="text-sm text-gray-600">{proj.description}</p>

                      {/* Quotation Form */}
                      <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                        <div>
                          <label className="text-xs font-semibold text-gray-600 block mb-1">
                            Quote Price (₹)
                          </label>
                          <input
                            type="number"
                            value={qEntry.price}
                            onChange={(e) =>
                              setQuoteMap((prev) => ({
                                ...prev,
                                [proj.id]: { ...qEntry, price: e.target.value },
                              }))
                            }
                            className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-semibold text-gray-600 block mb-1">
                            Delivery Date
                          </label>
                          <input
                            type="date"
                            value={qEntry.deliveryDate}
                            onChange={(e) =>
                              setQuoteMap((prev) => ({
                                ...prev,
                                [proj.id]: { ...qEntry, deliveryDate: e.target.value },
                              }))
                            }
                            className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-semibold text-gray-600 block mb-1">
                            Quote Notes
                          </label>
                          <input
                            type="text"
                            value={qEntry.notes}
                            onChange={(e) =>
                              setQuoteMap((prev) => ({
                                ...prev,
                                [proj.id]: { ...qEntry, notes: e.target.value },
                              }))
                            }
                            placeholder="Includes 1 revision"
                            className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded-lg bg-white"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleSendQuote(proj.id)}
                          className="px-4 py-2 text-xs font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer"
                        >
                          Send / Update Quote
                        </button>
                      </div>

                      {/* Private Files */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold text-gray-500 uppercase">
                            Customer Reference Files ({proj.referenceFiles.length})
                          </p>
                          {proj.referenceFiles.map((file) => (
                            <button
                              key={file.id}
                              type="button"
                              onClick={() => void handleAccessPrivateFile(file)}
                              className="w-full flex items-center justify-between px-3 py-2 text-xs border border-gray-200 rounded-lg hover:border-[#111827] cursor-pointer"
                            >
                              <span className="truncate">{file.originalName}</span>
                              <Download className="w-3.5 h-3.5 shrink-0" />
                            </button>
                          ))}
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-semibold text-gray-500 uppercase">
                              Final 3D Deliverables ({proj.deliverableFiles.length})
                            </p>
                            <label className="inline-flex items-center gap-1 text-xs font-semibold text-[#F97316] cursor-pointer hover:underline">
                              <Upload className="w-3.5 h-3.5" />
                              <span>Upload Deliverables</span>
                              <input
                                type="file"
                                multiple
                                accept=".stl,.obj,.3mf,.glb,.gltf,.zip,.pdf,.png,.jpg,.jpeg,.webp"
                                onChange={(e) => void handleUploadDeliverable(proj.id, e.target.files)}
                                className="hidden"
                              />
                            </label>
                          </div>
                          {proj.deliverableFiles.map((file) => (
                            <button
                              key={file.id}
                              type="button"
                              onClick={() => void handleAccessPrivateFile(file)}
                              className="w-full flex items-center justify-between px-3 py-2 text-xs border border-emerald-200 bg-emerald-50 rounded-lg cursor-pointer"
                            >
                              <span className="truncate">{file.originalName}</span>
                              <Download className="w-3.5 h-3.5 shrink-0" />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* PRODUCTS */}
          {tab === 'products' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <form
                onSubmit={handleSaveProduct}
                className="lg:col-span-5 border border-gray-200 rounded-xl p-5 space-y-3.5 bg-gray-50"
              >
                <h2 className="font-display text-base font-bold text-[#111827]">
                  {editingProductId ? 'Edit Product' : 'Add New Product'}
                </h2>
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">Title *</label>
                  <input
                    type="text"
                    required
                    value={prodTitle}
                    onChange={(e) => setProdTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-gray-700 block mb-1">Category *</label>
                    <select
                      value={prodCategoryId}
                      onChange={(e) => setProdCategoryId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                    >
                      {data.categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-700 block mb-1">SKU</label>
                    <input
                      type="text"
                      value={prodSku}
                      onChange={(e) => setProdSku(e.target.value)}
                      placeholder="Auto"
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-gray-700 block mb-1">Price (₹)</label>
                    <input
                      type="number"
                      required
                      min={1}
                      value={prodPrice}
                      onChange={(e) => setProdPrice(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-700 block mb-1">MRP (₹)</label>
                    <input
                      type="number"
                      required
                      min={1}
                      value={prodMrp}
                      onChange={(e) => setProdMrp(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-700 block mb-1">Stock</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={prodStock}
                      onChange={(e) => setProdStock(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">
                    Variants (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={prodVariants}
                    onChange={(e) => setProdVariants(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">Image URL or Upload</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={prodImageUrl}
                      onChange={(e) => setProdImageUrl(e.target.value)}
                      className="flex-1 px-3 py-2 text-xs border border-gray-300 rounded-lg bg-white"
                    />
                    <label className="px-3 py-2 text-xs font-semibold border border-gray-300 rounded-lg bg-white cursor-pointer hover:border-[#111827]">
                      Upload
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp"
                        onChange={(e) => void handleUploadProductImage(e.target.files)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">Description</label>
                  <textarea
                    rows={3}
                    value={prodDesc}
                    onChange={(e) => setProdDesc(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prodFeatured}
                    onChange={(e) => setProdFeatured(e.target.checked)}
                  />
                  <span>Featured on Home Page</span>
                </label>

                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex-1 py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer"
                  >
                    {editingProductId ? 'Update Product' : 'Create Product'}
                  </button>
                  {editingProductId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProductId(null);
                        setProdTitle('');
                        setProdDesc('');
                      }}
                      className="px-4 py-2.5 text-sm font-semibold border border-gray-300 rounded-lg cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>

              <div className="lg:col-span-7 space-y-3">
                {data.products.map((prod) => (
                  <div
                    key={prod.id}
                    className="border border-gray-200 rounded-xl p-4 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <SafeImage
                        src={prod.images[0]}
                        alt={prod.title}
                        className="w-14 h-14 rounded-lg object-cover border border-gray-200 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-[#111827] truncate">{prod.title}</p>
                        <p className="text-xs text-gray-500 tabular-nums">
                          {formatInr(prod.priceInr)} · Stock {prod.stock} · {prod.categoryName}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProductId(prod.id);
                          setProdTitle(prod.title);
                          setProdSku(prod.sku);
                          setProdCategoryId(prod.categoryId);
                          setProdPrice(prod.priceInr);
                          setProdMrp(prod.mrpInr);
                          setProdStock(prod.stock);
                          setProdVariants(prod.variants.join(', '));
                          setProdDesc(prod.description);
                          setProdImageUrl(prod.images[0] || '');
                          setProdFeatured(prod.featured);
                        }}
                        className="px-3 py-1.5 text-xs font-semibold border border-gray-300 rounded-lg cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteProduct(prod.id)}
                        className="p-1.5 text-gray-400 hover:text-red-600 cursor-pointer"
                        aria-label="Delete product"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* CATEGORIES */}
          {tab === 'categories' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
              <form
                onSubmit={handleCreateCategory}
                className="md:col-span-5 border border-gray-200 rounded-xl p-5 bg-gray-50 space-y-3"
              >
                <h2 className="font-display text-base font-bold text-[#111827]">Add Category</h2>
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Category Name"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                />
                <textarea
                  rows={2}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  placeholder="Short description"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer"
                >
                  Add Category
                </button>
              </form>

              <div className="md:col-span-7 space-y-3">
                {data.categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="border border-gray-200 rounded-xl p-4 flex items-center justify-between"
                  >
                    <div>
                      <p className="font-semibold text-sm text-[#111827]">{cat.name}</p>
                      <p className="text-xs text-gray-500">{cat.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCategory(cat.id)}
                      className="p-2 text-gray-400 hover:text-red-600 cursor-pointer"
                      aria-label="Delete category"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* CUSTOMERS */}
          {tab === 'customers' && (
            <div className="border border-gray-200 rounded-xl overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Orders</th>
                    <th className="px-4 py-3">Custom 3D</th>
                    <th className="px-4 py-3">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.customers.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-3 font-medium text-[#111827]">{c.displayName}</td>
                      <td className="px-4 py-3 text-gray-600">{c.email}</td>
                      <td className="px-4 py-3 text-gray-600">{c.phone || '—'}</td>
                      <td className="px-4 py-3 tabular-nums">{c.orderCount}</td>
                      <td className="px-4 py-3 tabular-nums">{c.projectCount}</td>
                      <td className="px-4 py-3 text-xs text-gray-500">
                        {new Date(c.createdAt).toLocaleDateString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* PAYMENTS & INQUIRIES */}
          {tab === 'payments' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="border border-gray-200 rounded-xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold text-[#111827]">
                  Payment &amp; Order Ledger ({data.payments.length})
                </h2>
                {data.payments.slice(0, 20).map((pay) => (
                  <div
                    key={pay.id}
                    className="py-2.5 border-b border-gray-100 flex items-center justify-between text-sm"
                  >
                    <div>
                      <p className="font-medium text-[#111827]">
                        {pay.referenceNumber} · {pay.customerName}
                      </p>
                      <p className="text-xs text-gray-500">
                        {pay.method} {pay.transactionRef ? `· ${pay.transactionRef}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-[#111827] tabular-nums">
                        {formatInr(pay.amountInr)}
                      </p>
                      <p className="text-xs text-gray-500">{pay.status}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="border border-gray-200 rounded-xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold text-[#111827]">
                  Contact Inquiries ({data.contactMessages.length})
                </h2>
                {data.contactMessages.length === 0 ? (
                  <p className="text-sm text-gray-500">No messages received yet.</p>
                ) : (
                  data.contactMessages.map((msg) => (
                    <div key={msg.id} className="p-3.5 rounded-lg bg-gray-50 border border-gray-200 space-y-1">
                      <p className="text-sm font-semibold text-[#111827]">
                        {msg.subject} — {msg.name}
                      </p>
                      <p className="text-xs text-gray-500">
                        {msg.email} {msg.phone ? `· ${msg.phone}` : ''}
                      </p>
                      <p className="text-xs text-gray-700 pt-1">{msg.message}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* SETTINGS & SECURITY (WHATSAPP CONFIG + 2FA + PASSWORD + LOGS) */}
          {tab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <form
                onSubmit={handleSaveSettings}
                className="lg:col-span-7 border border-gray-200 rounded-xl p-6 space-y-5"
              >
                <div className="space-y-1 pb-3 border-b border-gray-100">
                  <h2 className="font-display text-lg font-bold text-[#111827]">
                    Business WhatsApp Number &amp; Store Settings
                  </h2>
                  <p className="text-xs text-gray-600">
                    All customer orders placed on the website will open a WhatsApp chat directly to your configured Business WhatsApp Number.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
                  <label className="text-xs font-bold uppercase tracking-wider text-emerald-900 block">
                    Business WhatsApp Number (Country Code + Digits, e.g. 91XXXXXXXXXX) *
                  </label>
                  <input
                    type="text"
                    required
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    placeholder="919025394907"
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-emerald-300 rounded-lg bg-white"
                  />
                  <p className="text-xs text-emerald-800">
                    No <code>+</code>, spaces, or hyphens. For India use <code>91XXXXXXXXXX</code>.
                    {normalizedPreview ? (
                      <>
                        {' '}
                        Active checkout target:{' '}
                        <strong className="font-mono">https://wa.me/{normalizedPreview}</strong>
                      </>
                    ) : (
                      <span className="text-red-700 font-semibold">
                        {' '}
                        Please enter 10–15 digits with country code.
                      </span>
                    )}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#111827]">
                      WhatsApp Business Cloud API (Optional Auto-Send &amp; Interactive Buttons)
                    </p>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-md ${
                        data.whatsappCloud?.enabled
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-gray-200 text-gray-700'
                      }`}
                    >
                      {data.whatsappCloud?.enabled ? 'Cloud API Connected' : 'Click-to-Chat Mode'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    {data.whatsappCloud?.enabled
                      ? 'Interactive Accept/Decline buttons are sent to your Business WhatsApp on every order, and accepting automatically sends the Thank-You message to the buyer.'
                      : 'Every customer order includes a direct Accept Order link to confirm and open the buyer Thank-You chat in one tap. To enable background interactive WhatsApp buttons like Bombay Shaving Company, configure Meta WhatsApp Cloud API secrets on the server and point Meta Webhooks to:'}
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] font-mono text-gray-800 truncate">
                      {typeof window !== 'undefined'
                        ? `${window.location.origin}/api/webhooks/whatsapp`
                        : '/api/webhooks/whatsapp'}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        const webhookUrl = `${window.location.origin}/api/webhooks/whatsapp`;
                        void navigator.clipboard
                          .writeText(webhookUrl)
                          .then(() => showToast('Webhook URL copied.'));
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-[#111827] bg-white border border-gray-300 hover:border-[#111827] rounded-lg cursor-pointer shrink-0"
                    >
                      Copy URL
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-gray-700 block mb-1">
                      Store Name
                    </label>
                    <input
                      type="text"
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-700 block mb-1">
                      WhatsApp Business Display Name
                    </label>
                    <input
                      type="text"
                      value={whatsappBusinessName}
                      onChange={(e) => setWhatsappBusinessName(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">Tagline</label>
                  <input
                    type="text"
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-gray-700 block mb-1">
                      Support Email
                    </label>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-700 block mb-1">
                      Support Phone Display
                    </label>
                    <input
                      type="text"
                      value={supportPhone}
                      onChange={(e) => setSupportPhone(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">
                    Studio Address
                  </label>
                  <input
                    type="text"
                    value={businessAddress}
                    onChange={(e) => setBusinessAddress(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-gray-700 block mb-1">
                      Free Delivery Threshold (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={freeThreshold}
                      onChange={(e) => setFreeThreshold(Number(e.target.value))}
                      className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-700 block mb-1">
                      Standard Delivery Charge (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={shippingFee}
                      onChange={(e) => setShippingFee(Number(e.target.value))}
                      className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg tabular-nums"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={maintenanceMode}
                    onChange={(e) => setMaintenanceMode(e.target.checked)}
                  />
                  <span>Pause Retail Checkout (Maintenance Mode)</span>
                </label>

                <button
                  type="submit"
                  disabled={savingSettings}
                  className="w-full py-3 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer"
                >
                  {savingSettings ? 'Saving Settings...' : 'Save Business WhatsApp & Store Settings'}
                </button>
              </form>

              <div className="lg:col-span-5 space-y-6">
                {/* 2FA */}
                <div className="border border-gray-200 rounded-xl p-5 space-y-4">
                  <h3 className="font-display text-base font-bold text-[#111827]">
                    Two-Factor Authentication (TOTP)
                  </h3>
                  <p className="text-xs text-gray-600">
                    Status: <strong>{twoFaEnabled ? 'Enabled' : 'Disabled'}</strong>
                  </p>

                  {newRecoveryCodes && (
                    <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
                      <p className="text-xs font-semibold text-amber-900">
                        New Backup Recovery Codes (save immediately):
                      </p>
                      <div className="grid grid-cols-2 gap-1.5 font-mono text-xs">
                        {newRecoveryCodes.map((c) => (
                          <div key={c} className="bg-white px-2 py-1 rounded border border-amber-200 text-center">
                            {c}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {!twoFaEnabled ? (
                    !twoFaSecret ? (
                      <button
                        type="button"
                        onClick={() => void handleInit2FA()}
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                      >
                        Set Up Authenticator App (2FA)
                      </button>
                    ) : (
                      <form onSubmit={handleEnable2FA} className="space-y-3">
                        <p className="text-xs text-gray-600">
                          Add this secret key to Google Authenticator or Authy:
                        </p>
                        <code className="block p-2.5 bg-gray-100 rounded text-xs font-mono break-all">
                          {twoFaSecret}
                        </code>
                        {twoFaUri && (
                          <p className="text-[11px] text-gray-500 break-all">{twoFaUri}</p>
                        )}
                        <input
                          type="text"
                          required
                          maxLength={6}
                          value={twoFaCode}
                          onChange={(e) => setTwoFaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="Enter 6-digit code"
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg font-mono"
                        />
                        <button
                          type="submit"
                          className="w-full py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg cursor-pointer"
                        >
                          Verify &amp; Enable 2FA
                        </button>
                      </form>
                    )
                  ) : (
                    <form onSubmit={handleDisable2FA} className="space-y-2.5">
                      <input
                        type="password"
                        required
                        value={disableTwoFaPassword}
                        onChange={(e) => setDisableTwoFaPassword(e.target.value)}
                        placeholder="Confirm owner password to disable 2FA"
                        className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 text-xs font-semibold text-red-600 border border-red-200 rounded-lg cursor-pointer"
                      >
                        Disable 2FA
                      </button>
                    </form>
                  )}
                </div>

                {/* Change Password */}
                <form
                  onSubmit={handleChangePassword}
                  className="border border-gray-200 rounded-xl p-5 space-y-3"
                >
                  <h3 className="font-display text-base font-bold text-[#111827]">
                    Change Owner Password
                  </h3>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current Password"
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New Password (8+ characters)"
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer"
                  >
                    Update Password
                  </button>
                </form>

                {/* Security Audit Logs */}
                <div className="border border-gray-200 rounded-xl p-5 space-y-2">
                  <h3 className="font-display text-base font-bold text-[#111827]">
                    Recent Owner Audit Logs
                  </h3>
                  <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
                    {data.adminLogs.slice(0, 15).map((log) => (
                      <div key={log.id} className="pb-2 border-b border-gray-100">
                        <p className="font-semibold text-[#111827]">{log.action}</p>
                        <p className="text-gray-600">{log.summary}</p>
                        <p className="text-gray-400">
                          {new Date(log.createdAt).toLocaleString('en-IN')}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Thank-You / Order Acceptance WhatsApp Modal */}
      {thankYouModalOrder && (() => {
        const buyerWa = buildBuyerThankYouWhatsAppUrl(
          thankYouModalOrder,
          data?.settings.storeName || 'Printoo.3D_27'
        );
        return (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-gray-200 max-w-lg w-full p-6 space-y-4 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-[#16A34A] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                      Order Accepted · {thankYouModalOrder.orderNumber}
                    </p>
                    <h2 className="font-display text-lg font-bold text-[#111827]">
                      Send Thank-You Message to Buyer
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setThankYouModalOrder(null)}
                  className="p-1.5 text-gray-400 hover:text-[#111827] rounded-lg cursor-pointer"
                  aria-label="Close popup"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-gray-600">
                Recipient: <strong>{thankYouModalOrder.customerName}</strong> (
                <span className="font-mono">
                  {buyerWa.recipientNumber || thankYouModalOrder.customerPhone}
                </span>
                ). WhatsApp requires clicking <strong>Send</strong> manually once the chat opens.
              </p>

              <pre className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-700 whitespace-pre-wrap font-mono max-h-56 overflow-y-auto">
                {buyerWa.message}
              </pre>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      .writeText(buyerWa.message)
                      .then(() => showToast('Thank-You message copied.'));
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#111827] border border-gray-300 hover:border-[#111827] rounded-lg cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Thank-You</span>
                </button>
                {buyerWa.url && (
                  <a
                    href={buyerWa.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Open Buyer WhatsApp</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
