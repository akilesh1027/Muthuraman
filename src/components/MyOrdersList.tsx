import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  MessageCircle,
  Package,
  Search,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { canCancelOrder, formatInr } from '../shared/store';
import type { Order, OrderStatus } from '../shared/types';
import { SafeImage } from './SafeImage';

interface MyOrdersListProps {
  orders: Order[];
  loading?: boolean;
  onCancelOrder: (orderId: string) => Promise<void>;
}

type OrderFilter = 'all' | 'active' | 'delivered' | 'cancelled';

const PROGRESS_STEPS: { key: string; label: string }[] = [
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

function getStatusAccent(status: OrderStatus): string {
  if (status === 'Cancelled') return 'text-red-600';
  if (status === 'Delivered') return 'text-emerald-700';
  if (status === 'Awaiting WhatsApp Confirmation' || status === 'Order Placed') {
    return 'text-[#EA580C]';
  }
  return 'text-[#111827]';
}

export function MyOrdersList({ orders, loading = false, onCancelOrder }: MyOrdersListProps) {
  const { navigate, showToast } = useStore();
  const [filter, setFilter] = useState<OrderFilter>('all');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const active = orders.filter(
      (o) => o.status !== 'Delivered' && o.status !== 'Cancelled'
    ).length;
    const delivered = orders.filter((o) => o.status === 'Delivered').length;
    const cancelled = orders.filter((o) => o.status === 'Cancelled').length;
    return { all: orders.length, active, delivered, cancelled };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    let list = orders;
    if (filter === 'active') {
      list = list.filter((o) => o.status !== 'Delivered' && o.status !== 'Cancelled');
    } else if (filter === 'delivered') {
      list = list.filter((o) => o.status === 'Delivered');
    } else if (filter === 'cancelled') {
      list = list.filter((o) => o.status === 'Cancelled');
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          o.items.some((item) => item.title.toLowerCase().includes(q))
      );
    }
    return list;
  }, [orders, filter, search]);

  async function handleCopyMessage(msg: string) {
    try {
      await navigator.clipboard.writeText(msg);
      showToast('WhatsApp order message copied.');
    } catch {
      showToast('Unable to copy message.');
    }
  }

  async function confirmCancel(orderId: string) {
    setCancellingId(orderId);
    try {
      await onCancelOrder(orderId);
      setCancelOrderId(null);
    } finally {
      setCancellingId(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="border border-gray-200 rounded-xl p-6 space-y-4 animate-pulse">
            <div className="h-5 bg-gray-100 rounded w-1/3" />
            <div className="h-16 bg-gray-100 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="border border-gray-200 rounded-2xl p-12 text-center space-y-4 bg-white">
        <Package className="w-10 h-10 mx-auto text-gray-300" />
        <div>
          <p className="font-display text-lg font-bold text-[#111827]">No orders yet</p>
          <p className="text-sm text-gray-500 mt-1">
            When you place an order, it will appear right here with live status and WhatsApp confirmation links.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/shop')}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-lg cursor-pointer"
        >
          Browse 3D Catalog
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Filter Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'active', label: `Active (${counts.active})` },
              { id: 'delivered', label: `Delivered (${counts.delivered})` },
              { id: 'cancelled', label: `Cancelled (${counts.cancelled})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                filter === item.id
                  ? 'bg-[#111827] text-white border-[#111827]'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find Order ID or product..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
          />
        </div>
      </div>

      {/* Order Cards */}
      {filteredOrders.length === 0 ? (
        <div className="border border-gray-200 rounded-xl p-10 text-center text-sm text-gray-500">
          No orders match your filter.
        </div>
      ) : (
        <div className="space-y-5">
          {filteredOrders.map((order) => {
            const stepIdx = getStepIndex(order.status);
            const isExpanded = expandedId === order.id;

            return (
              <article
                key={order.id}
                className="border border-gray-200 rounded-xl overflow-hidden bg-white"
              >
                {/* Clean Summary Header Strip */}
                <div className="bg-gray-50 border-b border-gray-200 px-5 py-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-gray-500 uppercase tracking-wider font-medium">Order Placed</p>
                    <p className="font-semibold text-[#111827] mt-0.5 tabular-nums">
                      {new Date(order.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                  </div>
                  <div>
                    <p className="text-gray-500 uppercase tracking-wider font-medium">Total</p>
                    <p className="font-bold text-[#111827] mt-0.5 tabular-nums">
                      {formatInr(order.totalInr)}
                    </p>
                  </div>
                  <div>
                    <p className="text-gray-500 uppercase tracking-wider font-medium">Deliver To</p>
                    <p className="font-semibold text-[#111827] mt-0.5 truncate">
                      {order.customerName} · {order.shippingAddress.city}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-gray-500 uppercase tracking-wider font-medium">Order ID</p>
                    <p className="font-mono font-bold text-[#111827] mt-0.5">{order.orderNumber}</p>
                  </div>
                </div>

                {/* Body */}
                <div className="p-5 space-y-5">
                  {/* Status + Progress Timeline */}
                  <div className="space-y-3">
                    <div>
                      <p className={`font-display text-base font-bold ${getStatusAccent(order.status)}`}>
                        {order.status}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {order.status === 'Awaiting WhatsApp Confirmation'
                          ? 'Send your pre-filled order message on WhatsApp so the store owner can confirm.'
                          : order.status === 'Confirmed'
                          ? 'Thank you for ordering from Printoo.3D_27! Your order has been confirmed by the owner.'
                          : order.status === 'Cancelled'
                          ? order.cancellationReason || 'This order was cancelled.'
                          : `Updated ${new Date(order.updatedAt).toLocaleDateString('en-IN')}`}
                      </p>
                    </div>

                    {stepIdx >= 0 && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 pt-1">
                        {PROGRESS_STEPS.map((step, idx) => {
                          const done = idx <= stepIdx;
                          return (
                            <div key={step.key} className="flex items-center gap-2">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                    done
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-gray-100 text-gray-400 border border-gray-200'
                                  }`}
                                >
                                  {done ? <Check className="w-3 h-3" /> : idx + 1}
                                </span>
                                <span
                                  className={`text-xs ${
                                    done ? 'font-semibold text-[#111827]' : 'text-gray-500'
                                  }`}
                                >
                                  {step.label}
                                </span>
                              </div>
                              {idx < PROGRESS_STEPS.length - 1 && (
                                <span
                                  className={`hidden sm:inline-block w-6 h-px ${
                                    idx < stepIdx ? 'bg-emerald-600' : 'bg-gray-200'
                                  }`}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Product Items with Thumbnails */}
                  <div className="divide-y divide-gray-100 border-t border-gray-100 pt-2">
                    {order.items.map((item, idx) => (
                      <div
                        key={item.productId + idx}
                        className="py-3 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <SafeImage
                            src={item.image}
                            alt={item.title}
                            className="w-16 h-16 rounded-lg object-cover border border-gray-200 shrink-0"
                          />
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-sm font-semibold text-[#111827] truncate">
                              {item.title}
                            </p>
                            <p className="text-xs text-gray-500">
                              Qty: <span className="tabular-nums font-medium">{item.quantity}</span>
                              {item.selectedVariant ? ` · ${item.selectedVariant}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="text-sm font-bold text-[#111827] tabular-nums shrink-0">
                          {formatInr(item.priceInr * item.quantity)}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Clean Action Row */}
                  <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {order.status !== 'Cancelled' && (
                        <>
                          <a
                            href={order.whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Send on WhatsApp</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(order.whatsappMessage)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-gray-700 border border-gray-300 rounded-lg hover:border-[#111827] cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Message</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => navigate(`/order/${encodeURIComponent(order.orderNumber)}`)}
                        className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-[#111827] bg-gray-50 border border-gray-200 rounded-lg hover:border-[#111827] cursor-pointer"
                      >
                        <span>View Full Order</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : order.id)}
                        className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-[#111827] border border-gray-200 rounded-lg hover:bg-gray-50 cursor-pointer"
                      >
                        <span>{isExpanded ? 'Hide Details' : 'Order Details'}</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    {canCancelOrder(order.status) && cancelOrderId !== order.id && (
                      <button
                        type="button"
                        onClick={() => setCancelOrderId(order.id)}
                        className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                      >
                        Cancel Order
                      </button>
                    )}

                    {cancelOrderId === order.id && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-gray-600">Cancel this order?</span>
                        <button
                          type="button"
                          disabled={cancellingId === order.id}
                          onClick={() => void confirmCancel(order.id)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-md cursor-pointer"
                        >
                          {cancellingId === order.id ? 'Cancelling...' : 'Yes, Cancel'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancelOrderId(null)}
                          className="px-3 py-1.5 text-xs font-semibold border border-gray-300 rounded-md cursor-pointer"
                        >
                          Keep
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Expandable Breakdown */}
                  {isExpanded && (
                    <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-gray-700">
                      <div className="space-y-1.5">
                        <p className="font-semibold text-[#111827]">Delivery Address</p>
                        <p>
                          {order.customerName} · {order.customerPhone}
                        </p>
                        <p>
                          {order.shippingAddress.street}
                          {order.shippingAddress.landmark
                            ? `, Near ${order.shippingAddress.landmark}`
                            : ''}
                          , {order.shippingAddress.city}, {order.shippingAddress.state} -{' '}
                          {order.shippingAddress.pincode}
                        </p>
                        {order.orderNote && (
                          <p className="pt-1">
                            <strong>Note:</strong> {order.orderNote}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <p className="font-semibold text-[#111827]">Payment Breakdown</p>
                        <div className="flex justify-between">
                          <span>Items Subtotal</span>
                          <span className="tabular-nums">{formatInr(order.subtotalInr)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Delivery Charge</span>
                          <span className="tabular-nums">
                            {order.shippingFeeInr === 0 ? 'FREE' : formatInr(order.shippingFeeInr)}
                          </span>
                        </div>
                        <div className="flex justify-between font-bold text-[#111827] pt-1.5 border-t border-gray-200">
                          <span>Total Payable</span>
                          <span className="tabular-nums">{formatInr(order.totalInr)}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
