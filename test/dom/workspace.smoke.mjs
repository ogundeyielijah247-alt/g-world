/* End-to-end wiring smoke test for the learning workspace.
   Builds the app, then drives it in a real DOM (jsdom) against a stubbed API:
   home → workspace → pathway → module → lesson → quiz → mentors → laboratory →
   video classroom → AI toolkit → library search → career office → roadmap →
   home → JAMB, plus the paused certificate-issuance boundary.

   Run with `npm run test:dom` (needs the jsdom dev dependency). */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let JSDOM;
try {
  ({ JSDOM } = await import('jsdom'));
} catch {
  console.log('Skipped: jsdom is not installed. Run `npm install` first.');
  process.exit(0);
}

const { build } = await import('vite');

const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gworld-dom-'));
await build({
  logLevel: 'error',
  build: {
    outDir,
    emptyOutDir: true,
    rollupOptions: { output: { format: 'iife', inlineDynamicImports: true } },
  },
});

const bundleName = fs.readdirSync(path.join(outDir, 'assets')).find(name => name.endsWith('.js'));
const code = fs.readFileSync(path.join(outDir, 'assets', bundleName), 'utf8');

const MEMBER = { name: 'Ada Learner', gworldId: 'GW-2027-000001', phone: '08050000000', email: 'ada@example.com', status: 'ACTIVE' };
const MODULES = Array.from({ length: 13 }, (_, index) => `data-${index}`);
const VIDEOS = Object.fromEntries(Array.from({ length: 4 }, (_, index) => [`data-${index}`, true]));

const check = (condition, message) => {
  if (!condition) throw new Error(message);
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function createApp(startingRecord = {}) {
  const state = { record: startingRecord, certificateIssued: false, calls: [], failures: [], printed: false };
  const ok = data => ({ ok: true, status: 200, json: async () => data });

  const stub = async (url, init = {}) => {
    const route = String(url).replace(/^https?:\/\/[^/]+/, '');
    const method = init.method || 'GET';
    state.calls.push(`${method} ${route}`);
    if (route === '/api/me') return ok({ ok: true, member: MEMBER, access: true, isAdmin: false });
    if (route === '/api/settings') return ok({ ok: true, payment: { amount: 3000, provider: 'OPay', accountNumber: '8051598490', accountName: 'Owner' } });
    if (route === '/api/stats') return ok({ ok: true, metrics: { students: 30, achievements: 20, instructors: 10 } });
    if (route === '/api/learning/state' && method === 'GET') return ok({ ok: true, record: state.record });
    if (route === '/api/learning/state' && method === 'PUT') {
      state.record = JSON.parse(init.body).record;
      return ok({ ok: true });
    }
    if (route === '/api/learning/certificates') {
      return ok({
        ok: true,
        certificates: state.certificateIssued
          ? [{ pathway: 'data', pathwayName: 'Data Analytics', name: 'Ada Learner', certificate_id: 'GW-DATA-2027-ABCDEF', issued_at: '2027-01-01T10:00:00.000Z' }]
          : [],
      });
    }
    if (route === '/api/learning/certificate') {
      state.certificateIssued = true;
      return ok({ ok: true, certificate: { id: 'GW-DATA-2027-ABCDEF', issued_at: '2027-01-01T10:00:00.000Z', name: JSON.parse(init.body).name } });
    }
    return ok({ ok: false, error: 'not stubbed' });
  };

  const dom = new JSDOM('<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="theme-color" content="#000000"><title>G WORLD</title></head><body><h1 id="page-title" class="visually-hidden">G WORLD</h1><div id="app"></div></body></html>', {
    url: 'https://example.test/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    beforeParse(window) {
      window.fetch = stub;
      window.AbortSignal = globalThis.AbortSignal;
      window.scrollTo = () => {};
      window.print = () => { state.printed = true; };
      window.matchMedia = query => ({
        matches: /max-width/.test(query) ? Boolean(window.__narrow) : false,
        media: query,
        addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}
      });
      window.__narrow = false;
      window.URL.createObjectURL = () => 'blob:test';
      window.URL.revokeObjectURL = () => {};
      window.HTMLAnchorElement.prototype.click = function () {};
    },
  });

  const { window } = dom;
  window.localStorage.setItem('gworld', JSON.stringify({ token: 'token', member: MEMBER }));
  window.addEventListener('error', event => state.failures.push(event.error?.stack || event.message));
  window.eval(code);

  const document = window.document;
  return {
    window,
    document,
    state,
    text: () => document.body.textContent.replace(/\s+/g, ' '),
    click: selector => {
      const element = document.querySelector(selector);
      check(Boolean(element), `missing element: ${selector}`);
      element.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
      return element;
    }
  };
}

