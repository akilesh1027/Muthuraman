import {
  CheckCircle2,
  Download,
  FileText,
  LogOut,
  Package,
  Plus,
  Sparkles,
  Upload,
  User,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatInr } from '../shared/store';
import type { BuyerProfile, CustomProject, Order, PrivateFileRecord } from '../shared/types';
import { ProductCard } from '../components/ProductCard';
import { MyOrdersList } from '../components/MyOrdersList';

type BuyerTab = 'orders' | 'projects' | 'wishlist' | 'profile';

export function BuyerDashboardPage() {
  const {
    route,
    navigate,
    buyer,
    authReady,
    products,
    setBuyerSession,
    logoutBuyer,
    refreshStore,
    showToast,
  } = useStore();

  const tabFromUrl = useMemo(() => {
    const q = route.split('?')[1] || '';
    const t = new URLSearchParams(q).get('tab');
    if (t === 'projects' || t === 'wishlist' || t === 'profile') return t;
    return 'orders';
  }, [route]);

  const [tab, setTab] = useState<BuyerTab>(tabFromUrl);
  useEffect(() => {
    setTab(tabFromUrl);
  }, [tabFromUrl]);

  const [orders, setOrders] = useState<Order[]>([]);
  const [projects, setProjects] = useState<CustomProject[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // Custom 3D Project request form
  const [showNewProject, setShowNewProject] = useState(false);
  const [projTitle, setProjTitle] = useState('');
  const [projCategory, setProjCategory] = useState('Custom CAD Prototype');
  const [projMaterial, setProjMaterial] = useState('Matte PLA+');
  const [projDimensions, setProjDimensions] = useState('');
  const [projTargetDate, setProjTargetDate] = useState('');
  const [projDescription, setProjDescription] = useState('');
  const [projFiles, setProjFiles] = useState<FileList | null>(null);
  const [submittingProj, setSubmittingProj] = useState(false);

  // Payment & revision inline forms per project
  const [txRefMap, setTxRefMap] = useState<Record<string, string>>({});
  const [revisionNoteMap, setRevisionNoteMap] = useState<Record<string, string>>({});

  // Profile form
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [addrName, setAddrName] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrState, setAddrState] = useState('');
  const [addrPincode, setAddrPincode] = useState('');
  const [addrLandmark, setAddrLandmark] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (authReady && !buyer) {
      navigate('/login');
    }
  }, [authReady, buyer, navigate]);

  useEffect(() => {
    if (!buyer) return;
    setDisplayName(buyer.displayName || '');
    setPhone(buyer.phone || '');
    setAddrName(buyer.defaultAddress?.fullName || buyer.displayName || '');
    setAddrPhone(buyer.defaultAddress?.phone || buyer.phone || '');
    setAddrStreet(buyer.defaultAddress?.street || '');
    setAddrCity(buyer.defaultAddress?.city || '');
    setAddrState(buyer.defaultAddress?.state || '');
    setAddrPincode(buyer.defaultAddress?.pincode || '');
    setAddrLandmark(buyer.defaultAddress?.landmark || '');
  }, [buyer]);

  const loadBuyerData = useCallback(async () => {
    if (!buyer) return;
    setLoadingData(true);
    try {
      const [ordRes, projRes] = await Promise.all([
        apiRequest<{ orders: Order[] }>('/api/buyer/orders', { authScope: 'buyer' }),
        apiRequest<{ projects: CustomProject[] }>('/api/buyer/projects', { authScope: 'buyer' }),
      ]);
      setOrders(ordRes.orders);
      setProjects(projRes.projects);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load dashboard data.');
    } finally {
      setLoadingData(false);
    }
  }, [buyer, showToast]);

  useEffect(() => {
    if (buyer) {
      void loadBuyerData();
    }
  }, [buyer, loadBuyerData]);

  async function handleCancelOrder(orderId: string) {
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${orderId}/cancel`, {
        method: 'POST',
        authScope: 'buyer',
        body: JSON.stringify({ reason: 'Cancelled by customer in Buyer Dashboard' }),
      });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      void refreshStore();
      showToast(`Order ${res.order.orderNumber} cancelled.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to cancel order.');
    }
  }

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingProj(true);
    try {
      const form = new FormData();
      form.append('title', projTitle);
      form.append('category', projCategory);
      form.append('material', projMaterial);
      form.append('dimensions', projDimensions || 'Standard');
      if (projTargetDate) form.append('targetDate', projTargetDate);
      form.append('description', projDescription);
      if (projFiles) {
        Array.from(projFiles).forEach((file) => form.append('references', file));
      }
      const res = await apiRequest<{ project: CustomProject }>('/api/buyer/projects', {
        method: 'POST',
        authScope: 'buyer',
        body: form,
      });
      setProjects((prev) => [res.project, ...prev]);
      setProjTitle('');
      setProjDimensions('');
      setProjTargetDate('');
      setProjDescription('');
      setProjFiles(null);
      setShowNewProject(false);
      showToast(`Custom 3D request ${res.project.projectNumber} submitted.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit custom 3D project.');
    } finally {
      setSubmittingProj(false);
    }
  }

  async function handleQuoteDecision(projectId: string, action: 'approve' | 'reject') {
    try {
      const res = await apiRequest<{ project: CustomProject }>(
        `/api/buyer/projects/${projectId}/quote-response`,
        {
          method: 'POST',
          authScope: 'buyer',
          body: JSON.stringify({ action }),
        }
      );
      setProjects((prev) => prev.map((p) => (p.id === projectId ? res.project : p)));
      showToast(action === 'approve' ? 'Quotation approved.' : 'Quotation declined.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update quotation response.');
    }
  }

  async function handleProjectPayment(projectId: string) {
    const transactionRef = (txRefMap[projectId] || '').trim();
    if (!transactionRef) {
      showToast('Enter your UPI or bank transaction reference ID.');
      return;
    }
    try {
      const res = await apiRequest<{ project: CustomProject }>(
        `/api/buyer/projects/${projectId}/payment`,
        {
          method: 'POST',
          authScope: 'buyer',
          body: JSON.stringify({ method: 'UPI / Direct Transfer', transactionRef }),
        }
      );
      setProjects((prev) => prev.map((p) => (p.id === projectId ? res.project : p)));
      setTxRefMap((prev) => ({ ...prev, [projectId]: '' }));
      showToast('Payment details submitted. Studio production has started.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to record payment.');
    }
  }

  async function handleRevisionSubmit(projectId: string) {
    const notes = (revisionNoteMap[projectId] || '').trim();
    if (notes.length < 5) {
      showToast('Please describe your requested revision clearly.');
      return;
    }
    try {
      const res = await apiRequest<{ project: CustomProject }>(
        `/api/buyer/projects/${projectId}/revision`,
        {
          method: 'POST',
          authScope: 'buyer',
          body: JSON.stringify({ notes }),
        }
      );
      setProjects((prev) => prev.map((p) => (p.id === projectId ? res.project : p)));
      setRevisionNoteMap((prev) => ({ ...prev, [projectId]: '' }));
      showToast('Revision request sent to studio.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit revision.');
    }
  }

  async function handleDownloadPrivateFile(file: PrivateFileRecord) {
    try {
      const res = await apiRequest<{ url: string }>(`/api/files/${file.id}/signed-url`, {
        method: 'POST',
        authScope: 'buyer',
      });
      const a = document.createElement('a');
      a.href = res.url;
      a.download = file.originalName;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to access private file.');
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const hasAddress = addrStreet.trim() || addrCity.trim() || addrPincode.trim();
      const res = await apiRequest<{ user: BuyerProfile }>('/api/buyer/profile', {
        method: 'PATCH',
        authScope: 'buyer',
        body: JSON.stringify({
          displayName,
          phone,
          ...(hasAddress
            ? {
                defaultAddress: {
                  fullName: addrName || displayName,
                  phone: addrPhone || phone,
                  email: buyer?.email,
                  street: addrStreet,
                  city: addrCity,
                  state: addrState,
                  pincode: addrPincode,
                  landmark: addrLandmark,
                },
              }
            : {}),
        }),
      });
      setBuyerSession(res.user);
      showToast('Profile and delivery address saved.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSavingProfile(false);
    }
  }

  if (!authReady || !buyer) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-gray-500">
        Loading your Buyer Dashboard...
      </div>
    );
  }

  const wishlistProducts = products.filter((p) => buyer.wishlistIds?.includes(p.id));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-gray-200">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#F97316]">
            Buyer Dashboard · {buyer.email}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#111827] mt-1">
            Welcome, {buyer.displayName}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void logoutBuyer().then(() => navigate('/'))}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-gray-700 border border-gray-300 hover:border-[#111827] rounded-lg cursor-pointer self-start"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        {(
          [
            { id: 'orders', label: `My Orders (${orders.length})`, icon: Package },
            { id: 'projects', label: `Custom 3D Projects (${projects.length})`, icon: Sparkles },
            { id: 'wishlist', label: `Wishlist (${wishlistProducts.length})`, icon: CheckCircle2 },
            { id: 'profile', label: 'Profile & Address', icon: User },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                active
                  ? 'bg-[#111827] text-white'
                  : 'text-gray-600 hover:text-[#111827] hover:bg-gray-100'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Orders Tab */}
      {tab === 'orders' && (
        <MyOrdersList
          orders={orders}
          loading={loadingData}
          onCancelOrder={handleCancelOrder}
        />
      )}

      {/* Custom 3D Projects Tab */}
      {tab === 'projects' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#111827]">
                Custom 3D Modelling &amp; CAD Requests
              </h2>
              <p className="text-xs text-gray-600">
                Upload reference images privately, review quotes, pay via UPI, and download final 3D deliverables.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewProject((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-lg cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{showNewProject ? 'Close Form' : 'New 3D Request'}</span>
            </button>
          </div>

          {showNewProject && (
            <form
              onSubmit={handleCreateProject}
              className="border border-gray-200 rounded-xl p-6 bg-gray-50 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">
                    Project Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={projTitle}
                    onChange={(e) => setProjTitle(e.target.value)}
                    placeholder="Custom Raspberry Pi 5 Wall Enclosure"
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">Category</label>
                  <select
                    value={projCategory}
                    onChange={(e) => setProjCategory(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                  >
                    <option value="Custom CAD Prototype">Custom CAD Prototype</option>
                    <option value="Cosplay Helmet / Prop">Cosplay Helmet / Prop</option>
                    <option value="Architectural Scale Model">Architectural Scale Model</option>
                    <option value="Replacement Mechanical Part">Replacement Mechanical Part</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">
                    Preferred Material
                  </label>
                  <select
                    value={projMaterial}
                    onChange={(e) => setProjMaterial(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                  >
                    <option value="Matte PLA+">Matte PLA+</option>
                    <option value="PETG Structural">PETG Structural</option>
                    <option value="ABS / ASA Heat-Resistant">ABS / ASA Heat-Resistant</option>
                    <option value="STL / 3MF Digital Model Only">STL / 3MF Digital Model Only</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">
                    Target Dimensions (e.g. 120 × 85 × 40 mm)
                  </label>
                  <input
                    type="text"
                    value={projDimensions}
                    onChange={(e) => setProjDimensions(e.target.value)}
                    placeholder="120 x 85 x 40 mm"
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Design Requirements &amp; Tolerances *
                </label>
                <textarea
                  rows={3}
                  required
                  value={projDescription}
                  onChange={(e) => setProjDescription(e.target.value)}
                  placeholder="Describe wall thickness, mounting holes, finish, or print quantity..."
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">
                    Private Reference Files (JPG, PNG, PDF, STL, OBJ, 3MF — max 5)
                  </label>
                  <label className="flex items-center gap-2 px-3.5 py-2 text-sm border border-dashed border-gray-300 rounded-lg bg-white cursor-pointer hover:border-[#F97316]">
                    <Upload className="w-4 h-4 text-gray-500" />
                    <span className="truncate text-gray-600">
                      {projFiles && projFiles.length > 0
                        ? `${projFiles.length} file(s) selected`
                        : 'Choose reference files...'}
                    </span>
                    <input
                      type="file"
                      multiple
                      accept=".jpg,.jpeg,.png,.webp,.pdf,.stl,.obj,.3mf"
                      onChange={(e) => setProjFiles(e.target.files)}
                      className="hidden"
                    />
                  </label>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">
                    Target Delivery Date (optional)
                  </label>
                  <input
                    type="date"
                    value={projTargetDate}
                    onChange={(e) => setProjTargetDate(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingProj}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer disabled:opacity-60"
              >
                {submittingProj ? 'Submitting Request...' : 'Submit Custom 3D Request'}
              </button>
            </form>
          )}

          {projects.length === 0 ? (
            <div className="border border-gray-200 rounded-xl p-10 text-center text-sm text-gray-500">
              You have not submitted any custom 3D modelling requests yet.
            </div>
          ) : (
            <div className="space-y-4">
              {projects.map((proj) => (
                <div key={proj.id} className="border border-gray-200 rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-gray-100">
                    <div>
                      <div className="text-xs text-gray-500">
                        {proj.projectNumber} · {proj.category} · {proj.material} · {proj.dimensions}
                      </div>
                      <h3 className="font-display text-lg font-bold text-[#111827] mt-0.5">
                        {proj.title}
                      </h3>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-semibold text-[#111827]">Status: {proj.status}</p>
                      <p className="text-xs text-gray-500">Payment: {proj.paymentStatus}</p>
                    </div>
                  </div>

                  <p className="text-sm text-gray-600">{proj.description}</p>

                  {/* Quotation box */}
                  {proj.quotePriceInr && (
                    <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1 text-sm">
                        <p className="font-semibold text-[#111827]">
                          Studio Quote: <span className="tabular-nums">{formatInr(proj.quotePriceInr)}</span>
                        </p>
                        {proj.deliveryDate && (
                          <p className="text-xs text-gray-600">Estimated Delivery: {proj.deliveryDate}</p>
                        )}
                        {proj.quoteNotes && (
                          <p className="text-xs text-gray-600">{proj.quoteNotes}</p>
                        )}
                      </div>

                      {proj.status === 'Quoted' && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleQuoteDecision(proj.id, 'approve')}
                            className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                          >
                            Approve Quote
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleQuoteDecision(proj.id, 'reject')}
                            className="px-4 py-2 text-xs font-semibold text-red-600 border border-red-200 rounded-lg cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      )}

                      {proj.paymentStatus !== 'Paid' &&
                        ['Approved', 'In Progress', 'Review', 'Revision Requested', 'Completed'].includes(
                          proj.status
                        ) && (
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={txRefMap[proj.id] || ''}
                              onChange={(e) =>
                                setTxRefMap((prev) => ({ ...prev, [proj.id]: e.target.value }))
                              }
                              placeholder="UPI / Txn Ref ID"
                              className="px-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => void handleProjectPayment(proj.id)}
                              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer"
                            >
                              Submit Payment Ref
                            </button>
                          </div>
                        )}
                    </div>
                  )}

                  {/* Private Files (References & Final Deliverables) */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                        Your Private Reference Files ({proj.referenceFiles.length})
                      </p>
                      {proj.referenceFiles.length === 0 ? (
                        <p className="text-xs text-gray-400">No reference files uploaded.</p>
                      ) : (
                        <div className="space-y-1.5">
                          {proj.referenceFiles.map((file) => (
                            <button
                              key={file.id}
                              type="button"
                              onClick={() => void handleDownloadPrivateFile(file)}
                              className="w-full flex items-center justify-between px-3 py-2 text-xs border border-gray-200 rounded-lg hover:border-[#111827] cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-1.5 truncate">
                                <FileText className="w-3.5 h-3.5 text-gray-500 shrink-0" />
                                <span className="truncate">{file.originalName}</span>
                              </span>
                              <Download className="w-3.5 h-3.5 text-gray-500 shrink-0" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                        Final 3D Deliverables ({proj.deliverableFiles.length})
                      </p>
                      {proj.deliverableFiles.length === 0 ? (
                        <p className="text-xs text-gray-400">
                          Deliverables appear here once our studio finishes modelling.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {proj.deliverableFiles.map((file) => (
                            <button
                              key={file.id}
                              type="button"
                              onClick={() => void handleDownloadPrivateFile(file)}
                              className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 cursor-pointer"
                            >
                              <span className="truncate">{file.originalName}</span>
                              <Download className="w-3.5 h-3.5 shrink-0" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Revisions */}
                  {['In Progress', 'Review', 'Revision Requested'].includes(proj.status) && (
                    <div className="pt-3 border-t border-gray-100 flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={revisionNoteMap[proj.id] || ''}
                        onChange={(e) =>
                          setRevisionNoteMap((prev) => ({ ...prev, [proj.id]: e.target.value }))
                        }
                        placeholder="Request a design adjustment or tolerance tweak..."
                        className="flex-1 px-3 py-2 text-xs border border-gray-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => void handleRevisionSubmit(proj.id)}
                        className="px-4 py-2 text-xs font-semibold text-[#111827] border border-gray-300 hover:border-[#111827] rounded-lg cursor-pointer"
                      >
                        Request Revision
                      </button>
                    </div>
                  )}

                  {proj.revisions.length > 0 && (
                    <div className="text-xs text-gray-600 space-y-1 pt-2 border-t border-gray-100">
                      <p className="font-semibold text-gray-700">Revision History:</p>
                      {proj.revisions.map((rev) => (
                        <p key={rev.id}>
                          [{rev.status}] {rev.notes} · {new Date(rev.createdAt).toLocaleDateString('en-IN')}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Wishlist Tab */}
      {tab === 'wishlist' && (
        <div>
          {wishlistProducts.length === 0 ? (
            <div className="border border-gray-200 rounded-xl p-10 text-center space-y-3">
              <p className="font-medium text-[#111827]">Your wishlist is empty.</p>
              <button
                type="button"
                onClick={() => navigate('/shop')}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
              >
                Explore Products
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {wishlistProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Profile & Address Tab */}
      {tab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="max-w-2xl border border-gray-200 rounded-xl p-6 space-y-5"
        >
          <h2 className="font-display text-lg font-bold text-[#111827]">
            Account Details &amp; Default Delivery Address
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">Full Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">Phone Number</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-gray-100 space-y-4">
            <h3 className="text-sm font-semibold text-[#111827]">Saved Shipping Address</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">Recipient Name</label>
                <input
                  type="text"
                  value={addrName}
                  onChange={(e) => setAddrName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">Delivery Phone</label>
                <input
                  type="tel"
                  value={addrPhone}
                  onChange={(e) => setAddrPhone(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">Street Address</label>
              <input
                type="text"
                value={addrStreet}
                onChange={(e) => setAddrStreet(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">City</label>
                <input
                  type="text"
                  value={addrCity}
                  onChange={(e) => setAddrCity(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">State</label>
                <input
                  type="text"
                  value={addrState}
                  onChange={(e) => setAddrState(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">PIN Code</label>
                <input
                  type="text"
                  maxLength={6}
                  value={addrPincode}
                  onChange={(e) => setAddrPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">Landmark</label>
              <input
                type="text"
                value={addrLandmark}
                onChange={(e) => setAddrLandmark(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="px-6 py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer"
          >
            {savingProfile ? 'Saving...' : 'Save Profile & Address'}
          </button>
        </form>
      )}
    </div>
  );
}
