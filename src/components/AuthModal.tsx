import React, { useState, useEffect } from 'react';
import { X, Mail, Lock, User, ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  signOut,
} from 'firebase/auth';
import { auth, googleProvider, syncUserProfileToCloud } from '../firebase';
import { UserProfile } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (user: UserProfile) => void;
  currentUser: UserProfile;
  gateReason?: 'first_time' | 'session_expired' | 'manual';
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onLoginSuccess,
  currentUser,
  gateReason = 'manual',
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>(
    gateReason === 'first_time' ? 'signup' : 'signin'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);

  useEffect(() => {
    if (gateReason === 'first_time') {
      setMode('signup');
    } else if (gateReason === 'session_expired') {
      setMode('signin');
    }
    setAuthError(null);
    setVerificationNotice(null);
  }, [gateReason, isOpen]);

  if (!isOpen) return null;

  const finalizeFirebaseUser = async (
    uid: string,
    userEmail: string,
    displayName: string,
    photoUrl: string,
    provider: 'google' | 'email',
    verified: boolean,
    keepModalOpen = false
  ) => {
    const loggedInUser: UserProfile = {
      id: uid,
      fullName: displayName || userEmail.split('@')[0] || 'CompShare Engineer',
      email: userEmail,
      phoneNumber: currentUser.phoneNumber || '',
      companyName: currentUser.companyName || 'Hardware Engineering',
      country: currentUser.country || 'Global',
      avatarUrl: photoUrl || '',
      lastLoginTimestamp: Date.now(),
      provider,
      role: currentUser.role || 'user',
    };
    if (verified) {
      await syncUserProfileToCloud(loggedInUser).catch(err =>
        console.warn('Profile sync skipped:', err)
      );
    }
    onLoginSuccess(loggedInUser);
    if (!keepModalOpen) {
      onClose();
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setVerificationNotice(null);
    setIsLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const u = cred.user;
      await finalizeFirebaseUser(
        u.uid,
        u.email || '',
        u.displayName || 'Google Engineer',
        u.photoURL || '',
        'google',
        u.emailVerified
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setAuthError(
        msg.includes('popup-closed-by-user')
          ? 'Google sign-in window was closed.'
          : msg
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;
    setAuthError(null);
    setVerificationNotice(null);
    setIsLoading(true);

    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (fullName.trim()) {
          await updateProfile(cred.user, { displayName: fullName.trim() });
        }
        await sendEmailVerification(cred.user).catch(() => {});
        setVerificationNotice(
          'Account created! Check your inbox and click the verification link, then click "Refresh Status" below to activate Firestore cloud sync.'
        );
        await finalizeFirebaseUser(
          cred.user.uid,
          cred.user.email || email.trim(),
          fullName.trim() || email.split('@')[0],
          '',
          'email',
          cred.user.emailVerified,
          !cred.user.emailVerified
        );
      } else {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (!cred.user.emailVerified) {
          await sendEmailVerification(cred.user).catch(() => {});
          setVerificationNotice(
            'Signed in! Please click the verification link sent to your email, then click "Refresh Status" below to enable Firestore cloud sync.'
          );
        }
        await finalizeFirebaseUser(
          cred.user.uid,
          cred.user.email || email.trim(),
          cred.user.displayName || email.split('@')[0],
          cred.user.photoURL || '',
          'email',
          cred.user.emailVerified,
          !cred.user.emailVerified
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setAuthError(msg.replace(/^Firebase:\s*/i, ''));
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    setAuthError(null);
    setIsLoading(true);
    try {
      await sendEmailVerification(auth.currentUser);
      setVerificationNotice(`Verification email sent to ${auth.currentUser.email}. Check your inbox or spam folder.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not send verification email.';
      setAuthError(msg.replace(/^Firebase:\s*/i, ''));
    } finally {
      setIsLoading(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (!auth.currentUser) return;
    setAuthError(null);
    setIsLoading(true);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const u = auth.currentUser;
      if (u.emailVerified) {
        await finalizeFirebaseUser(
          u.uid,
          u.email || '',
          u.displayName || currentUser.fullName,
          u.photoURL || '',
          u.providerData.some(p => p.providerId === 'google.com') ? 'google' : 'email',
          true,
          false
        );
      } else {
        setVerificationNotice('Email is not verified yet. Please open the link in your inbox and try again.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not refresh status.';
      setAuthError(msg.replace(/^Firebase:\s*/i, ''));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOut = async () => {
    setIsLoading(true);
    try {
      await signOut(auth);
      localStorage.removeItem('compshare_authenticated');
      onClose();
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fadeIn">
      <div className="relative w-full max-w-md bg-white border-2 border-gray-400 rounded-xl shadow-2xl overflow-hidden flex flex-col">
        <div className="p-4 bg-gray-50 border-b border-gray-300 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <img
              src="/assets/aistudio/UI._07_efa59c02.PNG"
              alt="CompShare Logo"
              className="h-8 object-contain"
            />
            <span className="text-xs font-bold text-gray-700">Cloud Account Access</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-gray-500 hover:text-gray-900 hover:bg-gray-200 transition cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {auth.currentUser && (
            <div className="mb-4 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div className="truncate">
                    <div className="font-bold text-emerald-950 truncate">
                      {auth.currentUser.displayName || auth.currentUser.email}
                    </div>
                    <div className="text-[10px] text-emerald-700">
                      {auth.currentUser.emailVerified
                        ? 'Cloud library sync active across devices'
                        : 'Email verification pending for cloud sync'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={isLoading}
                  className="px-2.5 py-1 rounded border border-emerald-300 bg-white hover:bg-emerald-100 text-[11px] font-bold text-emerald-900 shrink-0 cursor-pointer"
                >
                  Sign out
                </button>
              </div>
              {!auth.currentUser.emailVerified && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-emerald-200">
                  <button
                    type="button"
                    onClick={handleRefreshVerification}
                    disabled={isLoading}
                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Refresh Status
                  </button>
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={isLoading}
                    className="px-2.5 py-1 rounded border border-emerald-300 bg-white hover:bg-emerald-100 text-[11px] font-semibold text-emerald-900 cursor-pointer"
                  >
                    Resend Email
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="ml-auto px-2.5 py-1 rounded border border-gray-300 bg-white hover:bg-gray-100 text-[11px] font-semibold text-gray-700 cursor-pointer"
                  >
                    Continue
                  </button>
                </div>
              )}
            </div>
          )}

          {authError && (
            <div className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {verificationNotice && (
            <div className="mb-3 p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>{verificationNotice}</span>
            </div>
          )}

          <div className="flex bg-gray-100 p-1 rounded-lg mb-5 border border-gray-300">
            <button
              type="button"
              onClick={() => setMode('signin')}
              className={`flex-1 py-1.5 text-xs font-bold rounded-md transition cursor-pointer ${
                mode === 'signin'
                  ? 'bg-white text-gray-900 shadow-xs'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className={`flex-1 py-1.5 text-xs font-bold rounded-md transition cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white text-gray-900 shadow-xs'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              Create Account
            </button>
          </div>

          <div className="space-y-2 mb-4">
            <button
              type="button"
              disabled={isLoading}
              onClick={handleGoogleSignIn}
              className="w-full py-2.5 px-3 border border-gray-300 hover:bg-gray-50 disabled:opacity-50 rounded-lg text-xs font-semibold text-gray-800 flex items-center justify-center gap-2.5 transition shadow-2xs cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>{isLoading ? 'Connecting...' : 'Continue with Google'}</span>
            </button>
          </div>

          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-300" />
            </div>
            <div className="relative flex justify-center text-[10px] uppercase">
              <span className="bg-white px-2 text-gray-500 font-semibold">Or with Email</span>
            </div>
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-3">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={e => setFullName(e.target.value)}
                    placeholder="John Doe"
                    required
                    className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="engineer@domain.com"
                  required
                  className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={6}
                  required
                  className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-2.5 bg-[#0066cc] hover:bg-[#0052a3] disabled:opacity-50 text-white rounded-lg text-xs font-bold transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>{mode === 'signin' ? 'Sign In & Sync' : 'Create Account'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
