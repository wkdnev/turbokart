'use strict';

const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const Core = require('../course-format/course-core.js');

(async () => {
  const values = new Map();
  const context = vm.createContext({
    console, CourseCore: Core,
    localStorage: {
      getItem: key => values.has(key) ? values.get(key) : null,
      setItem: (key, value) => values.set(key, String(value))
    }
  });
  vm.runInContext(fs.readFileSync('course-format/course-store.js', 'utf8'), context, { filename: 'course-store.js' });
  const store = context.CourseStore;
  assert.deepStrictEqual(Array.from(await store.listPackages()), []);
  const course = Core.newCourse({ title: 'STORAGE TEST' }), pkg = Core.createPackage(course);
  await store.putPackage(pkg);
  const packages = await store.listPackages();
  assert.strictEqual(packages.length, 1);
  assert.strictEqual(packages[0].courseId, course.id);
  await store.putDraft(course);
  assert.strictEqual((await store.getDraft()).title, 'STORAGE TEST');
  await store.removePackage(course.id);
  assert.strictEqual((await store.listPackages()).length, 0);
  console.log('PASS Course Designer local-storage fallback');
})().catch(error => { console.error(error); process.exitCode = 1; });
