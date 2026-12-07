import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  MapPin,
  MessageCircle,
  Package,
  Printer,
  Receipt,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { SafeImage } from '../components/SafeImage';
import { BrandLogo } from '../components/BrandLogo';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { canCancelOrder, formatInr } from '../shared/store';
import type { Order, OrderStatus } from '../shared/types';

interface OrderSuccessPageProps {
  orderNumberProp?: string;
}

const ORDER_STEPS: { key: string; label: string }[] = [
  { key: 'placed', label: 'Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'packed', label: 'Packed' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'delivered', label: 'Delivered' },
];

function getStepIndex(status: OrderStatus): number {
  switch (status) {
    case 'Order Placed':
    case 'Awaiting WhatsApp Confirmation':
      return 0;
    case 'Confirmed':
      return 1;
    case 'Packed':
      return 2;
    case 'Shipped':
    case 'Out for Delivery':
      return 3;
    case 'Delivered':
      return 4;
    default:
      return -1;
  }
}

export function OrderSuccessPage({ orderNumberProp }: OrderSuccessPageProps) {
  const {
    route,
    lastOrderResult,
    setLastOrderResult,
    buyer,
    owner,
    navigate,
    showToast,
    refreshStore,
  } = useStore();

  const [fetchedOrder, setFetchedOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [showRawMessage, setShowRawMessage] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const requestedOrderKey = useMemo(() => {
    if (orderNumberProp) return orderNumberProp.trim();
    const query = route.includes('?') ? route.split('?')[1] : '';
    const paramOrder = new URLSearchParams(query).get('order') || '';
    return paramOrder.trim();
  }, [orderNumberProp, route]);

  const activeReceiptToken = useMemo(() => {
    if (
      lastOrderResult &&
      (!requestedOrderKey ||
        lastOrderResult.order.orderNumber === requestedOrderKey ||
        lastOrderResult.order.id === requestedOrderKey)
    ) {
      return lastOrderResult.receiptToken;
    }
    if (requestedOrderKey) {
      try {
        return sessionStorage.getItem(`printoo_receipt_${requestedOrderKey}`) || '';
      } catch {
        return '';
      }
    }
    return '';
  }, [lastOrderResult, requestedOrderKey]);

  const matchingLastOrder = useMemo(() => {
    if (!lastOrderResult) return null;
    if (!requestedOrderKey) return lastOrderResult;
    if (
      lastOrderResult.order.orderNumber === requestedOrderKey ||
      lastOrderResult.order.id === requestedOrderKey
    ) {
      return lastOrderResult;
    }
    return null;
  }, [lastOrderResult, requestedOrderKey]);

  useEffect(() => {
    if (!requestedOrderKey) return;
    let active = true;
    if (!matchingLastOrder) {
      setLoading(true);
    }
    setLoadError(null);
    const tokenQuery = activeReceiptToken ? `?token=${encodeURIComponent(activeReceiptToken)}` : '';
    const scope = owner ? 'owner' : buyer ? 'buyer' : 'none';

    apiRequest<{ order: Order }>(
      `/api/orders/${encodeURIComponent(requestedOrderKey)}${tokenQuery}`,
      { authScope: scope }
    )
      .then((res) => {
        if (!active) return;
        setFetchedOrder(res.order);
      })
      .catch((err) => {
        if (!active || matchingLastOrder) return;
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load details for this order.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [requestedOrderKey, activeReceiptToken, buyer, owner, matchingLastOrder]);

  const order = fetchedOrder || matchingLastOrder?.order || null;
  const whatsappUrl = order?.whatsappUrl || matchingLastOrder?.whatsappUrl || '';
  const whatsappMessage = order?.whatsappMessage || matchingLastOrder?.whatsappMessage || '';
  const popupBlocked = Boolean(matchingLastOrder?.popupBlocked);

  function handleWhatsAppClick() {
    if (!order) return;
    void apiRequest(`/api/orders/${order.id}/whatsapp-opened`, {
      method: 'POST',
      authScope: buyer ? 'buyer' : 'none',
      body: JSON.stringify({ receiptToken: activeReceiptToken }),
    }).catch(() => undefined);
  }

  async function handleCopyMessage() {
    if (!whatsappMessage) return;
    try {
      await navigator.clipboard.writeText(whatsappMessage);
      setCopiedMsg(true);
      showToast('WhatsApp order message copied.');
      window.setTimeout(() => setCopiedMsg(false), 2500);
    } catch {
      showToast('Unable to copy message.');
    }
  }

  async function handleCopyOrderId() {
    if (!order) return;
    try {
      await navigator.clipboard.writeText(order.orderNumber);
      setCopiedId(true);
      showToast(`Order ID ${order.orderNumber} copied.`);
      window.setTimeout(() => setCopiedId(false), 2000);
    } catch {
      showToast('Unable to copy Order ID.');
    }
  }

  async function handleCancelOrder() {
    if (!order) return;
    setCancelling(true);
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${order.id}/cancel`, {
        method: 'POST',
        authScope: buyer ? 'buyer' : 'none',
        body: JSON.stringify({
          receiptToken: activeReceiptToken || undefined,
          reason: 'Cancelled from order details page',
        }),
      });
      setFetchedOrder(res.order);
      if (matchingLastOrder) {
        setLastOrderResult({
          ...matchingLastOrder,
          order: res.order,
        });
      }
      setConfirmCancel(false);
      void refreshStore();
      showToast(`Order ${order.orderNumber} has been cancelled.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to cancel order.');
    } finally {
      setCancelling(false);
    }
  }

  if (loading && !order) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6 animate-pulse">
        <div className="h-8 bg-gray-100 rounded w-56" />
        <div className="h-44 bg-gray-100 rounded-2xl" />
        <div className="h-64 bg-gray-100 rounded-2xl" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4">
        <Package className="w-10 h-10 mx-auto text-gray-300" />
        <h1 className="font-display text-2xl font-bold text-[#111827]">
          {loadError ? 'Sign In Required to View Order' : 'Order Details'}
        </h1>
        <p className="text-sm text-gray-600">
          {loadError || 'View your placed orders and live status inside your My Orders page.'}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          {!buyer && (
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-lg cursor-pointer"
            >
              Sign In as Buyer
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate(buyer ? '/my-orders' : '/shop')}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-gray-800 rounded-lg cursor-pointer"
          >
            {buyer ? 'Go to My Orders' : 'Continue Shopping'}
          </button>
        </div>
      </div>
    );
  }

  const stepIdx = getStepIndex(order.status);
  const totalMrp = order.items.reduce(
    (sum, item) => sum + Math.max(item.mrpInr || item.priceInr, item.priceInr) * item.quantity,
    0
  );
  const totalSavings = Math.max(0, totalMrp - order.subtotalInr);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      {/* Top Breadcrumb & Print Action */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <button
          type="button"
          onClick={() => navigate(buyer ? '/my-orders' : '/shop')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-[#111827] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{buyer ? 'Back to My Orders' : 'Back to Shop'}</span>
        </button>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#111827] bg-white border border-gray-300 hover:border-[#111827] rounded-lg cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Print Receipt</span>
        </button>
      </div>

      {/* Main Confirmation & Status Header Card */}
      <section className="border border-gray-200 rounded-2xl p-6 sm:p-8 bg-white space-y-6">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <BrandLogo variant="circle" className="w-10 h-10 shrink-0 border border-gray-200" />
            <BrandLogo variant="lockup" className="h-8 w-auto" />
          </div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            Official Order Receipt
          </span>
        </div>

        <div className="flex flex-col md:flex-row md:items-start justify-between gap-5 pb-6 border-b border-gray-200">
          <div className="flex items-start gap-3.5">
            {order.status === 'Cancelled' ? (
              <XCircle className="w-9 h-9 text-red-600 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-9 h-9 text-emerald-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
                <span>Placed Order Receipt</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => void handleCopyOrderId()}
                  className="inline-flex items-center gap-1 font-mono text-[#111827] hover:text-[#F97316] cursor-pointer"
                >
                  <span>{order.orderNumber}</span>
                  <Copy className="w-3 h-3" />
                  {copiedId && <span className="text-emerald-700 font-sans normal-case">Copied</span>}
                </button>
              </div>

              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#111827]">
                {order.status === 'Cancelled'
                  ? 'Order Cancelled'
                  : order.status === 'Awaiting WhatsApp Confirmation' || order.status === 'Order Placed'
                  ? 'Order Placed Successfully'
                  : `Order ${order.status}`}
              </h1>

              <p className="text-sm text-gray-600">
                {order.status === 'Awaiting WhatsApp Confirmation'
                  ? 'Your order is safely saved. Send the pre-filled WhatsApp summary below to notify the store owner.'
                  : order.status === 'Confirmed'
                  ? 'Thank you for ordering from Printoo.3D_27! The store owner has confirmed your order.'
                  : order.status === 'Cancelled'
                  ? order.cancellationReason || 'This order has been cancelled.'
                  : `Placed on ${new Date(order.createdAt).toLocaleString('en-IN')}`}
              </p>
            </div>
          </div>

          {order.status !== 'Cancelled' && (
            <div className="flex flex-wrap gap-2.5 shrink-0 print:hidden">
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleWhatsAppClick}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>
                    {order.status === 'Awaiting WhatsApp Confirmation'
                      ? 'Send Order on WhatsApp'
                      : 'Message Owner on WhatsApp'}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}

              <button
                type="button"
                onClick={() => void handleCopyMessage()}
                className="inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold text-[#111827] bg-white border border-gray-300 hover:border-[#111827] rounded-lg transition-colors cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                <span>{copiedMsg ? 'Copied' : 'Copy Message'}</span>
              </button>
            </div>
          )}
        </div>

        {popupBlocked && order.status !== 'Cancelled' && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 print:hidden">
            Your browser blocked the automatic WhatsApp tab. Click{' '}
            <strong>Send Order on WhatsApp</strong> above or use <strong>Copy Message</strong> to
            send your order manually.
          </div>
        )}

        {/* Quick Order Metadata Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-gray-50 border border-gray-200 text-xs">
          <div>
            <p className="text-gray-500 uppercase tracking-wider font-medium">Order Number</p>
            <p className="font-mono font-bold text-sm text-[#111827] mt-0.5">{order.orderNumber}</p>
          </div>
          <div>
            <p className="text-gray-500 uppercase tracking-wider font-medium">Placed On</p>
            <p className="font-semibold text-[#111827] mt-0.5 tabular-nums">
              {new Date(order.createdAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </p>
          </div>
          <div>
            <p className="text-gray-500 uppercase tracking-wider font-medium">Confirmation</p>
            <p className="font-semibold text-[#111827] mt-0.5">
              {order.whatsappConfirmed ? 'Confirmed' : 'Pending WhatsApp'}
            </p>
          </div>
          <div className="sm:text-right">
            <p className="text-gray-500 uppercase tracking-wider font-medium">Total Payable</p>
            <p className="font-display font-bold text-base text-[#111827] mt-0.5 tabular-nums">
              {formatInr(order.totalInr)}
            </p>
          </div>
        </div>

        {/* 5-Step Live Order Progress */}
        {stepIdx >= 0 && (
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Live Order Progress
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {ORDER_STEPS.map((step, idx) => {
                const done = idx <= stepIdx;
                return (
                  <div key={step.key} className="flex items-center gap-2.5">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                          done
                            ? 'bg-emerald-600 text-white'
                            : 'bg-gray-100 text-gray-400 border border-gray-200'
                        }`}
                      >
                        {done ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                      </span>
                      <span
                        className={`text-xs sm:text-sm ${
                          done ? 'font-semibold text-[#111827]' : 'text-gray-500'
                        }`}
                      >
                        {step.label}
                      </span>
                    </div>
                    {idx < ORDER_STEPS.length - 1 && (
                      <span
                        className={`hidden sm:inline-block w-8 h-px ${
                          idx < stepIdx ? 'bg-emerald-600' : 'bg-gray-200'
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Detailed Ordered Products List */}
      <section className="border border-gray-200 rounded-2xl bg-white overflow-hidden">
        <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[#111827]">
            Ordered Products ({order.items.reduce((acc, i) => acc + i.quantity, 0)})
          </h2>
          <span className="text-xs text-gray-500">Click any product to view full specs</span>
        </div>

        <div className="divide-y divide-gray-100">
          {order.items.map((item, idx) => {
            const lineTotal = item.priceInr * item.quantity;
            const itemMrpTotal = Math.max(item.mrpInr || item.priceInr, item.priceInr) * item.quantity;
            return (
              <div
                key={item.productId + idx}
                className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-4 min-w-0">
                  <a
                    href={`/product/${encodeURIComponent(item.productId)}`}
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(`/product/${encodeURIComponent(item.productId)}`);
                    }}
                    className="shrink-0"
                  >
                    <SafeImage
                      src={item.image}
                      alt={item.title}
                      className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-cover border border-gray-200 hover:border-[#F97316] transition-colors"
                    />
                  </a>

                  <div className="min-w-0 space-y-1">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-gray-400">
                      SKU: {item.sku}
                    </p>
                    <a
                      href={`/product/${encodeURIComponent(item.productId)}`}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(`/product/${encodeURIComponent(item.productId)}`);
                      }}
                      className="font-display text-base font-bold text-[#111827] hover:text-[#F97316] block leading-snug"
                    >
                      {item.title}
                    </a>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600 pt-0.5">
                      {item.selectedVariant && (
                        <span>
                          Option: <strong className="text-[#111827]">{item.selectedVariant}</strong>
                        </span>
                      )}
                      <span>
                        Unit Price:{' '}
                        <strong className="text-[#111827] tabular-nums">
                          {formatInr(item.priceInr)}
                        </strong>
                      </span>
                      <span>
                        Quantity: <strong className="text-[#111827] tabular-nums">{item.quantity}</strong>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="sm:text-right shrink-0 space-y-0.5 pl-24 sm:pl-0">
                  <p className="font-display text-lg font-bold text-[#111827] tabular-nums">
                    {formatInr(lineTotal)}
                  </p>
                  {itemMrpTotal > lineTotal && (
                    <p className="text-xs text-gray-400 line-through tabular-nums">
                      MRP {formatInr(itemMrpTotal)}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Two-Column Shipping & Payment Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Delivery Address & Note */}
        <section className="border border-gray-200 rounded-2xl p-6 bg-white space-y-4">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#F97316]" />
            <h2 className="font-display text-base font-bold text-[#111827]">
              Customer &amp; Delivery Address
            </h2>
          </div>

          <div className="space-y-1.5 text-sm text-gray-700">
            <p className="font-bold text-[#111827]">{order.customerName}</p>
            <p className="font-mono text-xs text-gray-600">Phone: {order.customerPhone}</p>
            {order.customerEmail && (
              <p className="text-xs text-gray-500">Email: {order.customerEmail}</p>
            )}
            <p className="pt-2 text-gray-700 leading-relaxed">
              {order.shippingAddress.street}
              {order.shippingAddress.landmark ? `, Near ${order.shippingAddress.landmark}` : ''}
              <br />
              {order.shippingAddress.city}, {order.shippingAddress.state} -{' '}
              <span className="font-mono font-semibold">{order.shippingAddress.pincode}</span>
            </p>
          </div>

          {order.orderNote && (
            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-700">
              <span className="font-semibold text-[#111827] block mb-0.5">Order / Print Note:</span>
              {order.orderNote}
            </div>
          )}
        </section>

        {/* Payment & Invoice Breakdown */}
        <section className="border border-gray-200 rounded-2xl p-6 bg-white space-y-4">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#111827]" />
            <h2 className="font-display text-base font-bold text-[#111827]">
              Payment &amp; Price Summary
            </h2>
          </div>

          <div className="space-y-2.5 text-sm">
            {totalSavings > 0 && (
              <>
                <div className="flex justify-between text-gray-600">
                  <span>Total MRP</span>
                  <span className="tabular-nums">{formatInr(totalMrp)}</span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>Catalog Discount</span>
                  <span className="tabular-nums">− {formatInr(totalSavings)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between text-gray-600">
              <span>Items Subtotal</span>
              <span className="tabular-nums font-medium text-[#111827]">
                {formatInr(order.subtotalInr)}
              </span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>Delivery Charge</span>
              <span className="tabular-nums font-medium text-[#111827]">
                {order.shippingFeeInr === 0 ? 'FREE' : formatInr(order.shippingFeeInr)}
              </span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>Payment Method</span>
              <span className="text-[#111827] font-medium">WhatsApp Direct Confirmation</span>
            </div>
            <div className="pt-3 border-t border-gray-200 flex justify-between items-baseline font-bold text-base text-[#111827]">
              <span>Total Payable</span>
              <span className="font-display text-xl tabular-nums">
                {formatInr(order.totalInr)}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-gray-100 flex items-start gap-2 text-xs text-gray-500">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Totals are calculated and locked by the server. Orders move to Confirmed once
              approved by the store owner.
            </span>
          </div>
        </section>
      </div>

      {/* Collapsible WhatsApp Message Preview & Footer Controls */}
      {whatsappMessage && (
        <section className="border border-gray-200 rounded-2xl bg-white overflow-hidden print:hidden">
          <button
            type="button"
            onClick={() => setShowRawMessage((v) => !v)}
            className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-gray-50 cursor-pointer"
          >
            <div>
              <p className="font-display text-sm font-bold text-[#111827]">
                WhatsApp Order Summary Text
              </p>
              <p className="text-xs text-gray-500">
                View or copy the exact pre-filled message sent to Printoo.3D_27
              </p>
            </div>
            {showRawMessage ? (
              <ChevronUp className="w-4 h-4 text-gray-500" />
            ) : (
              <ChevronDown className="w-4 h-4 text-gray-500" />
            )}
          </button>

          {showRawMessage && (
            <div className="px-6 pb-6 space-y-3 border-t border-gray-100 pt-4">
              <pre className="p-4 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-700 whitespace-pre-wrap font-mono leading-relaxed overflow-x-auto">
                {whatsappMessage}
              </pre>
              <button
                type="button"
                onClick={() => void handleCopyMessage()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#111827] border border-gray-300 hover:border-[#111827] rounded-lg cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedMsg ? 'Copied' : 'Copy Message'}</span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* Bottom Action Bar */}
      <div className="pt-2 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="px-4 py-2.5 text-sm font-semibold text-[#111827] border border-gray-300 rounded-lg hover:border-[#111827] cursor-pointer"
          >
            Continue Shopping
          </button>
          {buyer && (
            <button
              type="button"
              onClick={() => navigate('/my-orders')}
              className="px-4 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-gray-800 cursor-pointer"
            >
              View All My Orders
            </button>
          )}
        </div>

        {canCancelOrder(order.status) && !confirmCancel && (
          <button
            type="button"
            onClick={() => setConfirmCancel(true)}
            className="text-sm font-semibold text-red-600 hover:underline cursor-pointer"
          >
            Cancel This Order
          </button>
        )}
        {confirmCancel && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-600">Confirm cancellation?</span>
            <button
              type="button"
              disabled={cancelling}
              onClick={() => void handleCancelOrder()}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-lg cursor-pointer"
            >
              {cancelling ? 'Cancelling...' : 'Yes, Cancel'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmCancel(false)}
              className="px-3 py-1.5 text-xs font-semibold text-gray-700 border border-gray-300 rounded-lg cursor-pointer"
            >
              Keep
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
