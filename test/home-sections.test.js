import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathwayCards, pathwaySection, subjectSection, learningInvitation, accessSection, approachSection, resourceSection, homeFooter } from '../src/home-sections.js';
import { paths } from '../src/academy/pathways.js';

test('the home page now introduces the 2027 pathways instead of three faculties', () => {
  const section = pathwaySection();
  assert.equal((section.match(/class="pathway-card"/g) || []).length, 6);
  assert.ok(section.includes('Twenty-two pathways'));
  assert.ok(section.includes(`View all ${paths.length} pathways`));
  for (const id of ['data', 'finance', 'development', 'project', 'ai', 'marketing']) {
    assert.ok(section.includes(paths.find(pathway => pathway.id === id).name));
  }
  assert.ok(!section.includes('Faculty of'));
  assert.ok(pathwayCards(['data', 'finance']).includes('Data Analytics'));
  assert.ok(!pathwayCards(['data']).includes('Financial Analysis'));
});

test('workspace areas replace the retired tech-skill screens on the home page', () => {
  const section = subjectSection();
  const titles = [...section.matchAll(/<h3>(.*?)<\/h3>/g)].map(match => match[1]);
  assert.deepEqual(titles, ['Video classroom', 'Mentor directory', 'Practical laboratory', 'AI toolkit']);
  for (const action of ['videos', 'mentors', 'labs', 'ai']) assert.ok(section.includes(`data-a="${action}"`));
  assert.ok(!section.includes('python-course'));
  assert.ok(!section.includes('excel-course'));
});

test('retained home sections stay honest and free of dummy forms', () => {
  const sections = [learningInvitation(), accessSection('₦3,000'), approachSection(), resourceSection(), homeFooter()].join('');
  assert.ok(sections.includes('₦3,000'));
  assert.ok(sections.includes('one-time payment, approval required'));
  assert.ok(sections.includes('A practical study principle'));
  assert.ok(sections.includes('mentors'));
  assert.ok(!sections.includes('<form'));
  assert.ok(!sections.includes('href="#"'));
});

test('every home call to action resolves to a real destination', () => {
  const html = [pathwaySection(), subjectSection(), learningInvitation(), accessSection('₦3,000'), approachSection(), resourceSection(), homeFooter()].join('');
  const actions = new Set([...html.matchAll(/data-a="([^"]+)"/g)].map(match => match[1]));
  const allowed = new Set(['paths', 'learning', 'videos', 'mentors', 'labs', 'ai', 'library', 'career', 'roadmap', 'progress', 'jamb', 'academic', 'research', 'project-writer', 'opportunities', 'work-ready', 'support', 'home', 'payment']);
  for (const action of actions) {
    assert.ok(allowed.has(action) || action.startsWith('path-'), `unexpected home action: ${action}`);
  }
});
