import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/me', route => route.fulfill({ json: { ok: true, member: { name: 'Learner', gworldId: 'GW-26-123456' } } }));
  await page.route('**/api/stats', route => route.fulfill({ json: { ok: true, metrics: { achievements: 8, students: 24, instructors: 2 } } }));
  await page.route('**/api/settings', route => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/auth/logout', route => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/learning/state', route => route.request().method() === 'PUT'
    ? route.fulfill({ json: { ok: true } })
    : route.fulfill({ json: { ok: true, record: {} } }));
  await page.route('**/api/learning/certificates', route => route.fulfill({ json: { ok: true, certificates: [] } }));
  await page.route('**/api/content?type=*', route => route.fulfill({ json: { ok: true, items: [] } }));
  // The restored slider must not depend on this unavailable endpoint.
  await page.route('**/api/articles?**', route => route.abort());
  await page.addInitScript(() => localStorage.setItem('gworld', JSON.stringify({ name: 'Learner', gworldId: 'GW-26-123456', token: '1'.repeat(64) })));
});
async function openHome(page) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto('/');
  await expect(page.locator('.intro')).toBeVisible();
  await page.clock.fastForward(2800);
  await expect(page.locator('.home-slider')).toBeVisible();
}
async function active(page, index) {
  await expect(page.locator('.home-slide.is-active')).toHaveCount(1);
  await expect(page.locator('.home-slide.is-active')).toHaveAttribute('data-slide', String(index));
  await expect(page.locator('.home-slide[aria-hidden="false"]')).toHaveAttribute('data-slide', String(index));
  await expect(page.locator('.slider-dots [aria-current="true"]')).toHaveCount(1);
  await expect(page.locator('.home-slide[aria-hidden="true"]:not([inert])')).toHaveCount(0);
}
test('local slides work without article API and loop every five seconds', async ({ page }) => {
  const articleRequests = [];
  page.on('request', r => { if (r.url().includes('/api/articles')) articleRequests.push(r.url()); });
  await openHome(page);
  await expect(page.locator('.home-slide')).toHaveCount(3);
  await active(page, 0);
  await page.clock.fastForward(4999); await active(page, 0);
  await page.clock.fastForward(1); await active(page, 1);
  await page.clock.fastForward(5000); await active(page, 2);
  await page.clock.fastForward(5000); await active(page, 0);
  expect(articleRequests).toEqual([]);
});
test('pause, manual controls, keyboard and timer reset', async ({ page }) => {
  await openHome(page);
  await page.getByRole('button', { name: 'Pause slideshow' }).click();
  await page.clock.fastForward(15000); await active(page, 0);
  await page.getByRole('button', { name: 'Go to slide 3' }).click(); await active(page, 2);
  await page.getByRole('button', { name: 'Next slide' }).focus();
  await page.keyboard.press('Enter'); await active(page, 0);
  await page.getByRole('button', { name: 'Play slideshow' }).click();
  await page.locator('h1').evaluate(el => { el.tabIndex = -1; el.focus(); });
  await page.clock.fastForward(4000);
  await page.getByRole('button', { name: 'Next slide' }).click(); await active(page, 1);
  await page.locator('h1').focus();
  await page.clock.fastForward(1000); await active(page, 1);
  await page.clock.fastForward(4000); await active(page, 2);
});
test('mobile, both themes, gradient and reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  await page.clock.fastForward(15000); await active(page, 0);
  await page.getByRole('button', { name: 'Next slide' }).click(); await active(page, 1);
  await expect(page.locator('.home-slide.is-active h2')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await page.getByRole('button', { name: 'Switch colour theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('.home-slide.is-active h2')).toHaveCSS('color', 'rgb(255, 255, 255)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.locator('.slide-stage').evaluate(el => getComputedStyle(el, '::before').backgroundImage)).toContain('linear-gradient');
});
test('original CTAs navigate and home remounts cleanly', async ({ page }) => {
  await openHome(page);
  for (const [index, label, heading] of [
    [0, 'Explore learning paths', 'Learning paths'],
    [1, 'Enter the laboratory', 'Practical laboratory'],
    [2, 'Explore JAMB', 'Your JAMB learning and information centre.'],
  ]) {
    await page.getByRole('button', { name: `Go to slide ${index + 1}` }).click();
    await page.getByRole('button', { name: label, exact: false }).click();
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.locator('.home-slider')).toHaveCount(0);
    await page.locator('button[data-a="home"]').first().click();
    await active(page, 0);
  }
});

