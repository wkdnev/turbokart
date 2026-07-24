(function (root) {
  'use strict';
  const DB_NAME = 'turbo-kart-gp-course-store';
  const DB_VERSION = 1;

  function fallbackPackages() {
    try { const v = JSON.parse(localStorage.getItem(CourseCore.STORAGE_KEY) || '[]'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function openDb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('courses')) db.createObjectStore('courses', { keyPath: 'courseId' });
        if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Course database could not be opened.'));
    });
  }
  async function transaction(store, mode, action) {
    const db = await openDb();
    if (!db) return null;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode), os = tx.objectStore(store), req = action(os);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Course database operation failed.'));
      tx.oncomplete = () => db.close();
    });
  }

  root.CourseStore = {
    async listPackages() {
      try {
        const all = await transaction('courses', 'readonly', os => os.getAll());
        if (all && all.length) return all;
        const legacy = fallbackPackages();
        for (const pkg of legacy) await transaction('courses', 'readwrite', os => os.put(pkg));
        return legacy;
      }
      catch (e) { return fallbackPackages(); }
    },
    async putPackage(pkg) {
      if (!pkg || !pkg.courseId) throw new Error('Cannot store a course without an ID.');
      const result = await transaction('courses', 'readwrite', os => os.put(pkg));
      if (result == null) {
        const list = fallbackPackages(), i = list.findIndex(x => x.courseId === pkg.courseId);
        if (i >= 0) list[i] = pkg; else list.push(pkg);
        localStorage.setItem(CourseCore.STORAGE_KEY, JSON.stringify(list));
      }
      return pkg;
    },
    async removePackage(courseId) {
      const result = await transaction('courses', 'readwrite', os => os.delete(courseId));
      if (result == null) localStorage.setItem(CourseCore.STORAGE_KEY, JSON.stringify(fallbackPackages().filter(x => x.courseId !== courseId)));
    },
    async getDraft() {
      try {
        const row = await transaction('drafts', 'readonly', os => os.get('current'));
        if (row) return row.course;
        try { return JSON.parse(localStorage.getItem(CourseCore.DRAFT_KEY) || 'null'); } catch (_) { return null; }
      }
      catch (e) { try { return JSON.parse(localStorage.getItem(CourseCore.DRAFT_KEY) || 'null'); } catch (_) { return null; } }
    },
    async putDraft(course) {
      const result = await transaction('drafts', 'readwrite', os => os.put({ id: 'current', course }));
      if (result == null) localStorage.setItem(CourseCore.DRAFT_KEY, JSON.stringify(course));
      return course;
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
