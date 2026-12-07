import { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { BrandLogo } from './BrandLogo';

export function Footer() {
  const { navigate, settings, showToast } = useStore();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const brandName = settings?.storeName || 'Printoo.3D_27';

  async function handleSubscribe(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/newsletter', {
        method: 'POST',
        authScope: 'none',
        body: JSON.stringify({ email }),
      });
      setEmail('');
      showToast(res.message);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to subscribe.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <footer className="border-t border-gray-200 bg-gray-50 mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="md:col-span-2 space-y-4">
            <div className="flex items-center gap-3.5">
              <BrandLogo variant="circle" className="w-14 h-14 shrink-0 border border-gray-200 shadow-xs" />
              <div className="space-y-0.5">
                <div className="font-display text-lg font-bold text-[#111827]">{brandName}</div>
                <p className="text-sm text-gray-600 max-w-md leading-relaxed">
                  {settings?.tagline ||
                    '3D Printers, Matte Filaments & Custom 3D Modelling — Order Online & Confirm Directly on WhatsApp.'}
                </p>
              </div>
            </div>
            <form onSubmit={handleSubscribe} className="flex flex-col sm:flex-row gap-2 max-w-md pt-1">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email for product drops"
                className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30 focus:border-[#F97316]"
              />
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Joining...' : 'Subscribe'}
              </button>
            </form>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[#111827] mb-3">Shop &amp; Studio</h3>
            <ul className="space-y-2 text-sm text-gray-600">
              <li>
                <a
                  href="/shop"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/shop');
                  }}
                  className="hover:text-[#111827]"
                >
                  All Products
                </a>
              </li>
              <li>
                <a
                  href="/buyer-dashboard?tab=projects"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/buyer-dashboard?tab=projects');
                  }}
                  className="hover:text-[#111827]"
                >
                  Custom 3D Requests
                </a>
              </li>
              <li>
                <a
                  href="/about"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/about');
                  }}
                  className="hover:text-[#111827]"
                >
                  About Us
                </a>
              </li>
              <li>
                <a
                  href="/contact"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/contact');
                  }}
                  className="hover:text-[#111827]"
                >
                  Contact Support
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[#111827] mb-3">Customer Care</h3>
            <ul className="space-y-2 text-sm text-gray-600">
              <li>
                <a
                  href="/policies/shipping"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/policies/shipping');
                  }}
                  className="hover:text-[#111827]"
                >
                  Shipping Policy
                </a>
              </li>
              <li>
                <a
                  href="/policies/refund"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/policies/refund');
                  }}
                  className="hover:text-[#111827]"
                >
                  Returns &amp; Refunds
                </a>
              </li>
              <li>
                <a
                  href="/policies/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/policies/privacy');
                  }}
                  className="hover:text-[#111827]"
                >
                  Privacy Policy
                </a>
              </li>
              <li>
                <a
                  href="/policies/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/policies/terms');
                  }}
                  className="hover:text-[#111827]"
                >
                  Terms of Service
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-gray-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-gray-500">
          <p>
            © {new Date().getFullYear()} {brandName}. All rights reserved.
          </p>
          <div className="flex items-center gap-4">
            <span>{settings?.businessAddress}</span>
            <span aria-hidden="true">·</span>
            <a
              href="/owner-login"
              onClick={(e) => {
                e.preventDefault();
                navigate('/owner-login');
              }}
              className="hover:text-[#111827] transition-colors"
            >
              Owner Portal
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