test('page theme stays black or white with X-blue hero actions', async ({ page }) => {
  await openHome(page);
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await expect(page.locator('.home-slide.is-active .primary')).toHaveCSS('background-color', 'rgb(29, 155, 240)');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#000000');
  await page.getByRole('button', { name: 'Switch colour theme' }).click();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#ffffff');
  await expect(page.locator('.home-slide.is-active h2')).toHaveCSS('color', 'rgb(255, 255, 255)');
});

test('local covers load and outgoing slide stays painted during crossfade', async ({ page }) => {
  await openHome(page);
  await expect.poll(() => page.locator('.slide-photo').evaluateAll(images => images.every(img => img.complete && img.naturalWidth > 0))).toBe(true);
  await expect(page.locator('.home-slide.is-active')).toHaveCSS('transition-duration', '0.9s, 0s');
  // Inspect in the click task, before the 900ms delayed visibility switch can finish.
  const fadingOut = await page.evaluate(() => {
    document.querySelector('[data-slider="next"]').click();
    const outgoing = document.querySelector('[data-slide="0"]');
    return { hidden: outgoing.getAttribute('aria-hidden'), inert: outgoing.inert, visibility: getComputedStyle(outgoing).visibility };
  });
  expect(fadingOut).toEqual({ hidden: 'true', inert: true, visibility: 'visible' });
  await active(page, 1);
  // Failed artwork leaves a readable purple panel, never an error loop or empty copy.
  await page.locator('[data-slide="1"] .slide-photo').evaluate(img => img.dispatchEvent(new Event('error')));
  await expect(page.locator('[data-slide="1"] .slide-photo')).toBeHidden();
  await expect(page.locator('[data-slide="1"] h2')).toBeVisible();
});

test('shared educational styling and mobile layouts cover key learning pages', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await openHome(page);
  const checkLayout = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator('main')).toHaveId('main-content');
    await expect(page.locator('h1')).toHaveCount(1);
  };
  for (const screen of ['jamb', 'opportunities', 'research', 'project-writer', 'academic', 'work-ready', 'support']) {
    await page.locator(`article[data-a="${screen}"]`).click();
    await expect(page.locator('main')).toHaveAttribute('data-screen', screen);
    await checkLayout();
    await expect(page.locator('.page-icon')).toBeVisible();
    await page.getByRole('button', { name: 'G WORLD home' }).click();
  }
  await page.locator('.home-access').getByRole('button', { name: 'Request course access' }).click();
  await expect(page.locator('.payment-card')).toBeVisible();
  await checkLayout();
  await page.getByRole('button', { name: 'LOG OUT', exact: true }).click();
  await expect(page.locator('.welcome-aside')).toBeHidden();
  await page.getByRole('button', { name: 'NEW MEMBER', exact: true }).click();
  await checkLayout();
  await expect(page.locator('input[name="name"]')).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(page.locator('.welcome-aside')).toBeVisible();
  expect(errors).toEqual([]);
});

