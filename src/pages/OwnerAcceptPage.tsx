import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageCircle,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { buildBuyerThankYouWhatsAppUrl, formatInr } from '../shared/store';
import type { Order } from '../shared/types';

export function OwnerAcceptPage() {
  const { route, owner, buyer, authReady, navigate, showToast } = useStore();
  const [order, setOrder] = useState<Order | null>(null);
  const [storeName, setStoreName] = useState('Printoo.3D_27');
  const [cloudEnabled, setCloudEnabled] = useState(false);
  const [cloudSent, setCloudSent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const orderIdentifier = useMemo(() => {
    const query = route.includes('?') ? route.split('?')[1] : '';
    const params = new URLSearchParams(query);
    return (params.get('order') || '').trim();
  }, [route]);

  useEffect(() => {
    if (!authReady) return;
    if (!owner) {
      if (buyer) {
        navigate('/access-denied');
      } else {
        const redirectTarget = route.startsWith('/owner-accept') ? route : '/owner-dashboard';
        navigate(`/owner-login?redirect=${encodeURIComponent(redirectTarget)}`);
      }
    }
  }, [authReady, owner, buyer, route, navigate]);

  useEffect(() => {
    if (!owner) return;
    if (!orderIdentifier) {
      setError('No order ID specified in the link.');
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    apiRequest<{ order: Order; storeName: string; cloudEnabled: boolean }>(
      `/api/owner/orders/${encodeURIComponent(orderIdentifier)}`,
      { authScope: 'owner' }
    )
      .then((res) => {
        if (!active) return;
        setOrder(res.order);
        setStoreName(res.storeName || 'Printoo.3D_27');
        setCloudEnabled(Boolean(res.cloudEnabled));
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to find that order.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [owner, orderIdentifier]);

  const buyerWa = useMemo(() => {
    if (!order) return null;
    return buildBuyerThankYouWhatsAppUrl(order, storeName);
  }, [order, storeName]);

  async function handleAcceptAndThank() {
    if (!order || !buyerWa) return;
    setSubmitting(true);

    // When Meta Cloud API isn't configured, open buyer's WhatsApp chat synchronously inside the click gesture
    let openedPopup = false;
    if (!cloudEnabled && buyerWa.url) {
      try {
        const win = window.open(buyerWa.url, '_blank', 'noopener,noreferrer');
        openedPopup = Boolean(win && !win.closed);
      } catch {
        openedPopup = false;
      }
    }

    try {
      const res = await apiRequest<{
        order: Order;
        cloudNotification?: { attempted: boolean; sent: boolean; error?: string };
      }>(`/api/owner/orders/${order.id}/status`, {
        method: 'PATCH',
        authScope: 'owner',
        body: JSON.stringify({ status: 'Confirmed' }),
      });

      setOrder(res.order);
      if (res.cloudNotification?.sent) {
        setCloudSent(true);
        showToast(
          `Order ${res.order.orderNumber} accepted! Thank-You message automatically sent to ${res.order.customerName} on WhatsApp.`
        );
      } else {
        if (res.cloudNotification?.attempted && !res.cloudNotification.sent && buyerWa.url && !openedPopup) {
          try {
            window.open(buyerWa.url, '_blank', 'noopener,noreferrer');
          } catch {
            // fallback shown inline below
          }
        }
        showToast(
          openedPopup
            ? `Order ${res.order.orderNumber} accepted! Press Send in WhatsApp to thank ${res.order.customerName}.`
            : `Order ${res.order.orderNumber} accepted! Click "Open Buyer WhatsApp" below to send the Thank-You.`
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to accept order.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeclineOrder() {
    if (!order) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{ order: Order }>(`/api/owner/orders/${order.id}/status`, {
        method: 'PATCH',
        authScope: 'owner',
        body: JSON.stringify({ status: 'Cancelled', reason: 'Declined by store owner' }),
      });
      setOrder(res.order);
      showToast(`Order ${res.order.orderNumber} cancelled.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to cancel order.');
    } finally {
      setSubmitting(false);
    }
  }

  if (!authReady || !owner) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center text-sm text-gray-500">
        Checking owner authentication...
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <button
        type="button"
        onClick={() => navigate('/owner-dashboard')}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 hover:text-[#111827] cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Owner Dashboard</span>
      </button>

      {loading ? (
        <div className="border border-gray-200 rounded-2xl p-8 text-sm text-gray-500 bg-white">
          Loading order {orderIdentifier}...
        </div>
      ) : error || !order ? (
        <div className="border border-red-200 bg-red-50 rounded-2xl p-6 space-y-3">
          <p className="font-display text-lg font-bold text-red-900">Order Not Found</p>
          <p className="text-sm text-red-700">{error || 'Unable to locate this order.'}</p>
          <button
            type="button"
            onClick={() => navigate('/owner-dashboard')}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
          >
            Open Owner Dashboard
          </button>
        </div>
      ) : (
        <div className="border border-gray-200 rounded-2xl p-6 sm:p-8 bg-white space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-gray-200">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#F97316]">
                <ShieldCheck className="w-4 h-4" /> Owner Quick Order Acceptance
              </div>
              <h1 className="font-display text-2xl font-bold text-[#111827] mt-1">
                Order {order.orderNumber}
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Current Status: <strong className="text-[#111827]">{order.status}</strong> · Placed{' '}
                {new Date(order.createdAt).toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Customer</p>
              <p className="font-bold text-[#111827]">{order.customerName}</p>
              <p className="text-xs font-mono text-gray-700">{order.customerPhone}</p>
              {order.customerEmail && <p className="text-xs text-gray-500">{order.customerEmail}</p>}
            </div>

            <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                Delivery Address
              </p>
              <p className="text-xs text-gray-700 leading-relaxed">
                {order.shippingAddress.street}
                {order.shippingAddress.landmark ? `, Near ${order.shippingAddress.landmark}` : ''},{' '}
                {order.shippingAddress.city}, {order.shippingAddress.state} -{' '}
                {order.shippingAddress.pincode}
              </p>
            </div>
          </div>

          <div className="border border-gray-200 rounded-xl divide-y divide-gray-100 text-sm">
            {order.items.map((item, idx) => (
              <div key={item.productId + idx} className="px-4 py-3 flex justify-between gap-4">
                <div>
                  <p className="font-medium text-[#111827]">{item.title}</p>
                  <p className="text-xs text-gray-500">
                    Qty {item.quantity}
                    {item.selectedVariant ? ` · ${item.selectedVariant}` : ''}
                  </p>
                </div>
                <span className="font-semibold tabular-nums">
                  {formatInr(item.priceInr * item.quantity)}
                </span>
              </div>
            ))}
            <div className="px-4 py-3 bg-gray-50 flex justify-between font-bold text-[#111827]">
              <span>Total Payable</span>
              <span className="tabular-nums">{formatInr(order.totalInr)}</span>
            </div>
          </div>

          {cloudSent && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
              <span>
                Order confirmed and the Thank-You WhatsApp message was automatically sent to{' '}
                <strong>{order.customerName}</strong> ({order.customerPhone}).
              </span>
            </div>
          )}

          {order.status !== 'Cancelled' && buyerWa && (
            <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-3">
              <p className="text-xs font-semibold text-[#111827]">
                Thank-You Message for Buyer ({buyerWa.recipientNumber || order.customerPhone})
              </p>
              <pre className="p-3 rounded-lg bg-white border border-gray-200 text-xs text-gray-700 whitespace-pre-wrap font-mono">
                {buyerWa.message}
              </pre>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {order.status === 'Order Placed' ||
                order.status === 'Awaiting WhatsApp Confirmation' ? (
                  <>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleAcceptAndThank()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>
                        {submitting
                          ? 'Confirming...'
                          : cloudEnabled
                          ? 'Accept Order & Auto-Send Thank-You'
                          : 'Accept Order & Send Thank-You on WhatsApp'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleDeclineOrder()}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-red-600 border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Decline Order</span>
                    </button>
                  </>
                ) : (
                  buyerWa.url && (
                    <a
                      href={buyerWa.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Open Buyer WhatsApp</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )
                )}

                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      .writeText(buyerWa.message)
                      .then(() => showToast('Thank-You message copied.'));
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#111827] bg-white border border-gray-300 hover:border-[#111827] rounded-lg cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Message</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
