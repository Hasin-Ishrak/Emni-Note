import { expect, test } from '@playwright/test';

const API = process.env.SMOKE_API_URL ?? 'http://localhost:4000/api/v1';

function uniqueEmail(prefix: string): string {
  return `${prefix}+${Date.now()}@emni.dev`;
}

async function apiLogin(
  request: import('@playwright/test').APIRequestContext,
  email: string,
  password: string,
): Promise<void> {
  const response = await request.post(`${API}/auth/login`, { data: { email, password } });
  expect(response.ok()).toBeTruthy();
  await request.get(`${API}/auth/csrf`);
}

test.describe('publish lifecycle', () => {
  test('author posts a note, admin approves, reader sees it', async ({ page, request }) => {
    const email = uniqueEmail('e2e.author');
    const password = 'Password123!';
    const title = `E2E note ${Date.now()}`;

    const register = await request.post(`${API}/auth/register`, {
      data: { email, password, name: 'E2E Author', timezone: 'Europe/London' },
    });
    expect(register.status()).toBe(201);
    const authorId = (await register.json()).data.id as string;

    await page.goto('/login');
    await page.getByRole('textbox', { name: 'Email' }).fill(email);
    await page.getByRole('textbox', { name: 'Password' }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto('/dashboard/notes/new');
    await page.getByRole('textbox', { name: 'Note title' }).fill(title);
    await page
      .getByRole('textbox', { name: 'Note content' })
      .fill('Written by the end-to-end suite.');

    // Autosave runs once a title and words are present; the editor must keep them.
    await page.waitForTimeout(1500);
    await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveValue(title);
    await expect(page.getByRole('textbox', { name: 'Note content' })).toContainText(
      'Written by the end-to-end suite.',
    );
    await expect(page).toHaveURL(/\/dashboard\/notes\/new$/);

    // One step: Post is faded until there is a title and words, then sends it for review.
    const post = page.getByRole('button', { name: 'Post', exact: true });
    await expect(page.getByRole('button', { name: 'Save draft' })).toHaveCount(0);
    await expect(post).not.toHaveAttribute('aria-disabled', 'true');
    // Images are open before anything is saved.
    await expect(page.getByText('Save your draft first')).toHaveCount(0);
    await post.click();

    await expect(page).toHaveURL(/\/dashboard\/queue$/);
    await page.getByRole('button', { name: 'Send all' }).click();
    await page.getByRole('button', { name: 'Send them', exact: true }).click();

    // Admin approves through the API, then the public page must show the note.
    await apiLogin(request, 'admin@gmail.com', '1234');
    const csrf = await request.get(`${API}/auth/csrf`);
    const csrfToken = (await csrf.json()).data.csrfToken as string;

    let noteId = '';
    await expect
      .poll(
        async () => {
          const pending = await request.get(`${API}/reviews/pending?limit=50`);
          const pendingBody = await pending.json();
          const found = (pendingBody.data as Array<{ id: string; title: string }>).find(
            (item) => item.title === title,
          );
          noteId = found?.id ?? '';
          return Boolean(found);
        },
        { timeout: 30_000 },
      )
      .toBe(true);

    const approve = await request.post(`${API}/notes/${noteId}/review`, {
      headers: { 'x-csrf-token': csrfToken },
      data: { decision: 'APPROVED', message: 'E2E approval message.' },
    });
    expect(approve.status()).toBe(201);

    const publicNote = await request.get(`${API}/notes/public/${noteId}`);
    expect(publicNote.status()).toBe(200);
    const body = await publicNote.json();
    expect(body.data.status).toBe('PUBLISHED');
    expect(body.data.reviews).toHaveLength(0);

    await page.goto(`/notes/${noteId}`);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText('Written by the end-to-end suite.').first()).toBeVisible();

    await request.delete(`${API}/users/${authorId}`, {
      headers: { 'x-csrf-token': csrfToken },
    });
  });
});

test.describe('rbac', () => {
  test('viewer is redirected away from moderation and dashboard routes', async ({
    page,
    request,
  }) => {
    const email = uniqueEmail('e2e.viewer');
    const password = 'Password123!';
    const register = await request.post(`${API}/auth/register`, {
      data: { email, password, name: 'E2E Viewer', timezone: 'UTC' },
    });
    const viewerId = (await register.json()).data.id as string;

    // Registration always creates an AUTHOR; an admin promotes this account to VIEWER.
    await apiLogin(request, 'admin@gmail.com', '1234');
    const csrfResponse = await request.get(`${API}/auth/csrf`);
    const csrfToken = (await csrfResponse.json()).data.csrfToken as string;
    const roleChange = await request.patch(`${API}/users/${viewerId}/role`, {
      headers: { 'x-csrf-token': csrfToken },
      data: { role: 'VIEWER' },
    });
    expect(roleChange.ok()).toBeTruthy();

    await page.goto('/login');
    await page.getByRole('textbox', { name: 'Email' }).fill(email);
    await page.getByRole('textbox', { name: 'Password' }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/moderation/review');
    await expect(page).toHaveURL(/\/403$/);

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/403$/);

    const removed = await request.delete(`${API}/users/${viewerId}`, {
      headers: { 'x-csrf-token': csrfToken },
    });
    expect(removed.status()).toBe(204);
  });
});
