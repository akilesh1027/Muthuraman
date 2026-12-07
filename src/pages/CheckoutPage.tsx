import { ArrowLeft, Lock, MessageCircle, Minus, Plus, ShieldCheck, ShoppingBag, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatInr, validateShippingAddress } from '../shared/store';
import type { Order, ShippingAddress } from '../shared/types';
import { SafeImage } from '../components/SafeImage';

export function CartPage() {
  const {
    cart,
    products,
    cartTotals,
    updateCartQuantity,
    removeFromCart,
    navigate,
  } = useStore();

  const productMap = new Map(products.map((p) => [p.id, p]));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <h1 className="font-display text-3xl font-bold text-[#111827] mb-6">
        Your Cart ({cartTotals.itemCount})
      </h1>

      {cart.length === 0 ? (
        <div className="border border-gray-200 rounded-2xl p-12 text-center space-y-4">
          <ShoppingBag className="w-10 h-10 mx-auto text-gray-300" />
          <p className="font-medium text-[#111827]">Your shopping cart is currently empty.</p>
          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer"
          >
            Explore 3D Catalog
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 border border-gray-200 rounded-xl divide-y divide-gray-100">
            {cart.map((item) => {
              const product = productMap.get(item.productId);
              if (!product) return null;
              return (
                <div
                  key={`${item.productId}-${item.selectedVariant || ''}`}
                  className="p-5 flex flex-col sm:flex-row sm:items-center gap-4"
                >
                  <SafeImage
                    src={product.images[0]}
                    alt={product.title}
                    className="w-24 h-24 rounded-lg object-cover border border-gray-200 shrink-0"
                  />
                  <div className="flex-1 min-w-0 space-y-1">
                    <a
                      href={`/product/${product.slug}`}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(`/product/${product.slug}`);
                      }}
                      className="font-display font-bold text-[#111827] hover:text-[#F97316] block"
                    >
                      {product.title}
                    </a>
                    <p className="text-xs text-gray-500">
                      {product.categoryName}
                      {item.selectedVariant ? ` · ${item.selectedVariant}` : ''}
                    </p>
                    <p className="text-sm font-semibold text-[#111827] tabular-nums">
                      {formatInr(product.priceInr)} each
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="inline-flex items-center border border-gray-300 rounded-lg">
                      <button
                        type="button"
                        onClick={() =>
                          updateCartQuantity(item.productId, item.selectedVariant, item.quantity - 1)
                        }
                        className="p-2 text-gray-600 hover:text-[#111827] cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-8 text-center text-sm font-semibold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateCartQuantity(item.productId, item.selectedVariant, item.quantity + 1)
                        }
                        className="p-2 text-gray-600 hover:text-[#111827] cursor-pointer"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="w-24 text-right font-bold text-[#111827] tabular-nums">
                      {formatInr(product.priceInr * item.quantity)}
                    </div>

                    <button
                      type="button"
                      onClick={() => removeFromCart(item.productId, item.selectedVariant)}
                      aria-label="Remove item"
                      className="p-2 text-gray-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-4 border border-gray-200 rounded-xl p-6 bg-gray-50 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#111827]">Order Summary</h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatInr(cartTotals.subtotalInr)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Delivery Charge</span>
                <span className="tabular-nums">
                  {cartTotals.shippingFeeInr === 0 ? 'FREE' : formatInr(cartTotals.shippingFeeInr)}
                </span>
              </div>
              <div className="flex justify-between font-bold text-base text-[#111827] pt-3 border-t border-gray-200">
                <span>Total Payable</span>
                <span className="tabular-nums">{formatInr(cartTotals.totalInr)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/checkout')}
              className="w-full py-3 bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold text-sm rounded-lg transition-colors cursor-pointer"
            >
              Proceed to Checkout
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function CheckoutPage() {
  const {
    cart,
    products,
    cartTotals,
    buyer,
    settings,
    clearCart,
    setLastOrderResult,
    navigate,
    refreshStore,
    showToast,
  } = useStore();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');
  const [landmark, setLandmark] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Stable idempotency key per checkout cart snapshot
  const idempotencyKey = useMemo(
    () => `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cart.length]
  );

  useEffect(() => {
    if (!buyer) return;
    setFullName((prev) => prev || buyer.defaultAddress?.fullName || buyer.displayName || '');
    setPhone((prev) => prev || buyer.defaultAddress?.phone || buyer.phone || '');
    setEmail((prev) => prev || buyer.defaultAddress?.email || buyer.email || '');
    setStreet((prev) => prev || buyer.defaultAddress?.street || '');
    setCity((prev) => prev || buyer.defaultAddress?.city || '');
    setStateName((prev) => prev || buyer.defaultAddress?.state || '');
    setPincode((prev) => prev || buyer.defaultAddress?.pincode || '');
    setLandmark((prev) => prev || buyer.defaultAddress?.landmark || '');
  }, [buyer]);

  const productMap = new Map(products.map((p) => [p.id, p]));

  async function handlePlaceOrder(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (cart.length === 0) {
      setError('Your cart is empty.');
      return;
    }

    const shippingAddress: ShippingAddress = {
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email.trim() || undefined,
      street: street.trim(),
      city: city.trim(),
      state: stateName.trim(),
      pincode: pincode.trim(),
      landmark: landmark.trim() || undefined,
    };

    const validationErr = validateShippingAddress(shippingAddress);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSubmitting(true);
    try {
      // 1. Save order on server FIRST (prices/totals/WhatsApp recipient computed strictly server-side)
      const res = await apiRequest<{
        order: Order;
        whatsappUrl: string;
        whatsappMessage: string;
        receiptToken: string;
      }>('/api/orders', {
        method: 'POST',
        authScope: buyer ? 'buyer' : 'none',
        body: JSON.stringify({
          idempotencyKey,
          items: cart.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            selectedVariant: item.selectedVariant,
          })),
          shippingAddress,
          orderNote: orderNote.trim() || undefined,
        }),
      });

      // 2. Attempt opening owner's official click-to-chat WhatsApp URL in a new tab
      let popupBlocked = false;
      try {
        const win = window.open(res.whatsappUrl, '_blank', 'noopener,noreferrer');
        if (!win || win.closed) {
          popupBlocked = true;
        } else {
          void apiRequest(`/api/orders/${res.order.id}/whatsapp-opened`, {
            method: 'POST',
            authScope: buyer ? 'buyer' : 'none',
            body: JSON.stringify({ receiptToken: res.receiptToken }),
          }).catch(() => undefined);
        }
      } catch {
        popupBlocked = true;
      }

      try {
        sessionStorage.setItem(`printoo_receipt_${res.order.orderNumber}`, res.receiptToken);
      } catch {
        // ignore storage quota restrictions
      }

      setLastOrderResult({
        order: res.order,
        whatsappUrl: res.whatsappUrl,
        whatsappMessage: res.whatsappMessage,
        receiptToken: res.receiptToken,
        popupBlocked,
      });

      clearCart();
      void refreshStore();
      showToast(`Order ${res.order.orderNumber} saved. Complete confirmation on WhatsApp.`);
      navigate(`/order-success?order=${encodeURIComponent(res.order.orderNumber)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place order. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (cart.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <ShoppingBag className="w-10 h-10 mx-auto text-gray-300" />
        <h1 className="font-display text-2xl font-bold text-[#111827]">Nothing in Your Cart</h1>
        <p className="text-sm text-gray-600">Add 3D products before proceeding to checkout.</p>
        <button
          type="button"
          onClick={() => navigate('/shop')}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer"
        >
          Browse Products
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <button
        type="button"
        onClick={() => navigate('/cart')}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-[#111827] mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Cart
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <form onSubmit={handlePlaceOrder} className="lg:col-span-7 space-y-6">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#111827]">
              Shipping Details &amp; WhatsApp Order
            </h1>
            <p className="text-sm text-gray-600 mt-1">
              Your order is saved securely first, then WhatsApp opens directly with {settings?.storeName || 'Printoo.3D_27'} so you can send and confirm.
            </p>
          </div>

          {error && (
            <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="border border-gray-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#111827]">Contact Information</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Phone / WhatsApp Number *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">
                Email Address (optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
              />
            </div>
          </div>

          <div className="border border-gray-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#111827]">Delivery Address</h2>
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">
                Street Address, House / Flat No. *
              </label>
              <input
                type="text"
                required
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                placeholder="42 Maker Street, Indiranagar"
                className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">City *</label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Bengaluru"
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">State *</label>
                <input
                  type="text"
                  required
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  placeholder="Karnataka"
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">PIN Code *</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="560038"
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30 tabular-nums"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Landmark (optional)
                </label>
                <input
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder="Near Metro Station"
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Order / Print Note (optional)
                </label>
                <input
                  type="text"
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder="Any color or delivery instructions"
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 px-6 bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
          >
            <MessageCircle className="w-4 h-4" />
            <span>{submitting ? 'Saving Order & Opening WhatsApp...' : 'Place Order'}</span>
          </button>

          <p className="text-xs text-gray-500 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            Prices and totals are verified on our server. You review and press Send in WhatsApp manually.
          </p>
        </form>

        {/* Order Summary Sidebar */}
        <aside className="lg:col-span-5 border border-gray-200 rounded-xl p-6 bg-gray-50 space-y-5">
          <h2 className="font-display text-lg font-bold text-[#111827]">Order Summary</h2>
          <div className="divide-y divide-gray-200">
            {cart.map((item) => {
              const product = productMap.get(item.productId);
              if (!product) return null;
              return (
                <div
                  key={`${item.productId}-${item.selectedVariant || ''}`}
                  className="py-3 flex items-center gap-3"
                >
                  <SafeImage
                    src={product.images[0]}
                    alt={product.title}
                    className="w-14 h-14 rounded-lg object-cover border border-gray-200 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[#111827] truncate">{product.title}</p>
                    <p className="text-xs text-gray-500">
                      Qty {item.quantity}
                      {item.selectedVariant ? ` · ${item.selectedVariant}` : ''}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-[#111827] tabular-nums">
                    {formatInr(product.priceInr * item.quantity)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="space-y-2 text-sm pt-2 border-t border-gray-200">
            <div className="flex justify-between text-gray-600">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatInr(cartTotals.subtotalInr)}</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>Delivery</span>
              <span className="tabular-nums">
                {cartTotals.shippingFeeInr === 0 ? 'FREE' : formatInr(cartTotals.shippingFeeInr)}
              </span>
            </div>
            <div className="flex justify-between font-bold text-base text-[#111827] pt-3 border-t border-gray-200">
              <span>Total Payable</span>
              <span className="tabular-nums">{formatInr(cartTotals.totalInr)}</span>
            </div>
          </div>

          <div className="pt-2 border-t border-gray-200 flex items-start gap-2.5 text-xs text-gray-600">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Your order starts in <strong>Awaiting WhatsApp Confirmation</strong> until confirmed directly with {settings?.storeName || 'Printoo.3D_27'}.
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}
