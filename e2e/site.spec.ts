import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';

const force = { force: true }; // blocked moves are aria-disabled but still explain themselves
const play = async (page: Page, moves: string) => {
  for (const m of moves.split(' ')) await page.click(`#move-${m}`, force);
};
const ONE_F_ONE_B = '1F 1F 2F 2B 1B 1F 2F 2B 1B 1F 2F 2B 1B 2F 2B 1B';

const active = (page: Page) => page.locator('[data-active]');

test.beforeEach(({ page }) => {
  page.on('pageerror', (e) => { throw e; });
});

test('opens with one button and runs to the message', async ({ page }) => {
  test.setTimeout(75_000); // 9 seconds on a phone, much longer where WebKit draws without a graphics card
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('GPU City');
  await page.click('#run');
  await expect(page.getByText('This project will make it travel through the simulated network.')).toBeVisible({ timeout: 60_000 });
  await page.click('#to-game');
  await expect(page.locator('#move-1F')).toBeInViewport({ ratio: 1 });
});

test('starts properly when the stylesheet arrives late', async ({ page }) => {
  await page.route('**/*.css', async (route) => {
    await new Promise((r) => setTimeout(r, 1200));
    await route.continue();
  });
  await page.goto('./');
  await expect.poll(() => page.evaluate(() => document.querySelector('k-title canvas')?.getBoundingClientRect().height ?? 0)).toBeGreaterThan(30);
  await expect(page.locator('#run')).toBeInViewport({ ratio: 1 });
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
  await expect(page.locator('.hint')).toContainText('GPU 1 must run forward 1');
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
  await expect(page.locator('#training .timeline .lane')).toHaveCount(4);
});

test('presenter mode is driven by the keyboard', async ({ page }) => {
  await page.goto('./?present');
  await expect(page.locator('.scan img')).toBeVisible();
  await page.keyboard.press('PageDown');
  await expect(active(page)).toHaveAttribute('id', 'schedule');
  await page.keyboard.press('a');
  await expect(page.locator('#move-1F')).toContainText('Forward 2');
  await page.keyboard.press('r');
  await expect(page.locator('#move-1F')).toContainText('Forward 1');
  await page.keyboard.press('q');
  await expect(page.locator('dialog.qr')).toBeVisible();
  await page.keyboard.press('q');
  await expect(page.locator('dialog.qr')).toBeHidden();
  await page.keyboard.press('5');
  await expect(active(page)).toHaveAttribute('id', 'project');
  await page.keyboard.press('ArrowLeft');
  await expect(active(page)).toHaveAttribute('id', 'formula');
  await page.keyboard.press('Escape');
  await expect(page.locator('body')).not.toHaveClass(/presenting/);
});

test('the whole game board fits a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto('./');
  await page.locator('#schedule .board').evaluate((board) => board.scrollIntoView());
  for (const part of ['.stage', '#move-1F', '#move-2B', '.tools'])
    await expect(page.locator(`#schedule ${part}`)).toBeInViewport({ ratio: 0.99 });
});

test('the theme choice is shared with elsayed.engineer', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: /light/i }).first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await page.evaluate(() => localStorage.getItem('elsayed-theme'))).toBe('light');
});

