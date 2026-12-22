'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut, ShieldAlert, User as UserIcon } from 'lucide-react';
import { useAuth } from '@/lib/authContext';

export function Navbar() {
  const { user, logout } = useAuth();
  const router = useRouter();

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 ring-1 ring-sky-500/40">
            <ShieldAlert className="h-5 w-5 text-sky-400" />
          </div>
          <div>
            <span className="text-sm font-semibold tracking-tight text-white sm:text-base">
              AI Scam Case Investigator
            </span>
            <p className="hidden text-[11px] text-slate-400 sm:block">
              Multimodal Fraud Forensics &amp; Verification Workspace
            </p>
          </div>
        </Link>

        {user ? (
          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 sm:flex">
              <UserIcon className="h-3.5 w-3.5 text-sky-400" />
              <span className="font-medium text-slate-100">{user.name}</span>
              <span className="text-slate-500">({user.email})</span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        ) : (
          <Link
            href="/login"
            className="rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
          >
            Sign in
          </Link>
        )}
      </div>
    </header>
  );
}
