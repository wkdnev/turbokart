'use strict';

// Data-only boundary between the standalone Course Designer and the game.
// Local packages are validated and converted; their contents are never run.
const COURSE_CATALOG = {
  entries: [], revision: 0, builtInCount: TRACKS.length,

  reload(packages) {
    this.entries = TRACKS.map((def, index) => ({ id: 'builtin.' + index, revision: 1, source: 'builtin', def }));
    if (typeof CourseCore !== 'undefined') {
      if (!packages) {
        packages = [];
        try { packages = JSON.parse(localStorage.getItem(CourseCore.STORAGE_KEY) || '[]'); } catch (e) {}
      }
      if (!Array.isArray(packages)) packages = [];
      for (const pkg of packages) {
        try {
          if (!CourseCore.validate(pkg).valid) continue;
          this.entries.push({ id: pkg.courseId, revision: pkg.revision || 1, source: 'local', title: pkg.title, package: pkg, def: CourseCore.toRuntimeDefinition(pkg) });
        } catch (e) { console.warn('[COURSE] skipped invalid local package', e); }
      }
    }
    this.revision++;
    return this.entries;
  },

  async reloadAsync() {
    if (typeof CourseStore === 'undefined') return this.reload();
    const packages = await CourseStore.listPackages();
    return this.reload(packages);
  },

  get(index) { return this.entries[index] || this.entries[0]; },
  count() { return this.entries.length; },
  identity(index) { const e = this.get(index); return e.source === 'builtin' ? e.id : e.id + '@' + e.revision; },

  async importText(text) {
    if (typeof CourseCore === 'undefined') throw new Error('Course format support is unavailable.');
    const pkg = CourseCore.safeParse(text);
    if (typeof CourseStore !== 'undefined') await CourseStore.putPackage(pkg);
    else {
      let list = [];
      try { list = JSON.parse(localStorage.getItem(CourseCore.STORAGE_KEY) || '[]'); } catch (e) {}
      if (!Array.isArray(list)) list = [];
      const existing = list.findIndex(x => x.courseId === pkg.courseId);
      if (existing >= 0) list[existing] = pkg; else list.push(pkg);
      localStorage.setItem(CourseCore.STORAGE_KEY, JSON.stringify(list));
    }
    await this.reloadAsync();
    return pkg;
  },

  openImporter() { const input = document.getElementById('courseImportFile'); if (input) input.click(); },

  async removeLocal(index) {
    const entry = this.get(index); if (!entry || entry.source !== 'local') return false;
    if (typeof CourseStore !== 'undefined') await CourseStore.removePackage(entry.id);
    else {
      let list = [];
      try { list = JSON.parse(localStorage.getItem(CourseCore.STORAGE_KEY) || '[]'); } catch (e) {}
      list = Array.isArray(list) ? list.filter(x => x.courseId !== entry.id) : [];
      localStorage.setItem(CourseCore.STORAGE_KEY, JSON.stringify(list));
    }
    await this.reloadAsync(); return true;
  },

  initImportUI() {
    const input = document.getElementById('courseImportFile'); if (!input) return;
    input.addEventListener('change', () => {
      const file = input.files && input.files[0]; input.value = ''; if (!file) return;
      if (file.size > CourseCore.LIMITS.maxPackageBytes) { Game.muteMsg = 'COURSE FILE TOO LARGE'; Game.muteMsgT = 3; return; }
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const pkg = await this.importText(reader.result); Game._trackPreview = null; Game._trackPreviewIdx = -1;
          Game.muteMsg = 'IMPORTED: ' + String(pkg.title || 'CUSTOM COURSE').toUpperCase(); Game.muteMsgT = 4; AUDIO.sfx('select');
        } catch (e) {
          console.warn('[COURSE] import failed', e); Game.muteMsg = 'COURSE IMPORT FAILED'; Game.muteMsgT = 4; AUDIO.sfx('hit');
        }
      };
      reader.readAsText(file);
    });
    try { const channel = new BroadcastChannel('turbo-kart-courses'); channel.onmessage = async () => { await this.reloadAsync(); Game._trackPreview = null; }; } catch (e) {}
  }
};

COURSE_CATALOG.reload();
COURSE_CATALOG.ready = COURSE_CATALOG.reloadAsync();
