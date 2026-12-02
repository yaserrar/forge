import { redirect } from 'next/navigation';
import { getCurrentUser } from '~/server/auth/session';

/** Sign-in and sign-up: a centered column. Signed-in visitors go straight to the app. */
export default async function AuthLayout({ children }: LayoutProps<'/'>) {
  if (await getCurrentUser()) redirect('/app');
  return (
    <main id="main" className="flex flex-1 items-start justify-center px-4 py-12 sm:items-center">
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
