// Classes and modules end to end, on the Firebase emulators and a disposable PostgreSQL database:
//   VISUAL_DATABASE_URL=postgres://.../throwaway npm run test:visual
// A lecturer makes a class and a module; a student signs up from the invite link, verifies
// their email, joins, starts a group and opens its workspace.
import { test, expect } from '@playwright/test';

const PASSWORD = 'visual-check-only';
const OUT = `visual-shots/${process.env.SHOT_DIR || 'latest'}`;
const shot = (page, name) => page.screenshot({ path: `${OUT}/classes-${name}.png`, fullPage: true, animations: 'disabled' });

test.skip(!process.env.VISUAL_DATABASE_URL, 'Set VISUAL_DATABASE_URL to a migrated, disposable database.');

test('a class from invite link to open workspace', async ({ page: lecturer, browser, request }) => {
  await lecturer.setViewportSize({ width: 1400, height: 900 });
  await lecturer.goto('/login');
  await lecturer.getByPlaceholder('your@email.com').fill('lecturer@college.test');
  await lecturer.getByPlaceholder('Enter password').fill(PASSWORD);
  await lecturer.locator('button[type="submit"]').click();
  await lecturer.getByRole('button', { name: 'Modules' }).click();
  await lecturer.getByLabel('Class name').fill('1 it');
  await lecturer.getByRole('button', { name: 'Create class' }).click();
  await expect(lecturer.getByRole('heading', { name: '1IT' })).toBeVisible();
  await lecturer.getByLabel('Class name').fill('4EE');
  await lecturer.getByRole('button', { name: 'Create class' }).click();
  await expect(lecturer.getByRole('heading', { name: '4EE' })).toBeVisible();

  await lecturer.getByLabel('Class', { exact: true }).selectOption({ label: '1IT' });
  await lecturer.getByLabel('Module code').fill('cte101');
  await lecturer.getByLabel('Module title').fill('Programming');
  await lecturer.getByRole('button', { name: 'Add module' }).click();
  await lecturer.getByRole('button', { name: 'Open Programming (1IT)' }).click();
  await lecturer.getByRole('tab', { name: 'Assignments' }).click();
  await lecturer.getByLabel('Assignment title').fill('Group report');
  await lecturer.getByLabel('Instructions').fill('Write a report together.');
  await lecturer.getByLabel('Deadline date').fill(`01/12/${new Date().getFullYear() + 1}`);
  await lecturer.getByLabel('Time (24-hour').fill('17:00');
  await lecturer.getByRole('button', { name: 'Create assignment' }).click();
  await expect(lecturer.getByRole('heading', { name: 'Group report' })).toBeVisible();
  await shot(lecturer, 'lecturer-module');
  await lecturer.getByRole('button', { name: 'All modules' }).click();
  await expect(lecturer.getByText('Next: Group report')).toBeVisible();
  await shot(lecturer, 'lecturer');

  const card = lecturer.getByRole('listitem').filter({ has: lecturer.getByRole('heading', { name: '1IT' }) });
  const code = (await card.locator('.font-mono').first().textContent()).trim();

  // ── The student, in another browser ──
  const student = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const email = `new-${Date.now()}@visual.test`;
  await student.goto(`/join/${code}`);
  await expect(student.getByLabel('Class code (optional)')).toHaveValue(code);
  await student.getByLabel('Name', { exact: true }).fill('New Student');
  await student.getByLabel('Email', { exact: true }).fill(email);
  await student.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await student.getByLabel('Confirm password', { exact: true }).fill(PASSWORD);
  await shot(student, 'signup');
  await student.getByRole('button', { name: 'Create account' }).click();
  await expect(student.getByRole('heading', { name: 'Check your email' })).toBeVisible({ timeout: 20_000 });
  await expect(student.getByRole('button', { name: /Resend email .[0-9]+s.$/ })).toBeDisabled();
  await shot(student, 'check-email');
  await student.getByRole('button', { name: "I've verified my email" }).click();
  await expect(student.getByText('not verified yet')).toBeVisible();

  await expect(async () => {
    const { oobCodes } = await (await request.get('http://127.0.0.1:9099/emulator/v1/projects/demo-peerlytics/oobCodes')).json();
    const link = oobCodes.filter((c) => c.email === email && c.requestType === 'VERIFY_EMAIL').at(-1)?.oobLink;
    expect(link).toBeTruthy();
    await request.get(link);
  }).toPass();
  await student.getByRole('button', { name: "I've verified my email" }).click();

  await expect(student.getByText('You are not in a class yet')).toBeVisible({ timeout: 20_000 });
  await expect(student.getByLabel('Class code')).toHaveValue(code);
  await shot(student, 'join');
  await student.getByRole('button', { name: 'Join', exact: true }).click();
  await student.getByRole('button', { name: 'Open Programming (1IT)' }).waitFor();
  await shot(student, 'student');

  await student.getByRole('button', { name: 'Open Programming (1IT)' }).click();
  await student.getByRole('tab', { name: 'Assignments' }).click();
  await student.getByRole('button', { name: 'Start a group' }).click();
  await student.getByLabel('Group name').fill('Team A');
  await student.getByRole('button', { name: 'Create group' }).click();
  await expect(student.getByText('Your group: Team A')).toBeVisible();
  await shot(student, 'student-module');
  await student.getByRole('button', { name: 'Open workspace' }).click();
  await expect(student.getByText('Team A').first()).toBeVisible();
  await shot(student, 'workspace');

  // The lecturer sees the student and the group, but is offered no way into the workspace.
  await lecturer.reload();
  await lecturer.getByRole('button', { name: 'Modules' }).click();
  await card.getByRole('button', { name: 'Show members' }).click();
  await expect(card.getByText('New Student')).toBeVisible();
  await shot(lecturer, 'lecturer-members');
  await lecturer.getByRole('button', { name: 'Open Programming (1IT)' }).click();
  await lecturer.getByRole('tab', { name: 'Groups' }).click();
  await expect(lecturer.getByText('Team A')).toBeVisible();
  await expect(lecturer.getByRole('button', { name: 'Open workspace' })).toHaveCount(0);
});

test('modules in dark mode', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.addInitScript(() => localStorage.setItem('peerlytics-theme', 'dark'));
  await page.goto('/login');
  await page.getByPlaceholder('your@email.com').fill('lecturer@college.test');
  await page.getByPlaceholder('Enter password').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.getByRole('button', { name: 'Modules' }).click();
  await page.getByRole('heading', { name: 'My classes' }).waitFor();
  await page.waitForTimeout(800);
  await shot(page, 'lecturer-dark');
});

for (const [who, email] of [['student', 'student@visual.test'], ['admin', 'sadmin@visual.test']]) {
  test(`change password: ${who}`, async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.goto('/login');
    await page.getByPlaceholder('your@email.com').fill(email);
    await page.getByPlaceholder('Enter password').fill(PASSWORD);
    await page.locator('button[type="submit"]').click();
    if (who === 'student') await page.getByRole('button', { name: /SO Student/ }).click(); // the avatar opens the profile
    await page.getByRole('button', { name: 'Change password' }).first().click();
    const form = page.getByRole('form', { name: 'Change password' });
    await form.getByLabel('Current password', { exact: true }).fill('wrong-one');
    await form.getByLabel('New password', { exact: true }).fill('Another-one-22');
    await form.getByLabel('Confirm new password', { exact: true }).fill('Another-one-22');
    await form.getByRole('button', { name: 'Change password' }).click();
    await expect(form.getByText('Your current password is not right.')).toBeVisible();
    await shot(page, `password-${who}`);
  });
}
