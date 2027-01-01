/* G WORLD learning workspace.
   Wires the migrated 2027 curriculum into the app: shell, routing, member-bound
   persistence and delegated interaction handling. View markup lives in ./views.js. */

import { icon } from '../icons.js';
import { projectData } from './datasets.js';
import {
  state, save, go, render, esc, hydrateState, stateSnapshot, notify, celebrate,
  configureWorkspace
} from './context.js';
import {
  sel, paths, quiz, labs, labGuides, mentorDirectory, mentorToolGuides, mentorSocials, aiTools,
  aiCourseModules, aiAssessmentQuestions, resources, videoLibrary, careerTracks, careerRoutineGuides,
  dashboard, courses, certificatePage, courseCertificateStatus, studyPage, lessonPage, lessonTitles,
  lessonQuizQuestions, mentorsPage, mentorCoursePage, mentorProfilePage, videosPage, videoPathPage,
  videoCoursePage, quizPage, labsPage, labDetailPage, aiPage, aiCoursePage, libraryPage, resourceRows,
  resourceGuidePage, careerPage, careerRoutinePage, careerTrackPage, careerLessonPage, roadmapPage,
  progressPage, communityPage
} from './views.js';

/* ------------------------------------------------------------------ *
 * Page registry
 * ------------------------------------------------------------------ */

export const PAGES = {
  dashboard: { label: 'Dashboard', render: dashboard },
  courses: { label: 'Learning paths', render: courses },
  study: { label: 'Module lessons', render: studyPage },
  lesson: { label: 'Study lesson', render: lessonPage },
  videos: { label: 'Video classroom', render: videosPage },
  videoPath: { label: 'Video classroom / learning path', render: videoPathPage },
  videoCourse: { label: 'Video classroom / video course', render: videoCoursePage },
  mentors: { label: 'Mentor directory', render: mentorsPage },
  mentorCourse: { label: 'Mentor directory / course', render: mentorCoursePage },
  mentorProfile: { label: 'Mentor directory / profile', render: mentorProfilePage },
  quiz: { label: 'Quiz centre', render: quizPage },
  community: { label: 'G World community', render: communityPage },
  labs: { label: 'Practical laboratory', render: labsPage },
  labDetail: { label: 'Practical laboratory / project guide', render: labDetailPage },
  ai: { label: 'AI toolkit', render: aiPage },
  aiCourse: { label: 'AI toolkit / practical course', render: aiCoursePage },
  library: { label: 'Knowledge library', render: libraryPage },
  resourceGuide: { label: 'Knowledge library / resource guide', render: resourceGuidePage },
  career: { label: 'Career office', render: careerPage },
  careerTrack: { label: 'Career office / learning pathway', render: careerTrackPage },
  careerLesson: { label: 'Career office / practical lesson', render: careerLessonPage },
  careerRoutine: { label: 'Career office / weekly employment routine', render: careerRoutinePage },
  roadmap: { label: '2027 roadmap', render: roadmapPage },
  progress: { label: 'My progress', render: progressPage },
  certificate: { label: 'Course certificate', render: certificatePage }
};

const NAV_GROUPS = [
  ['WORKSPACE', [
    ['dashboard', 'Dashboard', '⌂'],
    ['courses', 'Learning paths', '▤'],
    ['videos', 'Video classroom', '▶'],
    ['mentors', 'Mentor directory', '♧'],
    ['community', 'G World community', '◎'],
    ['labs', 'Practical laboratory', '⚗'],
    ['ai', 'AI toolkit', '✧'],
    ['library', 'Knowledge library', '▣']
  ]],
  ['PROFESSIONAL GROWTH', [
    ['career', 'Career office', '▰'],
    ['roadmap', '2027 roadmap', '◷'],
    ['progress', 'My progress', '↗']
  ]]
];

const SECONDARY_LINKS = [
  ['academic', 'Academic resources', '▤'],
  ['project-writer', 'Project writer', '✐'],
  ['payment', 'Course access & payment', '₦'],
  ['support', 'Support', '☏']
];

const ACTION_PAGES = {
  learning: 'dashboard',
  paths: 'courses',
  videos: 'videos',
  mentors: 'mentors',
  quiz: 'quiz',
  community: 'community',
  labs: 'labs',
  ai: 'ai',
  library: 'library',
  career: 'career',
  roadmap: 'roadmap',
  progress: 'progress'
};

/** Map a home-page action to its workspace screen. */
export function workspacePageForAction(action) {
  const page = ACTION_PAGES[action];
  return page ? `ws-${page}` : null;
}

/** Preselect a pathway before opening the curriculum. */
export function focusPathway(id) {
  if (!paths.some(pathway => pathway.id === id)) return false;
  sel.path = id;
  sel.module = 0;
  sel.lesson = 0;
  return true;
}

