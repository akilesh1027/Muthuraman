import { Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';

export function AboutPage() {
  const { settings, navigate } = useStore();
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#F97316]">
          About {settings?.storeName || 'Printoo.3D_27'}
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#111827]">
          Engineering-Grade Additive Manufacturing &amp; Custom 3D Modelling
        </h1>
        <p className="text-base text-gray-600 leading-relaxed">
          {settings?.policies.aboutSummary ||
            'Printoo.3D_27 is a precision 3D printing and custom CAD modelling studio delivering CoreXY printers, dry-sealed filaments, functional desk gear, and bespoke prototypes across India.'}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="border border-gray-200 rounded-xl p-5 space-y-2">
          <h2 className="font-display font-bold text-[#111827]">Calibrated Hardware</h2>
          <p className="text-sm text-gray-600">
            Every desktop printer and spare component is verified for reliable bed leveling, smooth extrusion, and consistent tolerances.
          </p>
        </div>
        <div className="border border-gray-200 rounded-xl p-5 space-y-2">
          <h2 className="font-display font-bold text-[#111827]">Custom CAD &amp; Prototyping</h2>
          <p className="text-sm text-gray-600">
            Submit reference images privately in your Buyer Dashboard for quotes, design previews, revisions, and downloadable 3D files.
          </p>
        </div>
        <div className="border border-gray-200 rounded-xl p-5 space-y-2">
          <h2 className="font-display font-bold text-[#111827]">Direct Owner WhatsApp</h2>
          <p className="text-sm text-gray-600">
            Orders save cleanly to our studio database first and immediately open a pre-filled WhatsApp order chat with the owner.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate('/shop')}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-lg cursor-pointer"
        >
          Shop Catalog
        </button>
        <button
          type="button"
          onClick={() => navigate('/buyer-dashboard?tab=projects')}
          className="px-5 py-2.5 text-sm font-semibold text-[#111827] border border-gray-300 rounded-lg cursor-pointer"
        >
          Request Custom 3D Project
        </button>
      </div>
    </div>
  );
}

export function ContactPage() {
  const { settings, showToast } = useStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/contact', {
        method: 'POST',
        authScope: 'none',
        body: JSON.stringify({ name, email, phone, subject, message }),
      });
      setSubmittedMsg(res.message);
      setName('');
      setEmail('');
      setPhone('');
      setSubject('');
      setMessage('');
      showToast('Inquiry sent to Printoo.3D_27.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit message.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-12 gap-10">
      <div className="md:col-span-5 space-y-5">
        <h1 className="font-display text-3xl font-bold text-[#111827]">Contact Our Studio</h1>
        <p className="text-sm text-gray-600 leading-relaxed">
          Questions about filament compatibility, custom batch quotes, or an existing order? Reach our team directly.
        </p>

        <div className="space-y-3 text-sm text-gray-700 pt-2">
          <div className="flex items-start gap-3">
            <Mail className="w-4 h-4 text-[#F97316] shrink-0 mt-1" />
            <span>{settings?.contactEmail || 'support@printoo3d.in'}</span>
          </div>
          <div className="flex items-start gap-3">
            <Phone className="w-4 h-4 text-[#F97316] shrink-0 mt-1" />
            <span>{settings?.supportPhone || '+91 90253 94907'}</span>
          </div>
          <div className="flex items-start gap-3">
            <MapPin className="w-4 h-4 text-[#F97316] shrink-0 mt-1" />
            <span>{settings?.businessAddress || 'Chennai & Bengaluru Studio, India'}</span>
          </div>
        </div>

        {settings?.whatsappNumber && (
          <a
            href={`https://wa.me/${settings.whatsappNumber}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Message Business WhatsApp</span>
          </a>
        )}
      </div>

      <div className="md:col-span-7 border border-gray-200 rounded-2xl p-6 sm:p-8 bg-white">
        {submittedMsg ? (
          <div className="space-y-3">
            <h2 className="font-display text-xl font-bold text-[#111827]">Message Received</h2>
            <p className="text-sm text-gray-600">{submittedMsg}</p>
            <button
              type="button"
              onClick={() => setSubmittedMsg(null)}
              className="px-4 py-2 text-sm font-semibold text-[#111827] border border-gray-300 rounded-lg cursor-pointer"
            >
              Send Another Inquiry
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">Phone</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">Subject *</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">Message *</label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer"
            >
              {submitting ? 'Sending...' : 'Send Message'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export function PolicyPage({ type }: { type: string }) {
  const { settings } = useStore();
  const policies = settings?.policies;

  const map: Record<string, { title: string; body: string }> = {
    shipping: {
      title: 'Shipping & Delivery Policy',
      body:
        policies?.shippingSummary ||
        'Orders dispatch within 1–3 business days across India. Free delivery applies automatically once your order meets our store threshold.',
    },
    refund: {
      title: 'Returns & Refund Policy',
      body:
        policies?.refundSummary ||
        'Unused hardware and sealed filament spools may be returned within 7 days of delivery. Custom 3D prints/CAD commissions are reviewed prior to fabrication.',
    },
    privacy: {
      title: 'Privacy Policy',
      body:
        policies?.privacySummary ||
        'Customer addresses, reference CAD sketches, and deliverables are stored securely and shared only for fulfilling your Printoo.3D_27 orders.',
    },
    terms: {
      title: 'Terms of Service',
      body:
        policies?.termsSummary ||
        'Orders placed on Printoo.3D_27 remain in Awaiting WhatsApp Confirmation until confirmed by the store owner via our Business WhatsApp.',
    },
  };

  const entry = map[type] || map.terms;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-4">
      <h1 className="font-display text-3xl font-bold text-[#111827]">{entry.title}</h1>
      <p className="text-base text-gray-600 leading-relaxed">{entry.body}</p>
    </div>
  );
}
