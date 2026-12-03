import Link from 'next/link';
import { Logo } from './logo';
import { ThemeToggle } from './theme-toggle';

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4">
        <Link href="/" className="min-w-0 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <Logo />
        </Link>
        <nav aria-label="Main" className="ml-auto flex items-center gap-1">
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
