import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 active:translate-y-px',
  {
    variants: {
      variant: {
        default:
          'bg-brand text-brand-foreground shadow-sm hover:-translate-y-px hover:bg-brand/90 hover:shadow-md',
        secondary:
          'border border-border bg-card text-foreground shadow-sm hover:-translate-y-px hover:border-foreground/25 hover:bg-muted hover:shadow-md',
        outline:
          'border border-foreground/20 bg-transparent text-foreground hover:-translate-y-px hover:border-foreground/40 hover:bg-muted/60 hover:shadow-sm',
        ghost: 'text-foreground/80 hover:bg-muted hover:text-foreground',
        link: 'h-auto min-h-0 rounded-none p-0 text-brand underline decoration-brand/40 underline-offset-4 hover:decoration-brand',
        destructive:
          'bg-destructive text-destructive-foreground shadow-sm hover:-translate-y-px hover:bg-destructive/90 hover:shadow-md',
        signal:
          'bg-signal text-signal-foreground shadow-sm hover:-translate-y-px hover:bg-signal/90 hover:shadow-md',
      },
      size: {
        default: 'h-11 px-4 py-2',
        sm: 'h-9 px-3 text-xs',
        lg: 'h-12 px-6 text-base',
        icon: 'size-11 p-0',
        'icon-sm': 'size-11 p-0',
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
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, type, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...(asChild ? {} : { type: type ?? 'button' })}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