/* Phase 1 — the full learner journey through the workspace. */
const app = createApp();
const { window, document, click, text } = app;

await wait(3200); // splash + session restore
check(document.querySelector('.home-slider'), 'the home page renders after session restore');
const brand = document.querySelector('.site-nav .brand-icon');
check(Boolean(brand), 'the header shows the G WORLD logo');
check(brand.getAttribute('src') === '/assets/gworld-icon.png', 'the logo image itself is unchanged');
check(text().includes('Twenty-two pathways'), 'the home page introduces the 2027 pathways');
check(!text().includes('Faculty of'), 'the faculty catalogue is retired');
check(document.querySelectorAll('article[data-a="jamb"]').length >= 1, 'the home page keeps its JAMB card');
check(document.querySelector('.home footer, .home .learning-footer'), 'the home page keeps its footer');
document.documentElement.dataset.theme = 'dark';
const before = 'dark';
// The header is re-rendered on each switch, so re-query the control every time.
document.querySelector('.theme-toggle').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await wait(40);
check(document.documentElement.dataset.theme !== before, 'the home page theme toggle switches theme');
check(Boolean(document.querySelector('.theme-toggle')), 'the toggle is still rendered after the switch');
document.querySelector('.theme-toggle').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await wait(40);
check(document.documentElement.dataset.theme === before, 'the theme toggles back');

click('.site-nav-link[data-a="paths"]');
await wait(120);
check(Boolean(document.querySelector('.ws-layout')), 'the workspace shell renders');
check(Boolean(document.querySelector('#wsSidebar .ws-brandicon')), 'the workspace reuses the same logo asset');
check(document.querySelectorAll('.course-list button').length === 22, 'all 22 pathways are listed');

// Study a module, save an answer, grade a lesson quiz.
click('[data-path="finance"]');
await wait(40);
click('[data-open="0"]');
await wait(40);
check(text().includes('Accounting principles and double-entry'), 'the module study page renders');
click('[data-lesson="0"]');
await wait(40);
document.querySelector('#studyAnswer').value = 'My explanation of the lesson.';
click('#saveStudyAnswer');
await wait(900);
check(app.state.record.lessonAnswers?.['finance-0-0'] === 'My explanation of the lesson.', 'lesson responses sync to the API');
document.querySelectorAll('input[name="lessonq0"]').forEach(input => { input.checked = input.value === '0'; });
click('#submitLessonQuiz');
await wait(60);
check(document.querySelector('#lessonQuizResult').textContent.includes('Result'), 'lesson quizzes grade inline');

// G World community replaced the Quiz centre entry in the sidebar.
click('.ws-nav-link[data-ws-nav="community"]');
await wait(40);
check(text().includes('G World community'), 'the community hub opens from the sidebar');
check(document.querySelectorAll('.community-rules li').length === 5, 'community house rules are listed');
check(document.querySelectorAll('.community-paths [data-path-open]').length === 22, 'every pathway is listed as a study group');
check(!text().includes('JAMB preparation'), 'JAMB preparation is gone from the learning-path page');
check(Boolean(document.querySelector('[data-ws-nav="quiz"]')) === false, 'quiz is not a sidebar destination');

