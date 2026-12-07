import { X, Plus, Minus, Trash2, ArrowRight, ShoppingBag } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatInr } from '../shared/store';
import { SafeImage } from './SafeImage';

export function CartDrawer() {
  const {
    cart,
    products,
    cartTotals,
    cartDrawerOpen,
    setCartDrawerOpen,
    updateCartQuantity,
    removeFromCart,
    navigate,
  } = useStore();

  if (!cartDrawerOpen) return null;

  const productMap = new Map(products.map((p) => [p.id, p]));

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
      <div
        className="absolute inset-0"
        onClick={() => setCartDrawerOpen(false)}
        aria-hidden="true"
      />
      <aside className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-gray-200">
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#111827]" />
            <h2 className="font-display text-lg font-bold text-[#111827]">
              Shopping Cart ({cartTotals.itemCount})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setCartDrawerOpen(false)}
            aria-label="Close cart"
            className="p-2 text-gray-500 hover:text-[#111827] rounded-lg hover:bg-gray-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {cart.length === 0 ? (
            <div className="py-16 text-center space-y-4">
              <ShoppingBag className="w-10 h-10 mx-auto text-gray-300" />
              <div>
                <p className="font-medium text-[#111827]">Your cart is empty</p>
                <p className="text-sm text-gray-500 mt-1">
                  Add 3D printers, matte filaments, or ready-to-ship gear to continue.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCartDrawerOpen(false);
                  navigate('/shop');
                }}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg transition-colors cursor-pointer"
              >
                Browse Catalog
              </button>
            </div>
          ) : (
            cart.map((item) => {
              const product = productMap.get(item.productId);
              if (!product) return null;
              return (
                <div
                  key={`${item.productId}-${item.selectedVariant || ''}`}
                  className="flex gap-4 pb-4 border-b border-gray-100"
                >
                  <SafeImage
                    src={product.images[0]}
                    alt={product.title}
                    className="w-20 h-20 object-cover rounded-lg border border-gray-200 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-[#111827] line-clamp-2">
                      {product.title}
                    </p>
                    {item.selectedVariant && (
                      <p className="text-xs text-gray-500 mt-0.5 truncate">
                        {item.selectedVariant}
                      </p>
                    )}
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#111827] tabular-nums">
                        {formatInr(product.priceInr * item.quantity)}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateCartQuantity(
                              item.productId,
                              item.selectedVariant,
                              item.quantity - 1
                            )
                          }
                          aria-label="Decrease quantity"
                          className="w-7 h-7 flex items-center justify-center border border-gray-200 rounded-md hover:bg-gray-100 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center text-xs font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateCartQuantity(
                              item.productId,
                              item.selectedVariant,
                              item.quantity + 1
                            )
                          }
                          aria-label="Increase quantity"
                          className="w-7 h-7 flex items-center justify-center border border-gray-200 rounded-md hover:bg-gray-100 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.productId, item.selectedVariant)}
                          aria-label="Remove item"
                          className="ml-1 p-1.5 text-gray-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {cart.length > 0 && (
          <div className="px-6 py-5 border-t border-gray-200 bg-gray-50 space-y-3">
            {cartTotals.freeShippingRemainingInr > 0 ? (
              <p className="text-xs text-gray-600">
                Add <strong className="tabular-nums">{formatInr(cartTotals.freeShippingRemainingInr)}</strong> more for free delivery.
              </p>
            ) : (
              <p className="text-xs font-medium text-emerald-700">
                You unlocked free delivery on this order.
              </p>
            )}

            <div className="space-y-1.5 text-sm">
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
              <div className="flex justify-between font-bold text-base text-[#111827] pt-2 border-t border-gray-200">
                <span>Total Payable</span>
                <span className="tabular-nums">{formatInr(cartTotals.totalInr)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setCartDrawerOpen(false);
                navigate('/checkout');
              }}
              className="w-full py-3 px-4 bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold text-sm rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