test('published JAMB and information records render on public pages', async ({ page }) => {
  await page.route('**/api/content?type=*', route => {
    const type = new URL(route.request().url()).searchParams.get('type');
    const items = {
      jamb_information: [{ title: 'JAMB registration update', summary: 'Reviewed registration information.', body: 'Check the official notice.', updated_at: '2027-01-01' }],
      jamb_combination: [{ title: 'Data Science', slug: 'data-science', summary: 'Current subject requirements.', body: 'English Language, Mathematics, Physics and Chemistry.', updated_at: '2027-01-02' }],
      information: [{ title: 'Study grant notice', summary: 'Published opportunity details.', body: 'Review eligibility before applying.', updated_at: '2027-01-03' }],
    }[type] || [];
    return route.fulfill({ json: { ok: true, items } });
  });
  await openHome(page);
  await page.locator('.site-nav-link[data-a="jamb"]').click();
  await page.locator('article[data-a="jamb-information"]').click();
  await expect(page.getByRole('heading', { name: 'JAMB registration update' })).toBeVisible();

  await page.locator('.site-nav-link[data-a="jamb"]').click();
  await page.locator('article[data-a="jamb-combinations"]').click();
  await page.locator('[data-content-slug="data-science"]').click();
  await expect(page.getByRole('heading', { name: 'Data Science' })).toBeVisible();
  await expect(page.locator('.panel')).toContainText('English Language, Mathematics, Physics and Chemistry.');

  await page.locator('.site-nav-link[data-a="academic"]').click();
  await expect(page.getByRole('heading', { name: 'Study grant notice' })).toBeVisible();
});

test('desktop workspace navigation has working links and active state', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openHome(page);
  const homeNav = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(homeNav.locator('.site-nav-links')).toBeVisible();
  await expect(homeNav.locator('[aria-current="page"]')).toHaveText('Home');
  await homeNav.getByRole('button', { name: 'Learning paths', exact: true }).click();
  await expect(page.locator('.ws-layout')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Learning paths' })).toBeVisible();
  const workspaceNav = page.getByRole('navigation', { name: 'WORKSPACE' });
  await expect(workspaceNav.locator('[aria-current="page"]')).toContainText('Learning paths');
  await page.locator('[data-path="finance"]').click();
  await page.locator('[data-open="0"]').click();
  await expect(workspaceNav.locator('[aria-current="page"]')).toContainText('Learning paths');
  await page.locator('.ws-nav-link[data-a="academic"]').click();
  await expect(page.locator('main')).toHaveAttribute('data-screen', 'academic');
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).locator('[aria-current="page"]')).toHaveText('Resources');
});

test('admin dashboard opens managed content and saves records through the API', async ({ page }) => {
  let savedContent;
  await page.route('**/api/me', route => route.fulfill({ status: 401, json: { ok: false, error: 'Session ended.' } }));
  await page.route('**/api/member-login', route => route.fulfill({
    json: { ok: true, member: { name: 'Administrator', gworldId: 'GW-ADMIN-1' }, token: '2'.repeat(64), isAdmin: true },
  }));
  await page.route('**/api/admin/verify', route => route.fulfill({ json: { ok: true, admin: { authenticated: true }, token: '3'.repeat(64) } }));
  await page.route('**/api/admin/monitoring', route => route.fulfill({
    json: { ok: true, metrics: { members: 3, active_sessions: 2, expired_sessions: 1, pending_payments: 0, open_support: 0, pending_content: 0 } },
  }));
  await page.route('**/api/admin/content*', route => {
    if (route.request().method() === 'POST') {
      savedContent = route.request().postDataJSON();
      return route.fulfill({ status: 201, json: { ok: true, id: 12, status: savedContent.status } });
    }
    return route.fulfill({ json: { ok: true, items: [] } });
  });

  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto('/');
  await expect(page.locator('.intro')).toBeVisible();
  await page.clock.fastForward(2800);
  await page.getByRole('button', { name: 'EXISTING MEMBER', exact: true }).click();
  await page.locator('input[name="identifier"]').fill('admin@example.test');
  await page.locator('input[name="password"]').fill('test-password');
  await page.locator('#existing-form button[type="submit"]').click();
  await expect(page.getByRole('heading', { name: 'Additional verification required.' })).toBeVisible();
  await page.locator('#admin-code-form input[name="email"]').fill('admin@example.test');
  await page.locator('#admin-code-form input[name="code"]').fill('admin-code');
  await page.locator('#admin-code-form button[type="submit"]').click();
  await expect(page.getByRole('heading', { name: 'G WORLD Administration' })).toBeVisible();
  await page.locator('article[data-a="admin-jamb"]').click();
  await expect(page.getByRole('heading', { name: 'JAMB information manager' })).toBeVisible();
  await page.locator('input[name="title"]').fill('Reviewed JAMB notice');
  await page.locator('textarea[name="body"]').fill('Published through the admin console.');
  await page.locator('#managed-content-form button[type="submit"]').click();
  await expect.poll(() => savedContent?.title).toBe('Reviewed JAMB notice');
  expect(savedContent.contentType).toBe('jamb_news');
  await expect(page.locator('#managed-content-form')).toBeVisible();
});

