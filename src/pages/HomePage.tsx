import { ArrowRight, Layers, ShieldCheck, Truck, MessageCircle } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatInr } from '../shared/store';
import { SafeImage } from '../components/SafeImage';
import { ProductCard } from '../components/ProductCard';

export function HomePage() {
  const { navigate, settings, categories, products, loadingStore } = useStore();

  const featuredProducts = products.filter((p) => p.active && p.featured).slice(0, 8);
  const displayProducts = featuredProducts.length > 0 ? featuredProducts : products.filter((p) => p.active).slice(0, 8);
  const freeThreshold = settings?.freeShippingThresholdInr ?? 999;

  return (
    <div className="bg-white">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12 lg:pt-12 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#F97316]">
              3D Printers · Engineering Filaments · Custom CAD Studio
            </div>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#111827] leading-[1.08] headline-balance">
              Precision 3D Prints &amp; Studio Gear, Confirmed Direct with Us.
            </h1>
            <p className="text-base sm:text-lg text-gray-600 leading-relaxed max-w-xl">
              Shop calibrated CoreXY desktop printers, dry-sealed matte PLA spools, and functional workspace builds—or commission custom 3D modelling tailored to your specs.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigate('/shop')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-lg transition-colors cursor-pointer"
              >
                <span>Shop All Products</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/buyer-dashboard?tab=projects')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-[#111827] bg-white border border-gray-300 hover:border-[#111827] rounded-lg transition-colors cursor-pointer"
              >
                <span>Request Custom 3D Model</span>
              </button>
            </div>
            <p className="text-xs text-gray-500">
              Free delivery across India above {formatInr(freeThreshold)} · Instant WhatsApp order confirmation
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[280px] sm:min-h-[380px] rounded-2xl overflow-hidden border border-gray-200 bg-gray-100">
              <SafeImage
                src="/src/assets/images/hero_printoo_studio_1796298115902.jpg"
                alt="Printoo.3D_27 CoreXY 3D printing studio and matte prints"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Value Proposition Bar */}
      <section className="border-y border-gray-200 bg-gray-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="flex items-start gap-3">
            <MessageCircle className="w-5 h-5 text-[#F97316] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#111827]">Direct WhatsApp Checkout</p>
              <p className="text-xs text-gray-600 mt-0.5">
                Every order saves securely and pre-fills straight to our store WhatsApp.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Layers className="w-5 h-5 text-[#F97316] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#111827]">0.2 mm Calibrated Quality</p>
              <p className="text-xs text-gray-600 mt-0.5">
                Dimensional tolerances verified before dispatch from our studio.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Truck className="w-5 h-5 text-[#F97316] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#111827]">
                Free Delivery ≥ {formatInr(freeThreshold)}
              </p>
              <p className="text-xs text-gray-600 mt-0.5">
                Tracked pan-India shipping with protective foam packaging.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#F97316] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#111827]">Custom CAD &amp; Revisions</p>
              <p className="text-xs text-gray-600 mt-0.5">
                Private reference uploads, transparent quotes, and STL/3MF delivery.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Categories Section */}
      {categories.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
          <div className="flex items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#111827]">Shop by Category</h2>
              <p className="text-sm text-gray-600 mt-1">
                Explore hardware, dry-sealed filaments, and studio-crafted builds.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/shop')}
              className="text-sm font-semibold text-[#111827] hover:text-[#F97316] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>View Catalog</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {categories.slice(0, 4).map((cat) => (
              <a
                key={cat.id}
                href={`/shop?category=${cat.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(`/shop?category=${cat.id}`);
                }}
                className="group border border-gray-200 rounded-xl overflow-hidden bg-white hover:border-gray-300 transition-colors"
              >
                <div className="aspect-[4/3] bg-gray-100 overflow-hidden">
                  <SafeImage
                    src={cat.image}
                    alt={cat.name}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-[#111827] group-hover:text-[#F97316] transition-colors">
                      {cat.name}
                    </h3>
                    {typeof cat.productCount === 'number' && (
                      <span className="text-xs text-gray-500 tabular-nums">
                        {cat.productCount} items
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500 mt-1 line-clamp-2">{cat.description}</p>
                </div>
              </a>
            ))}
          </div>
        </section>
      )}

      {/* Featured Products */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-14">
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#111827]">Featured Studio Releases</h2>
            <p className="text-sm text-gray-600 mt-1">
              Ready-to-ship printers, filaments, and architectural decor.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="text-sm font-semibold text-[#111827] hover:text-[#F97316] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Browse All ({products.length})</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {loadingStore ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="border border-gray-200 rounded-xl p-4 space-y-3 animate-pulse">
                <div className="aspect-[4/3] bg-gray-100 rounded-lg" />
                <div className="h-4 bg-gray-100 rounded w-3/4" />
                <div className="h-4 bg-gray-100 rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {displayProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>

      {/* Custom 3D Modelling CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-6">
        <div className="border border-gray-200 rounded-2xl bg-gray-50 p-8 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#F97316]">
              Bespoke Engineering &amp; Cosplay Studio
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#111827]">
              Need a Custom CAD Part, Prototype, or Wearable Prop?
            </h2>
            <p className="text-sm sm:text-base text-gray-600 leading-relaxed max-w-2xl">
              Upload your sketches or reference images privately in your Buyer Dashboard. Our studio reviews tolerances, sends an upfront quote in INR, shares print-ready previews, and delivers your final STL/3MF files securely.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigate('/buyer-dashboard?tab=projects')}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg transition-colors cursor-pointer"
              >
                Start Custom 3D Project
              </button>
              <button
                type="button"
                onClick={() => navigate('/contact')}
                className="px-5 py-2.5 text-sm font-semibold text-[#111827] bg-white border border-gray-300 hover:border-[#111827] rounded-lg transition-colors cursor-pointer"
              >
                Talk to Our Studio
              </button>
            </div>
          </div>
          <div className="lg:col-span-5">
            <div className="aspect-[4/3] rounded-xl overflow-hidden border border-gray-200 bg-white">
              <SafeImage
                src="/src/assets/images/product_cyber_helmet_1796298115900.jpg"
                alt="Custom 3D printed wearable prototype"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
