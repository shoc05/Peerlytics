// A school registers, on the Firebase emulators (npm run test:visual): someone signs up, asks to
// register it, a super admin approves, and the new admin sees the plans on sale.
import { test, expect } from '@playwright/test';

const PASSWORD = 'visual-check-only';
const OUT = `visual-shots/${process.env.SHOT_DIR || 'latest'}`;
const shot = (page, name) => page.screenshot({ path: `${OUT}/register-${name}.png`, fullPage: true, animations: 'disabled' });

async function signIn(page, email) {
  await page.getByPlaceholder('your@email.com').fill(email);
  await page.getByPlaceholder('Enter password').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
}

test('a school registers and sees its plans', async ({ page: head, browser, request }) => {
  const school = `School ${Date.now()}`;
  const email = `head-${Date.now()}@visual.test`;

  await head.setViewportSize({ width: 1400, height: 900 });
  await head.goto('/signup');
  await head.getByRole('link', { name: 'Register your institution' }).click();
  await head.getByRole('link', { name: 'Create an account' }).click();
  await head.getByLabel('Name', { exact: true }).fill('Head Teacher');
  await head.getByLabel('Email', { exact: true }).fill(email);
  await head.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await head.getByLabel('Confirm password', { exact: true }).fill(PASSWORD);
  await head.getByRole('button', { name: 'Create account' }).click();
  await expect(head.getByRole('heading', { name: 'Check your email' })).toBeVisible({ timeout: 20_000 });
  await expect(async () => {
    const { oobCodes } = await (await request.get('http://127.0.0.1:9099/emulator/v1/projects/demo-peerlytics/oobCodes')).json();
    const link = oobCodes.filter((c) => c.email === email && c.requestType === 'VERIFY_EMAIL').at(-1)?.oobLink;
    expect(link).toBeTruthy();
    await request.get(link);
  }).toPass();
  await head.getByRole('button', { name: "I've verified my email" }).click();

  // The dashboard leads back to the form.
  await head.getByRole('link', { name: 'Open the registration' }).click({ timeout: 20_000 });
  await head.getByRole('button', { name: 'Send for approval' }).click();
  await expect(head.getByText('Enter the name of the institution.')).toBeVisible();
  await head.getByLabel('Type').selectOption('school');
  await head.getByLabel('Name of the institution').fill(school);
  await head.getByLabel('Your position there').fill('Principal');
  await head.getByLabel('Lecturers or teachers').fill('40');
  await head.getByLabel('Students who will use it').fill('900');
  await shot(head, 'form');
  await head.getByRole('button', { name: 'Send for approval' }).click();
  await expect(head.getByText('A Peerlytics admin is checking it.')).toBeVisible();

  // ── The super admin approves it and puts a plan on sale ──
  const admin = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  await admin.goto('/login');
  await signIn(admin, 'sadmin@visual.test');
  const menu = (page, name) => page.locator('.pl-admin nav').getByRole('button', { name }).click();
  await menu(admin, /^Plans/);
  await admin.getByRole('button', { name: 'New plan' }).click();
  for (const [label, value] of [['Name', 'School small'], ['Price (Nu.)', '5000'], ['Length (days)', '30'], ['Lecturer seats', '40'], ['Students a year', '900'], ['AI checks a month', '40']]) {
    await admin.getByLabel(label, { exact: true }).fill(value);
  }
  await admin.getByRole('button', { name: 'Create plan' }).click();
  await expect(admin.getByText('900 students a year')).toBeVisible();
  await shot(admin, 'plans');
  await menu(admin, /^Institutions/);
  await expect(admin.getByText(school)).toBeVisible();
  await shot(admin, 'waiting');
  await admin.getByRole('button', { name: 'Approve' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(admin.getByRole('cell', { name: school })).toBeVisible();

  // ── The person signs in again and runs the school ──
  await head.getByRole('button', { name: 'Sign in again' }).click();
  await signIn(head, email);
  await expect(head.getByRole('heading', { name: school })).toBeVisible({ timeout: 20_000 });
  await expect(head.getByText('You have no plan yet.')).toBeVisible();
  await shot(head, 'overview');
  await head.getByRole('button', { name: 'Choose a plan' }).first().click();
  await expect(head.getByText('Up to 900 students a year, who join free')).toBeVisible();
  await expect(head.getByText('/ month')).toBeVisible();
  await shot(head, 'choose-plan');
});
