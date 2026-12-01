import { expect, test } from '@playwright/test';
import { latestEmail, linkFrom, newUser, signUp } from './helpers';

// A real (tiny) PNG, standing in for photos of notes. The test AI provider answers.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('photos of notes become a deck that opens straight into Learn', async ({ page }) => {
  const user = newUser('photo');
  await signUp(page, user);
  await page.goto(linkFrom(await latestEmail(user.email, 'Confirm your email')));

  await page.goto('/home');
  await page.getByRole('link', { name: /Turn your notes into a deck/ }).click();
  await expect(page.getByRole('heading', { name: 'Photo to deck' })).toBeVisible();
  // Numbers in messages are formatted, never shown as raw placeholders.
  await expect(page.getByText('Up to 6 pages at a time.')).toBeVisible();

  await page.getByTestId('photo-files').setInputFiles([
    { name: 'page1.png', mimeType: 'image/png', buffer: PNG },
    { name: 'page2.png', mimeType: 'image/png', buffer: PNG },
  ]);
  await expect(page.getByRole('img', { name: 'Page 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove page 2' }).click();
  await expect(page.getByRole('img', { name: 'Page 2' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Make my deck' }).click();
  await expect(page.getByRole('heading', { name: 'Your deck is ready' })).toBeVisible();
  await page.getByLabel('Deck title').fill('Lecture 3 notes');
  await page.getByRole('button', { name: 'Remove card 1' }).click();

  await page.getByRole('button', { name: 'Save and study with Learn' }).click();
  await expect(page).toHaveURL(/\/sets\/[^/]+\/learn$/);
  await expect(page.locator('#learn-prompt')).toBeVisible();

  await page.getByRole('link', { name: 'Close and go back to the set' }).click();
  await expect(page.getByRole('heading', { name: 'Lecture 3 notes' })).toBeVisible();
  await expect(page.getByText('AI-generated').first()).toBeVisible();
});
