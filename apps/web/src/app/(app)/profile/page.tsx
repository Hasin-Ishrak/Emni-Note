'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import {
  updateProfileSchema,
  type PublicUserDto,
  type UpdateProfileInput,
} from '@emni/shared';
import {
  errorMessage,
  fieldErrorsFrom,
  isAbortError,
  updateMe,
} from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { queryKeys } from '@/lib/query-keys';
import { formatDate } from '@/lib/format';
import { initials } from '@/lib/utils';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';

const ROLE_LABELS: Record<PublicUserDto['role'], string> = {
  AUTHOR: 'Author',
  VIEWER: 'Reader',
  ADMIN: 'Administrator',
};

const PROFILE_FIELDS = [
  'name',
  'phone',
  'address',
  'profession',
  'bio',
  'details',
  'timezone',
  'password',
] as const;

type ProfileField = (typeof PROFILE_FIELDS)[number];
type Errors = Partial<Record<ProfileField, string>>;

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs leading-relaxed text-destructive">
      {message}
    </p>
  );
}

function optimisticUser(user: PublicUserDto, input: UpdateProfileInput): PublicUserDto {
  return {
    ...user,
    name: input.name ?? user.name,
    timezone: input.timezone ?? user.timezone,
    phone: input.phone ?? user.phone,
    address: input.address ?? user.address,
    bio: input.bio ?? user.bio,
    profession: input.profession ?? user.profession,
    details: input.details ?? user.details,
  };
}

