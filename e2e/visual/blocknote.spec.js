// The BlockNote editor with live editing, on the Firebase emulators and a local collab server:
//   VISUAL_BLOCKNOTE=true npm run test:visual      (after `cd collab && npm ci`)
// Two students write in the same document; the text is still there after a reload.
import { test, expect } from '@playwright/test';

const PASSWORD = 'visual-check-only';
const OUT = `visual-shots/${process.env.SHOT_DIR || 'latest'}`;

test.skip(process.env.VISUAL_BLOCKNOTE !== 'true', 'Set VISUAL_BLOCKNOTE=true to run the collab server.');

async function openReport(browser, email, errors) {
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  page.on('pageerror', (err) => errors.push(`${email}: ${err.message}`));
  await page.goto('/login');
  await page.getByPlaceholder('your@email.com').fill(email);
  await page.getByPlaceholder('Enter password').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await openFile(page);
  return page;
}

async function openFile(page) {
  await page.getByText('Visual check workspace').first().click();
  await page.getByText('Report', { exact: true }).first().dblclick({ timeout: 20_000 });
  await page.getByText('Project report').first().dblclick({ timeout: 20_000 });
  await expect(page.locator('.bn-workspace .bn-editor')).toHaveAttribute('contenteditable', 'true', { timeout: 30_000 });
}

// The editor reads the new cursor position just after the key press, as with a person typing.
async function toLineEnd(page) {
  await page.waitForTimeout(200);
  await page.keyboard.press('End');
  await page.waitForTimeout(200);
}

test('two students write together in BlockNote', async ({ browser }) => {
  const errors = [];
  const one = await openReport(browser, 'student@visual.test', errors);
  const editorOne = one.locator('.bn-workspace .bn-editor');
  // The text written before BlockNote was turned on is carried over.
  await expect(editorOne).toContainText('This report describes how our group planned');

  const two = await openReport(browser, 'student2@visual.test', errors);
  const editorTwo = two.locator('.bn-workspace .bn-editor');
  await expect(editorTwo).toContainText('This report describes how our group planned');

  await editorOne.getByText('This report describes').click();
  await toLineEnd(one);
  await one.keyboard.press('Enter');
  await one.keyboard.type('Written by student one.');
  await expect(editorTwo).toContainText('Written by student one.');

  await editorTwo.getByText('Written by student one.').click();
  await toLineEnd(two);
  await two.keyboard.press('Enter');
  await two.keyboard.type('Answered by student two.');
  await expect(editorOne).toContainText('Answered by student two.');

  // "/" opens BlockNote's block menu.
  await toLineEnd(one);
  await one.keyboard.press('Enter');
  await one.keyboard.type('/');
  await expect(one.locator('.bn-suggestion-menu')).toBeVisible();
  await one.screenshot({ path: `${OUT}/blocknote.png`, animations: 'disabled' });
  await one.keyboard.press('Escape');
  await one.keyboard.press('Backspace');

  await one.waitForTimeout(1500); // the collab server saves after a short pause
  await two.close();
  // Several times, because a page that loads from the cache starts the editor sooner.
  for (let i = 0; i < 4; i += 1) {
    await one.reload();
    await openFile(one);
    await expect(editorOne).toContainText('Written by student one.');
    await expect(editorOne).toContainText('Answered by student two.');
    // Nothing was copied in twice.
    await expect(editorOne.getByText('This report describes how our group planned')).toHaveCount(1);
  }
  expect(errors).toEqual([]);
});
