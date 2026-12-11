'use client';

import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2, Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { loginSchema } from '@emni/shared';
import { errorMessage, fieldErrorsFrom, isApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { homeForRole, safeNext } from '@/lib/role-home';
import { AuthShell } from '@/components/auth-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Errors = Partial<Record<'email' | 'password', string>>;

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, login, isLoading } = useAuth();
  const next = safeNext(searchParams.get('next'));

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!user) return;
    router.replace(next ?? homeForRole(user.role));
  }, [user, next, router]);

  const focusFirstInvalid = () => {
    window.requestAnimationFrame(() => {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      const nextErrors: Errors = {
        email: flat.email?.[0],
        password: flat.password?.[0],
      };
      setErrors(nextErrors);
      focusFirstInvalid();
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const signedIn = await login(parsed.data);
      toast.success('Welcome back. Your desk is just as you left it.');
      router.replace(next ?? homeForRole(signedIn.role));
    } catch (error) {
      const fields = fieldErrorsFrom(error);
      if (fields) {
        setErrors({
          email: fields.fieldErrors.email?.[0],
          password: fields.fieldErrors.password?.[0],
        });
        if (fields.formErrors[0]) setFormError(fields.formErrors[0]);
        focusFirstInvalid();
      } else {
        setFormError(
          isApiError(error)
            ? `${error.userMessage}${error.hint ? ` ${error.hint}` : ''}`
            : errorMessage(error),
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Welcome back."
      description="Sign in to return to your drafts, your queue and your readers."
      footer={
        <p>
          New here?{' '}
          <Link
            href={next ? `/register?next=${encodeURIComponent(next)}` : '/register'}
            className="font-medium text-brand underline decoration-brand/40 underline-offset-4 hover:decoration-brand"
          >
            Open a desk
          </Link>
          . Reading stays open to everyone.
        </p>
      }
    >
      <form
        ref={formRef}
        onSubmit={(event) => void handleSubmit(event)}
        noValidate
        className="space-y-5"
      >
        {formError && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-3 text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]"
          >
            {formError}
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="login-email">Email</Label>
          <Input
            id="login-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            spellCheck={false}
            required
            aria-required="true"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (errors.email) setErrors((current) => ({ ...current, email: undefined }));
            }}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'login-email-error' : undefined}
            placeholder="you@example.com"
            disabled={submitting || isLoading}
          />
          {errors.email && (
            <p id="login-email-error" className="text-xs leading-relaxed text-destructive">
              {errors.email}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="login-password">Password</Label>
          <div className="relative">
            <Input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              aria-required="true"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (errors.password) setErrors((current) => ({ ...current, password: undefined }));
              }}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? 'login-password-error' : undefined}
              placeholder="Your password…"
              className="pr-12"
              disabled={submitting || isLoading}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-0 top-0 inline-flex size-11 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {showPassword ? (
                <EyeOff className="size-4" aria-hidden="true" />
              ) : (
                <Eye className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {errors.password && (
            <p id="login-password-error" className="text-xs leading-relaxed text-destructive">
              {errors.password}
            </p>
          )}
        </div>

        <Button type="submit" className="h-12 w-full" disabled={submitting || isLoading}>
          {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {submitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center text-sm text-muted-foreground">
          Opening the door…
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
