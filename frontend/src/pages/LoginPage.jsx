import { useEffect, useState } from 'react';
import { ShieldCheck, Lock, User, AlertCircle, CheckCircle2, Landmark, X, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../api/client.js';

export function LoginPage() {
  const { login, timeoutMessage } = useAuth();
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);
  const [loginOpen, setLoginOpen] = useState(false);

  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [setupUserId, setSetupUserId] = useState('ryps.admin');
  const [setupFullName, setSetupFullName] = useState('BRYS Super Administrator');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupSuccess, setSetupSuccess] = useState('');

  useEffect(() => {
    apiRequest('/api/auth/setup-status')
      .then((res) => {
        setNeedsInitialSetup(Boolean(res.needsInitialSetup));
      })
      .catch(() => {})
      .finally(() => setCheckingSetup(false));
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(userId, password);
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInitialSetup = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiRequest('/api/auth/setup-initial-admin', {
        method: 'POST',
        body: {
          userId: setupUserId,
          fullName: setupFullName,
          email: setupEmail,
          password: setupPassword,
        },
      });
      setNeedsInitialSetup(false);
      setUserId(setupUserId);
      setSetupSuccess('Initial Super Admin account provisioned. Please sign in below.');
    } catch (err) {
      setError(err.message || 'Setup failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="relative min-h-screen min-h-[100svh] overflow-hidden bg-[#F8F7F2]">
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: `url('/images/parliament-bg.jpg')` }}
        role="img"
        aria-label="The Parliament of India"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-[#fffdf8]/95 via-[#fffdf8]/80 to-[#fffdf8]/10 sm:to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#fffdf8]/80 via-transparent to-[#fffdf8]/20" />

      <section className="relative z-10 flex min-h-screen min-h-[100svh] flex-col px-6 py-8 sm:px-12 sm:py-10 lg:px-20">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#C9A24D] bg-[#10213A] text-[#F5C96B] shadow-md sm:h-14 sm:w-14">
            <Landmark className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true" />
          </div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#10213A] sm:text-xs">
            Bhartiya Rashtriya Yuva Sansad
          </div>
        </div>

        <div className="flex flex-1 items-center pb-20 pt-12 sm:pb-24">
          <div className="max-w-2xl">
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.24em] text-[#9A6E1D] sm:text-sm">
              Official Delegate Services
            </p>
            <h1 className="text-5xl font-semibold leading-[1.05] tracking-tight text-[#10213A] sm:text-6xl lg:text-7xl">
              BRYS
            </h1>
            <h2 className="mt-3 text-3xl font-medium leading-tight tracking-tight text-[#10213A] sm:text-4xl lg:text-5xl">
              Delegate Affairs Hub
            </h2>
            <div className="mt-6 h-px w-16 bg-[#C9A24D]" />
            <p className="mt-5 text-base font-medium tracking-wide text-[#334155] sm:text-lg">
              Powered by Youth for Viksit Bharat
            </p>
            <p className="mt-3 max-w-lg text-sm leading-6 text-slate-600 sm:text-base">
              A secure official platform for delegate registration, verification and event
              coordination.
            </p>
          </div>
        </div>

        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-slate-600">
            27–29 December 2026 <span className="mx-2 text-[#C9A24D]">|</span> CIMS College, Dehradun
          </p>
          <button
            type="button"
            onClick={() => setLoginOpen(true)}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-[#10213A] px-7 text-sm font-semibold tracking-wide text-white shadow-lg transition hover:bg-[#172F4D] focus:outline-none focus:ring-2 focus:ring-[#C9A24D] focus:ring-offset-2"
          >
            {checkingSetup ? 'Sign in' : needsInitialSetup ? 'Set up secure access' : 'Delegate & staff sign in'}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </section>

      {loginOpen && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-[#0B1728]/65 p-4 backdrop-blur-sm sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setLoginOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="login-title"
            className="my-auto w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#10213A] text-[#F5C96B]">
                  <Landmark className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 id="login-title" className="text-base font-semibold text-[#10213A]">
                    {needsInitialSetup ? 'Secure account setup' : 'Sign in'}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">BRYS Delegate Affairs Hub</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLoginOpen(false)}
                className="rounded-md p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                aria-label="Close sign-in"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-6">
            {timeoutMessage && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{timeoutMessage}</span>
              </div>
            )}

            {setupSuccess && (
              <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0D9488] shrink-0 mt-0.5" />
                <span>{setupSuccess}</span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {checkingSetup ? (
              <div className="py-8 text-center text-sm text-slate-500">
                Verifying system authentication status...
              </div>
            ) : needsInitialSetup ? (
              <form onSubmit={handleInitialSetup} className="space-y-4">
                <div className="p-3 rounded-lg bg-slate-50 border border-[#C9A24D]/40 text-xs text-slate-700">
                  <strong className="text-[#10213A]">Initial Deployment Setup:</strong> No
                  administrator accounts exist yet. Provision the first Super Admin account.
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Super Admin User ID
                  </label>
                  <input
                    type="text"
                    required
                    value={setupUserId}
                    onChange={(e) => setSetupUserId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={setupFullName}
                    onChange={(e) => setSetupFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Official Email (optional)
                  </label>
                  <input
                    type="email"
                    value={setupEmail}
                    onChange={(e) => setSetupEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Create Secure Password (min 10 characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#10213A] hover:bg-[#172F4D] text-white text-sm font-semibold border border-[#C9A24D]/60 transition-all cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Provisioning...' : 'Create Super Admin Account'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Registered User ID
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      placeholder="e.g. ryps.admin"
                      value={userId}
                      onChange={(e) => setUserId(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#10213A] hover:bg-[#172F4D] text-white text-sm font-semibold border border-[#C9A24D]/70 transition-all cursor-pointer disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4 inline mr-1.5 text-[#F59E0B]" />
                  {submitting ? 'Authenticating...' : 'Sign in to Delegate Affairs Hub'}
                </button>
              </form>
            )}

              <p className="border-t border-slate-100 pt-4 text-center text-[11px] text-slate-500">
                Authorised Organising Committee &amp; Delegate Affairs Personnel Only.
              </p>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
