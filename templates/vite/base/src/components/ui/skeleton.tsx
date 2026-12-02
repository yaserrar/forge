import { cn } from '~/lib/utils';

/** Loading placeholder shaped like the content (spinners only go inside buttons). */
export function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="skeleton" className={cn('animate-pulse rounded-md bg-muted', className)} {...props} />;
}
