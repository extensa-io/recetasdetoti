'use client';

export const dynamic = 'force-dynamic';

import Link from 'next/link';

export default function NotApprovedPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-24 bg-gradient-to-br from-primary-50 via-secondary-50 to-accent-50">
      <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
        <h1 className="text-3xl font-bold text-primary-500 mb-2">Sign-in issue</h1>
        <p className="text-chocolate-600 mb-6">
          Google sign-in did not complete. All Google accounts can access Las Recetas de Toti.
        </p>
        <Link
          href="/"
          className="block w-full px-6 py-3 rounded-lg bg-white border border-chocolate-300 text-chocolate-800 text-center hover:bg-chocolate-50 transition font-medium"
        >
          Return home and try again
        </Link>
      </div>
    </main>
  );
}