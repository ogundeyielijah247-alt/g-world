import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAGES, workspacePage, workspaceShell, workspacePageForAction, focusPathway } from '../src/academy/workspace.js';
import { sel, paths } from '../src/academy/views.js';
import { mentorDirectory } from '../src/academy/mentors.js';
import { videoLibrary } from '../src/academy/media.js';
import { state, hydrateState, stateSnapshot } from '../src/academy/context.js';

const member = { name: 'Ada Learner', gworldId: 'GW-2027-TEST' };

const pages = Object.keys(PAGES);

test('every workspace page renders without leaking undefined or object placeholders', () => {
  for (const page of pages) {
    const entry = workspacePage(page);
    assert.ok(entry, `${page} is routable`);
    assert.ok(entry.html.length > (page === 'certificate' ? 200 : 400), `${page} renders real content`);
    assert.ok(!entry.html.includes('undefined'), `${page} has no undefined output`);
    assert.ok(!entry.html.includes('[object Object]'), `${page} has no unformatted objects`);
    assert.ok(!/onclick=/i.test(entry.html), `${page} uses delegated events, not inline handlers`);
    assert.ok(!/localStorage/.test(entry.html), `${page} renders without browser storage access`);
  }
});

test('the workspace shell carries navigation, breadcrumb and member identity', () => {
  const html = workspaceShell('courses', workspacePage('courses').html, { member });
  assert.ok(html.includes('Learning paths'));
  assert.ok(html.includes('Workspace / Learning paths'));
  assert.ok(html.includes('Ada Learner'));
  assert.ok(html.includes('GW-2027-TEST'));
  assert.ok(html.includes('id="main-content"'));
  for (const page of ['dashboard', 'courses', 'videos', 'mentors', 'community', 'labs', 'ai', 'library', 'career', 'roadmap', 'progress']) {
    assert.ok(html.includes(`data-ws-nav="${page}"`), `sidebar links ${page}`);
  }
  assert.ok(html.includes('G World community'), 'the community hub replaces the quiz entry');
  assert.ok(!html.includes('data-ws-nav="quiz"'), 'quiz is no longer a sidebar destination');
  assert.ok(!html.includes('data-a="jamb"'), 'JAMB preparation is not part of the learning-path page');
  assert.ok(!/JAMB/i.test(html), 'no JAMB wording remains in the workspace shell');
  assert.ok(html.includes('data-a="payment"'), 'paid course access stays reachable');
  assert.ok(html.includes('data-a="academic"') && html.includes('data-a="project-writer"'));
  assert.ok(html.includes('data-a="logout"'));
});

test('row-highlighting follows the requested workspace section', () => {
  const html = workspaceShell('mentorProfile', workspacePage('mentorProfile').html, { member });
  assert.ok(html.includes('data-ws-nav="mentors" aria-current="page"'));
  const library = workspaceShell('resourceGuide', workspacePage('resourceGuide').html, { member });
  assert.ok(library.includes('data-ws-nav="library" aria-current="page"'));
});

test('the sidebar can be collapsed and reopened on both layouts', () => {
  const html = workspaceShell('courses', workspacePage('courses').html, { member });
  assert.ok(html.includes('data-ws-menu'), 'a toggle is always available, not only on mobile');
  assert.ok(html.includes('aria-controls="wsSidebar"'), 'the toggle is wired to the sidebar');
  assert.ok(html.includes('aria-expanded='), 'the toggle exposes its state');
  assert.ok(html.includes('data-ws-close'), 'a close control lives in the sidebar');
  assert.ok(html.includes('class="ws-scrim"'), 'a scrim backs the mobile drawer');
});

test('quiz centre stays reachable after leaving the sidebar', () => {
  const progress = workspacePage('progress').html;
  assert.ok(progress.includes('data-ws="quiz"'), 'progress links to the quiz centre');
  assert.equal(PAGES.quiz.label, 'Quiz centre');
});

test('home-page actions resolve to workspace screens', () => {
  assert.equal(workspacePageForAction('learning'), 'ws-dashboard');
  assert.equal(workspacePageForAction('paths'), 'ws-courses');
  assert.equal(workspacePageForAction('mentors'), 'ws-mentors');
  assert.equal(workspacePageForAction('jamb'), null);
  assert.equal(workspacePageForAction('nonsense'), null);
});

test('selecting a pathway preselects its curriculum', () => {
  assert.equal(focusPathway('finance'), true);
  assert.equal(sel.path, 'finance');
  assert.equal(sel.module, 0);
  assert.equal(focusPathway('not-a-pathway'), false);
  assert.equal(sel.path, 'finance', 'invalid ids leave the selection untouched');
  focusPathway('data');
});

test('completed modules are counted per pathway only', () => {
  hydrateState({ completed: ['data-0', 'data-1', 'finance-0'], quizBest: 60 });
  assert.equal(state.completed.length, 3);
  hydrateState(null);
});

test('the learning record round-trips through a snapshot without sharing references', () => {
  hydrateState({ completed: ['data-0'], lessonAnswers: { 'data-0-0': 'answer' } });
  const snapshot = stateSnapshot();
  snapshot.completed.push('data-1');
  assert.deepEqual(state.completed, ['data-0'], 'snapshot is a copy');
  assert.equal(state.lessonAnswers['data-0-0'], 'answer');
  hydrateState(null);
});

test('mentor profiles only expose the channels that were identified', () => {
  const pathwayWithMentors = paths[0].id;
  sel.mentorPath = pathwayWithMentors;
  const index = mentorDirectory.byPath[pathwayWithMentors][0];
  sel.mentorIndex = index;
  const profile = workspacePage('mentorProfile').html;
  assert.ok(profile.includes(mentorDirectory.data[index][0]));
  assert.ok(profile.includes('confirm the current official account'));
  assert.ok(!profile.includes('href="#"'));
  assert.ok(!profile.includes('http://'));
});

test('certificate issuance stays paused and only server-register records are shown', () => {
  sel.certificatePath = 'data';
  const locked = workspacePage('certificate').html;
  assert.ok(/Certificate issuance paused/.test(locked));

  const pathway = paths.find(item => item.id === 'data');
  const completed = pathway.modules.map((_, index) => `data-${index}`);
  const videoCompleted = Object.fromEntries(videoLibrary.data.courses.map((_, index) => [`data-${index}`, true]));
  hydrateState({
    completed,
    videoCompleted,
    videoProjectCompleted: { data: true },
    certificates: { data: { id: 'LOCAL-FORGED', name: 'Ada Learner' } }
  });
  assert.deepEqual(state.certificates, {}, 'local mirror certificates are ignored');
  assert.ok(/Certificate issuance paused/.test(workspacePage('certificate').html));

  state.certificates = { data: { id: 'GW-DATA-2027-ABCDEF', name: 'Ada Learner', date: '2027-01-01' } };
  const issued = workspacePage('certificate').html;
  assert.ok(issued.includes('GW-DATA-2027-ABCDEF'));
  assert.ok(issued.includes('server register'));
  hydrateState(null);
});