// Quiz centre is still reachable, from My progress.
click('.ws-nav-link[data-ws-nav="progress"]');
await wait(40);
click('[data-ws="quiz"]');
await wait(40);
const quizForm = document.querySelector('#quizForm');
check(Boolean(quizForm), 'the quiz centre renders a form');
[1, 1, 1, 0, 1].forEach((answer, index) => { quizForm.querySelectorAll(`input[name="q${index}"]`)[answer].checked = true; });
quizForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await wait(900);
check(document.querySelector('#quizResult').textContent.includes('100%'), 'the quiz centre scores answers');
check(app.state.record.quizBest === 100, 'the best quiz score persists');


// Theme switching works from inside the workspace too.
const themeButton = document.querySelector('.ws-topbar [data-a="theme"]');
check(Boolean(themeButton), 'the workspace exposes the theme toggle');
const startingTheme = document.documentElement.dataset.theme;
themeButton.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await wait(30);
check(document.documentElement.dataset.theme !== startingTheme, 'the theme toggles from the workspace');
check(Boolean(document.querySelector('.ws-topbar [data-a="theme"]')), 'the toggle stays available after the switch');

// Sidebar: collapses and reopens on a wide screen.
click('[data-ws-menu]');
await wait(30);
check(document.querySelector('.ws-layout').classList.contains('sidebar-collapsed'), 'the desktop toggle collapses the sidebar');
check(document.querySelector('[data-ws-menu]').getAttribute('aria-expanded') === 'false', 'the collapsed state is announced');
check(document.querySelector('.ws-content'), 'the content area survives the collapse');
click('[data-ws-menu]');
await wait(30);
check(!document.querySelector('.ws-layout').classList.contains('sidebar-collapsed'), 'the desktop toggle reopens the sidebar');

// Sidebar: drawer, scrim and outside-tap dismissal on a narrow screen.
window.__narrow = true;
click('.ws-nav-link[data-ws-nav="labs"]');
await wait(40);
check(!document.querySelector('#wsSidebar').classList.contains('open'), 'navigating leaves the drawer closed');
click('[data-ws-menu]');
await wait(30);
check(document.querySelector('#wsSidebar').classList.contains('open'), 'the menu button opens the drawer');
check(document.querySelector('[data-ws-menu]').getAttribute('aria-expanded') === 'true', 'the open state is announced');
const content = document.querySelector('.ws-content');
content.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await wait(30);
check(!document.querySelector('#wsSidebar').classList.contains('open'), 'tapping the main content closes the drawer');
click('[data-ws-menu]');
await wait(30);
const insideLink = document.querySelector('#wsSidebar .ws-navlabel');
insideLink.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await wait(30);
check(document.querySelector('#wsSidebar').classList.contains('open'), 'interacting inside the drawer keeps it open');
window.__narrow = false;

// The single shared footer follows the learner across pages.
const footers = () => document.querySelectorAll('.learning-footer').length;
check(footers() === 1, `the workspace shows exactly one shared footer (found ${footers()})`);
check(Boolean(document.querySelector('.ws-main > .learning-footer')), 'the footer sits in the content column, not inside the article padding');
check(document.querySelectorAll('.ws-sidebar footer').length === 0, 'the sidebar carries no second footer variant');

// Mentor directory.
click('.ws-nav-link[data-ws-nav="mentors"]');
await wait(40);
click('[data-mentor-path="data"]');
await wait(40);
click('[data-open-mentor]');
await wait(40);
check(document.querySelectorAll('.mentor-social-link[target="_blank"]').length >= 1, 'mentor profiles list public channels');
check(text().includes('confirm the current official account'), 'mentor profiles warn that channels change');

// Practical laboratory.
click('.ws-nav-link[data-ws-nav="labs"]');
await wait(40);
click('[data-open-lab="0"]');
await wait(40);
document.querySelector('#labReflection').value = 'Reflection notes';
click('#saveLabReflection');
await wait(900);
check(app.state.record.labReflections?.[0] === 'Reflection notes', 'laboratory reflections sync');

// Video classroom.
click('.ws-nav-link[data-ws-nav="videos"]');
await wait(40);
click('[data-video-path="data"]');
await wait(40);
check(Boolean(document.querySelector('#videoProjectDone')), 'the video pathway shows its capstone checklist');
click('[data-video-course="0"]');
await wait(40);
check(Boolean(document.querySelector('.videoembed')) || text().includes('Video classroom'), 'the video course page renders');

