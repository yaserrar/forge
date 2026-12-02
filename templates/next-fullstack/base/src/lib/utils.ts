/** Joins class names, skipping falsy ones. (The shadcn extra replaces this with clsx + tailwind-merge.) */
export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}
