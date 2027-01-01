import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paths, lessonBlueprints, specificLessonTopics, addedPathTopics, lenses, creatorBlueprint, visualGuides } from '../src/academy/pathways.js';
import { mentorDirectory, mentorSocials, mentorToolGuides } from '../src/academy/mentors.js';
import { videoLibrary, resources, aiTools, additionalVideoResources } from '../src/academy/media.js';
import { labs, labGuides, quiz, aiCourseModules } from '../src/academy/practice.js';
import { careerTracks, careerRoutineGuides } from '../src/academy/career.js';

test('the migrated curriculum carries every professional pathway from the source file', () => {
  assert.equal(paths.length, 22);
  assert.deepEqual(paths.slice(0, 3).map(pathway => pathway.name), ['Data Analytics', 'Financial Analysis', 'Development Intelligence & MEAL']);
  const codes = paths.map(pathway => pathway.code);
  assert.equal(new Set(codes).size, 22, 'pathway codes are unique');
  for (const pathway of paths) {
    assert.ok(pathway.id && pathway.name && pathway.desc, `${pathway.id} has identity and description`);
    assert.ok(pathway.modules.length >= 8, `${pathway.id} carries a full module list`);
    assert.equal(new Set(pathway.modules).size, pathway.modules.length, `${pathway.id} modules do not repeat`);
  }
  assert.equal(paths.reduce((total, pathway) => total + pathway.modules.length, 0), 254);
});

test('every pathway has the lesson material the study screens expect', () => {
  for (const pathway of paths) {
    assert.ok(lessonBlueprints[pathway.id], `${pathway.id} has lesson blueprints`);
    assert.equal(lessonBlueprints[pathway.id].length, 8);
    assert.ok(lenses[pathway.id], `${pathway.id} has a teaching lens`);
    assert.ok(Array.isArray(lenses[pathway.id].sequence));
    for (const blueprint of lessonBlueprints[pathway.id]) {
      assert.equal(blueprint.length, 4);
      assert.ok(blueprint.every(cell => typeof cell === 'string' && cell.length > 0));
    }
  }
  assert.equal(creatorBlueprint.length, 8);
  assert.equal(Object.keys(specificLessonTopics).length, 8);
  assert.equal(Object.keys(addedPathTopics).length, 9);
  assert.equal(visualGuides.data.steps.length, 5);
});

test('the mentor directory maps all twenty-two pathways to identified practitioners', () => {
  assert.ok(mentorDirectory.data.length >= 60);
  assert.equal(Object.keys(mentorDirectory.byPath).length, 22);
  for (const pathway of paths) {
    const indexes = mentorDirectory.byPath[pathway.id];
    assert.ok(Array.isArray(indexes) && indexes.length >= 3, `${pathway.id} lists mentors`);
    for (const index of indexes) {
      const mentor = mentorDirectory.data[index];
      assert.ok(mentor && mentor.length >= 5, 'mentor rows carry name, focus, guidance, channel and type');
      assert.match(mentor[3], /^https:\/\//, 'mentor channels are https links');
    }
  }
  for (const [index, links] of Object.entries(mentorSocials)) {
    const mentor = mentorDirectory.data[Number(index)];
    assert.ok(mentor, 'social links only reference existing mentors');
    assert.ok(links.every(([, url]) => /^https:\/\//.test(url)));
  }
  assert.ok(mentorToolGuides.length >= 8);
});

test('video classroom, library and AI toolkit content is complete', () => {
  assert.equal(Object.keys(videoLibrary).length, 22);
  for (const pathway of paths) {
    const library = videoLibrary[pathway.id];
    assert.ok(library && library.courses.length >= 1, `${pathway.id} has video courses`);
    assert.ok(library.title && library.desc);
    for (const course of library.courses) {
      assert.ok(course.title && course.provider && course.summary);
      assert.ok(course.written, 'each video course is tied to written modules');
      assert.ok(Array.isArray(course.videos) && course.videos.length >= 1);
      for (const video of course.videos) {
        assert.ok(video.title, 'video rows carry a title');
        assert.ok(video.learn && video.focus && video.practice, 'video rows explain what to learn, watch for and practise');
      }
    }
  }
  assert.ok(resources.length >= 40);
  assert.ok(resources.every(resource => /^https:\/\//.test(resource[3])));
  assert.equal(aiTools.length, 8);
  assert.ok(Object.keys(additionalVideoResources).length >= 8);
});

test('practical laboratory, quiz bank and AI courses match the source file', () => {
  assert.equal(labs.length, 8);
  assert.equal(labGuides.length, 8);
  assert.equal(aiCourseModules.length, 8);
  assert.equal(quiz.length, 5);
  for (const question of quiz) {
    assert.equal(question.o.length, 4);
    assert.ok(Number.isInteger(question.a) && question.a >= 0 && question.a < 4);
    assert.ok(question.e.length > 20);
  }
  for (const [index, lab] of labs.entries()) {
    const guide = labGuides[index];
    assert.ok(guide.goal && guide.scenario);
    assert.ok(guide.steps.length >= 4, 'each laboratory has staged steps');
    assert.ok(guide.deliver.length >= 1 && guide.checks.length >= 1);
  }
});

test('career office pathways and weekly routines are intact', () => {
  assert.deepEqual(Object.keys(careerTracks), ['data', 'finance', 'development']);
  for (const track of Object.values(careerTracks)) {
    assert.ok(track.name && track.modules.length >= 5);
    for (const module of track.modules) {
      assert.ok(module.title && module.why && module.steps.length >= 4);
      assert.ok(module.deliverable && module.mistakes.length >= 1);
    }
  }
  assert.deepEqual(Object.keys(careerRoutineGuides), ['applications', 'connections', 'cv']);
  for (const routine of Object.values(careerRoutineGuides)) {
    assert.ok(routine.title && routine.steps.length >= 4 && routine.checklist.length >= 2);
  }
});
