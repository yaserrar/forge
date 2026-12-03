import { cn } from '~/lib/utils';

/**
 * A small button with the shadcn/ui API (variant, size, buttonVariants), styled with the theme tokens. The
 * shadcn extra replaces it with the real shadcn Button; imports stay the same.
 */
const VARIANTS = {
  default: 'bg-primary text-primary-foreground hover:bg-primary/80',
  outline:
    'border-border bg-background shadow-xs hover:bg-muted hover:text-foreground dark:border-input dark:bg-input/30',
  secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
  ghost: 'hover:bg-muted hover:text-foreground dark:hover:bg-muted/50',
  destructive: 'bg-destructive/10 text-destructive hover:bg-destructive/20 dark:bg-destructive/20',
  link: 'text-primary underline-offset-4 hover:underline',
} as const;

const SIZES = {
  default: 'h-9 gap-1.5 px-2.5',
  sm: 'h-8 gap-1 px-2.5',
  lg: 'h-10 gap-1.5 px-3',
  icon: 'size-9',
  'icon-sm': 'size-8',
} as const;

type Variants = { variant?: keyof typeof VARIANTS | null; size?: keyof typeof SIZES | null; className?: string };

/** Button classes, for links that look like buttons: `<Link className={buttonVariants({ variant: 'outline' })}>`. */
export function buttonVariants({ variant, size, className }: Variants = {}) {
  return cn(
    'inline-flex shrink-0 items-center justify-center rounded-md border border-transparent text-sm font-medium whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
    VARIANTS[variant ?? 'default'],
    SIZES[size ?? 'default'],
    className,
  );
}

type ButtonProps = React.ComponentProps<'button'> & Variants;

export function Button({ className, variant, size, type = 'button', ...props }: ButtonProps) {
  return <button type={type} data-slot="button" className={buttonVariants({ variant, size, className })} {...props} />;
}
