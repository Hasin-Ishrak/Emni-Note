import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';
import plugin from 'tailwindcss/plugin';

/**
 * `interactive:` applies a style only while the element can be used: not
 * disabled, not aria-disabled, not loading. Buttons use it so a faded button
 * never lifts or presses.
 */
const interactiveVariant = plugin(({ addVariant }) => {
  addVariant(
    'interactive',
    '&:not(:disabled):not([aria-disabled="true"]):not([data-loading="true"])',
  );
});

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx,mdx}'],
  theme: {
    container: {
      center: true,
      padding: {
        DEFAULT: '1.25rem',
        sm: '1.5rem',
        lg: '2rem',
      },
      screens: {
        '2xl': '1280px',
      },
    },
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        brand: {
          DEFAULT: 'hsl(var(--brand))',
          foreground: 'hsl(var(--brand-foreground))',
          soft: 'hsl(var(--brand-soft))',
        },
        signal: {
          DEFAULT: 'hsl(var(--signal))',
          foreground: 'hsl(var(--signal-foreground))',
          soft: 'hsl(var(--signal-soft))',
        },
        success: {
          DEFAULT: 'hsl(var(--success))',
          soft: 'hsl(var(--success-soft))',
        },
        chart: {
          live: 'hsl(var(--chart-live))',
          draft: 'hsl(var(--chart-draft))',
          waiting: 'hsl(var(--chart-waiting))',
          review: 'hsl(var(--chart-review))',
          changes: 'hsl(var(--chart-changes))',
          failed: 'hsl(var(--chart-failed))',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 1px)',
        sm: 'calc(var(--radius) - 2px)',
      },
      fontFamily: {
        sans: ['var(--font-instrument)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['var(--font-newsreader)', 'Iowan Old Style', 'Georgia', 'serif'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem', letterSpacing: '0.02em' }],
        'display-sm': ['clamp(1.75rem, 1.4rem + 1.5vw, 2.35rem)', { lineHeight: '1.08', letterSpacing: '-0.03em' }],
        'display-md': ['clamp(2.15rem, 1.6rem + 2.6vw, 3.4rem)', { lineHeight: '1.04', letterSpacing: '-0.035em' }],
        'display-lg': ['clamp(2.6rem, 1.7rem + 4.4vw, 4.75rem)', { lineHeight: '0.98', letterSpacing: '-0.045em' }],
      },
      letterSpacing: {
        tightest: '-0.045em',
      },
      transitionTimingFunction: {
        /** House ease: quick start, soft landing. Matches easings.out in lib/motion. */
        out: 'cubic-bezier(0.22, 1, 0.36, 1)',
        spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
      },
      maxWidth: {
        prose: '68ch',
        sheet: '78rem',
      },
      boxShadow: {
        paper: '0 1px 0 0 hsl(var(--border)), 0 18px 40px -28px hsl(var(--foreground) / 0.35)',
        lift: '0 24px 60px -36px hsl(var(--foreground) / 0.45)',
        soft: '0 1px 2px hsl(var(--foreground) / 0.04), 0 10px 30px -22px hsl(var(--foreground) / 0.28)',
        'soft-hover':
          '0 1px 2px hsl(var(--foreground) / 0.05), 0 22px 44px -26px hsl(var(--foreground) / 0.38)',
        glow: '0 0 0 1px hsl(var(--brand) / 0.12), 0 18px 48px -28px hsl(var(--brand) / 0.55)',
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(220%)' },
        },
        'sheet-in': {
          from: { opacity: '0', transform: 'translateY(10px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'rule-draw': {
          from: { transform: 'scaleX(0)' },
          to: { transform: 'scaleX(1)' },
        },
        'soft-pulse': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.45' },
        },
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'skeleton-sweep': {
          '0%': { backgroundPosition: '200% 0' },
          '100%': { backgroundPosition: '-200% 0' },
        },
        'bell-ring': {
          '0%, 100%': { transform: 'rotate(0deg)' },
          '15%': { transform: 'rotate(16deg)' },
          '30%': { transform: 'rotate(-14deg)' },
          '45%': { transform: 'rotate(10deg)' },
          '60%': { transform: 'rotate(-6deg)' },
          '75%': { transform: 'rotate(3deg)' },
        },
        'badge-pop': {
          '0%': { transform: 'scale(0.4)', opacity: '0' },
          '60%': { transform: 'scale(1.18)', opacity: '1' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        'dot-breathe': {
          '0%, 100%': { transform: 'scale(1)', opacity: '0.55' },
          '50%': { transform: 'scale(1.9)', opacity: '0' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        shimmer: 'shimmer 1.6s ease-in-out infinite',
        'sheet-in': 'sheet-in 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
        'rule-draw': 'rule-draw 0.6s cubic-bezier(0.22, 1, 0.36, 1) both',
        'soft-pulse': 'soft-pulse 1.8s ease-in-out infinite',
        'fade-up': 'fade-up 0.32s cubic-bezier(0.22, 1, 0.36, 1) both',
        'fade-in': 'fade-in 0.2s ease-out both',
        'skeleton-sweep': 'skeleton-sweep 1.6s ease-in-out infinite',
        'bell-ring': 'bell-ring 0.7s cubic-bezier(0.36, 0.07, 0.19, 0.97) both',
        'badge-pop': 'badge-pop 0.32s cubic-bezier(0.34, 1.56, 0.64, 1) both',
        'dot-breathe': 'dot-breathe 2.4s ease-out infinite',
      },
    },
  },
  plugins: [animate, interactiveVariant],
};

export default config;