for (const [width, height] of [[375, 553], [320, 568], [360, 640], [390, 664], [740, 340], [844, 340], [932, 380]])
  test(`the start button is on the first screen at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('./');
    await expect(page.locator('#run')).toBeInViewport({ ratio: 1 });
    const box = (await page.locator('#run').boundingBox())!;
    expect(height - box.y - box.height).toBeGreaterThanOrEqual(8);
    const stage = (await page.locator('#city .stage').boundingBox())!;
    expect(stage.height).toBeGreaterThan(140);
    await expect(page.locator('#city .model')).toBeVisible();
  });

test('a whole round can be played with the keyboard', async ({ page }) => {
  await page.goto('./?present#schedule');
  const keys: Record<string, string> = { '1F': 'a', '1B': 's', '2F': 'k', '2B': 'l' };
  for (const m of ONE_F_ONE_B.split(' ')) await page.keyboard.press(keys[m]);
  await expect(page.getByText('You matched 1F1B.')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'light');
  await page.keyboard.press('d');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('space starts the demonstration again after it has finished', async ({ page }) => {
  await page.clock.install();
  await page.goto('./?present#schedule');
  await page.keyboard.press(' ');
  await page.clock.runFor(12_000);
  await expect(page.getByText('This is 1F1B.')).toBeVisible();
  await page.keyboard.press(' ');
  await expect(page.locator('#move-1F')).toContainText('Forward 2');
});

test('the playhead matches the city, also after a resize', async ({ page }) => {
  await page.goto('./?present');
  await page.keyboard.press('3');
  const at = () => page.evaluate(() => {
    const chart = document.querySelector('#training .timeline')!.getBoundingClientRect();
    const head = document.querySelector('#training .playhead')?.getBoundingClientRect(); // drawn one frame later
    return head ? (head.x - chart.x) / chart.width : 0;
  });
  await expect.poll(at).toBeGreaterThan(0.3);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect.poll(at).toBeGreaterThan(0.3);
  expect(await at()).toBeLessThan(0.5);
});

test('blocks of a dense timeline stay readable and can be tapped on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto('./#training');
  await page.locator('#mb').fill('8');
  await page.locator('#speed').fill('0');
  await page.locator('#training button[value="4"]').click();
  const block = page.getByRole('button', { name: 'Backward 5 on GPU 3' });
  await expect.poll(async () => (await block.boundingBox())?.width).toBeGreaterThan(15); // it redraws once at its new width
  await block.click();
  await expect(page.locator('.detail')).toContainText('GPU 3 runs backward 5');
  const name = (await page.locator('#training .lane').first().boundingBox())!;
  expect(name.x).toBeGreaterThan(0);
  expect(name.x).toBeLessThan(60);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('presenter text is never tiny', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  for (const id of ['city', 'schedule', 'training', 'formula', 'project']) {
    await page.goto(`./?present#${id}`);
    const small = await page.evaluate(() => [...document.querySelectorAll('[data-active] *')]
      .filter((e) => e.getClientRects().length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))
      .filter((e) => !(e instanceof SVGElement) && !e.closest('k-title') && parseFloat(getComputedStyle(e).fontSize) < 12.9)
      .map((e) => `${e.className} ${e.textContent}`));
    expect(small, id).toEqual([]);
  }
});

test('leaving full screen leaves presenter mode, unless F did it', async ({ page }) => {
  await page.goto('./');
  await page.keyboard.press('p');
  const full = () => page.evaluate(() => !!document.fullscreenElement);
  await expect.poll(full).toBe(true);
  await page.keyboard.press('f');
  await expect.poll(full).toBe(false);
  await expect(page.locator('body')).toHaveClass(/presenting/);
  await page.keyboard.press('f');
  await expect.poll(full).toBe(true);
  await page.evaluate(() => document.exitFullscreen()); // what the browser does on Esc
  await expect(page.locator('body')).not.toHaveClass(/presenting/);
});

test('with reduced motion the run is a series of still pictures', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await page.click('#run');
  const pictures = await page.evaluate(async () => {
    const seen = new Set<string>();
    const canvas = document.querySelector<HTMLCanvasElement>('#city .stage canvas')!;
    for (const end = performance.now() + 2500; performance.now() < end; ) {
      await new Promise(requestAnimationFrame);
      seen.add(canvas.toDataURL('image/jpeg', 0.3));
    }
    return seen.size;
  });
  expect(pictures).toBeGreaterThan(1);
  expect(pictures).toBeLessThanOrEqual(6);
});

test('works offline after the first visit', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.goto('./?from=qr#schedule');
  await expect(page.locator('#move-1F')).toBeVisible();
  expect(await page.evaluate(() => document.fonts.load('16px "Space Grotesk"').then((f) => f.length))).toBe(1);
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
      if (id === 'schedule') {
        await page.keyboard.press('r');
        await play(page, ONE_F_ONE_B);
      }
      const over = await page.evaluate(() => {
        const p = document.querySelector('[data-active] :is(.panel, .k-sub)')!;
        return Math.max(p.scrollHeight - p.clientHeight, p.scrollWidth - p.clientWidth);
      });
      expect(over, `${id} at ${width}x${height}`).toBeLessThanOrEqual(1);
    }
  }
});

for (const theme of ['dark', 'light'])
  test(`no accessibility violations, ${theme}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('elsayed-theme', t), theme);
    await page.emulateMedia({ reducedMotion: 'reduce' }); // decorative letters flicker for a moment otherwise
    for (const id of ['city', 'schedule', 'training', 'formula', 'project']) {
      await page.goto(`./#${id}`);
      if (id === 'schedule') await play(page, '1F 1F 2F');
      const { violations } = await new AxeBuilder({ page })
        .analyze();
      expect(violations.map((v) => `${id}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
    }
  });
