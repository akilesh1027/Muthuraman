import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { filterAndSortProducts, formatInr } from '../shared/store';
import { ProductCard } from '../components/ProductCard';

export function ShopPage() {
  const { route, categories, products, loadingStore } = useStore();

  const initialCategory = useMemo(() => {
    const queryStr = route.split('?')[1] || '';
    return new URLSearchParams(queryStr).get('category') || 'all';
  }, [route]);

  const [category, setCategory] = useState(initialCategory);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'featured' | 'price-asc' | 'price-desc' | 'rating' | 'newest'>(
    'featured'
  );
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [minRating, setMinRating] = useState<string>('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setCategory(initialCategory);
    setPage(1);
  }, [initialCategory]);

  const result = useMemo(
    () =>
      filterAndSortProducts(products, {
        search,
        category,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        minRating: minRating ? Number(minRating) : undefined,
        inStockOnly,
        sort,
        page,
        pageSize: 12,
      }),
    [products, search, category, maxPrice, minRating, inStockOnly, sort, page]
  );

  const hasFilters =
    search.trim() !== '' ||
    category !== 'all' ||
    maxPrice !== '' ||
    minRating !== '' ||
    inStockOnly ||
    sort !== 'featured';

  function resetFilters() {
    setSearch('');
    setCategory('all');
    setMaxPrice('');
    setMinRating('');
    setInStockOnly(false);
    setSort('featured');
    setPage(1);
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-gray-200">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#111827]">3D Printing Catalog</h1>
          <p className="text-sm text-gray-600 mt-1">
            {result.total} product{result.total === 1 ? '' : 's'} ready to order online and confirm via WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search printers, PLA, gifts..."
              className="pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg bg-white w-64 focus:outline-none focus:ring-2 focus:ring-[#F97316]/30 focus:border-[#F97316]"
            />
          </div>

          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as typeof sort);
              setPage(1);
            }}
            aria-label="Sort products"
            className="px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
          >
            <option value="featured">Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="rating">Top Rated</option>
            <option value="newest">Newest</option>
          </select>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="py-4 flex flex-wrap items-center gap-3 border-b border-gray-100">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 uppercase tracking-wider mr-1">
          <SlidersHorizontal className="w-3.5 h-3.5" /> Filters
        </span>

        <select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          aria-label="Category filter"
          className="px-3 py-1.5 text-sm border border-gray-300 rounded-lg bg-white"
        >
          <option value="all">All Categories</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>

        <select
          value={maxPrice}
          onChange={(e) => {
            setMaxPrice(e.target.value);
            setPage(1);
          }}
          aria-label="Maximum price filter"
          className="px-3 py-1.5 text-sm border border-gray-300 rounded-lg bg-white"
        >
          <option value="">Any Price</option>
          <option value="1000">Under {formatInr(1000)}</option>
          <option value="2500">Under {formatInr(2500)}</option>
          <option value="5000">Under {formatInr(5000)}</option>
          <option value="30000">Under {formatInr(30000)}</option>
        </select>

        <select
          value={minRating}
          onChange={(e) => {
            setMinRating(e.target.value);
            setPage(1);
          }}
          aria-label="Minimum rating filter"
          className="px-3 py-1.5 text-sm border border-gray-300 rounded-lg bg-white"
        >
          <option value="">Any Rating</option>
          <option value="4.5">4.5★ &amp; above</option>
          <option value="4">4.0★ &amp; above</option>
        </select>

        <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer ml-1">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => {
              setInStockOnly(e.target.checked);
              setPage(1);
            }}
            className="rounded border-gray-300 text-[#F97316] focus:ring-[#F97316]"
          />
          <span>In Stock Only</span>
        </label>

        {hasFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-gray-600 hover:text-[#111827] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> Reset Filters
          </button>
        )}
      </div>

      {/* Product Grid */}
      {loadingStore ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 py-8">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="border border-gray-200 rounded-xl p-4 space-y-3 animate-pulse">
              <div className="aspect-[4/3] bg-gray-100 rounded-lg" />
              <div className="h-4 bg-gray-100 rounded w-3/4" />
              <div className="h-4 bg-gray-100 rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : result.items.length === 0 ? (
        <div className="py-20 text-center space-y-3">
          <p className="font-display text-lg font-bold text-[#111827]">
            No matching products found
          </p>
          <p className="text-sm text-gray-500">
            Try clearing your search or selecting another category.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer"
          >
            Show All Products
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 py-8">
            {result.items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>

          {result.totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <button
                type="button"
                disabled={result.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-4 py-2 text-sm border border-gray-300 rounded-lg disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <span className="text-sm text-gray-600 px-3 tabular-nums">
                Page {result.page} of {result.totalPages}
              </span>
              <button
                type="button"
                disabled={result.page >= result.totalPages}
                onClick={() => setPage((p) => Math.min(result.totalPages, p + 1))}
                className="px-4 py-2 text-sm border border-gray-300 rounded-lg disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
