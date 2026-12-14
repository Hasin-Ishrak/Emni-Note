import * as React from 'react';
import { Slot, Slottable } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Button hierarchy, most to least emphasis:
 *
 *   default      the one primary action in a view (brand fill)
 *   destructive  delete, ban: keep it apart from the primary
 *   signal       a warm accent for a second strong action (send all)
 *   soft         a tinted secondary that still reads as an action
 *   secondary    neutral filled
 *   outline      neutral bordered; the usual partner of a primary
 *   ghost        toolbars, icon buttons, quiet links
 *   link         inline text action
 *
 * Every variant lifts a touch on hover and presses in on tap, but only while
 * it can be used (the `interactive:` variant). Disabled, aria-disabled and
 * loading buttons are faded, a little desaturated, show a not-allowed cursor
 * and never move.
 */
const buttonVariants = cva(
  [
    'relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium',
    'transition-[transform,background-color,border-color,color,box-shadow,opacity,filter] duration-200 ease-out',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    'interactive:active:scale-[0.97] interactive:active:duration-100',
    'motion-reduce:interactive:active:scale-100 motion-reduce:interactive:hover:translate-y-0',
    'disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:saturate-[.6]',
    'aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:shadow-none aria-disabled:saturate-[.6]',
    'data-[loading=true]:cursor-progress',
    '[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  ].join(' '),
  {
    variants: {
      variant: {
        default:
          'bg-brand text-brand-foreground shadow-sm shadow-brand/20 interactive:hover:-translate-y-px interactive:hover:bg-brand/90 interactive:hover:shadow-md interactive:hover:shadow-brand/25',
        destructive:
          'bg-destructive text-destructive-foreground shadow-sm interactive:hover:-translate-y-px interactive:hover:bg-destructive/90 interactive:hover:shadow-md',
        signal:
          'bg-signal text-signal-foreground shadow-sm interactive:hover:-translate-y-px interactive:hover:bg-signal/90 interactive:hover:shadow-md',
        soft: 'bg-brand-soft text-brand interactive:hover:-translate-y-px interactive:hover:bg-brand/15 dark:interactive:hover:bg-brand/20',
        secondary:
          'border border-border bg-card text-foreground shadow-sm interactive:hover:-translate-y-px interactive:hover:border-foreground/25 interactive:hover:bg-muted interactive:hover:shadow-md',
        outline:
          'border border-foreground/20 bg-transparent text-foreground interactive:hover:-translate-y-px interactive:hover:border-foreground/40 interactive:hover:bg-muted/60 interactive:hover:shadow-sm',
        ghost: 'text-foreground/80 interactive:hover:bg-muted interactive:hover:text-foreground',
        link: 'h-auto min-h-0 rounded-none p-0 text-brand underline decoration-brand/40 underline-offset-4 interactive:hover:decoration-brand interactive:active:scale-100',
      },
      size: {
        default: 'h-11 px-4 py-2',
        /* 36px to the eye, 44px to the finger: the pseudo element widens the hit area. */
        sm: "h-9 px-3 text-xs after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
        lg: 'h-12 px-6 text-base',
        icon: 'size-11 p-0',
        'icon-sm': "size-10 p-0 after:absolute after:-inset-0.5 after:content-['']",
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /**
   * Shows a spinner and blocks the button until the work is done. The label
   * stays, so the button keeps its width; pass "Saving…" style text yourself
   * if the label should change.
   */
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      type,
      disabled,
      children,
      onClick,
      ...props
    },
    ref,
  ) => {
    const Comp = asChild ? Slot : 'button';
    const { 'aria-disabled': ariaDisabledProp, ...rest } = props;
    const ariaDisabled = ariaDisabledProp === true || ariaDisabledProp === 'true';
    // A link cannot be disabled, and an aria-disabled button stays focusable
    // (so a tooltip can say why). Both still need their clicks swallowed.
    const softBlocked = ariaDisabled || (asChild && (loading || Boolean(disabled)));

    const handleClick: React.MouseEventHandler<HTMLButtonElement> | undefined = softBlocked
      ? (event) => {
          event.preventDefault();
          event.stopPropagation();
        }
      : onClick;

    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...(asChild ? {} : { type: type ?? 'button', disabled: Boolean(disabled) || loading })}
        aria-disabled={softBlocked || undefined}
        aria-busy={loading || undefined}
        data-loading={loading ? 'true' : undefined}
        onClick={handleClick}
        {...rest}
      >
        {loading && <Loader2 className="animate-spin" aria-hidden="true" />}
        <Slottable>{children}</Slottable>
      </Comp>
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