test('mobile navigation supports toggle, Escape, outside click and route selection', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(nav.locator('.site-nav-links')).toBeHidden();
  const toggle = nav.locator('.nav-menu-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(nav.getByRole('button', { name: 'Learning paths', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await page.mouse.click(380, 700);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await nav.getByRole('button', { name: 'JAMB', exact: true }).click();
  await expect(page.locator('main')).toHaveAttribute('data-screen', 'jamb');
  await expect(nav.locator('.site-nav-links')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('distinct image backgrounds and gradient persist across repeated loops', async ({ page }) => {
  await openHome(page);
  const files = ['learning-library.webp', 'digital-classroom.webp', 'exam-preparation.webp'];
  const backgrounds = ['library-background.webp', 'lab-background.webp', 'campus-background.webp'];
  await expect.poll(() => page.locator('.slide-background').evaluateAll(images => images.every(img => img.complete && img.naturalWidth > 0))).toBe(true);
  for (let step = 0; step < 7; step++) {
    const index = step % 3;
    await active(page, index);
    const slide = page.locator('.home-slide.is-active');
    await expect(slide.locator('.slide-background')).toHaveAttribute('src', `/assets/hero/${backgrounds[index]}`);
    await expect(slide.locator('.slide-photo')).toHaveAttribute('src', `/assets/hero/${files[index]}`);
    await expect(slide.locator('.slide-photo')).toBeVisible();
    expect(await slide.locator('.slide-background-gradient').evaluate(el => getComputedStyle(el).backgroundImage)).toContain('linear-gradient');
    await expect(slide.locator('h2')).toBeVisible();
    await page.clock.fastForward(5000);
  }
});

test('reference-style welcome keeps member identity and adapts to both themes and mobile', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  const welcome = page.locator('.home-welcome');
  await welcome.scrollIntoViewIfNeeded();
  await expect(welcome.getByRole('heading', { name: 'Welcome to your online learning centre.' })).toBeVisible();
  await expect(welcome.locator('.welcome-personal')).toHaveText('Welcome back, Learner.');
  await expect(welcome.locator('code')).toHaveText('GW-26-123456');
  await expect(welcome.locator('.welcome-checklist li')).toHaveCount(3);
  await expect(welcome.locator('.welcome-highlights > div')).toHaveCount(3);
  await expect.poll(() => welcome.locator('img').evaluateAll(images => images.every(image => image.complete && image.naturalWidth > 0))).toBe(true);
  await page.getByRole('button', { name: 'Switch colour theme' }).click();
  await expect(welcome.getByRole('heading')).toHaveCSS('color', 'rgb(15, 20, 25)');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(welcome.locator('.welcome-graduate')).toBeVisible();
  await expect(welcome.locator('.welcome-classroom')).toBeVisible();
  await welcome.getByRole('button', { name: 'Choose your next pathway' }).click();
  await expect(page.getByRole('heading', { name: 'Learning paths' })).toBeVisible();
});

test('welcome shows requested placeholder totals without fetching live statistics', async ({ page }) => {
  await openHome(page);
  const metrics = page.locator('.welcome-highlights');
  await expect(metrics.locator('small')).toHaveText(['Total achievements', 'Total students', 'Total instructors']);
  await expect(metrics.locator('strong')).toHaveText(['20', '30', '10']);
  await expect(page.locator('.welcome-metrics-note')).toContainText('Placeholder totals');
  await page.route('**/api/stats', route => route.fulfill({ json: { ok: true, metrics: { achievements: 0, students: 1, instructors: null } } }));
  await page.reload();
  await expect(page.locator('.intro')).toBeVisible();
  await page.clock.fastForward(2800);
  await expect(metrics.locator('strong')).toHaveText(['20', '30', '10']);
});

test('the home page showcases the 2027 pathways and opens the workspace curriculum', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  const showcase = page.locator('.home-pathways');
  await expect(showcase.locator('.pathway-card')).toHaveCount(6);
  await expect(showcase.getByRole('heading', { name: 'Financial Analysis', exact: true })).toBeVisible();
  await showcase.getByRole('button', { name: 'Open pathway', exact: false }).first().click();
  await expect(page.locator('.ws-layout')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Learning paths' })).toBeVisible();
  await expect(page.locator('.course-list button.active')).toContainText('Data Analytics');
  await expect(page.locator('.course-list button')).toHaveCount(22);
});

test('the workspace sidebar collapses and reopens on a desktop layout', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  await page.locator('.site-nav-link[data-a="paths"]').click();
  const sidebar = page.locator('#wsSidebar');
  const toggle = page.locator('.ws-menu');
  await expect(sidebar).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  await toggle.click();
  await expect(page.locator('.ws-layout')).toHaveClass(/sidebar-collapsed/);
  await expect(sidebar).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  // The content still reaches the full width without horizontal scrolling.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await toggle.click();
  await expect(page.locator('.ws-layout')).not.toHaveClass(/sidebar-collapsed/);
  await expect(sidebar).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  await page.locator('.ws-nav-link[data-ws-nav="videos"]').click();
  await expect(page.getByRole('heading', { name: 'Video classroom' })).toBeVisible();
});

test('the sidebar closes when the mobile content is tapped, not when the drawer is used', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  await page.locator('.nav-menu-toggle').click();
  await page.locator('.site-nav-link[data-a="paths"]').click();
  const sidebar = page.locator('#wsSidebar');
  await expect(sidebar).not.toHaveClass(/open/);
  await page.locator('.ws-menu').click();
  await expect(sidebar).toHaveClass(/open/);
  // Interacting inside the drawer keeps it open.
  await sidebar.locator('.ws-brand').click();
  await expect(sidebar).toHaveClass(/open/);
  // Tapping the content closes it.
  await page.locator('.ws-scrim').click({ position: { x: 300, y: 300 } });
  await expect(sidebar).not.toHaveClass(/open/);
  // Navigation closes it too.
  await page.locator('.ws-menu').click();
  await page.locator('.ws-nav-link[data-ws-nav="mentors"]').click();
  await expect(sidebar).not.toHaveClass(/open/);
  await expect(page.getByRole('heading', { name: 'Mentors by course' })).toBeVisible();
});

