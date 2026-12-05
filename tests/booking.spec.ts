import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function openDemo(page: Page) {
  await page.goto('/demo');
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
}

async function expectFitsScreen(page: Page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
}

test('workspace navigation, appointment details and focus', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 680 });
  await openDemo(page);
  await expectFitsScreen(page);
  const days = page.getByRole('radiogroup', { name: 'Choose a day' });
  await expect(days.getByRole('radio')).toHaveCount(7);
  const day = days.getByRole('radio', { checked: false }).first();
  const dayName = await day.getAttribute('aria-label');
  await day.click();
  await expect(days.getByRole('radio', { name: dayName! })).toBeChecked();

  const nav = page.getByRole('navigation', { name: isMobile ? 'Quick navigation' : 'Workspace', exact: true });
  await nav.getByRole('link', { name: 'Calendar' }).click();
  await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible();
  await expectFitsScreen(page);
  await nav.getByRole('link', { name: 'Bookings' }).click();
  await expect(nav.getByRole('link', { name: 'Bookings' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('radio', { name: 'Pending' }).click();
  const booking = isMobile ? page.locator('.booking-cards button').first() : page.getByRole('button', { name: /View booking for/ }).first();
  await booking.click();
  await expect(page.getByRole('dialog', { name: 'Booking details' })).toBeVisible();
  await page.getByRole('button', { name: 'Reschedule' }).click();
  const dialog = page.getByRole('dialog', { name: /Reschedule/ });
  await expect(dialog).toBeVisible();
  await expect.poll(() => dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(booking).toBeFocused();
  await expectFitsScreen(page);

  if (isMobile) {
    const more = nav.getByRole('button', { name: 'More workspace options' });
    await more.click();
    await page.getByRole('button', { name: 'Install app' }).click();
    await expect(page.getByRole('dialog', { name: 'Install Open Paw' })).toBeVisible();
    await page.getByRole('button', { name: 'Close dialog' }).click();
    await expect(more).toBeFocused();
    await more.click();
    await page.getByRole('link', { name: 'Clients & pets' }).click();
    await expect(page.getByRole('heading', { name: 'Clients & pets' })).toBeVisible();
  }
});

test('a pet parent can request a time and the business can confirm it', async ({ page, context, isMobile }) => {
  await openDemo(page);
  const path = await page.getByRole('link', { name: 'Booking page', exact: true }).getAttribute('href');
  const customer = await context.newPage();
  if (isMobile) await customer.setViewportSize({ width: 320, height: 680 });
  await customer.goto(path!);
  await customer.locator('.service-choice').first().click();
  await expect(customer.getByRole('heading', { name: 'Pick a date and time' })).toBeFocused();
  await customer.getByRole('button', { name: 'Next week' }).click();
  const days = customer.getByRole('radiogroup', { name: 'Choose a day' });
  await days.getByRole('radio', { checked: false, disabled: false }).last().click();
  await customer.locator('.time-options button').first().click();
  await expectFitsScreen(customer);
  await customer.getByRole('button', { name: 'Continue' }).click();
  const petName = 'Pippin'.repeat(10);
  await customer.getByLabel('Your name').fill('Taylor Green');
  await customer.getByLabel('Email', { exact: true }).fill('taylor@example.com');
  await customer.getByLabel('Pet’s name').fill(petName);
  await customer.getByRole('button', { name: 'Back' }).click();
  await customer.getByRole('button', { name: 'Continue' }).click();
  await expect(customer.getByLabel('Pet’s name')).toHaveValue(petName);
  await customer.getByRole('button', { name: 'Request booking' }).click();
  await expect(customer.getByRole('heading', { name: 'Request received' })).toBeFocused();

  await page.goto('/app/bookings?status=pending');
  await page.getByRole('searchbox', { name: 'Find a booking' }).fill(petName);
  const record = isMobile ? page.locator('.booking-cards button') : page.getByRole('button', { name: 'View booking for ' + petName });
  await record.click();
  await expectFitsScreen(page);
  await page.getByRole('button', { name: 'Confirm booking', exact: true }).click();
  await expect(page.getByText('Booking confirmed.')).toBeVisible();
  await page.getByRole('radio', { name: 'Confirmed' }).click();
  await expect(record).toBeVisible();
  await expectFitsScreen(page);
});

test('staff can create a future booking from the calendar', async ({ page, isMobile }) => {
  await openDemo(page);
  await page.goto('/app/calendar');
  await page.getByRole('button', { name: 'Next week' }).click();
  await page.getByRole('button', { name: /Add a booking on/ }).first().click();
  const form = page.getByRole('dialog', { name: 'New booking' });
  await form.getByRole('combobox', { name: 'Service', exact: true }).selectOption({ index: 1 });
  const times = form.getByRole('combobox', { name: 'Time', exact: true });
  await expect(times).toBeEnabled();
  await times.selectOption({ index: 1 });
  await form.getByLabel('Client name').fill('Jordan Lee');
  await form.getByLabel('Email', { exact: true }).fill('jordan@example.com');
  await form.getByLabel('Pet’s name').fill('Clover');
  await form.getByRole('button', { name: 'Create booking' }).click();
  await expect(page.getByText('Booking created.')).toBeVisible();
  await page.getByRole('button', { name: /Clover/ }).click();
  const details = page.getByRole('dialog', { name: 'Booking details' });
  await expect(details.getByText('Confirmed', { exact: true })).toBeVisible();
  if (isMobile) await expectFitsScreen(page);
});

test('new workspace requires consent and opens with a private booking page', async ({ page }, info) => {
  await page.goto('/signup');
  await page.getByLabel('Business name').fill('Happy Pets');
  await page.getByLabel('Your name').fill('Taylor Green');
  await page.getByLabel('Email').fill(`signup-${info.project.name.split(' ')[0]}@example.com`);
  await page.getByLabel('Password').fill('test-only-open-paw-password');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByRole('checkbox')).toBeFocused();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByText('Your booking page is private.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Publishing settings' })).toBeVisible();
});