function ProfileForm({ user }: { user: PublicUserDto }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [address, setAddress] = useState(user.address ?? '');
  const [profession, setProfession] = useState(user.profession ?? '');
  const [bio, setBio] = useState(user.bio ?? '');
  const [details, setDetails] = useState(user.details ?? '');
  const [timezone, setTimezone] = useState(user.timezone ?? '');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const applyUser = (next: PublicUserDto) => {
    setName(next.name);
    setPhone(next.phone ?? '');
    setAddress(next.address ?? '');
    setProfession(next.profession ?? '');
    setBio(next.bio ?? '');
    setDetails(next.details ?? '');
    setTimezone(next.timezone ?? '');
  };

  const clearError = (field: ProfileField) => {
    if (!errors[field]) return;
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const mutation = useMutation({
    mutationFn: (input: UpdateProfileInput) => updateMe(input),
    onMutate: (input) => {
      const previous = queryClient.getQueryData<PublicUserDto>(queryKeys.authMe);
      if (previous) {
        queryClient.setQueryData<PublicUserDto>(
          queryKeys.authMe,
          optimisticUser(previous, input),
        );
      }
      return { previous };
    },
    onSuccess: ({ user: saved, notice }) => {
      queryClient.setQueryData(queryKeys.authMe, saved);
      applyUser(saved);
      setPassword('');
      setErrors({});
      setFormError(null);
      toast.success(notice?.text ?? 'Profile saved.');
      void queryClient.invalidateQueries({ queryKey: ['audit'] });
    },
    onError: (error, _input, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.authMe, context.previous);
      }
      if (isAbortError(error)) return;
      const fields = fieldErrorsFrom(error);
      if (fields) {
        const nextErrors: Errors = {};
        for (const field of PROFILE_FIELDS) {
          const message = fields.fieldErrors[field]?.[0];
          if (message) nextErrors[field] = message;
        }
        setErrors(nextErrors);
        const message = fields.formErrors[0] ?? 'Check the highlighted fields and try again.';
        setFormError(fields.formErrors[0] ?? null);
        toast.error(message);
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
    setErrors({});

    const candidate: UpdateProfileInput = {
      name: name.trim(),
      phone: phone.trim(),
      address: address.trim(),
      profession: profession.trim(),
      bio: bio.trim(),
      details: details.trim(),
      ...(timezone.trim() ? { timezone: timezone.trim() } : {}),
      ...(password ? { password } : {}),
    };

    const parsed = updateProfileSchema.safeParse(candidate);
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      const nextErrors: Errors = {};
      for (const field of PROFILE_FIELDS) {
        const message = flat[field]?.[0];
        if (message) nextErrors[field] = message;
      }
      setErrors(nextErrors);
      return;
    }

    mutation.mutate(parsed.data);
  };

  return (
    <div>
      <PageHeader
        label="Account"
        title="Your profile."
        description="Keep your details current. Your name appears on your notes."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-xl border border-border bg-card p-5 transition-shadow duration-200 hover:shadow-paper sm:p-6"
        >
          {formError && (
            <div
              role="alert"
              aria-live="assertive"
              className="mb-5 rounded-lg border border-destructive/35 bg-destructive/5 px-3.5 py-3 text-sm leading-relaxed text-foreground"
            >
              {formError}
            </div>
          )}

          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="profile-name">Full name</Label>
              <Input
                id="profile-name"
                name="name"
                autoComplete="name"
                required
                aria-required="true"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  clearError('name');
                }}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'profile-name-error' : undefined}
                disabled={mutation.isPending}
              />
              <FieldError id="profile-name-error" message={errors.name} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-email">Email</Label>
              <Input
                id="profile-email"
                name="email"
                type="email"
                autoComplete="email"
                value={user.email}
                readOnly
                aria-readonly="true"
                className="bg-muted/40 text-muted-foreground"
              />
              <p className="text-xs text-muted-foreground">Email changes are handled separately.</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-phone">Phone</Label>
              <Input
                id="profile-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  clearError('phone');
                }}
                aria-invalid={Boolean(errors.phone)}
                aria-describedby={errors.phone ? 'profile-phone-error' : undefined}
                disabled={mutation.isPending}
              />
              <FieldError id="profile-phone-error" message={errors.phone} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-profession">Profession</Label>
              <Input
                id="profile-profession"
                name="profession"
                autoComplete="organization-title"
                value={profession}
                onChange={(event) => {
                  setProfession(event.target.value);
                  clearError('profession');
                }}
                aria-invalid={Boolean(errors.profession)}
                aria-describedby={errors.profession ? 'profile-profession-error' : undefined}
                disabled={mutation.isPending}
              />
              <FieldError id="profile-profession-error" message={errors.profession} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-timezone">Timezone</Label>
              <Input
                id="profile-timezone"
                name="timezone"
                autoComplete="off"
                spellCheck={false}
                value={timezone}
                onChange={(event) => {
                  setTimezone(event.target.value);
                  clearError('timezone');
                }}
                aria-invalid={Boolean(errors.timezone)}
                aria-describedby={errors.timezone ? 'profile-timezone-error' : 'profile-timezone-hint'}
                placeholder="e.g. Europe/London"
                disabled={mutation.isPending}
              />
              {errors.timezone ? (
                <FieldError id="profile-timezone-error" message={errors.timezone} />
              ) : (
                <p id="profile-timezone-hint" className="text-xs text-muted-foreground">
                  Optional. Leave blank to keep your current timezone.
                </p>
              )}
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="profile-address">Address</Label>
              <Input
                id="profile-address"
                name="address"
                autoComplete="street-address"
                value={address}
                onChange={(event) => {
                  setAddress(event.target.value);
                  clearError('address');
                }}
                aria-invalid={Boolean(errors.address)}
                aria-describedby={errors.address ? 'profile-address-error' : undefined}
                disabled={mutation.isPending}
              />
              <FieldError id="profile-address-error" message={errors.address} />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="profile-bio">Bio</Label>
              <Textarea
                id="profile-bio"
                name="bio"
                rows={3}
                value={bio}
                onChange={(event) => {
                  setBio(event.target.value);
                  clearError('bio');
                }}
                aria-invalid={Boolean(errors.bio)}
                aria-describedby={errors.bio ? 'profile-bio-error' : undefined}
                disabled={mutation.isPending}
              />
              <FieldError id="profile-bio-error" message={errors.bio} />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="profile-details">Details</Label>
              <Textarea
                id="profile-details"
                name="details"
                rows={4}
                value={details}
                onChange={(event) => {
                  setDetails(event.target.value);
                  clearError('details');
                }}
                aria-invalid={Boolean(errors.details)}
                aria-describedby={errors.details ? 'profile-details-error' : undefined}
                disabled={mutation.isPending}
              />
              <FieldError id="profile-details-error" message={errors.details} />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="profile-password">New password</Label>
              <Input
                id="profile-password"
                name="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  clearError('password');
                }}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'profile-password-error' : 'profile-password-hint'}
                disabled={mutation.isPending}
              />
              {errors.password ? (
                <FieldError id="profile-password-error" message={errors.password} />
              ) : (
                <p id="profile-password-hint" className="text-xs text-muted-foreground">
                  Leave blank to keep your current password.
                </p>
              )}
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              Password values are never shown back to you.
            </p>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {mutation.isPending ? 'Saving…' : 'Save changes'}
            </Button>
          </div>
        </form>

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
          <h2 className="mt-4 font-serif text-xl font-medium tracking-tight">{user.name}</h2>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
            <UserRound className="size-3.5" aria-hidden="true" />
            {ROLE_LABELS[user.role]}
          </p>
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

  return <ProfileForm user={user} />;
}