export function workspacePage(page) {
  const entry = PAGES[page];
  if (!entry) return null;
  return { label: entry.label, html: entry.render() };
}

/* ------------------------------------------------------------------ *
 * Shell
 * ------------------------------------------------------------------ */

const SIDEBAR_KEY = 'gworld-workspace-sidebar';
const narrowViewport = () => {
  try { return window.matchMedia('(max-width: 720px)').matches; } catch { return false; }
};
const storedCollapsed = () => {
  try { return localStorage.getItem(SIDEBAR_KEY) === 'collapsed'; } catch { return false; }
};
let desktopCollapsed = storedCollapsed();
let drawerOpen = false;

/** True when the navigation is currently visible for the active viewport. */
function sidebarVisible() {
  return narrowViewport() ? drawerOpen : !desktopCollapsed;
}

/** Open or close the navigation, on either layout. */
function setSidebar(open) {
  const layout = document.querySelector('.ws-layout');
  const sidebar = document.getElementById('wsSidebar');
  const toggle = document.querySelector('[data-ws-menu]');
  if (narrowViewport()) {
    drawerOpen = open;
    sidebar?.classList.toggle('open', open);
    layout?.classList.toggle('drawer-open', open);
  } else {
    desktopCollapsed = !open;
    drawerOpen = false;
    layout?.classList.toggle('sidebar-collapsed', desktopCollapsed);
    try {
      localStorage.setItem(SIDEBAR_KEY, desktopCollapsed ? 'collapsed' : 'expanded');
    } catch { /* private mode: the layout still works for this session */ }
  }
  if (toggle) {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Hide workspace navigation' : 'Show workspace navigation');
  }
}

/** Close the mobile drawer after navigating, leaving the desktop preference untouched. */
function closeSidebar() {
  drawerOpen = false;
  document.getElementById('wsSidebar')?.classList.remove('open');
  document.querySelector('.ws-layout')?.classList.remove('drawer-open');
  document.querySelector('[data-ws-menu]')?.setAttribute('aria-expanded', String(narrowViewport() ? false : !desktopCollapsed));
}

/* Clicking, tapping or tabbing outside the drawer closes it. Interaction inside the
   sidebar keeps it open unless it navigates (handled where navigation is dispatched).
   Installed once, and only where a document exists (the modules are also unit-tested
   outside a browser). */
let dismissalBound = false;
function bindSidebarDismissal() {
  if (dismissalBound || typeof document === 'undefined') return;
  dismissalBound = true;
  document.addEventListener('click', event => {
    if (!narrowViewport() || !drawerOpen) return;
    if (event.target.closest('#wsSidebar, [data-ws-menu], .ws-topbar')) return;
    closeSidebar();
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !drawerOpen) return;
    closeSidebar();
    document.querySelector('[data-ws-menu]')?.focus();
  });
}
bindSidebarDismissal();

