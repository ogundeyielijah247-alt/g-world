/* Shared workspace context.
   Holds the learner's learning record, the current selection (pathway, module, lesson…)
   and the small set of hooks the app provides (navigation, redraw, persistence, toasts).
   The record is stored against the signed-in member by the G WORLD API (D1), with a
   local mirror so the workspace stays usable through a brief connection loss. */

const freshRecord = () => ({
  completed: [],
  quizBest: 0,
  weeklyHours: 0,
  notes: '',
  lessonAnswers: {},
  lessonQuiz: {},
  videoCompleted: {},
  videoProjectCompleted: {},
  aiLessonQuiz: {},
  aiPractice: {},
  labSteps: {},
  labChecks: {},
  labReflections: {},
  careerWork: {},
  careerRoutineDone: {},
  careerRoutineWork: {},
  certificates: {},
  certificateName: ''
});

export const state = freshRecord();

const objectKeys = [
  'lessonAnswers', 'lessonQuiz', 'videoCompleted', 'videoProjectCompleted', 'aiLessonQuiz',
  'aiPractice', 'labSteps', 'labChecks', 'labReflections', 'careerWork',
  'careerRoutineDone', 'careerRoutineWork', 'certificates'
];

const hooks = {
  navigate: () => {},
  redraw: () => {},
  persist: () => {},
  toast: () => {},
  celebrate: () => {}
};

export function configureWorkspace(next = {}) {
  for (const [key, value] of Object.entries(next)) {
    if (typeof value === 'function' && key in hooks) hooks[key] = value;
  }
}

export const navigate = page => hooks.navigate(page);
export const go = navigate;
export const render = () => hooks.redraw();
export const save = () => hooks.persist(state);
export const notify = (message, tone = 'info') => hooks.toast(message, tone);
export const celebrate = (title, message) => hooks.celebrate(title, message);

export const esc = value =>
  String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));

export const completedCount = () => state.completed.length;

export const pathDone = id => state.completed.filter(key => key.startsWith(`${id}-`)).length;

/** Replace the in-memory record with one loaded from the API or the local mirror. */
export function hydrateState(payload) {
  const next = freshRecord();
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    if (Array.isArray(payload.completed)) {
      next.completed = payload.completed.filter(value => typeof value === 'string').slice(0, 4000);
    }
    next.quizBest = clampNumber(payload.quizBest, 0, 100);
    next.weeklyHours = clampNumber(payload.weeklyHours, 0, 80);
    next.notes = typeof payload.notes === 'string' ? payload.notes.slice(0, 4000) : '';
    next.certificateName = typeof payload.certificateName === 'string' ? payload.certificateName.slice(0, 90) : '';
    for (const key of objectKeys) {
      next[key] = payload[key] && typeof payload[key] === 'object' && !Array.isArray(payload[key])
        ? payload[key]
        : {};
    }
  }
  for (const key of Object.keys(next)) state[key] = next[key];
  return state;
}

/** Plain copy of the record, used for persistence and backup export. */
export function stateSnapshot() {
  return JSON.parse(JSON.stringify(state));
}

export const EMPTY_RECORD = freshRecord;

function clampNumber(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(max, Math.max(min, Math.round(number)));
}
