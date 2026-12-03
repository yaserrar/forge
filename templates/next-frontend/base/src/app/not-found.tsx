import Link from 'next/link';
import { buttonVariants } from '~/components/ui/button';

export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-start gap-3 px-4 py-16">
      <p className="font-mono text-sm text-muted-foreground">404</p>
      <h1 className="text-2xl font-semibold tracking-tight">This page doesn’t exist</h1>
      <p className="text-muted-foreground">The link may be broken, or the page may have moved.</p>
      <Link href="/" className={buttonVariants({ variant: 'outline', className: 'mt-2' })}>
        Back to the home page
      </Link>
    </main>
  );
}
