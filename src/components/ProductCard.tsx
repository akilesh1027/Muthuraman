import { Heart, ShoppingBag, Star } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatInr } from '../shared/store';
import type { Product } from '../shared/types';
import { SafeImage } from './SafeImage';

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const { navigate, addToCart, buyer, toggleWishlist } = useStore();
  const inWishlist = Boolean(buyer?.wishlistIds?.includes(product.id));
  const discountPct =
    product.mrpInr > product.priceInr
      ? Math.round(((product.mrpInr - product.priceInr) / product.mrpInr) * 100)
      : 0;

  return (
    <article className="group border border-gray-200 rounded-xl bg-white overflow-hidden flex flex-col hover:border-gray-300 transition-colors">
      <div className="relative aspect-[4/3] bg-gray-100 overflow-hidden">
        <a
          href={`/product/${product.slug}`}
          onClick={(e) => {
            e.preventDefault();
            navigate(`/product/${product.slug}`);
          }}
          className="block w-full h-full"
        >
          <SafeImage
            src={product.images[0]}
            alt={product.title}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        </a>
        <button
          type="button"
          onClick={() => void toggleWishlist(product.id)}
          aria-label={inWishlist ? 'Remove from wishlist' : 'Save to wishlist'}
          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/95 border border-gray-200 flex items-center justify-center text-gray-600 hover:text-[#F97316] transition-colors cursor-pointer"
        >
          <Heart
            className={`w-4 h-4 ${inWishlist ? 'fill-[#F97316] text-[#F97316]' : ''}`}
          />
        </button>
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
            <span className="truncate">{product.categoryName}</span>
            <span className="inline-flex items-center gap-1 text-gray-700 font-medium tabular-nums shrink-0">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              {product.rating.toFixed(1)}
            </span>
          </div>

          <a
            href={`/product/${product.slug}`}
            onClick={(e) => {
              e.preventDefault();
              navigate(`/product/${product.slug}`);
            }}
            className="block font-display text-sm font-bold text-[#111827] hover:text-[#F97316] line-clamp-2 leading-snug transition-colors"
          >
            {product.title}
          </a>

          <p className="text-xs text-gray-500">
            {product.stock > 0 ? `${product.deliveryEstimate}` : 'Out of stock'}
            {product.variants.length > 0 && ` · ${product.variants[0]}`}
          </p>
        </div>

        <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="font-display text-base font-bold text-[#111827] tabular-nums">
              {formatInr(product.priceInr)}
            </span>
            {product.mrpInr > product.priceInr && (
              <span className="text-xs text-gray-400 line-through tabular-nums">
                {formatInr(product.mrpInr)}
              </span>
            )}
            {discountPct > 0 && (
              <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                {discountPct}% off
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={product.stock <= 0}
            onClick={() => addToCart(product, 1, product.variants[0], true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg transition-colors cursor-pointer disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed shrink-0"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>{product.stock > 0 ? 'Add' : 'Sold Out'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
