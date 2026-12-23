import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';

const force = { force: true }; // blocked moves are aria-disabled but still explain themselves
const play = async (page: Page, moves: string) => {
  for (const m of moves.split(' ')) await page.click(`#move-${m}`, force);
};
const ONE_F_ONE_B = '1F 1F 2F 2B 1B 1F 2F 2B 1B 1F 2F 2B 1B 2F 2B 1B';

test.beforeEach(({ page }) => {
  page.on('pageerror', (e) => { throw e; });
});

test('opens with one button and runs to the message', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('GPU City');
  await page.click('#run');
  await expect(page.getByText('This project makes it travel through the simulated network.')).toBeVisible({ timeout: 15_000 });
  await page.click('#to-game');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Be the scheduler');
});

test('a perfect round is recognised as 1F1B', async ({ page }) => {
  await page.goto('./#schedule');
  await play(page, ONE_F_ONE_B);
  await expect(page.getByText('You matched 1F1B.')).toBeVisible();
});

test('all forward first is as fast but heavier', async ({ page }) => {
  await page.goto('./#schedule');
  await play(page, '1F 1F 1F 1F 2F 2F 2F 2F 2B 2B 2B 2B 1B 1B 1B 1B');
  await expect(page.getByText('Just as fast, but heavier.')).toBeVisible();
  await expect(page.getByText('one GPU held 4 micro-batches at once. 1F1B needs only 2.')).toBeVisible();
});

test('illegal moves explain themselves and undo works', async ({ page }) => {
  await page.goto('./#schedule');
  await play(page, '2F');
  await expect(page.getByRole('status')).toContainText('GPU 1 must run forward 1');
  await play(page, '1F 1F');
  await expect(page.locator('#move-1F')).toContainText('Forward 3');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#move-1F')).toContainText('Forward 2');
});

test('sliders change the model and a block explains itself', async ({ page }) => {
  await page.goto('./#training');
  await expect(page.locator('.stats')).toContainText('121 ms');
  await page.locator('#speed').fill('5');
  await expect(page.locator('.stats')).toContainText('100 ms');
  await expect(page.locator('.insight')).toContainText('both take the same time');
  await page.getByRole('button', { name: 'Backward 1 on GPU 1' }).click();
  await expect(page.locator('.detail')).toContainText('GPU 1 runs backward 1');
  await page.getByRole('button', { name: '4', exact: true }).last().click();
  await expect(page.locator('.timeline .lane')).toHaveCount(4);
});

test('presenter mode is driven by the keyboard', async ({ page }) => {
  await page.goto('./?present');
  await expect(page.locator('.scan img')).toBeVisible();
  await page.keyboard.press('PageDown');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Be the scheduler');
  await page.keyboard.press('a');
  await expect(page.locator('#move-1F')).toContainText('Forward 2');
  await page.keyboard.press('r');
  await expect(page.locator('#move-1F')).toContainText('Forward 1');
  await page.keyboard.press('q');
  await expect(page.locator('dialog.qr')).toBeVisible();
  await page.keyboard.press('q');
  await expect(page.locator('dialog.qr')).toBeHidden();
  await page.keyboard.press('5');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The project');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Formula or reality?');
  await page.keyboard.press('Escape');
  await expect(page.locator('body')).not.toHaveClass(/presenting/);
});

test('works offline after the first visit', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.goto('./?from=qr#schedule');
  await expect(page.locator('#move-1F')).toBeVisible();
  expect(await page.evaluate(() => document.fonts.load('16px "Space Grotesk Variable"').then((f) => f.length))).toBe(1);
});

test('loads nothing from other sites and stays small', async ({ page }) => {
  const urls: string[] = [];
  let bytes = 0;
  page.on('response', async (r) => {
    urls.push(r.url());
    bytes += (await r.body().catch(() => Buffer.alloc(0))).length;
  });
  await page.goto('./', { waitUntil: 'networkidle' });
  expect(urls.filter((u) => !u.startsWith('http://localhost:4173/') && !u.startsWith('data:'))).toEqual([]);
  expect(bytes).toBeLessThan(1_000_000);
});

for (const [w, h] of [[320, 568], [360, 640], [375, 667], [390, 664], [412, 915], [768, 1024], [1024, 768], [1366, 768]])
  test(`nothing overflows sideways at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    for (const id of ['city', 'schedule', 'training', 'formula', 'project']) {
      await page.goto(`./#${id}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), id).toBeLessThanOrEqual(w);
    }
  });

test('presenter screens fit common projectors without scrolling', async ({ page }) => {
  for (const [width, height] of [[1024, 768], [1280, 720], [1280, 800], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    for (const id of ['city', 'schedule', 'training', 'formula', 'project']) {
      await page.goto(`./?present#${id}`);
      if (id === 'schedule') await play(page, ONE_F_ONE_B);
      const over = await page.evaluate(() => {
        const p = document.querySelector('.panel')!;
        return Math.max(p.scrollHeight - p.clientHeight, p.scrollWidth - p.clientWidth);
      });
      expect(over, `${id} at ${width}x${height}`).toBeLessThanOrEqual(1);
    }
  }
});

for (const theme of ['dark', 'light'])
  test(`no accessibility violations, ${theme}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
    for (const id of ['city', 'schedule', 'training', 'formula', 'project']) {
      await page.goto(`./#${id}`);
      if (id === 'schedule') await play(page, '1F 1F 2F');
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${id}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
    }
  });
