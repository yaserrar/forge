import { cn } from '~/lib/utils';
import { Label } from './label';

/**
 * Form field parts with the shadcn/ui Field API (Field, FieldLabel, FieldDescription, FieldError, FieldGroup).
 * The shadcn extra replaces them with the real ones; imports stay the same.
 */
export function FieldGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="field-group" className={cn('flex w-full flex-col gap-7', className)} {...props} />;
}

export function Field({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      role="group"
      data-slot="field"
      className={cn('flex w-full flex-col gap-3 data-[invalid=true]:text-destructive', className)}
      {...props}
    />
  );
}

export function FieldLabel({ className, ...props }: React.ComponentProps<typeof Label>) {
  return <Label data-slot="field-label" className={cn('w-fit leading-snug', className)} {...props} />;
}

export function FieldDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p data-slot="field-description" className={cn('-mt-1 text-sm text-muted-foreground', className)} {...props} />
  );
}

type FieldErrorProps = React.ComponentProps<'div'> & { errors?: ({ message?: string } | undefined)[] };

/** The field's error: `children`, or the first message of `errors` (react-hook-form's fieldState.error). */
export function FieldError({ className, children, errors, ...props }: FieldErrorProps) {
  const content = children ?? errors?.find((e) => e?.message)?.message;
  if (!content) return null;
  return (
    <div role="alert" data-slot="field-error" className={cn('text-sm text-destructive', className)} {...props}>
      {content}
    </div>
  );
}
