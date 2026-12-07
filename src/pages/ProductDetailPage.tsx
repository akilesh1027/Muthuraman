import { ArrowLeft, Check, Heart, Minus, Plus, ShoppingBag, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatInr } from '../shared/store';
import type { Product, ProductReview } from '../shared/types';
import { SafeImage } from '../components/SafeImage';
import { ProductCard } from '../components/ProductCard';

interface ProductDetailPageProps {
  slugOrId: string;
}

export function ProductDetailPage({ slugOrId }: ProductDetailPageProps) {
  const { navigate, addToCart, buyer, toggleWishlist, showToast } = useStore();
  const [product, setProduct] = useState<Product | null>(null);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [related, setRelated] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedImage, setSelectedImage] = useState(0);
  const [selectedVariant, setSelectedVariant] = useState<string | undefined>(undefined);
  const [quantity, setQuantity] = useState(1);

  // Review form
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiRequest<{ product: Product; reviews: ProductReview[]; related: Product[] }>(
      `/api/products/${encodeURIComponent(slugOrId)}`,
      { authScope: 'none' }
    )
      .then((res) => {
        if (!active) return;
        setProduct(res.product);
        setReviews(res.reviews);
        setRelated(res.related);
        setSelectedImage(0);
        setSelectedVariant(res.product.variants[0]);
        setQuantity(1);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Product not found.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slugOrId]);

  async function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!product) return;
    setSubmittingReview(true);
    try {
      const res = await apiRequest<{ review: ProductReview; product: Product }>(
        `/api/products/${product.id}/reviews`,
        {
          method: 'POST',
          authScope: 'buyer',
          body: JSON.stringify({
            rating: reviewRating,
            title: reviewTitle,
            comment: reviewComment,
          }),
        }
      );
      setReviews((prev) => [res.review, ...prev]);
      setProduct(res.product);
      setReviewTitle('');
      setReviewComment('');
      showToast('Thank you! Your review has been published.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit review.');
    } finally {
      setSubmittingReview(false);
    }
  }

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 animate-pulse">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-6 aspect-[4/3] bg-gray-100 rounded-2xl" />
          <div className="lg:col-span-6 space-y-4">
            <div className="h-8 bg-gray-100 rounded w-3/4" />
            <div className="h-6 bg-gray-100 rounded w-1/3" />
            <div className="h-24 bg-gray-100 rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#111827]">Product Not Found</h1>
        <p className="text-sm text-gray-600">{error || 'This item is no longer available.'}</p>
        <button
          type="button"
          onClick={() => navigate('/shop')}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
        >
          Back to Catalog
        </button>
      </div>
    );
  }

  const inWishlist = Boolean(buyer?.wishlistIds?.includes(product.id));
  const discountPct =
    product.mrpInr > product.priceInr
      ? Math.round(((product.mrpInr - product.priceInr) / product.mrpInr) * 100)
      : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-14">
      <div>
        <button
          type="button"
          onClick={() => navigate('/shop')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-[#111827] mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Catalog
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Gallery */}
          <div className="lg:col-span-6 space-y-3">
            <div className="aspect-[4/3] rounded-2xl overflow-hidden border border-gray-200 bg-gray-100">
              <SafeImage
                src={product.images[selectedImage] || product.images[0]}
                alt={product.title}
                className="w-full h-full object-cover"
              />
            </div>
            {product.images.length > 1 && (
              <div className="grid grid-cols-4 gap-3">
                {product.images.map((img, idx) => (
                  <button
                    key={img + idx}
                    type="button"
                    onClick={() => setSelectedImage(idx)}
                    className={`aspect-[4/3] rounded-lg overflow-hidden border cursor-pointer ${
                      selectedImage === idx ? 'border-[#F97316] ring-2 ring-[#F97316]/30' : 'border-gray-200'
                    }`}
                  >
                    <SafeImage src={img} alt={`${product.title} view ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Info */}
          <div className="lg:col-span-6 space-y-6">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                {product.brand} · {product.categoryName} · SKU {product.sku}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#111827] leading-tight">
                {product.title}
              </h1>
              <div className="flex items-center gap-3 text-sm text-gray-600">
                <span className="inline-flex items-center gap-1 font-semibold text-[#111827] tabular-nums">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                  {product.rating.toFixed(1)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{product.reviewCount} reviews</span>
                <span aria-hidden="true">·</span>
                <span className={product.stock > 0 ? 'text-emerald-700 font-medium' : 'text-red-600 font-medium'}>
                  {product.stock > 0 ? `${product.stock} in stock` : 'Out of stock'}
                </span>
              </div>
            </div>

            <div className="flex items-baseline gap-3 pb-4 border-b border-gray-200">
              <span className="font-display text-3xl font-bold text-[#111827] tabular-nums">
                {formatInr(product.priceInr)}
              </span>
              {product.mrpInr > product.priceInr && (
                <span className="text-base text-gray-400 line-through tabular-nums">
                  {formatInr(product.mrpInr)}
                </span>
              )}
              {discountPct > 0 && (
                <span className="text-sm font-semibold text-emerald-700 tabular-nums">
                  Save {discountPct}%
                </span>
              )}
            </div>

            <p className="text-sm text-gray-600 leading-relaxed">{product.description}</p>

            {/* Variant selector */}
            {product.variants.length > 0 && (
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-gray-500 block">
                  Select Finish / Option
                </label>
                <div className="flex flex-wrap gap-2">
                  {product.variants.map((variant) => (
                    <button
                      key={variant}
                      type="button"
                      onClick={() => setSelectedVariant(variant)}
                      className={`px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                        selectedVariant === variant
                          ? 'border-[#111827] bg-[#111827] text-white'
                          : 'border-gray-300 bg-white text-gray-700 hover:border-gray-400'
                      }`}
                    >
                      {variant}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quantity & Actions */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <div className="inline-flex items-center border border-gray-300 rounded-lg">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="p-2.5 text-gray-600 hover:text-[#111827] cursor-pointer"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-10 text-center text-sm font-semibold tabular-nums">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(Math.max(1, product.stock), q + 1))}
                  className="p-2.5 text-gray-600 hover:text-[#111827] cursor-pointer"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={product.stock <= 0}
                onClick={() => addToCart(product, quantity, selectedVariant, true)}
                className="flex-1 min-w-[160px] py-3 px-5 text-sm font-semibold text-white bg-[#111827] hover:bg-gray-800 rounded-lg inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:bg-gray-200 disabled:text-gray-400"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Add to Cart</span>
              </button>

              <button
                type="button"
                disabled={product.stock <= 0}
                onClick={() => {
                  addToCart(product, quantity, selectedVariant, false);
                  navigate('/checkout');
                }}
                className="flex-1 min-w-[160px] py-3 px-5 text-sm font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-lg transition-colors cursor-pointer disabled:bg-gray-200 disabled:text-gray-400"
              >
                Buy Now via WhatsApp
              </button>

              <button
                type="button"
                onClick={() => void toggleWishlist(product.id)}
                aria-label="Toggle wishlist"
                className="p-3 border border-gray-300 rounded-lg hover:border-[#F97316] text-gray-700 cursor-pointer"
              >
                <Heart className={`w-5 h-5 ${inWishlist ? 'fill-[#F97316] text-[#F97316]' : ''}`} />
              </button>
            </div>

            <p className="text-xs text-gray-500">
              Estimated Dispatch: {product.deliveryEstimate} · Confirmed via Business WhatsApp upon checkout
            </p>

            {product.highlights.length > 0 && (
              <div className="pt-4 border-t border-gray-200 space-y-2">
                <h2 className="text-sm font-semibold text-[#111827]">Key Highlights</h2>
                <ul className="space-y-1.5 text-sm text-gray-600">
                  {product.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {product.specifications.length > 0 && (
              <div className="pt-4 border-t border-gray-200 space-y-2">
                <h2 className="text-sm font-semibold text-[#111827]">Technical Specifications</h2>
                <dl className="divide-y divide-gray-100 border border-gray-200 rounded-lg">
                  {product.specifications.map((spec) => (
                    <div key={spec.label} className="px-4 py-2.5 grid grid-cols-2 text-sm">
                      <dt className="text-gray-500">{spec.label}</dt>
                      <dd className="text-[#111827] font-medium tabular-nums text-right">{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Reviews */}
      <section className="pt-8 border-t border-gray-200 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-7 space-y-5">
          <h2 className="font-display text-xl font-bold text-[#111827]">
            Customer Reviews ({reviews.length})
          </h2>
          {reviews.length === 0 ? (
            <p className="text-sm text-gray-500">No reviews yet. Be the first verified customer to review this item.</p>
          ) : (
            <div className="space-y-4">
              {reviews.map((rev) => (
                <div key={rev.id} className="border border-gray-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#111827]">{rev.authorName}</span>
                      {rev.verifiedPurchase && (
                        <span className="text-xs font-medium text-emerald-700">· Verified Buyer</span>
                      )}
                    </div>
                    <span className="text-xs text-gray-500 tabular-nums">
                      {rev.rating}/5 ★ · {new Date(rev.createdAt).toLocaleDateString('en-IN')}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-[#111827]">{rev.title}</p>
                  <p className="text-sm text-gray-600">{rev.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          <div className="border border-gray-200 rounded-xl p-6 bg-gray-50 space-y-4">
            <h3 className="font-display text-base font-bold text-[#111827]">Write a Review</h3>
            {!buyer ? (
              <div className="space-y-3">
                <p className="text-sm text-gray-600">Sign in to your buyer account to leave a review.</p>
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                >
                  Sign In
                </button>
              </div>
            ) : (
              <form onSubmit={handleReviewSubmit} className="space-y-3">
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Rating</label>
                  <select
                    value={reviewRating}
                    onChange={(e) => setReviewRating(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                  >
                    <option value={5}>5 Stars — Excellent</option>
                    <option value={4}>4 Stars — Good</option>
                    <option value={3}>3 Stars — Average</option>
                    <option value={2}>2 Stars — Fair</option>
                    <option value={1}>1 Star — Poor</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Headline</label>
                  <input
                    type="text"
                    required
                    value={reviewTitle}
                    onChange={(e) => setReviewTitle(e.target.value)}
                    placeholder="Summary of print quality or fit"
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Comment</label>
                  <textarea
                    rows={3}
                    required
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Share how the product performed..."
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="w-full py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submittingReview ? 'Submitting...' : 'Submit Review'}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>

      {related.length > 0 && (
        <section className="pt-8 border-t border-gray-200 space-y-5">
          <h2 className="font-display text-xl font-bold text-[#111827]">Related Studio Products</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {related.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
