import type { Metadata } from 'next';
import Link from 'next/link';
import { SignUpForm } from '~/components/auth/sign-up-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card';

export const metadata: Metadata = { title: 'Create an account' };

export default function SignUpPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1 className="text-xl font-semibold tracking-tight">Create an account</h1>
        </CardTitle>
        <CardDescription>An email and a password are all it takes.</CardDescription>
      </CardHeader>
      <CardContent className="gap-6">
        <SignUpForm />
        <p className="text-sm text-muted-foreground">
          Already have an account?{' '}
          <Link href="/sign-in" className="font-medium text-foreground underline underline-offset-4">
            Sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
