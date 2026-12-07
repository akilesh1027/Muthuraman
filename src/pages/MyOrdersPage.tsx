import { ArrowRight, Package } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import type { Order } from '../shared/types';
import { MyOrdersList } from '../components/MyOrdersList';

export function MyOrdersPage() {
  const { buyer, authReady, navigate, refreshStore, showToast } = useStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  const loadOrders = useCallback(async () => {
    if (!buyer) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ orders: Order[] }>('/api/buyer/orders', {
        authScope: 'buyer',
      });
      setOrders(res.orders);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load your orders.');
    } finally {
      setLoading(false);
    }
  }, [buyer, showToast]);

  useEffect(() => {
    if (authReady) {
      void loadOrders();
    }
  }, [authReady, loadOrders]);

  async function handleCancelOrder(orderId: string) {
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${orderId}/cancel`, {
        method: 'POST',
        authScope: 'buyer',
        body: JSON.stringify({ reason: 'Cancelled by customer in My Orders' }),
      });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      void refreshStore();
      showToast(`Order ${res.order.orderNumber} cancelled.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to cancel order.');
    }
  }

  if (!authReady) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-gray-500">
        Loading your orders...
      </div>
    );
  }

  if (!buyer) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="border border-gray-200 rounded-2xl p-8 bg-white text-center space-y-4">
          <Package className="w-10 h-10 mx-auto text-[#F97316]" />
          <h1 className="font-display text-2xl font-bold text-[#111827]">My Orders</h1>
          <p className="text-sm text-gray-600">
            Sign in with your buyer email to view your order status, delivery details, and WhatsApp confirmation links.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer"
            >
              Sign In to View Orders
            </button>
            <button
              type="button"
              onClick={() => navigate('/register')}
              className="px-5 py-2.5 text-sm font-semibold text-[#111827] border border-gray-300 rounded-lg cursor-pointer"
            >
              Create Buyer Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-gray-200">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#F97316]">
            {buyer.displayName} · {buyer.email}
          </p>
          <h1 className="font-display text-3xl font-bold text-[#111827] mt-1">My Orders</h1>
          <p className="text-sm text-gray-600 mt-1">
            Track order progress, resend your order on WhatsApp, or manage early cancellations.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/buyer-dashboard?tab=profile')}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#111827] hover:text-[#F97316] cursor-pointer self-start sm:self-auto"
        >
          <span>Buyer Dashboard &amp; Custom 3D</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      <MyOrdersList orders={orders} loading={loading} onCancelOrder={handleCancelOrder} />
    </div>
  );
}
