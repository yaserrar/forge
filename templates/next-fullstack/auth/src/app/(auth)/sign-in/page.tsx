import type { Metadata } from 'next';
import Link from 'next/link';
import { SignInForm } from '~/components/auth/sign-in-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card';
import { safeNext } from '~/lib/safe-next';
import { googleAuthEnabled } from '~/server/config/env';

export const metadata: Metadata = { title: 'Sign in' };

export default async function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  const { next } = await searchParams;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1 className="text-xl font-semibold tracking-tight">Sign in</h1>
        </CardTitle>
        <CardDescription>Welcome back. Use the email you signed up with.</CardDescription>
      </CardHeader>
      <CardContent className="gap-6">
        <SignInForm next={safeNext(next)} google={googleAuthEnabled} />
        <p className="text-sm text-muted-foreground">
          New here?{' '}
          <Link href="/sign-up" className="font-medium text-foreground underline underline-offset-4">
            Create an account
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
