import { getRedirectResult, signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { KeyRound, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { auth, googleProvider } from '../firebase';
import { BrandLogo } from '../components/BrandLogo';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import type { BuyerProfile, OwnerIdentity } from '../shared/types';

function formatGoogleAuthError(err: unknown): { cancelled: boolean; message: string } {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  const rawMsg = err instanceof Error ? err.message : '';

  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    rawMsg.includes('auth/popup-closed-by-user') ||
    rawMsg.includes('auth/cancelled-popup-request')
  ) {
    return {
      cancelled: true,
      message: 'Google sign-in was closed before finishing. Try again or sign in with your email and password.',
    };
  }
  if (code === 'auth/popup-blocked' || rawMsg.includes('auth/popup-blocked')) {
    return {
      cancelled: false,
      message: 'Pop-up was blocked by your browser. Please allow pop-ups or sign in with your email and password.',
    };
  }
  if (code === 'auth/unauthorized-domain' || rawMsg.includes('auth/unauthorized-domain')) {
    return {
      cancelled: false,
      message: 'Google sign-in is not authorized for this domain yet. Please use your email and password.',
    };
  }
  return {
    cancelled: false,
    message: rawMsg && !rawMsg.startsWith('Firebase: Error') ? rawMsg : 'Google sign-in failed. Please try email and password.',
  };
}

export function BuyerLoginPage() {
  const { navigate, setBuyerSession, showToast } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getRedirectResult(auth)
      .then(async (cred) => {
        if (!active || !cred?.user) return;
        const idToken = await cred.user.getIdToken();
        const res = await apiRequest<{ token: string; user: BuyerProfile }>('/api/auth/google-sync', {
          method: 'POST',
          authScope: 'none',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!active) return;
        setBuyerSession(res.user, res.token);
        showToast(`Signed in as ${res.user.displayName}.`);
        navigate('/buyer-dashboard');
      })
      .catch((err) => {
        if (!active) return;
        const parsed = formatGoogleAuthError(err);
        if (!parsed.cancelled) setError(parsed.message);
      });
    return () => {
      active = false;
    };
  }, [navigate, setBuyerSession, showToast]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: BuyerProfile }>('/api/auth/login', {
        method: 'POST',
        authScope: 'none',
        body: JSON.stringify({ email, password }),
      });
      setBuyerSession(res.user, res.token);
      showToast(`Welcome back, ${res.user.displayName}!`);
      navigate('/buyer-dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError(null);
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken();
      const res = await apiRequest<{ token: string; user: BuyerProfile }>('/api/auth/google-sync', {
        method: 'POST',
        authScope: 'none',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      setBuyerSession(res.user, res.token);
      showToast(`Signed in as ${res.user.displayName}.`);
      navigate('/buyer-dashboard');
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-blocked') {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirErr) {
          setError(formatGoogleAuthError(redirErr).message);
        }
      } else {
        const parsed = formatGoogleAuthError(err);
        if (parsed.cancelled) {
          showToast(parsed.message);
        } else {
          setError(parsed.message);
        }
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <div className="border border-gray-200 rounded-2xl p-6 sm:p-8 bg-white space-y-6">
        <div className="space-y-2">
          <BrandLogo variant="circle" className="w-12 h-12 border border-gray-200" />
          <h1 className="font-display text-2xl font-bold text-[#111827]">Buyer Sign In</h1>
          <p className="text-sm text-gray-600">
            Track your orders, manage saved addresses, and submit custom 3D modelling requests.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-gray-700 block mb-1">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="buyer@example.com"
              className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-gray-700 block mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            {loading ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <div className="relative flex py-1 items-center">
          <div className="flex-grow border-t border-gray-200" />
          <span className="shrink mx-3 text-xs text-gray-400">or</span>
          <div className="flex-grow border-t border-gray-200" />
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void handleGoogleLogin()}
          className="w-full py-2.5 px-4 text-sm font-semibold text-[#111827] bg-white border border-gray-300 hover:border-[#111827] rounded-lg transition-colors cursor-pointer"
        >
          Continue with Google
        </button>

        <div className="pt-2 border-t border-gray-100 text-sm text-gray-600 text-center space-y-2">
          <p>
            New customer?{' '}
            <a
              href="/register"
              onClick={(e) => {
                e.preventDefault();
                navigate('/register');
              }}
              className="font-semibold text-[#F97316] hover:underline"
            >
              Create a Buyer Account
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

export function BuyerRegisterPage() {
  const { navigate, setBuyerSession, showToast } = useStore();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      // Strictly buyer-only registration: no role selector or client-supplied role
      const res = await apiRequest<{ token: string; user: BuyerProfile }>('/api/auth/register', {
        method: 'POST',
        authScope: 'none',
        body: JSON.stringify({ displayName, email, phone, password }),
      });
      setBuyerSession(res.user, res.token);
      showToast('Buyer account created! Welcome to Printoo.3D_27.');
      navigate('/buyer-dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <div className="border border-gray-200 rounded-2xl p-6 sm:p-8 bg-white space-y-6">
        <div className="space-y-2">
          <BrandLogo variant="circle" className="w-12 h-12 border border-gray-200" />
          <h1 className="font-display text-2xl font-bold text-[#111827]">Create Buyer Account</h1>
          <p className="text-sm text-gray-600">
            Register as a customer to save addresses, request custom 3D prints, and track orders.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-gray-700 block mb-1">Full Name</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Aarav Sharma"
              className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-gray-700 block mb-1">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-gray-700 block mb-1">
              Phone / WhatsApp Number (optional)
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="9876543210"
              className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-gray-700 block mb-1">
              Password (minimum 6 characters)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 text-sm font-semibold text-white bg-[#F97316] hover:bg-[#EA580C] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            {loading ? 'Creating Account...' : 'Create Buyer Account'}
          </button>
        </form>

        <p className="text-sm text-gray-600 text-center pt-2 border-t border-gray-100">
          Already have a buyer account?{' '}
          <a
            href="/login"
            onClick={(e) => {
              e.preventDefault();
              navigate('/login');
            }}
            className="font-semibold text-[#111827] hover:text-[#F97316]"
          >
            Sign In
          </a>
        </p>
      </div>
    </div>
  );
}

interface SetupStatusResponse {
  ownerConfigured: boolean;
  requiresSetupSecret: boolean;
  recoverySecretConfigured: boolean;
  authenticated: boolean;
  owner: OwnerIdentity | null;
}

export function OwnerLoginPage() {
  const { route, navigate, setOwnerSession, showToast } = useStore();
  const redirectTarget = (() => {
    const query = route.includes('?') ? route.split('?')[1] : '';
    const candidate = new URLSearchParams(query).get('redirect') || '';
    return candidate.startsWith('/') && !candidate.startsWith('//')
      ? candidate
      : '/owner-dashboard';
  })();
  const [status, setStatus] = useState<SetupStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false);

  // Initial one-time setup state (only available if !ownerConfigured)
  const [setupDisplayName, setSetupDisplayName] = useState('Store Owner');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupSecret, setSetupSecret] = useState('');
  const [createdRecoveryCodes, setCreatedRecoveryCodes] = useState<string[] | null>(null);

  // Forgot password recovery view
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoverEmail, setRecoverEmail] = useState('');
  const [recoverCode, setRecoverCode] = useState('');
  const [recoverSecret, setRecoverSecret] = useState('');
  const [recoverNewPassword, setRecoverNewPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<SetupStatusResponse>('/api/owner/setup-status', { authScope: 'owner' })
      .then((res) => {
        if (!active) return;
        setStatus(res);
        if (res.authenticated && res.owner) {
          setOwnerSession(res.owner);
          navigate(redirectTarget);
        }
      })
      .catch(() => {
        if (!active) return;
        setStatus({
          ownerConfigured: true,
          requiresSetupSecret: false,
          recoverySecretConfigured: false,
          authenticated: false,
          owner: null,
        });
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [navigate, redirectTarget, setOwnerSession]);

  async function handleOwnerLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; owner: OwnerIdentity }>(
        '/api/owner/auth/login',
        {
          method: 'POST',
          authScope: 'none',
          body: JSON.stringify({
            email,
            password,
            totpCode: totpCode.trim() || undefined,
            recoveryCode: recoveryCode.trim() || undefined,
          }),
        }
      );
      setOwnerSession(res.owner, res.token);
      showToast('Owner authentication verified.');
      navigate(redirectTarget);
    } catch (err) {
      const payload = (err as Error & { payload?: { requiresTwoFactor?: boolean } }).payload;
      if (payload?.requiresTwoFactor) {
        setNeedsTwoFactor(true);
      }
      setError(err instanceof Error ? err.message : 'Invalid owner credentials or verification code.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleOwnerVerify() {
    setError(null);
    setSubmitting(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken();
      const res = await apiRequest<{ token: string; owner: OwnerIdentity }>(
        '/api/owner/auth/google-verify',
        {
          method: 'POST',
          authScope: 'none',
          headers: { Authorization: `Bearer ${idToken}` },
        }
      );
      setOwnerSession(res.owner, res.token);
      showToast('Owner Google verification succeeded.');
      navigate(redirectTarget);
    } catch (err) {
      const parsed = formatGoogleAuthError(err);
      if (parsed.cancelled) {
        showToast(parsed.message);
      } else {
        setError(parsed.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleInitialOwnerSetup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        token: string;
        owner: OwnerIdentity;
        recoveryCodes: string[];
      }>('/api/owner/setup', {
        method: 'POST',
        authScope: 'none',
        body: JSON.stringify({
          displayName: setupDisplayName,
          email: setupEmail,
          password: setupPassword,
          setupSecret: setupSecret.trim() || undefined,
        }),
      });
      setOwnerSession(res.owner, res.token);
      setCreatedRecoveryCodes(res.recoveryCodes);
      showToast('Initial owner account created. One-time setup is now locked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete initial owner setup.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecoverPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/owner/auth/recover', {
        method: 'POST',
        authScope: 'none',
        body: JSON.stringify({
          email: recoverEmail,
          recoveryCode: recoverCode.trim() || undefined,
          recoverySecret: recoverSecret.trim() || undefined,
          newPassword: recoverNewPassword,
        }),
      });
      setInfoMessage(res.message);
      setRecoveryMode(false);
      setEmail(recoverEmail);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recovery verification failed.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingStatus) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center text-sm text-gray-500">
        Checking owner security status...
      </div>
    );
  }

  if (createdRecoveryCodes) {
    return (
      <div className="max-w-lg mx-auto px-4 py-14">
        <div className="border border-gray-200 rounded-2xl p-6 sm:p-8 bg-white space-y-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-7 h-7 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h1 className="font-display text-2xl font-bold text-[#111827]">
                Owner Account Initialized
              </h1>
              <p className="text-sm text-gray-600 mt-1">
                One-time setup is now permanently closed. Save these 6 single-use backup recovery codes in a safe place—they will not be displayed again.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 p-4 rounded-xl bg-gray-50 border border-gray-200 font-mono text-sm text-[#111827]">
            {createdRecoveryCodes.map((code) => (
              <div key={code} className="px-3 py-1.5 bg-white border border-gray-200 rounded-md text-center">
                {code}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => navigate('/owner-dashboard')}
            className="w-full py-3 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg transition-colors cursor-pointer"
          >
            Continue to Owner Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (status && !status.ownerConfigured) {
    return (
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="border border-gray-200 rounded-2xl p-6 sm:p-8 bg-white space-y-6">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F97316] uppercase tracking-wider">
              <KeyRound className="w-3.5 h-3.5" /> Protected Initial Setup
            </div>
            <h1 className="font-display text-2xl font-bold text-[#111827]">
              Initialize Store Owner Account
            </h1>
            <p className="text-sm text-gray-600">
              This one-time private setup creates the sole authorized Printoo.3D_27 owner account and disables itself permanently afterward.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleInitialOwnerSetup} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">Owner Name</label>
              <input
                type="text"
                required
                value={setupDisplayName}
                onChange={(e) => setSetupDisplayName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">Owner Email</label>
              <input
                type="email"
                required
                value={setupEmail}
                onChange={(e) => setSetupEmail(e.target.value)}
                placeholder="owner@printoo3d.in"
                className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">
                Password (minimum 8 characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={setupPassword}
                onChange={(e) => setSetupPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg"
              />
            </div>

            {status.requiresSetupSecret && (
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Server Setup Secret
                </label>
                <input
                  type="password"
                  required
                  value={setupSecret}
                  onChange={(e) => setSetupSecret(e.target.value)}
                  placeholder="Configured in server environment"
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Creating Owner Account...' : 'Complete One-Time Owner Setup'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <div className="border border-gray-200 rounded-2xl p-6 sm:p-8 bg-white space-y-6">
        <div className="space-y-2">
          <BrandLogo variant="circle" className="w-12 h-12 border border-gray-200" />
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 uppercase tracking-wider">
            <Lock className="w-3.5 h-3.5 text-[#F97316]" /> Authorized Owner Portal
          </div>
          <h1 className="font-display text-2xl font-bold text-[#111827]">
            {recoveryMode ? 'Owner Account Recovery' : 'Owner Sign In'}
          </h1>
          <p className="text-sm text-gray-600">
            {recoveryMode
              ? 'Verify your backup recovery code or server recovery secret to reset the owner password.'
              : 'Restricted to the authorized Printoo.3D_27 store owner account.'}
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
            {error}
          </div>
        )}
        {infoMessage && (
          <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-700">
            {infoMessage}
          </div>
        )}

        {recoveryMode ? (
          <form onSubmit={handleRecoverPassword} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">Owner Email</label>
              <input
                type="email"
                required
                value={recoverEmail}
                onChange={(e) => setRecoverEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">
                One-Time Backup Recovery Code
              </label>
              <input
                type="text"
                value={recoverCode}
                onChange={(e) => setRecoverCode(e.target.value)}
                placeholder="XXXX-XXXXXX"
                className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg font-mono"
              />
            </div>

            {status?.recoverySecretConfigured && (
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Or Server Recovery Secret
                </label>
                <input
                  type="password"
                  value={recoverSecret}
                  onChange={(e) => setRecoverSecret(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">
                New Password (8+ characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={recoverNewPassword}
                onChange={(e) => setRecoverNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg cursor-pointer"
              >
                {submitting ? 'Verifying...' : 'Reset Owner Password'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecoveryMode(false);
                  setError(null);
                }}
                className="px-4 py-2.5 text-sm font-semibold text-gray-700 border border-gray-300 rounded-lg cursor-pointer"
              >
                Back
              </button>
            </div>
          </form>
        ) : (
          <>
            <form onSubmit={handleOwnerLogin} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Owner Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-gray-700">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setRecoveryMode(true);
                      setError(null);
                    }}
                    className="text-xs font-medium text-[#F97316] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg"
                />
              </div>

              {needsTwoFactor && (
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-gray-700 block mb-1">
                      Authenticator 6-Digit Code
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg font-mono bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-500 block mb-1">
                      Or Use a Backup Recovery Code
                    </label>
                    <input
                      type="text"
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value)}
                      placeholder="XXXX-XXXXXX"
                      className="w-full px-3.5 py-2 text-sm border border-gray-300 rounded-lg font-mono bg-white"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#111827] hover:bg-[#F97316] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Verifying...' : 'Sign In to Owner Dashboard'}
              </button>
            </form>

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-gray-200" />
              <span className="shrink mx-3 text-xs text-gray-400">or verify with Google</span>
              <div className="flex-grow border-t border-gray-200" />
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleGoogleOwnerVerify()}
              className="w-full py-2.5 text-sm font-semibold text-[#111827] border border-gray-300 hover:border-[#111827] rounded-lg cursor-pointer"
            >
              Verify Authorized Owner Google Account
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function AccessDeniedPage() {
  const { navigate, buyer } = useStore();
  return (
    <div className="max-w-md mx-auto px-4 py-20 text-center space-y-4">
      <ShieldAlert className="w-12 h-12 mx-auto text-red-600" />
      <h1 className="font-display text-2xl font-bold text-[#111827]">Access Denied</h1>
      <p className="text-sm text-gray-600">
        You do not have permission to access the Store Owner Dashboard. This section is restricted exclusively to the authorized store owner.
      </p>
      <div className="flex justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => navigate(buyer ? '/buyer-dashboard' : '/')}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
        >
          {buyer ? 'Go to Buyer Dashboard' : 'Return to Storefront'}
        </button>
        <button
          type="button"
          onClick={() => navigate('/owner-login')}
          className="px-5 py-2.5 text-sm font-semibold text-[#111827] border border-gray-300 rounded-lg cursor-pointer"
        >
          Owner Login
        </button>
      </div>
    </div>
  );
}