export function workspaceShell(page, body, context = {}) {
  const label = PAGES[page]?.label || 'Workspace';
  const member = context.member || {};
  const name = String(member.name || 'Learner');
  const initial = name.trim().charAt(0).toUpperCase() || 'G';
  const active = page === 'videoPath' || page === 'videoCourse' ? 'videos'
    : page === 'resourceGuide' ? 'library'
      : page === 'certificate' ? 'progress'
        : page === 'mentorCourse' || page === 'mentorProfile' ? 'mentors'
          : page === 'study' || page === 'lesson' ? 'courses'
            : page === 'labDetail' ? 'labs'
              : page === 'aiCourse' ? 'ai'
                : page === 'careerTrack' || page === 'careerLesson' || page === 'careerRoutine' ? 'career'
                  : page;

  const nav = NAV_GROUPS.map(([group, entries]) => `
    <div class="ws-nav-group">
      <div class="ws-navlabel">${group}</div>
      <nav class="ws-nav" aria-label="${group}">
        ${entries.map(([id, text, glyph]) => `<button type="button" class="ws-nav-link" data-ws-nav="${id}" ${active === id ? 'aria-current="page"' : ''}><span class="ws-ico" aria-hidden="true">${glyph}</span>${text}</button>`).join('')}
      </nav>
    </div>`).join('');

  const open = sidebarVisible();

  return `
  <div class="ws-layout ${desktopCollapsed ? 'sidebar-collapsed' : ''}">
    <aside class="ws-sidebar" id="wsSidebar" aria-label="Learning workspace">
      <div class="ws-sidebar-top">
        <div class="ws-brand">
          <img class="brand-icon ws-brandicon" src="/assets/gworld-icon.png" alt="" width="40" height="40">
          <span><strong>G WORLD</strong><small>LEARNING WORKSPACE</small></span>
        </div>
        <button class="ws-sideclose" type="button" data-ws-close aria-label="Hide workspace navigation" title="Hide navigation">✕</button>
      </div>
      ${nav}
      <div class="ws-nav-group">
        <div class="ws-navlabel">HELP &amp; ACCOUNT</div>
        <nav class="ws-nav" aria-label="Help and account">
          ${SECONDARY_LINKS.map(([action, text, glyph]) => `<button type="button" class="ws-nav-link" data-a="${action}"><span class="ws-ico" aria-hidden="true">${glyph}</span>${text}</button>`).join('')}
        </nav>
      </div>
      <div class="ws-sidefoot">
        <p class="ws-member"><strong>${esc(name)}</strong><small>${esc(member.gworldId || '')}</small></p>
        <div class="ws-foot-actions">
          <button type="button" class="ws-foot-link" data-a="home">${icon('arrow')} Learning home</button>
          <button type="button" class="ws-foot-link" data-a="logout">Log out</button>
        </div>
        <small class="ws-motto">Competence over certificates<br>Learn · Practise · Apply · Master</small>
      </div>
    </aside>
    <div class="ws-scrim" data-ws-close aria-hidden="true"></div>
    <div class="ws-main">
      <header class="ws-topbar">
        <div class="ws-topbar-left">
          <button class="btn ghost small ws-menu" type="button" data-ws-menu aria-label="${open ? 'Hide' : 'Show'} workspace navigation" aria-controls="wsSidebar" aria-expanded="${open}">☰</button>
          <div class="ws-crumb">Workspace / ${esc(label)}</div>
        </div>
        <div class="ws-topbar-right">
          <span class="ws-pill">2027 learning mission · Mentor edition</span>
          <button class="logout-btn theme-toggle" data-a="theme" aria-label="Switch colour theme" title="Switch colour theme"><svg class="sun-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg><svg class="moon-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20 15.5A9 9 0 0 1 8.5 4a9 9 0 1 0 11.5 11.5Z"/></svg></button>
          <span class="ws-avatar" title="${esc(name)}" aria-hidden="true">${esc(initial)}</span>
        </div>
      </header>
      <main id="main-content" class="ws-content">${body}</main>
    </div>
  </div>`;
}


/* ------------------------------------------------------------------ *
 * Member-bound persistence
 * ------------------------------------------------------------------ */

let host = { api: null, goTo: () => {}, redraw: () => {}, toast: () => {} };
let persistTimer = null;
let persistInFlight = false;
let persistQueued = false;
let loaded = false;
const MIRROR_KEY = 'gworld-learning-mirror';

export function configureWorkspaceHost(next) {
  host = { ...host, ...next };
  configureWorkspace({
    navigate: page => host.goTo(`ws-${page}`),
    redraw: () => host.redraw(),
    persist: record => queuePersist(record),
    toast: (message, tone) => host.toast(message, tone),
    celebrate: (title, message) => showCelebration(title, message)
  });
}

export const workspaceLoaded = () => loaded;

