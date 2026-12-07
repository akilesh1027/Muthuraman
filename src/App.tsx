import { StoreProvider, useStore } from './context/StoreContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { CartDrawer } from './components/CartDrawer';
import { HomePage } from './pages/HomePage';
import { ShopPage } from './pages/ShopPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CartPage, CheckoutPage } from './pages/CheckoutPage';
import { OrderSuccessPage } from './pages/OrderSuccessPage';
import {
  AccessDeniedPage,
  BuyerLoginPage,
  BuyerRegisterPage,
  OwnerLoginPage,
} from './pages/AuthPages';
import { BuyerDashboardPage } from './pages/BuyerDashboardPage';
import { MyOrdersPage } from './pages/MyOrdersPage';
import { OwnerDashboardPage } from './pages/OwnerDashboardPage';
import { OwnerAcceptPage } from './pages/OwnerAcceptPage';
import { AboutPage, ContactPage, PolicyPage } from './pages/InfoPages';

function AppRoutes() {
  const { route, toast } = useStore();
  const path = route.split('?')[0];

  let content: React.ReactNode = <HomePage />;

  if (path === '/' || path === '') {
    content = <HomePage />;
  } else if (path === '/shop') {
    content = <ShopPage />;
  } else if (path.startsWith('/product/')) {
    const slugOrId = decodeURIComponent(path.slice('/product/'.length));
    content = <ProductDetailPage slugOrId={slugOrId} />;
  } else if (path === '/cart') {
    content = <CartPage />;
  } else if (path === '/checkout') {
    content = <CheckoutPage />;
  } else if (path === '/order-success') {
    content = <OrderSuccessPage />;
  } else if (path.startsWith('/order/')) {
    const orderNum = decodeURIComponent(path.slice('/order/'.length));
    content = <OrderSuccessPage orderNumberProp={orderNum} />;
  } else if (path === '/login') {
    content = <BuyerLoginPage />;
  } else if (path === '/register') {
    content = <BuyerRegisterPage />;
  } else if (path === '/buyer-dashboard') {
    content = <BuyerDashboardPage />;
  } else if (path === '/my-orders') {
    content = <MyOrdersPage />;
  } else if (path === '/owner-login') {
    content = <OwnerLoginPage />;
  } else if (path === '/owner-dashboard') {
    content = <OwnerDashboardPage />;
  } else if (path === '/owner-accept') {
    content = <OwnerAcceptPage />;
  } else if (path === '/access-denied') {
    content = <AccessDeniedPage />;
  } else if (path === '/about') {
    content = <AboutPage />;
  } else if (path === '/contact') {
    content = <ContactPage />;
  } else if (path.startsWith('/policies/')) {
    content = <PolicyPage type={path.slice('/policies/'.length)} />;
  } else {
    content = <HomePage />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#111827]">
      <Header />
      <main className="flex-1">{content}</main>
      <Footer />
      <CartDrawer />

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl bg-[#111827] text-white text-sm font-medium shadow-xl border border-gray-800"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <AppRoutes />
      </StoreProvider>
    </ErrorBoundary>
  );
}