test('every page carries the single shared footer', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  await expect(page.locator('.learning-footer')).toHaveCount(1);
  for (const screen of ['jamb', 'support']) {
    await page.locator(`.site-nav-link[data-a="${screen}"]`).click();
    await expect(page.locator('.learning-footer')).toHaveCount(1);
    await expect(page.locator('main > footer:not(.learning-footer)')).toHaveCount(0);
    await page.locator('.brand-home').click();
  }
  await page.locator('.home-access').getByRole('button', { name: 'Request course access' }).click();
  await expect(page.locator('.learning-footer')).toHaveCount(1);
  await page.locator('.site-nav-link[data-a="paths"]').click();
  await expect(page.locator('.ws-main > .learning-footer')).toHaveCount(1);
});

test('a learner can study a module, save an answer and be scored by a lesson quiz', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  await page.locator('.site-nav-link[data-a="paths"]').click();
  await page.locator('[data-path="finance"]').click();
  await page.locator('[data-open="0"]').click();
  await expect(page.getByRole('heading', { name: 'Accounting principles and double-entry', exact: true })).toBeVisible();
  await page.locator('[data-lesson="0"]').first().click();
  await page.locator('#studyAnswer').fill('A short explanation of the lesson in my own words.');
  await page.locator('#saveStudyAnswer').click();
  await expect(page.locator('#studySaved')).toContainText('saved');
  await page.locator('input[name="lessonq0"]').first().check();
  await page.locator('#submitLessonQuiz').click();
  await expect(page.locator('#lessonQuizResult')).toContainText('Result');
});

