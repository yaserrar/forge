import { Link } from 'react-router';
import { buttonVariants } from '~/components/ui/button';
import { usePageTitle } from '~/hooks/page-title';

export function NotFoundPage() {
  usePageTitle('Page not found');
  return (
    <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-start gap-3 px-4 py-16 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="text-sm text-muted-foreground">This address leads nowhere. It may have moved.</p>
      <Link to="/" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
        Back home
      </Link>
    </main>
  );
}
