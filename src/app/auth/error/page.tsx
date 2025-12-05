'use client';

export const dynamic = 'force-dynamic';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

const errorMessages: Record<string, string> = {
  Configuration: 'There is a problem with the server configuration.',
  AccessDenied: 'You do not have permission to sign in.',
  Verification: 'The verification token has expired or has already been used.',
  OAuthSignin: 'Error in constructing an authorization URL.',
  OAuthCallback: 'Error in handling the response from an OAuth provider.',
  OAuthCreateAccount: 'Could not create OAuth provider user in the database.',
  EmailCreateAccount: 'Could not create email provider user in the database.',
  Callback: 'Error in the OAuth callback handler route.',
  OAuthAccountNotLinked: 'Email already associated with another account.',
  EmailSignin: 'The email could not be sent.',
  CredentialsSignin: 'Sign in failed. Check the details you provided are correct.',
  SessionRequired: 'Please sign in to access this page.',
  Default: 'An error occurred during authentication.',
};

function ErrorContent() {
  const searchParams = useSearchParams();
  const error = searchParams.get('error') || 'Default';

  return (
    <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md w-full">
      <div className="text-center mb-8">
        <div className="mb-4 text-6xl">⚠️</div>
        <h1 className="text-3xl font-bold text-primary-500 mb-2">
          Authentication Error
        </h1>
        <p className="text-chocolate-600">
          {errorMessages[error] || errorMessages.Default}
        </p>
      </div>

      <div className="space-y-3">
        <Link
          href="/auth/signin"
          className="block w-full px-6 py-3 rounded-lg bg-primary-500 text-white text-center hover:bg-primary-600 transition font-medium"
        >
          Try Again
        </Link>
        <Link
          href="/"
          className="block w-full px-6 py-3 rounded-lg bg-white border border-chocolate-300 text-chocolate-800 text-center hover:bg-chocolate-50 transition font-medium"
        >
          Go Home
        </Link>
      </div>

      {error === 'OAuthAccountNotLinked' && (
        <div className="mt-6 p-4 bg-secondary-50 rounded-lg">
          <p className="text-sm text-chocolate-700">
            <strong>Note:</strong> This email is already associated with another sign-in method.
            Please use the original sign-in method for this account.
          </p>
        </div>
      )}
    </div>
  );
}

export default function AuthErrorPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-24 bg-gradient-to-br from-primary-50 via-secondary-50 to-accent-50">
      <Suspense fallback={
        <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md w-full">
          <div className="text-center">
            <div className="mb-4 text-6xl">⚠️</div>
            <h1 className="text-3xl font-bold text-primary-500 mb-2">
              Authentication Error
            </h1>
            <p className="text-chocolate-600">Loading...</p>
          </div>
        </div>
      }>
        <ErrorContent />
      </Suspense>
    </main>
  );
}