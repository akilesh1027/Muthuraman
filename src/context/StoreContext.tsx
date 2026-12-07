import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { signOut as firebaseSignOut } from 'firebase/auth';
import { auth } from '../firebase';
import { apiRequest, setBuyerToken, setOwnerToken } from '../lib/api';
import { calculateCartTotals } from '../shared/store';
import type {
  BuyerProfile,
  CartItem,
  Category,
  Order,
  OwnerIdentity,
  Product,
  StoreSettings,
} from '../shared/types';

export interface OrderConfirmationResult {
  order: Order;
  whatsappUrl: string;
  whatsappMessage: string;
  receiptToken: string;
  popupBlocked?: boolean;
}

interface StoreContextValue {
  route: string;
  navigate: (to: string) => void;
  settings: StoreSettings | null;
  categories: Category[];
  products: Product[];
  loadingStore: boolean;
  refreshStore: () => Promise<void>;
  buyer: BuyerProfile | null;
  owner: OwnerIdentity | null;
  authReady: boolean;
  refreshAuth: () => Promise<void>;
  setBuyerSession: (buyer: BuyerProfile | null, token?: string | null) => void;
  setOwnerSession: (owner: OwnerIdentity | null, token?: string | null) => void;
  logoutBuyer: () => Promise<void>;
  logoutOwner: () => Promise<void>;
  cart: CartItem[];
  cartProducts: Product[];
  cartTotals: ReturnType<typeof calculateCartTotals>;
  cartDrawerOpen: boolean;
  setCartDrawerOpen: (open: boolean) => void;
  addToCart: (product: Product, quantity?: number, selectedVariant?: string, openDrawer?: boolean) => void;
  updateCartQuantity: (productId: string, selectedVariant: string | undefined, quantity: number) => void;
  removeFromCart: (productId: string, selectedVariant: string | undefined) => void;
  clearCart: () => void;
  lastOrderResult: OrderConfirmationResult | null;
  setLastOrderResult: (result: OrderConfirmationResult | null) => void;
  toggleWishlist: (productId: string) => Promise<void>;
  toast: string | null;
  showToast: (msg: string) => void;
}

const CART_STORAGE_KEY = 'printoo3d_cart_v1';

const StoreContext = createContext<StoreContextValue | null>(null);