function readMirror() {
  try {
    const raw = localStorage.getItem(MIRROR_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeMirror(record) {
  try {
    localStorage.setItem(MIRROR_KEY, JSON.stringify(record));
  } catch {
    /* storage can be unavailable; the API remains the source of truth. */
  }
}

/** Load the signed-in member's learning record and issued certificates. */
export async function loadWorkspaceRecord({ quiet = false } = {}) {
  if (!host.api) return state;
  const mirror = readMirror();
  if (mirror) hydrateState(mirror);
  try {
    const [recordResult, certificateResult] = await Promise.all([
      host.api('/api/learning/state'),
      host.api('/api/learning/certificates')
    ]);
    hydrateState(recordResult?.record || null);
    for (const certificate of certificateResult?.certificates || []) {
      if (!certificate?.pathway) continue;
      state.certificates[certificate.pathway] = {
        id: certificate.certificate_id || certificate.id,
        name: certificate.name,
        date: formatIssueDate(certificate.issued_at)
      };
    }
    writeMirror(stateSnapshot());
    loaded = true;
    if (!quiet) host.redraw();
  } catch (error) {
    loaded = true;
    if (!quiet) notify(error.message || 'Your learning record could not be loaded. Progress is saved on this device for now.', 'warn');
  }
  return state;
}

function queuePersist() {
  writeMirror(stateSnapshot());
  if (!host.api) return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(flushPersist, 700);
}

async function flushPersist() {
  persistTimer = null;
  if (!host.api) return;
  if (persistInFlight) {
    persistQueued = true;
    return;
  }
  persistInFlight = true;
  try {
    await host.api('/api/learning/state', {
      method: 'PUT',
      body: JSON.stringify({ record: stateSnapshot() })
    });
  } catch {
    notify('Saved on this device. The G WORLD service could not be reached, so this change will sync when you are back online.', 'warn');
  } finally {
    persistInFlight = false;
    if (persistQueued) {
      persistQueued = false;
      flushPersist();
    }
  }
}

export function resetWorkspaceRecord() {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  persistQueued = false;
  hydratedEmpty();
  loaded = false;
  try {
    localStorage.removeItem(MIRROR_KEY);
  } catch {
    /* ignore */
  }
}

function hydratedEmpty() {
  hydrateState(null);
}

function formatIssueDate(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

/* ------------------------------------------------------------------ *
 * Interaction handling (delegated from the app's single click listener)
 * ------------------------------------------------------------------ */

export function handleWorkspaceEvent(event) {
  if (event.type === 'click') return handleClick(event);
  if (event.type === 'change') return handleChange(event);
  if (event.type === 'input') return handleInput(event);
  if (event.type === 'submit') return handleSubmit(event);
  return false;
}

const currentPath = () => paths.find(pathway => pathway.id === sel.path) || paths[0];
const currentVideoLibrary = () => videoLibrary[sel.videoPath] || videoLibrary[paths[0].id];

function handleClick(event) {
  const target = event.target.closest(
    '[data-ws], [data-ws-nav], [data-ws-menu], [data-ws-close], [data-path-open], [data-path], [data-open], [data-study-module], [data-lesson], [data-open-lab], [data-resource], [data-mentor-path], [data-open-mentor], [data-mentor-person], [data-video-path], [data-video-course], [data-career-track], [data-career-module], [data-career-routine], [data-ai-course], [data-ai-lesson], [data-copy-prompt], [data-issue-cert], button[id], [data-labstep], [data-labcheck]'
  );
  if (!target) return false;

  if (target.hasAttribute('data-ws-menu')) {
    setSidebar(!sidebarVisible());
    return true;
  }
  if (target.hasAttribute('data-ws-close')) {
    setSidebar(false);
    return true;
  }
  if (target.dataset.wsNav) {
    go(target.dataset.wsNav);
    closeSidebar();
    return true;
  }
  if (target.dataset.ws) {
    go(target.dataset.ws);
    closeSidebar();
    return true;
  }
  if (target.dataset.pathOpen) {
    sel.path = target.dataset.pathOpen;
    sel.module = 0;
    sel.lesson = 0;
    go('courses');
    return true;
  }
  if (target.dataset.path) {
    sel.path = target.dataset.path;
    sel.module = 0;
    sel.lesson = 0;
    render();
    return true;
  }
  if (target.dataset.open) {
    sel.module = Number(target.dataset.open) || 0;
    sel.lesson = 0;
    go('study');
    return true;
  }
  if (target.dataset.studyModule) {
    sel.module = Number(target.dataset.studyModule) || 0;
    sel.lesson = 0;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  }
  if (target.dataset.lesson) {
    sel.lesson = Number(target.dataset.lesson) || 0;
    go('lesson');
    return true;
  }
  if (target.dataset.openLab) {
    sel.lab = Number(target.dataset.openLab) || 0;
    go('labDetail');
    return true;
  }
  if (target.dataset.resource) {
    sel.resource = Number(target.dataset.resource) || 0;
    go('resourceGuide');
    return true;
  }
  if (target.dataset.mentorPath) {
    sel.mentorPath = target.dataset.mentorPath;
    go('mentorCourse');
    return true;
  }
  if (target.dataset.openMentor) {
    event.stopPropagation();
    sel.mentorIndex = Number(target.dataset.openMentor) || 0;
    go('mentorProfile');
    return true;
  }
  if (target.dataset.mentorPerson) {
    if (event.target.closest('a')) return true;
    sel.mentorIndex = Number(target.dataset.mentorPerson) || 0;
    go('mentorProfile');
    return true;
  }
  if (target.dataset.videoPath) {
    sel.videoPath = target.dataset.videoPath;
    sel.videoCourse = 0;
    go('videoPath');
    return true;
  }
  if (target.dataset.videoCourse) {
    sel.videoCourse = Number(target.dataset.videoCourse) || 0;
    go('videoCourse');
    return true;
  }
  if (target.dataset.careerTrack) {
    sel.careerTrack = target.dataset.careerTrack;
    sel.careerModule = 0;
    go('careerTrack');
    return true;
  }
  if (target.dataset.careerModule) {
    sel.careerModule = Number(target.dataset.careerModule) || 0;
    go('careerLesson');
    return true;
  }
  if (target.dataset.careerRoutine) {
    sel.careerRoutine = target.dataset.careerRoutine;
    go('careerRoutine');
    return true;
  }
  if (target.dataset.aiCourse) {
    if (event.target.closest('a')) return true;
    sel.aiTool = Number(target.dataset.aiCourse) || 0;
    sel.aiLesson = 0;
    go('aiCourse');
    return true;
  }
  if (target.dataset.aiLesson) {
    sel.aiLesson = Number(target.dataset.aiLesson) || 0;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  }
  if (target.dataset.copyPrompt) {
    copyPrompt(target);
    return true;
  }
  if (target.dataset.issueCert) {
    sel.certificatePath = target.dataset.issueCert;
    go('certificate');
    return true;
  }

  switch (target.id) {
    case 'backMentorCourses': go('mentors'); return true;
    case 'backMentorList': go('mentorCourse'); return true;
    case 'backAi': go('ai'); return true;
    case 'saveStudyAnswer': saveStudyAnswer(); return true;
    case 'selfCheck': toggleMastery(); return true;
    case 'submitLessonQuiz': gradeLessonQuiz(); return true;
    case 'prevLesson': moveLesson(-1); return true;
    case 'nextLesson': moveLesson(1); return true;
    case 'completeStudy': completeModule(); return true;
    case 'saveLabReflection': saveLabReflection(); return true;
    case 'downloadLabDataset':
      downloadCSV(projectData[sel.lab] || projectData[0], `GWORLD_Practical_Project_${sel.lab + 1}_starter_data.csv`);
      return true;
    case 'saveVideoCourseDone': saveVideoCourse(); return true;
    case 'saveVideoProject': saveVideoProject(); return true;
    case 'downloadVideoDataset': {
      const dataset = { data: 0, finance: 1, development: 2, project: 3, marketing: 4, video: 5, web: 6, automation: 7 };
      downloadCSV(projectData[dataset[sel.videoPath] ?? 0], `GWORLD_${sel.videoPath}_capstone_starter_data.csv`);
      return true;
    }
    case 'saveCareerWork': saveCareerWork(); return true;
    case 'prevCareer': moveCareer(-1); return true;
    case 'nextCareer': moveCareer(1); return true;
    case 'saveRoutineWork': saveRoutineWork(); return true;
    case 'saveAiPractice': saveAiPractice(); return true;
    case 'checkAiLesson': checkAiLesson(); return true;
    case 'prevAiLesson': sel.aiLesson = Math.max(0, sel.aiLesson - 1); render(); return true;
    case 'nextAiLesson': nextAiLesson(); return true;
    case 'submitAiTest': gradeAiTest(); return true;
    case 'saveCertificateName': saveCertificateName(); return true;
    case 'createCertificate': createCertificate(); return true;
    case 'printCertificate': window.print(); return true;
    case 'saveHours': saveHours(); return true;
    case 'export': exportBackup(); return true;
    default: return false;
  }
}

function handleChange(event) {
  const target = event.target;
  if (target.matches('.routine-check')) {
    const id = sel.careerRoutine;
    const current = new Set(state.careerRoutineDone?.[id] || []);
    const step = Number(target.dataset.routineStep);
    if (target.checked) current.add(step);
    else current.delete(step);
    state.careerRoutineDone = { ...(state.careerRoutineDone || {}), [id]: [...current] };
    save();
    return true;
  }
  if (target.matches('[data-labstep]')) {
    state.labSteps = { ...(state.labSteps || {}), [target.dataset.labstep]: target.checked };
    save();
    return true;
  }
  if (target.matches('[data-labcheck]')) {
    state.labChecks = { ...(state.labChecks || {}), [target.dataset.labcheck]: target.checked };
    save();
    return true;
  }
  return false;
}

function handleInput(event) {
  const target = event.target;
  if (target.id === 'mentorSearch') {
    filterMentors(target.value);
    return true;
  }
  if (target.id === 'libSearch') {
    sel.libraryQuery = target.value;
    const list = document.getElementById('resourceList');
    if (list) {
      const query = target.value.toLowerCase();
      list.innerHTML = resourceRows(resources.filter(resource => resource.join(' ').toLowerCase().includes(query)));
    }
    return true;
  }
  return false;
}

function handleSubmit(event) {
  if (event.target.id !== 'quizForm') return false;
  event.preventDefault();
  const form = event.target;
  let score = 0;
  quiz.forEach((question, index) => {
    const chosen = form.querySelector(`input[name=q${index}]:checked`);
    sel.quizAnswers[index] = chosen ? Number(chosen.value) : -1;
    if (sel.quizAnswers[index] === question.a) score += 1;
    const explanation = document.getElementById(`explain${index}`);
    if (explanation) {
      explanation.style.display = 'block';
      explanation.textContent = (sel.quizAnswers[index] === question.a ? 'Correct. ' : 'Review: ') + question.e;
    }
  });
  const percent = Math.round((score / quiz.length) * 100);
  state.quizBest = Math.max(state.quizBest || 0, percent);
  save();
  const result = document.getElementById('quizResult');
  if (result) {
    result.innerHTML = `<div class="notice" style="margin-top:16px"><b>Your score: ${score}/${quiz.length} (${percent}%)</b><br>${percent >= 80 ? 'You met the 80% knowledge-check target. Continue by completing a practical assignment.' : 'Review the explanations and retry. Mastery requires understanding, not guessing.'}</div>`;
  }
  if (percent >= 80) celebrate('Knowledge check passed', `You scored ${percent}% in the quiz centre. Now prove it with practical work.`);
  return true;
}

/* ------------------------------------------------------------------ *
 * Handler helpers
 * ------------------------------------------------------------------ */

function saveStudyAnswer() {
  const field = document.getElementById('studyAnswer');
  if (!field) return;
  state.lessonAnswers = { ...(state.lessonAnswers || {}), [`${sel.path}-${sel.module}-${sel.lesson}`]: field.value };
  save();
  const note = document.getElementById('studySaved');
  if (note) note.textContent = 'Your response has been saved to your G WORLD learning record.';
}

function toggleMastery() {
  const list = document.getElementById('masteryChecklist');
  if (list) list.style.display = list.style.display === 'none' ? 'block' : 'none';
}

function gradeLessonQuiz() {
  const pathway = currentPath();
  const moduleName = pathway.modules[sel.module];
  const lesson = lessonTitles(pathway, moduleName)[sel.lesson];
  const questions = lessonQuizQuestions(pathway, moduleName, lesson, sel.lesson);
  let score = 0;
  questions.forEach((question, index) => {
    const chosen = document.querySelector(`input[name=lessonq${index}]:checked`);
    const correct = chosen && Number(chosen.value) === question.a;
    if (correct) score += 1;
    const feedback = document.getElementById(`lessonqfb${index}`);
    if (feedback) {
      feedback.style.display = 'block';
      feedback.textContent = (correct ? 'Correct. ' : 'Not quite. ') + question.why;
    }
  });
  const percent = Math.round((score / questions.length) * 100);
  state.lessonQuiz = {
    ...(state.lessonQuiz || {}),
    [`${sel.path}-${sel.module}-${sel.lesson}`]: { score, total: questions.length, percent }
  };
  save();
  const result = document.getElementById('lessonQuizResult');
  if (result) {
    result.style.display = 'block';
    result.innerHTML = `<b>Result: ${score}/${questions.length} (${percent}%).</b> ${percent === 100 ? 'Excellent. You have demonstrated understanding of this lesson.' : percent >= 67 ? 'Good progress. Review the corrections before moving on.' : 'Please revisit the explanation carefully and try again. Learning matters more than speed.'}`;
  }
  if (percent === 100) celebrate('Lesson knowledge check', 'Every answer correct. Move on to the next lesson when you are ready.');
}

function moveLesson(direction) {
  const pathway = currentPath();
  const moduleName = pathway.modules[sel.module];
  if (direction < 0) {
    if (sel.lesson > 0) {
      sel.lesson -= 1;
      go('lesson');
    }
    return;
  }
  saveStudyAnswer();
  const quizResult = state.lessonQuiz?.[`${sel.path}-${sel.module}-${sel.lesson}`];
  if (!quizResult || quizResult.percent < 100) {
    document.querySelector('.lesson-quiz')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const result = document.getElementById('lessonQuizResult');
    if (result) {
      result.style.display = 'block';
      result.textContent = 'Complete the lesson quiz and correct every answer before moving to the next lesson.';
    }
    return;
  }
  const total = lessonTitles(pathway, moduleName).length;
  if (sel.lesson < total - 1) {
    sel.lesson += 1;
    go('lesson');
  } else {
    document.getElementById('completeStudy')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function completeModule() {
  saveStudyAnswer();
  const pathway = currentPath();
  const moduleName = pathway.modules[sel.module];
  const total = lessonTitles(pathway, moduleName).length;
  const allPassed = Array.from({ length: total }, (_, index) =>
    state.lessonQuiz?.[`${sel.path}-${sel.module}-${index}`]?.percent === 100).every(Boolean);
  if (!allPassed) {
    notify('Complete every lesson quiz with 100% and review the corrections before marking this major module complete.', 'warn');
    return;
  }
  const key = `${sel.path}-${sel.module}`;
  if (!state.completed.includes(key)) {
    state.completed = [...state.completed, key];
    save();
    const finished = pathwaysFinished(pathway);
    celebrate(finished ? 'Learning path completed' : 'Major module completed',
      finished
        ? `You have completed every written module in ${pathway.name}. Complete the video classroom courses and the final practical project to unlock the certificate.`
        : 'You completed the lessons and practical work. Keep building one module at a time.');
  }
  go('study');
}

const pathwaysFinished = pathway => pathway.modules.every((_, index) => state.completed.includes(`${pathway.id}-${index}`));

function saveLabReflection() {
  const field = document.getElementById('labReflection');
  if (!field) return;
  state.labReflections = { ...(state.labReflections || {}), [sel.lab]: field.value };
  save();
  const note = document.getElementById('labSaved');
  if (note) note.textContent = 'Reflection saved to your G WORLD learning record.';
}

function saveVideoCourse() {
  const checkbox = document.getElementById('markVideoCourseDone');
  if (!checkbox) return;
  state.videoCompleted = {
    ...(state.videoCompleted || {}),
    [`${sel.videoPath}-${sel.videoCourse}`]: Boolean(checkbox.checked)
  };
  save();
  const note = document.getElementById('videoCourseFeedback');
  if (note) note.textContent = 'Video-course progress saved to your learning record.';
}

function saveVideoProject() {
  const checkbox = document.getElementById('videoProjectDone');
  if (!checkbox) return;
  state.videoProjectCompleted = { ...(state.videoProjectCompleted || {}), [sel.videoPath]: Boolean(checkbox.checked) };
  save();
  const note = document.getElementById('videoProjectFeedback');
  if (note) note.textContent = 'Practical project status saved. Return to Learning paths to check certificate eligibility.';
}

function saveCareerWork() {
  const field = document.getElementById('careerWork');
  if (!field) return;
  state.careerWork = { ...(state.careerWork || {}), [`${sel.careerTrack}-${sel.careerModule}`]: field.value };
  save();
  const note = document.getElementById('careerSaved');
  if (note) note.textContent = 'Saved to your G WORLD learning record.';
}

function moveCareer(direction) {
  const track = careerTracks[sel.careerTrack];
  if (direction < 0) {
    sel.careerModule = Math.max(0, sel.careerModule - 1);
    render();
    return;
  }
  if (sel.careerModule < track.modules.length - 1) {
    sel.careerModule += 1;
    render();
  } else {
    go('careerTrack');
  }
}

function saveRoutineWork() {
  const field = document.getElementById('routineWork');
  if (!field) return;
  state.careerRoutineWork = { ...(state.careerRoutineWork || {}), [sel.careerRoutine]: field.value };
  save();
  const note = document.getElementById('routineSaved');
  if (note) note.textContent = 'Weekly record saved to your G WORLD learning record.';
}

function saveAiPractice() {
  const field = document.getElementById('aiPracticeAnswer');
  if (!field) return;
  state.aiPractice = { ...(state.aiPractice || {}), [`${sel.aiTool}-${sel.aiLesson}`]: field.value };
  save();
  const note = document.getElementById('aiPracticeSaved');
  if (note) note.textContent = 'Saved to your G WORLD learning record.';
}

function checkAiLesson() {
  const chosen = document.querySelector('input[name=aiLessonQ]:checked');
  const feedback = document.getElementById('aiLessonFeedback');
  if (!feedback) return;
  feedback.style.display = 'block';
  const correct = chosen && Number(chosen.value) === 1;
  feedback.textContent = correct
    ? 'Correct. AI output must be verified before professional use.'
    : 'Not quite. A fluent answer can still be wrong. Verify important claims, sources, calculations and whether the output fits the task.';
  feedback.style.color = correct ? 'var(--ws-teal)' : 'var(--g-text)';
  state.aiLessonQuiz = { ...(state.aiLessonQuiz || {}), [`${sel.aiTool}-${sel.aiLesson}`]: Boolean(correct) };
  save();
}

function nextAiLesson() {
  const feedback = document.getElementById('aiLessonFeedback');
  if (!state.aiLessonQuiz?.[`${sel.aiTool}-${sel.aiLesson}`]) {
    document.getElementById('checkAiLesson')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (feedback) {
      feedback.style.display = 'block';
      feedback.textContent = 'Answer correctly and check your response before moving to the next lesson.';
    }
    return;
  }
  if (sel.aiLesson < aiCourseModules.length - 1) {
    sel.aiLesson += 1;
    render();
  } else {
    document.getElementById('aiTest')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function gradeAiTest() {
  const questions = aiAssessmentQuestions();
  let score = 0;
  questions.forEach((question, index) => {
    const chosen = document.querySelector(`input[name=aiq${index}]:checked`);
    const correct = chosen && Number(chosen.value) === question.a;
    if (correct) score += 1;
    const feedback = document.getElementById(`aiqfb${index}`);
    if (feedback) {
      feedback.style.display = 'block';
      feedback.textContent = (correct ? 'Good judgement. ' : 'Let’s correct that. ') + question.why;
      feedback.style.color = correct ? 'var(--ws-teal)' : 'var(--g-text)';
    }
  });
  const percent = Math.round((score / questions.length) * 100);
  const result = document.getElementById('aiTestResult');
  if (result) {
    result.innerHTML = `<div class="notice" style="margin-top:12px"><b>Score: ${score}/${questions.length} (${percent}%)</b><br>${percent >= 80 ? 'You met the 80% target. Review any feedback and apply the skill in a real task.' : 'Review the explanations, then try again. The aim is to learn how to improve your prompts, not merely guess.'}</div>`;
  }
  if (percent >= 80) celebrate('AI course assessment', `You scored ${percent}%. Apply the skill to a real task and keep the evidence in your portfolio.`);
}

function saveCertificateName() {
  const field = document.getElementById('progressCertificateName');
  if (!field) return;
  state.certificateName = field.value.trim().slice(0, 90);
  save();
  const note = document.getElementById('certificateNameSaved');
  if (note) note.textContent = 'Name saved to your G WORLD learning record.';
}

function saveHours() {
  const field = document.getElementById('hours');
  if (!field) return;
  state.weeklyHours = Math.max(0, Math.min(80, Number(field.value) || 0));
  save();
  render();
}

async function createCertificate() {
  const input = document.getElementById('certificateName');
  const error = document.getElementById('certificateError');
  const name = (input?.value || '').trim().slice(0, 90);
  const pathway = paths.find(item => item.id === sel.certificatePath);
  if (error) error.textContent = '';
  if (!name) {
    if (error) error.textContent = 'Please enter your full name before generating the certificate.';
    return;
  }
  if (!pathway || !courseCertificateStatus(pathway)) {
    if (error) error.textContent = 'Complete every module in this learning path before generating a certificate.';
    return;
  }
  const button = document.getElementById('createCertificate');
  if (button) {
    button.disabled = true;
    button.textContent = 'ISSUING…';
  }
  try {
    const result = await host.api('/api/learning/certificate', {
      method: 'POST',
      body: JSON.stringify({ pathway: pathway.id, pathwayName: pathway.name, name })
    });
    const certificate = result?.certificate || {};
    state.certificateName = name;
    state.certificates = {
      ...(state.certificates || {}),
      [pathway.id]: {
        id: certificate.id || `GW-${pathway.id.toUpperCase()}-${new Date().getFullYear()}`,
        name,
        date: formatIssueDate(certificate.issued_at)
      }
    };
    save();
    host.toast('Certificate issued and recorded against your G WORLD account.', 'success');
    render();
  } catch (requestError) {
    if (button) {
      button.disabled = false;
      button.textContent = 'Create my certificate →';
    }
    if (error) error.textContent = requestError.message || 'The certificate could not be issued. Please try again.';
  }
}

function filterMentors(query) {
  const search = String(query || '').toLowerCase();
  document.querySelectorAll('.mentor-group').forEach(group => {
    const match = [...group.querySelectorAll('.mentor-person')].some(card => card.textContent.toLowerCase().includes(search))
      || group.textContent.toLowerCase().includes(search);
    group.style.display = match ? '' : 'none';
  });
}

async function copyPrompt(button) {
  const value = decodeURIComponent(button.dataset.copyPrompt || '');
  try {
    await navigator.clipboard.writeText(value);
    button.textContent = 'Copied';
  } catch {
    const area = document.createElement('textarea');
    area.value = value;
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
      button.textContent = 'Copied';
    } catch {
      button.textContent = 'Copy not available';
    }
    area.remove();
  }
}

function downloadCSV(rows, name) {
  const csv = rows.map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), name);
}

function exportBackup() {
  downloadBlob(new Blob([JSON.stringify(stateSnapshot(), null, 2)], { type: 'application/json' }), 'gworld-learning-record.json');
}

function downloadBlob(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/* ------------------------------------------------------------------ *
 * Milestone celebration
 * ------------------------------------------------------------------ */

function showCelebration(title, message) {
  document.getElementById('wsCelebration')?.remove();
  const modal = document.createElement('div');
  modal.id = 'wsCelebration';
  modal.className = 'ws-celebration';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'wsCelebrationTitle');
  modal.innerHTML = `<div class="ws-celebration-card">
    <div aria-hidden="true" class="ws-celebration-mark">★</div>
    <div class="eyebrow">MILESTONE UNLOCKED</div>
    <h2 id="wsCelebrationTitle">${esc(title)}</h2>
    <p>${esc(message)}</p>
    <button class="btn" type="button" id="wsCelebrationClose">Continue learning</button>
  </div>`;
  document.body.appendChild(modal);
  const close = () => {
    modal.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = event => {
    if (event.key === 'Escape') close();
  };
  modal.querySelector('#wsCelebrationClose').addEventListener('click', close);
  modal.addEventListener('click', event => {
    if (event.target === modal) close();
  });
  document.addEventListener('keydown', onKey);
  modal.querySelector('#wsCelebrationClose').focus();
}
