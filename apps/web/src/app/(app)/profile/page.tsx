'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Clock, Loader2, MapPin, Sparkles, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import {
  countryName,
  updateProfileSchema,
  type PublicUserDto,
  type UpdateProfileInput,
} from '@emni/shared';
import { errorMessage, fieldErrorsFrom, isAbortError, updateMe } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { queryKeys } from '@/lib/query-keys';
import { formatDate } from '@/lib/format';
import { canWriteRole, roleLabel } from '@/lib/labels';
import { initials } from '@/lib/utils';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { CountryCombobox } from './_components/country-combobox';
import { PasswordCard } from './_components/password-card';

/** Approvals a writer needs before their notes go live without review (API default). */
const TRUST_THRESHOLD = 3;

const PROFILE_FIELDS = [
  'name',
  'phone',
  'profession',
  'bio',
  'details',
  'address',
  'city',
  'country',
] as const;

type ProfileField = (typeof PROFILE_FIELDS)[number];
type Values = Record<ProfileField, string>;
type Errors = Partial<Record<ProfileField, string>>;

function valuesFrom(user: PublicUserDto): Values {
  return {
    name: user.name,
    phone: user.phone ?? '',
    profession: user.profession ?? '',
    bio: user.bio ?? '',
    details: user.details ?? '',
    address: user.address ?? '',
    city: user.city ?? '',
    country: user.country ?? '',
  };
}

/** "Bangladesh Standard Time", or null when the browser cannot name the zone. */
function zoneLongName(timezone: string): string | null {
  try {
    const part = new Intl.DateTimeFormat(undefined, { timeZone: timezone, timeZoneName: 'long' })
      .formatToParts(new Date())
      .find((item) => item.type === 'timeZoneName');
    return part?.value ?? null;
  } catch {
    return null;
  }
}

function zoneClock(timezone: string): string | null {
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: timezone,
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date());
  } catch {
    return null;
  }
}

/** Read only line that explains where the timezone came from. */
function timezoneSentence(user: PublicUserDto): string {
  const country = countryName(user.country);
  if (user.timezoneSource === 'city' && user.city) {
    return `Detected from ${user.city}${country ? `, ${country}` : ''}`;
  }
  if (user.timezoneSource === 'country' && country) {
    return `Detected from ${country}`;
  }
  return 'Using the default, Dhaka';
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs leading-relaxed text-destructive">
      {message}
    </p>
  );
}

