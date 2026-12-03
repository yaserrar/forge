import type { Icon as IconsaxIcon, IconProps as IconsaxIconProps } from 'iconsax-react';

export type IconProps = IconsaxIconProps & {
  /** The iconsax icon to draw: `import { Home } from 'iconsax-react'`, then `<Icon as={Home} />`. */
  as: IconsaxIcon;
};

/**
 * Every iconsax icon goes through this wrapper. It passes the house defaults (Bulk variant, currentColor,
 * 24px) as real props: React 19 ignores iconsax-react's `defaultProps`, so a bare `<Home />` renders the
 * Linear variant with no colour. Any prop overrides a default; size icons with `className="size-4"`.
 */
export function Icon({ as: Component, variant = 'Bulk', color = 'currentColor', size = 24, ...props }: IconProps) {
  return <Component variant={variant} color={color} size={size} {...props} />;
}