test('new homepage sections have working CTAs and fit narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  for (const selector of ['.subject-band', '.home-pathways', '.learning-invitation', '.home-access', '.approach-band', '.home-resources', '.learning-footer']) {
    await expect(page.locator(selector)).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Explore the mentor directory', exact: false }).click();
  await expect(page.getByRole('heading', { name: 'Mentors by course', exact: true })).toBeVisible();
  await page.locator('.learning-footer button[data-a="home"]').click();
  await page.locator('.learning-footer').getByRole('button', { name: 'Contact support', exact: false }).click();
  await expect(page.getByRole('heading', { name: 'How can we help?' })).toBeVisible();
});

test('every workspace section opens, stays responsive and returns to the home page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await openHome(page);
  await page.locator('.nav-menu-toggle').click();
  await page.locator('.site-nav-link[data-a="paths"]').click();
  const sidebar = page.locator('#wsSidebar');
  const openSidebar = async () => {
    if (!await sidebar.evaluate(element => element.classList.contains('open'))) {
      await page.locator('.ws-menu').click();
    }
  };
  const sections = [
    ['dashboard', 'Build expertise that creates opportunities.'],
    ['videos', 'Video classroom'],
    ['mentors', 'Mentors by course'],
    ['community', 'G World community'],
    ['labs', 'Practical laboratory'],
    ['ai', 'AI toolkit'],
    ['library', 'Knowledge library'],
    ['career', 'Career office'],
    ['roadmap', '2027 roadmap'],
    ['progress', 'My progress']
  ];
  for (const [id, heading] of sections) {
    await openSidebar();
    await page.locator(`.ws-nav-link[data-ws-nav="${id}"]`).click();
    await expect(page.getByRole('heading', { name: heading, exact: false }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  // The community hub replaced Quiz centre in the sidebar; no JAMB entry remains.
  await expect(page.locator('.ws-nav-link[data-a="jamb"]')).toHaveCount(0);
  await expect(page.locator('.ws-nav-link[data-ws-nav="quiz"]')).toHaveCount(0);
  // The sidebar closes when the content is tapped.
  await openSidebar();
  await expect(sidebar).toHaveClass(/open/);
  await page.locator('.ws-scrim').click({ position: { x: 300, y: 300 } });
  await expect(page.locator('#wsSidebar')).not.toHaveClass(/open/);
  await page.locator('.ws-menu').click();
  await page.locator('.ws-foot-link[data-a="home"]').click();
  await expect(page.locator('.home-slider')).toBeVisible();
  expect(errors).toEqual([]);
});

test('subpage heroes have distinct art and grids adapt at desktop, tablet and narrow mobile widths', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  const scenes = new Set();
  for (const screen of ['jamb', 'opportunities', 'research', 'project-writer', 'academic', 'work-ready', 'support']) {
    await page.locator(`article[data-a="${screen}"]`).click();
    await expect(page.locator('.subpage-hero .page-illustration')).toBeVisible();
    const art = page.locator('.subpage-hero .page-illustration');
    await expect(art).toHaveAttribute('data-art', screen);
    const scene = await art.getAttribute('data-scene');
    expect(scenes.has(scene)).toBe(false); scenes.add(scene);
    for (const width of [1440, 820, 390, 320]) {
      await page.setViewportSize({ width, height: 950 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.locator('h1')).toHaveCount(1);
      if (width <= 390) {
        const grids = page.locator('.modern-subpage .grid');
        for (const grid of await grids.all()) expect(await grid.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(1);
      }
    }
    await page.locator('.page-breadcrumb button').click();
  }
});
test('retained home story images load and the page stays responsive at every width', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  const photographs = page.locator('.home-resources img');
  await expect(photographs).toHaveCount(3);
  const sources = await photographs.evaluateAll(images => images.map(image => image.getAttribute('src')));
  expect(new Set(sources).size).toBe(3);
  expect(sources.every(src => src.startsWith('/assets/sections/'))).toBe(true);
  for (const image of await photographs.all()) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate(el => el.complete && el.naturalWidth > 0)).toBe(true);
  }
  for (const width of [1440, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 950 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.locator('.home-pathways').getByRole('button', { name: 'View all 22 pathways' }).click();
  await expect(page.locator('.course-list button')).toHaveCount(22);
});

test('cached identity without a valid server session cannot enter the homepage', async ({ page }) => {
  await page.route('**/api/me', route => route.fulfill({ status: 401, json: { ok: false, error: 'Session ended.' } }));
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto('/');
  await page.clock.fastForward(2800);
  await expect(page.getByRole('button', { name: 'EXISTING MEMBER', exact: true })).toBeVisible();
  await expect(page.locator('.home-slider')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('gworld'))).toBeNull();
});
test('unavailable session service fails closed and shows a connection notice', async ({ page }) => {
  await page.route('**/api/me', route => route.fulfill({ status: 503, json: { ok: false, error: 'Unavailable.' } }));
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto('/');
  await page.clock.fastForward(2800);
  await expect(page.getByRole('status')).toContainText('could not verify your session');
  await expect(page.locator('.home-slider')).toHaveCount(0);
});
test('the configured price is consistent on the home page, Work Ready and the payment screen', async ({ page }) => {
  await page.route('**/api/settings', route => route.fulfill({ json: { ok: true, payment: { amount: 4500, provider: 'Test Bank', accountName: 'Test Account', accountNumber: '1234567890' } } }));
  await openHome(page);
  await expect(page.locator('[data-home-price]')).toContainText('4,500');
  await page.locator('.home-access').getByRole('button', { name: 'Request course access' }).click();
  await expect(page.locator('.payment-card')).toContainText('4,500');
  await page.getByRole('button', { name: 'G WORLD home', exact: true }).click();
  await page.locator('article[data-a="work-ready"]').click();
  await page.locator('article[data-a="work-course"]').first().click();
  await expect(page.locator('[data-payment-price]')).toContainText('4,500');
});
test('late payment settings preserve a pending payment submission', async ({ page }) => {
  let releaseSettings;
  const settingsWait = new Promise(resolve => { releaseSettings = resolve; });
  await page.route('**/api/settings', async route => { await settingsWait; await route.fulfill({ json: { ok: true, payment: { amount: 4700, provider: 'Updated Bank', accountName: 'Updated Account', accountNumber: '1234567890' } } }); });
  let releasePayment;
  const paymentWait = new Promise(resolve => { releasePayment = resolve; });
  let paymentRequest;
  await page.route('**/api/payment/submit', async route => {
    paymentRequest = route.request().postDataJSON();
    await paymentWait;
    await route.fulfill({ json: { ok: true }, status: 201 });
  });
  await openHome(page);
  await page.locator('.home-access').getByRole('button', { name: 'Request course access' }).click();
  const submit = page.locator('button[data-a="payment-submitted"]');
  await submit.click();
  await expect(submit).toBeDisabled();
  expect(paymentRequest.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);
  releaseSettings();
  await expect(page.locator('[data-payment-detail="provider"]')).toHaveText('Updated Bank');
  await expect(submit).toBeDisabled();
  await expect(page.locator('[data-payment-copy]')).toHaveAttribute('data-copy', '1234567890');
  releasePayment();
  await expect(page.locator('main')).toHaveAttribute('data-screen', 'payment-status');
});

test('a failed offline logout cannot silently restore the cookie session on reload', async ({ page }) => {
  await openHome(page);
  await page.route('**/api/auth/logout', route => route.abort());
  await page.getByRole('button', { name: 'LOG OUT', exact: true }).click();
  await expect(page.getByRole('button', { name: 'EXISTING MEMBER', exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('gworld-logout-pending'))).toBe('1');
  await page.reload();
  await page.clock.fastForward(2800);
  await expect(page.getByRole('button', { name: 'EXISTING MEMBER', exact: true })).toBeVisible();
  await expect(page.locator('.home-slider')).toHaveCount(0);
});