function Section({
  id,
  title,
  description,
  icon: Icon,
  children,
}: {
  id: string;
  title: string;
  description: string;
  icon: typeof UserRound;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="space-y-5">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id={id} className="font-serif text-xl font-medium tracking-tight">
            {title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function TrustBadge({ user }: { user: PublicUserDto }) {
  if (!canWriteRole(user.role)) return null;
  if (user.role === 'MODERATOR' || user.role === 'ADMIN') {
    return (
      <Badge variant="success">
        <BadgeCheck aria-hidden="true" />
        Goes live without review
      </Badge>
    );
  }
  if (user.trusted) {
    return (
      <Badge variant="success">
        <BadgeCheck aria-hidden="true" />
        Trusted writer
      </Badge>
    );
  }
  const count = Math.min(user.approvedCount, TRUST_THRESHOLD);
  return (
    <Badge variant="muted">
      <Sparkles aria-hidden="true" />
      {count} of {TRUST_THRESHOLD} approvals to trusted
    </Badge>
  );
}

function TimezoneLine({ user }: { user: PublicUserDto }) {
  const longName = zoneLongName(user.timezone);
  const clock = zoneClock(user.timezone);
  return (
    <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3">
      <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 text-sm">
        <p className="font-medium">{timezoneSentence(user)}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {longName ? `Your notes keep ${longName}` : 'Your notes keep this local time'}
          {clock ? `, where it is ${clock} now.` : '.'} It follows your city and country, so there
          is nothing to set.
        </p>
      </div>
    </div>
  );
}

function ProfileForm({ user }: { user: PublicUserDto }) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Values>(() => valuesFrom(user));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const set = (field: ProfileField) => (value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const mutation = useMutation({
    mutationFn: (input: UpdateProfileInput) => updateMe(input),
    onSuccess: ({ user: saved, notice }) => {
      queryClient.setQueryData(queryKeys.authMe, saved);
      setValues(valuesFrom(saved));
      setErrors({});
      setFormError(null);
      toast.success(notice?.text ?? 'Your profile is saved.');
    },
    onError: (error) => {
      if (isAbortError(error)) return;
      const fields = fieldErrorsFrom(error);
      if (fields) {
        const next: Errors = {};
        for (const field of PROFILE_FIELDS) {
          const message = fields.fieldErrors[field]?.[0];
          if (message) next[field] = message;
        }
        setErrors(next);
        setFormError(fields.formErrors[0] ?? null);
        toast.error(fields.formErrors[0] ?? 'A few fields need a second look.');
        return;
      }
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mutation.isPending) return;
    setFormError(null);
    const candidate: UpdateProfileInput = {
      name: values.name.trim(),
      phone: values.phone.trim(),
      profession: values.profession.trim(),
      bio: values.bio.trim(),
      details: values.details.trim(),
      address: values.address.trim(),
      city: values.city.trim(),
      country: values.country,
    };
    const parsed = updateProfileSchema.safeParse(candidate);
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      const next: Errors = {};
      for (const field of PROFILE_FIELDS) {
        const message = flat[field]?.[0];
        if (message) next[field] = message;
      }
      setErrors(next);
      return;
    }
    mutation.mutate(parsed.data);
  };

  const pending = mutation.isPending;

  const textField = (
    field: ProfileField,
    label: string,
    props: { autoComplete?: string; type?: string; className?: string; placeholder?: string } = {},
  ) => (
    <div className={props.className ?? 'space-y-2'}>
      <Label htmlFor={`profile-${field}`}>{label}</Label>
      <Input
        id={`profile-${field}`}
        name={field}
        type={props.type ?? 'text'}
        autoComplete={props.autoComplete}
        placeholder={props.placeholder}
        value={values[field]}
        onChange={(event) => set(field)(event.target.value)}
        aria-invalid={Boolean(errors[field])}
        aria-describedby={errors[field] ? `profile-${field}-error` : undefined}
        disabled={pending}
      />
      <FieldError id={`profile-${field}-error`} message={errors[field]} />
    </div>
  );

  const areaField = (field: ProfileField, label: string, rows: number) => (
    <div className="space-y-2 sm:col-span-2">
      <Label htmlFor={`profile-${field}`}>{label}</Label>
      <Textarea
        id={`profile-${field}`}
        name={field}
        rows={rows}
        value={values[field]}
        onChange={(event) => set(field)(event.target.value)}
        aria-invalid={Boolean(errors[field])}
        aria-describedby={errors[field] ? `profile-${field}-error` : undefined}
        disabled={pending}
      />
      <FieldError id={`profile-${field}-error`} message={errors[field]} />
    </div>
  );

  return (
    <div>
      <PageHeader
        label="Account"
        title="Your profile."
        description="A few quiet details about you. Your name appears on every note you share."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
        <div className="min-w-0 space-y-6">
          <form
            onSubmit={handleSubmit}
            noValidate
            className="space-y-8 rounded-xl border border-border bg-card p-5 transition-shadow duration-200 hover:shadow-paper sm:p-6"
          >
            {formError && (
              <div
                role="alert"
                aria-live="assertive"
                className="rounded-lg border border-destructive/35 bg-destructive/5 px-3.5 py-3 text-sm leading-relaxed"
              >
                {formError}
              </div>
            )}

            <Section
              id="personal-heading"
              title="Personal details"
              description="How you appear to readers and reviewers."
              icon={UserRound}
            >
              <div className="grid gap-5 sm:grid-cols-2">
                {textField('name', 'Full name', { autoComplete: 'name' })}
                <div className="space-y-2">
                  <Label htmlFor="profile-email">Email</Label>
                  <Input
                    id="profile-email"
                    type="email"
                    value={user.email}
                    readOnly
                    aria-readonly="true"
                    aria-describedby="profile-email-hint"
                    className="bg-muted/40 text-muted-foreground"
                  />
                  <p id="profile-email-hint" className="text-xs text-muted-foreground">
                    Your email stays as it is for now.
                  </p>
                </div>
                {textField('phone', 'Phone', { autoComplete: 'tel', type: 'tel' })}
                {textField('profession', 'Profession', { autoComplete: 'organization-title' })}
                {areaField('bio', 'Bio', 3)}
                {areaField('details', 'More about you', 4)}
              </div>
            </Section>

            <div className="border-t border-border" />

            <Section
              id="address-heading"
              title="Address"
              description="Your city and country also set the time on your notes."
              icon={MapPin}
            >
              <div className="grid gap-5 sm:grid-cols-2">
                {textField('address', 'Street address', {
                  autoComplete: 'street-address',
                  className: 'space-y-2 sm:col-span-2',
                })}
                {textField('city', 'City', { autoComplete: 'address-level2' })}
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="profile-country">Country</Label>
                  <CountryCombobox
                    id="profile-country"
                    value={values.country}
                    onChange={set('country')}
                    disabled={pending}
                    invalid={Boolean(errors.country)}
                    describedBy={errors.country ? 'profile-country-error' : undefined}
                  />
                  <FieldError id="profile-country-error" message={errors.country} />
                </div>
              </div>
              <TimezoneLine user={user} />
            </Section>

            <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-end">
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {pending ? 'Saving…' : 'Save changes'}
              </Button>
            </div>
          </form>

          <PasswordCard />
        </div>

        <aside
          aria-label="Account summary"
          className="rounded-xl border border-border bg-card p-6 transition-shadow duration-200 hover:shadow-paper"
        >
          <span
            className="flex size-14 items-center justify-center rounded-full border border-border bg-brand-soft text-sm font-semibold text-brand"
            aria-hidden="true"
          >
            {initials(user.name)}
          </span>
          <h2 className="mt-4 font-serif text-xl font-medium tracking-tight [overflow-wrap:anywhere]">
            {user.name}
          </h2>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
            <UserRound className="size-3.5" aria-hidden="true" />
            {roleLabel(user.role)}
          </p>
          <div className="mt-3">
            <TrustBadge user={user} />
          </div>
          <p className="mt-4 break-words text-sm text-muted-foreground">{user.email}</p>
          <p className="mt-4 border-t border-border pt-3 text-2xs text-muted-foreground">
            Joined {formatDate(user.createdAt)}
          </p>
        </aside>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();

  if (!user) {
    return (
      <div className="space-y-5" aria-busy="true">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  // Keyed by id so a different account never inherits stale form values.
  return <ProfileForm key={user.id} user={user} />;
}
