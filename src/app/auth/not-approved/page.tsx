'use client';

export const dynamic = 'force-dynamic';

import { signOut } from 'next-auth/react';
import Link from 'next/link';

export default function NotApprovedPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-24 bg-gradient-to-br from-primary-50 via-secondary-50 to-accent-50">
      <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md w-full">
        <div className="text-center mb-8">
          <div className="mb-4 text-6xl">⏳</div>
          <h1 className="text-3xl font-bold text-primary-500 mb-2">
            Account Pending Approval
          </h1>
          <p className="text-chocolate-600">
            Your account has been created but needs to be approved by an administrator before you can access Las Recetas de Toti.
          </p>
        </div>

        <div className="mb-6 p-4 bg-secondary-50 rounded-lg">
          <p className="text-sm text-chocolate-700">
            <strong>What&apos;s next?</strong>
            <br />
            You will receive a notification once your account has been approved. This usually takes 24-48 hours.
          </p>
        </div>

        <div className="space-y-3">
          <button
            onClick={() => signOut({ callbackUrl: '/' })}
            className="block w-full px-6 py-3 rounded-lg bg-primary-500 text-white text-center hover:bg-primary-600 transition font-medium"
          >
            Sign Out
          </button>
          <Link
            href="/"
            className="block w-full px-6 py-3 rounded-lg bg-white border border-chocolate-300 text-chocolate-800 text-center hover:bg-chocolate-50 transition font-medium"
          >
            Go Home
          </Link>
        </div>

        <div className="mt-6 text-center text-sm text-chocolate-600">
          Need help? Contact{' '}
          <a href="mailto:support@recetasdetoti.com" className="text-primary-500 hover:underline">
            support@recetasdetoti.com
          </a>
        </div>
      </div>
    </main>
  );
}