// AI toolkit.
click('.ws-nav-link[data-ws-nav="ai"]');
await wait(40);
click('[data-ai-course="0"]');
await wait(40);
check(Boolean(document.querySelector('#checkAiLesson')), 'the AI practical course renders');

// Knowledge library search.
click('.ws-nav-link[data-ws-nav="library"]');
await wait(40);
const search = document.querySelector('#libSearch');
search.value = 'Kaggle';
search.dispatchEvent(new window.Event('input', { bubbles: true }));
await wait(60);
const results = document.querySelectorAll('#resourceList .resource');
check(results.length >= 1 && results.length < 10, 'library search filters the resource list');

// Career office routine.
click('.ws-nav-link[data-ws-nav="career"]');
await wait(40);
click('[data-career-routine="cv"]');
await wait(40);
const routine = document.querySelector('.routine-check');
routine.checked = true;
routine.dispatchEvent(new window.Event('change', { bubbles: true }));
await wait(800);
check(app.state.record.careerRoutineDone?.cv?.length === 1, 'routine steps sync');

// Progress and roadmap.
click('.ws-nav-link[data-ws-nav="progress"]');
await wait(40);
check(text().includes('My progress'), 'the progress page renders');
click('.ws-nav-link[data-ws-nav="roadmap"]');
await wait(40);
check(text().includes('JAN'), 'the roadmap renders');

// Home and the retained JAMB sections.
click('.ws-foot-link[data-a="home"]');
await wait(40);
check(Boolean(document.querySelector('.home-slider')), 'the learning home is reachable from the workspace');
click('.site-nav-link[data-a="jamb"]');
await wait(40);
check(text().includes('JAMB'), 'JAMB is retained on the home page');
check(document.querySelectorAll('.learning-footer').length === 1, 'the JAMB page carries the shared footer');
const legacyFooters = document.querySelectorAll('main > footer:not(.learning-footer)').length;
check(legacyFooters === 0, 'no page-level footer variation is left behind');
click('.site-nav-link[data-a="home"]');
await wait(60);
check(document.querySelectorAll('.learning-footer').length === 1, 'the home page keeps exactly one footer');
check(app.state.failures.length === 0, `no runtime errors: ${app.state.failures.join(' | ')}`);
console.log(JSON.stringify({ status: 'workspace DOM smoke test passed', api_routes: [...new Set(app.state.calls)].sort(), record_keys: Object.keys(app.state.record).sort() }, null, 1));

/* Phase 2 — browser-owned completion cannot issue a certificate. */
const finished = createApp({
  completed: MODULES,
  videoCompleted: VIDEOS,
  videoProjectCompleted: { data: true },
  quizBest: 80,
  certificates: { data: { id: 'LOCAL-FAKE', name: 'Ada Learner', date: '2027-01-01' } },
});
await wait(3200);
finished.click('.site-nav-link[data-a="paths"]');
await wait(200);
finished.click('[data-path="data"]');
await wait(60);
check(finished.text().includes('Certificate issuance is paused'), 'completion explains why certificate issuance is unavailable');
check(!finished.document.querySelector('[data-issue-cert="data"]'), 'a completed pathway has no issue-certificate action');
check(!finished.state.certificateIssued, 'the browser does not issue a certificate through the API');
check(!finished.state.calls.includes('POST /api/learning/certificate'), 'no certificate issuance request is sent');
finished.click('.ws-nav-link[data-ws-nav="progress"]');
await wait(60);
check(!finished.text().includes('LOCAL-FAKE'), 'a certificate in the local mirror is not displayed');
check(!finished.text().includes('Generate certificate'), 'progress has no client-side issuance control');
check(finished.state.failures.length === 0, `no runtime errors: ${finished.state.failures.join(' | ')}`);
console.log(JSON.stringify({ status: 'paused certificate DOM smoke test passed', api_routes: [...new Set(finished.state.calls)].sort() }, null, 1));

fs.rmSync(outDir, { recursive: true, force: true });

/* jsdom keeps app timers (sliders, toasts) alive; end the run explicitly. */
process.exit(0);
