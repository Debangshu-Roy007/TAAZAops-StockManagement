import React, { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, LogIn, ShieldCheck, X } from 'lucide-react';
import { TaazaOpsLogo } from './TaazaOpsLogo';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onGoogleSignIn: () => Promise<void>;
}

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const message = err instanceof Error ? err.message : String(err || '');
  if (code === 'auth/popup-closed-by-user' || message.includes('popup-closed-by-user')) {
    return 'Google sign-in popup was closed before completing authentication.';
  }
  if (code === 'auth/popup-blocked' || message.includes('popup-blocked')) {
    return 'Browser blocked the sign-in popup. Allow popups for this site and try again.';
  }
  if (code === 'auth/unauthorized-domain' || message.includes('unauthorized-domain')) {
    return 'This preview domain is not yet authorized in Firebase Authentication > Settings > Authorized domains. You can continue using Local Demo Mode.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network connection failed while reaching Firebase Authentication.';
  }
  return message || 'Unable to complete Google sign-in.';
}

export const AuthModal: React.FC<AuthModalProps> = ({ open, onClose, onGoogleSignIn }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleGoogleClick = async () => {
    setLoading(true);
    setError(null);
    try {
      await onGoogleSignIn();
      onClose();
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-3">
          <TaazaOpsLogo />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div>
            <h2 id="auth-modal-title" className="font-display text-xl font-bold text-slate-900">
              Sign in to Cloud Workspace
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Sync multi-shop inventory, FEFO batches, supplier history, and sales records across devices using Firebase Cloud Firestore.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleClick}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#064E3B] rounded-lg shadow-xs hover:bg-[#065F46] transition-colors disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              {loading ? 'Connecting to Google...' : 'Continue with Google'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#064E3B] bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
            >
              Continue in Local Demo Mode
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2 text-xs text-slate-600">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-900">Google OAuth Active:</strong> Instant store provisioning with isolated branch security rules.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
              <span>
                Email/password sign-in &amp; password reset are not enabled in this Firebase Authentication project; use Google Sign-In or Local Demo Mode (saved in your browser).
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
