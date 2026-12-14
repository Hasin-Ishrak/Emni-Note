'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { changePasswordSchema, type ChangePasswordInput } from '@emni/shared';
import { changePassword, errorMessage, fieldErrorsFrom, isAbortError, isApiError } from '@/lib/api';
import { pluralize } from '@/lib/format';
import { WhyDisabled } from '@/components/account/why-disabled';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type PasswordField = keyof ChangePasswordInput;
type Errors = Partial<Record<PasswordField, string>>;

const FIELDS: PasswordField[] = ['currentPassword', 'newPassword', 'confirmPassword'];

function PasswordInput({
  id,
  label,
  value,
  onChange,
  autoComplete,
  error,
  hint,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          disabled={disabled}
          className="pr-12"
          spellCheck={false}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          disabled={disabled}
        >
          {visible ? (
            <EyeOff className="size-4" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
        </button>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs leading-relaxed text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Change password card. Lives apart from the profile form and never signs this session out. */
export function PasswordCard() {
  const [values, setValues] = useState<ChangePasswordInput>({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const set = (field: PasswordField) => (value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
    if (formError) setFormError(null);
  };

  const mutation = useMutation({
    mutationFn: (input: ChangePasswordInput) => changePassword(input),
    onSuccess: ({ result, notice }) => {
      setValues({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setErrors({});
      setFormError(null);
      const others =
        result.signedOutSessions > 0
          ? `${pluralize(result.signedOutSessions, 'other session')} signed out. This one stays open.`
          : 'You stay signed in here.';
      toast.success(notice?.text ?? 'Your password is changed.', { description: others });
    },
    onError: (error) => {
      if (isAbortError(error)) return;
      if (isApiError(error) && error.code === 'INVALID_CURRENT_PASSWORD') {
        setErrors({ currentPassword: 'That is not your current password. Try typing it again.' });
        return;
      }
      const fields = fieldErrorsFrom(error);
      if (fields) {
        const next: Errors = {};
        for (const field of FIELDS) {
          const message = fields.fieldErrors[field]?.[0];
          if (message) next[field] = message;
        }
        setErrors(next);
        setFormError(fields.formErrors[0] ?? null);
        return;
      }
      setFormError(errorMessage(error));
    },
  });

  // Checked live, so the button says what is still missing before it is pressed.
  const check = useMemo(() => {
    const parsed = changePasswordSchema.safeParse(values);
    const live: Errors = {};
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      for (const field of FIELDS) {
        const message = flat[field]?.[0];
        if (message) live[field] = message;
      }
    }
    return { parsed, live };
  }, [values]);

  const blockedReason = mutation.isPending
    ? null
    : !values.currentPassword
      ? 'Type your current password first.'
      : !values.newPassword
        ? 'Choose a new password.'
        : (check.live.newPassword ??
          (!values.confirmPassword
            ? 'Type the new password once more to confirm it.'
            : (check.live.confirmPassword ?? check.live.currentPassword ?? null)));

  // A mismatch shows under Confirm as soon as it is fully typed, not on every key before.
  const confirmLive =
    values.confirmPassword.length >= values.newPassword.length && values.confirmPassword
      ? check.live.confirmPassword
      : undefined;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mutation.isPending) return;
    const parsed = changePasswordSchema.safeParse(values);
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      const next: Errors = {};
      for (const field of FIELDS) {
        const message = flat[field]?.[0];
        if (message) next[field] = message;
      }
      setErrors(next);
      return;
    }
    mutation.mutate(parsed.data);
  };

  return (
    <section
      aria-labelledby="password-heading"
      className="rounded-xl border border-border bg-card p-5 transition-shadow duration-200 hover:shadow-paper sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
          <KeyRound className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="password-heading" className="font-serif text-xl font-medium tracking-tight">
            Change password
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Other devices are signed out. You stay signed in here.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/35 bg-destructive/5 px-3.5 py-3 text-sm leading-relaxed"
          >
            {formError}
          </div>
        )}
        <PasswordInput
          id="password-current"
          label="Current password"
          autoComplete="current-password"
          value={values.currentPassword}
          onChange={set('currentPassword')}
          error={errors.currentPassword}
          disabled={mutation.isPending}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <PasswordInput
            id="password-new"
            label="New password"
            autoComplete="new-password"
            value={values.newPassword}
            onChange={set('newPassword')}
            error={errors.newPassword}
            hint="At least 4 characters."
            disabled={mutation.isPending}
          />
          <PasswordInput
            id="password-confirm"
            label="Confirm new password"
            autoComplete="new-password"
            value={values.confirmPassword}
            onChange={set('confirmPassword')}
            error={errors.confirmPassword ?? confirmLive}
            disabled={mutation.isPending}
          />
        </div>
        <div className="flex justify-end border-t border-border pt-4">
          <WhyDisabled reason={blockedReason} align="end">
            <Button type="submit" disabled={Boolean(blockedReason)} loading={mutation.isPending}>
              {mutation.isPending ? 'Changing…' : 'Change password'}
            </Button>
          </WhyDisabled>
        </div>
      </form>
    </section>
  );
}
