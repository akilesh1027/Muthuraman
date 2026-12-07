import { ShoppingBag, User, Menu, X } from 'lucide-react';
import { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { BrandLogo } from './BrandLogo';

export function Header() {
  const { route, navigate, settings, buyer, owner, cartTotals, setCartDrawerOpen } = useStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const brandName = settings?.storeName || 'Printoo.3D_27';
  const currentPath = route.split('?')[0];

  const navLinks = [
    { label: 'Shop', to: '/shop' },
    { label: 'Printers', to: '/shop?category=cat-printers' },
    { label: 'Custom 3D', to: '/buyer-dashboard?tab=projects' },
    { label: 'My Orders', to: '/my-orders' },
    { label: 'Contact', to: '/contact' },
  ];

  const accountTarget = owner
    ? '/owner-dashboard'
    : buyer
    ? '/buyer-dashboard'
    : '/login';
  const accountLabel = owner
    ? 'Owner Studio'
    : buyer
    ? buyer.displayName.split(' ')[0]
    : 'Sign In';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-gray-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Official Printoo.3D_27 Brand Logo */}
        <a
          href="/"
          aria-label={brandName}
          onClick={(e) => {
            e.preventDefault();
            navigate('/');
          }}
          className="inline-flex items-center shrink-0 py-1 hover:opacity-85 transition-opacity"
        >
          <BrandLogo variant="lockup" className="h-11 w-auto" />
        </a>

        {/* Zone 2: 5 concise single-line text nav links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-gray-600">
          {navLinks.map((link) => {
            const isActive =
              currentPath === link.to.split('?')[0] &&
              (link.to.includes('?') ? route === link.to : currentPath === link.to);
            return (
              <a
                key={link.to}
                href={link.to}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(link.to);
                }}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#111827] hover:underline underline-offset-4 ${
                  isActive ? 'text-[#111827] font-semibold' : ''
                }`}
              >
                {link.label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Primary Action & Account */}
        <div className="flex items-center gap-3 shrink-0">
          <a
            href={accountTarget}
            onClick={(e) => {
              e.preventDefault();
              navigate(accountTarget);
            }}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-700 hover:text-[#111827] whitespace-nowrap shrink-0 transition-colors"
          >
            <User className="w-4 h-4" />
            <span className="max-w-[110px] truncate">{accountLabel}</span>
          </a>

          <button
            type="button"
            onClick={() => setCartDrawerOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="tabular-nums">Cart ({cartTotals.itemCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="md:hidden p-2 text-gray-700 hover:text-[#111827] rounded-lg border border-gray-200"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="md:hidden border-t border-gray-200 bg-white px-4 py-3 space-y-1">
          {navLinks.map((link) => (
            <a
              key={link.to}
              href={link.to}
              onClick={(e) => {
                e.preventDefault();
                setMobileMenuOpen(false);
                navigate(link.to);
              }}
              className="block py-2 text-sm font-medium text-gray-700 hover:text-[#F97316]"
            >
              {link.label}
            </a>
          ))}
          <a
            href={accountTarget}
            onClick={(e) => {
              e.preventDefault();
              setMobileMenuOpen(false);
              navigate(accountTarget);
            }}
            className="block py-2 text-sm font-semibold text-[#111827] border-t border-gray-100 mt-1 pt-2.5"
          >
            {accountLabel}
          </a>
        </div>
      )}
    </header>
  );
}
