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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="bg-white rounded-xl border border-emerald-950/15 shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-5 border-b border-emerald-950/10 bg-[#F6FAF7] flex items-center justify-between gap-3">
          <TaazaOpsLogo />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="p-1.5 text-slate-500 hover:text-[#111C16] rounded-lg hover:bg-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div>
            <h2 id="auth-modal-title" className="font-display text-xl font-bold text-[#111C16]">
              Sign in to Cloud Workspace
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Sync multi-shop inventory, FEFO batches, supplier history, and sales records across devices using Firebase Cloud Firestore.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleClick}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#14532D] rounded-lg hover:bg-[#166534] transition-colors disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              {loading ? 'Connecting to Google...' : 'Continue with Google'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#14532D] bg-[#F6FAF7] border border-emerald-950/15 rounded-lg hover:bg-emerald-50 transition-colors"
            >
              Continue in Local Demo Mode
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-3.5 rounded-lg bg-[#F6FAF7] border border-emerald-950/10 space-y-2 text-xs text-slate-600">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#14532D] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#111C16]">Google OAuth Active:</strong> Instant store provisioning with isolated branch security rules.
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
