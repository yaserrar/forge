import { site } from '~/constants/site';

/** The brand mark + name (header). */
export function Logo() {
  return (
    <span className="flex items-center gap-2 font-semibold tracking-tight">
      <span aria-hidden className="grid size-7 place-items-center rounded-md bg-brand text-brand-foreground">
        <span className="size-3 rotate-45 rounded-[3px] bg-brand-foreground/90" />
      </span>
      <span className="truncate">{site.name}</span>
    </span>
  );
}