function normalizeRoute(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  if (pathname === '/admin') return '/owner-dashboard';
  if (pathname === '/owner') return '/owner-dashboard';
  if (pathname === '/admin/login' || pathname === '/owner/login') return '/owner-login';
  if (pathname === '/account') return '/buyer-dashboard';
  if (pathname === '/orders') return '/my-orders';
  return pathname;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<string>(() =>
    normalizeRoute(window.location.pathname + window.location.search)
  );
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingStore, setLoadingStore] = useState(true);
  const [buyer, setBuyer] = useState<BuyerProfile | null>(null);
  const [owner, setOwner] = useState<OwnerIdentity | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [lastOrderResult, setLastOrderResult] = useState<OrderConfirmationResult | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage errors
    }
  }, [cart]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(normalizeRoute(window.location.pathname + window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const navigate = useCallback((to: string) => {
    const normalized = normalizeRoute(to);
    if (normalized !== route) {
      window.history.pushState({}, '', normalized);
      setRoute(normalized);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [route]);

  const refreshStore = useCallback(async () => {
    setLoadingStore(true);
    try {
      const [pubData, prodData] = await Promise.all([
        apiRequest<{ settings: StoreSettings; categories: Category[] }>('/api/store/public', {
          authScope: 'none',
        }),
        apiRequest<{ items: Product[] }>('/api/products?pageSize=48', { authScope: 'none' }),
      ]);
      setSettings(pubData.settings);
      setCategories(pubData.categories);
      setProducts(prodData.items);
    } catch (err) {
      console.error('Failed to load store data:', err);
    } finally {
      setLoadingStore(false);
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const [buyerRes, ownerRes] = await Promise.all([
        apiRequest<{ user: BuyerProfile | null }>('/api/auth/me', { authScope: 'buyer' }).catch(() => ({
          user: null,
        })),
        apiRequest<{ authenticated: boolean; owner: OwnerIdentity | null }>('/api/owner/setup-status', {
          authScope: 'owner',
        }).catch(() => ({ authenticated: false, owner: null })),
      ]);
      setBuyer(buyerRes.user);
      setOwner(ownerRes.authenticated ? ownerRes.owner : null);
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    void refreshStore();
    void refreshAuth();
  }, [refreshStore, refreshAuth]);

  const setBuyerSession = useCallback((nextBuyer: BuyerProfile | null, token?: string | null) => {
    if (token !== undefined) setBuyerToken(token);
    setBuyer(nextBuyer);
  }, []);

  const setOwnerSession = useCallback((nextOwner: OwnerIdentity | null, token?: string | null) => {
    if (token !== undefined) setOwnerToken(token);
    setOwner(nextOwner);
  }, []);

  const logoutBuyer = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', authScope: 'buyer' });
      await firebaseSignOut(auth).catch(() => undefined);
    } finally {
      setBuyerToken(null);
      setBuyer(null);
      showToast('Signed out of your account.');
    }
  }, [showToast]);

  const logoutOwner = useCallback(async () => {
    try {
      await apiRequest('/api/owner/auth/logout', { method: 'POST', authScope: 'owner' });
      await firebaseSignOut(auth).catch(() => undefined);
    } finally {
      setOwnerToken(null);
      setOwner(null);
      showToast('Signed out of Owner Dashboard.');
    }
  }, [showToast]);

  const addToCart = useCallback(
    (product: Product, quantity = 1, selectedVariant?: string, openDrawer = true) => {
      if (product.stock <= 0) {
        showToast('This product is currently out of stock.');
        return;
      }
      const variant = selectedVariant || product.variants[0] || undefined;
      setCart((prev) => {
        const idx = prev.findIndex(
          (i) => i.productId === product.id && (i.selectedVariant || '') === (variant || '')
        );
        if (idx >= 0) {
          const updated = [...prev];
          const nextQty = Math.min(product.stock, updated[idx].quantity + quantity);
          updated[idx] = { ...updated[idx], quantity: nextQty };
          return updated;
        }
        return [...prev, { productId: product.id, quantity: Math.min(product.stock, quantity), selectedVariant: variant }];
      });
      if (openDrawer) {
        setCartDrawerOpen(true);
      } else {
        showToast(`Added "${product.title}" to cart.`);
      }
    },
    [showToast]
  );

  const updateCartQuantity = useCallback(
    (productId: string, selectedVariant: string | undefined, quantity: number) => {
      setCart((prev) => {
        if (quantity <= 0) {
          return prev.filter(
            (i) => !(i.productId === productId && (i.selectedVariant || '') === (selectedVariant || ''))
          );
        }
        const prod = products.find((p) => p.id === productId);
        const maxQty = prod ? Math.max(1, prod.stock) : 50;
        return prev.map((i) =>
          i.productId === productId && (i.selectedVariant || '') === (selectedVariant || '')
            ? { ...i, quantity: Math.min(maxQty, Math.floor(quantity)) }
            : i
        );
      });
    },
    [products]
  );

  const removeFromCart = useCallback((productId: string, selectedVariant: string | undefined) => {
    setCart((prev) =>
      prev.filter(
        (i) => !(i.productId === productId && (i.selectedVariant || '') === (selectedVariant || ''))
      )
    );
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const toggleWishlist = useCallback(
    async (productId: string) => {
      if (!buyer) {
        showToast('Please sign in as a buyer to save items to your wishlist.');
        navigate('/login');
        return;
      }
      try {
        const res = await apiRequest<{ wishlistIds: string[]; saved: boolean }>(
          `/api/buyer/wishlist/${productId}`,
          { method: 'POST', authScope: 'buyer' }
        );
        setBuyer((prev) => (prev ? { ...prev, wishlistIds: res.wishlistIds } : prev));
        showToast(res.saved ? 'Saved to wishlist.' : 'Removed from wishlist.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to update wishlist.');
      }
    },
    [buyer, navigate, showToast]
  );

  const cartTotals = useMemo(
    () =>
      calculateCartTotals(
        cart,
        products,
        settings?.freeShippingThresholdInr ?? 999,
        settings?.shippingFeeInr ?? 79
      ),
    [cart, products, settings]
  );

  const cartProducts = useMemo(() => {
    const ids = new Set(cart.map((c) => c.productId));
    return products.filter((p) => ids.has(p.id));
  }, [cart, products]);

  const value: StoreContextValue = {
    route,
    navigate,
    settings,
    categories,
    products,
    loadingStore,
    refreshStore,
    buyer,
    owner,
    authReady,
    refreshAuth,
    setBuyerSession,
    setOwnerSession,
    logoutBuyer,
    logoutOwner,
    cart,
    cartProducts,
    cartTotals,
    cartDrawerOpen,
    setCartDrawerOpen,
    addToCart,
    updateCartQuantity,
    removeFromCart,
    clearCart,
    lastOrderResult,
    setLastOrderResult,
    toggleWishlist,
    toast,
    showToast,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
