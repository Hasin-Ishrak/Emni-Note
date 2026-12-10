'use client';

import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { registerSchema, type RegisterInput } from '@emni/shared';
import { errorMessage, fieldErrorsFrom, isApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { homeForRole, safeNext } from '@/lib/role-home';
import { AuthShell } from '@/components/auth-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Field = 'name' | 'email' | 'password' | 'confirm';
type Errors = Partial<Record<Field, string>>;

function RegisterContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, register, isLoading } = useAuth();
  const next = safeNext(searchParams.get('next'));

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formErrors, setFormErrors] = useState<string[]>([]);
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
    setFormErrors([]);

    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const parsed = registerSchema.safeParse({ name, email, password, timezone });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setErrors({
        name: flat.name?.[0],
        email: flat.email?.[0],
        password: flat.password?.[0],
      });
      focusFirstInvalid();
      return;
    }
    if (confirm !== password) {
      setErrors({ confirm: 'Passwords do not match yet.' });
      focusFirstInvalid();
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const input: RegisterInput = parsed.data;
      const created = await register(input);
      toast.success('Your desk is open. Start with a note.');
      router.replace(next ?? homeForRole(created.role));
    } catch (error) {
      const fields = fieldErrorsFrom(error);
      if (fields) {
        setErrors({
          name: fields.fieldErrors.name?.[0],
          email: fields.fieldErrors.email?.[0],
          password: fields.fieldErrors.password?.[0],
        });
        setFormErrors(fields.formErrors);
        focusFirstInvalid();
      } else {
        setFormErrors([
          isApiError(error)
            ? `${error.userMessage}${error.hint ? ` ${error.hint}` : ''}`
            : errorMessage(error),
        ]);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Open a desk."
      description="Write daily notes and longer work, then watch them move through the queue and review."
      sideTitle="Every good note starts as a rough sentence."
      footer={
        <p>
          Already have a desk?{' '}
          <Link
            href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'}
            className="font-medium text-brand underline decoration-brand/40 underline-offset-4 hover:decoration-brand"
          >
            Sign in
          </Link>
          . If you only want to read, no account is needed.
        </p>
      }
    >
      <form ref={formRef} onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-5">
        {formErrors.length > 0 && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-sm border border-destructive/35 bg-destructive/5 px-3.5 py-3 text-sm leading-relaxed text-foreground"
          >
            {formErrors.map((message) => (
              <p key={message}>{message}</p>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="register-name">Name</Label>
          <Input
            id="register-name"
            name="name"
            autoComplete="name"
            required
            aria-required="true"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (errors.name) setErrors((current) => ({ ...current, name: undefined }));
            }}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'register-name-error' : undefined}
            placeholder="How your byline should read…"
            disabled={submitting || isLoading}
          />
          {errors.name && (
            <p id="register-name-error" className="text-xs leading-relaxed text-destructive">
              {errors.name}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="register-email">Email</Label>
          <Input
            id="register-email"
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
            aria-describedby={errors.email ? 'register-email-error' : undefined}
            placeholder="you@example.com…"
            disabled={submitting || isLoading}
          />
          {errors.email && (
            <p id="register-email-error" className="text-xs leading-relaxed text-destructive">
              {errors.email}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="register-password">Password</Label>
          <div className="relative">
            <Input
              id="register-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              aria-required="true"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (errors.password) setErrors((current) => ({ ...current, password: undefined }));
              }}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={
                errors.password ? 'register-password-error' : 'register-password-hint'
              }
              placeholder="At least 8 characters…"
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
          {errors.password ? (
            <p id="register-password-error" className="text-xs leading-relaxed text-destructive">
              {errors.password}
            </p>
          ) : (
            <p id="register-password-hint" className="text-xs text-muted-foreground">
              Use 8–128 characters. Longer is better.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="register-confirm">Confirm password</Label>
          <Input
            id="register-confirm"
            name="confirm"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            aria-required="true"
            value={confirm}
            onChange={(event) => {
              setConfirm(event.target.value);
              if (errors.confirm) setErrors((current) => ({ ...current, confirm: undefined }));
            }}
            aria-invalid={Boolean(errors.confirm)}
            aria-describedby={errors.confirm ? 'register-confirm-error' : undefined}
            placeholder="Type it once more…"
            disabled={submitting || isLoading}
          />
          {errors.confirm && (
            <p id="register-confirm-error" className="text-xs leading-relaxed text-destructive">
              {errors.confirm}
            </p>
          )}
        </div>

        <Button type="submit" className="h-12 w-full" disabled={submitting || isLoading}>
          {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {submitting ? 'Opening your desk…' : 'Open a desk'}
        </Button>

        <p className="text-xs leading-relaxed text-muted-foreground">
          Your timezone is set from this browser so scheduled notes and timestamps make sense.
        </p>
      </form>
    </AuthShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center text-sm text-muted-foreground">
          Loading registration…
        </div>
      }
    >
      <RegisterContent />
    </Suspense>
  );
}
