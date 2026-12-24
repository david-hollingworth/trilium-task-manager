/*
 * Task Manager (v19) - a Trilium render-note dashboard.
 *
 * Copyright (C) 2026 David Hollingworth
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software under the GNU Affero General Public License,
 * version 3 or (at your option) any later version. It comes WITHOUT ANY
 * WARRANTY. See <https://www.gnu.org/licenses/>.
 *
 * This code was generated using AI (Anthropic's Claude).
 *
 * Install: put this in a note of type "JS Frontend", then point a Render Note
 * at it with  ~renderNote=<this note>  and give the Render Note the label  #tmRoot
 * Also give THIS note the label  #run=frontendStartup  so that today's day note
 * gets its "Tasks due" list even when the dashboard has not been opened.
 *
 * Day note: "Tasks due" (top) and "Task log" (created/completed that day) are each
 * a heading plus one bulleted list; "Tasks due" ends with a horizontal line.
 * Only those parts are ever rewritten.
 *
 * Data model: one text note per task (write what you like in its body).
 * Sub-tasks are child notes of their parent task. Details are labels:
 *   #tmRole=task  #tmStatus=open|progress|waiting|done (open = not started)  #tmWaiting="what it waits on"
 *   #tmBegun  (the day it was first set to In progress; kept while waiting)
 *   #tmStart  #tmDue  #tmCreated  #tmDone  (YYYY-MM-DD)   #tmPriority  #tmImpact  (1-5, 5 highest)
 *   #tmContext  #tmTag  (lowercase, one label each, repeatable)   #tmArchived
 *   #tmStar  (next action, shown as an arrow: one per parent; top-level tasks may each have one)
 *   Repeats: #tmRule (JSON), #tmSeq (which occurrence), #tmNext (the copy it created)
 *
 * Views: the filters (tab, several contexts and tags, each with any/all, priority and impact
 * compared with a level (= != > < >= <=), and a due-date filter:
 * between two dates, in the next N days/weeks/months, overdue, or no due date) can be saved as
 * named views. A view is a small note (#tmRole=view) in the Views book, beside the Tasks book, with its filters
 * as JSON in the body; #tmDefault marks the one the dashboard opens on.
 */
(function () {
  'use strict';

  /* ---- backend: serialised by runOnBackend, so it must be self-contained ---- */
  function BE(op, p) {
    p = p || {};
    const roots = api.getNotesWithLabel('tmRoot');
    if (!roots.length) return { error: 'noRoot' };
    const root = roots[0];

    function book() {
      let b = root.getChildNotes().find(c => c.getLabelValue('tmRole') === 'tasks');
      if (!b) {
        b = api.createNewNote({ parentNoteId: root.noteId, title: 'Tasks', content: '', type: 'book' }).note;
        b.setLabel('tmRole', 'tasks');
      }
      return b;
    }
    const isTask = n => n && n.getLabelValue('tmRole') === 'task';
    const kids = n => n.getChildNotes().filter(isTask);
    const statusOf = n => n.getLabelValue('tmStatus') || 'open';
    function below(n) {   // every descendant task that is not archived
      let out = [];
      kids(n).forEach(c => { if (!c.hasLabel('tmArchived')) out = out.concat([c], below(c)); });
      return out;
    }
    function parentTask(n) { return n.getParentNotes().find(isTask) || null; }
    function setStatus(n, status, today) {
      n.setLabel('tmStatus', status);
      if (status === 'done') n.setLabel('tmDone', today); else n.removeLabel('tmDone');
      if (status !== 'waiting') n.removeLabel('tmWaiting');
      if (status === 'progress' && !n.getLabelValue('tmBegun')) n.setLabel('tmBegun', today);
      if (status === 'open') n.removeLabel('tmBegun');
      if (status === 'done') n.removeLabel('tmStar');
    }
    // Mark a task as the next action. Among sub-tasks of one parent the star moves; returns the title it left.
    function setStar(n, on) {
      let from = '';
      if (!on) { n.removeLabel('tmStar'); return from; }
      const parent = parentTask(n);
      if (parent) kids(parent).forEach(c => { if (c.noteId !== n.noteId && c.hasLabel('tmStar')) { c.removeLabel('tmStar'); from = c.title; } });
      n.setLabel('tmStar', '1');
      return from;
    }
    // Where a task goes back to after waiting or being reopened.
    const resumeState = n => n.getLabelValue('tmBegun') ? 'progress' : 'open';
    // Work on a sub-task means its parents have begun. A waiting parent stays waiting but remembers it.
    function startAbove(n, today) {
      let count = 0;
      for (let q = parentTask(n); q; q = parentTask(q)) {
        const s = statusOf(q);
        if (s === 'open') { setStatus(q, 'progress', today); count++; }
        else if (s === 'waiting' && !q.getLabelValue('tmBegun')) q.setLabel('tmBegun', today);
      }
      return count;
    }
    // A finished parent cannot hold unfinished work, so reopen any done ancestors.
    function reopenAbove(n, today) {
      let q = parentTask(n), count = 0;
      while (q) {
        if (statusOf(q) === 'done') { setStatus(q, resumeState(q), today); count++; }
        q = parentTask(q);
      }
      return count;
    }
    function setMany(n, name, values) {
      n.removeLabel(name);
      Array.from(new Set(values.map(v => String(v).trim().toLowerCase()).filter(Boolean))).forEach(v => n.addLabel(name, v));
    }

    /* Repeat rules. Dates are YYYY-MM-DD, worked in UTC; weekdays count Monday = 0. */
    const D = s => new Date(s + 'T00:00:00Z');
    const S = d => d.toISOString().slice(0, 10);
    const plus = (s, days) => S(new Date(D(s).getTime() + days * 86400000));
    const gap = (a, b) => Math.round((D(b) - D(a)) / 86400000);
    const wd = s => (D(s).getUTCDay() + 6) % 7;
    function inMonth(s, months, pick) {   // a day in the month `months` after that of s
      const d = D(s), first = S(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1)));
      const len = new Date(Date.UTC(D(first).getUTCFullYear(), D(first).getUTCMonth() + 1, 0)).getUTCDate();
      return plus(first, pick(first, len) - 1);
    }
    const onDay = day => (first, len) => Math.min(day, len);
    const onNth = (nth, day) => (first, len) => nth < 0
      ? len - (wd(plus(first, len - 1)) - day + 7) % 7
      : 1 + (day - wd(first) + 7) % 7 + (nth - 1) * 7;
    // The date after this one. Fixed schedules skip anything already past.
    function nextDate(r, due, done, today) {
      const every = Math.max(1, r.every || 1);
      if (r.from === 'done') {
        if (r.unit === 'days') return plus(done, every);
        if (r.unit === 'weeks') return plus(done, 7 * every);
        return inMonth(done, every * (r.unit === 'years' ? 12 : 1), onDay(D(done).getUTCDate()));
      }
      const after = due > today ? due : today;
      if (r.unit === 'days') { let d = due; do d = plus(d, every); while (d <= after); return d; }
      if (r.unit === 'weeks') {
        const days = r.days && r.days.length ? r.days : [wd(due)];
        const monday = plus(due, -wd(due));
        for (let d = plus(after, 1); ; d = plus(d, 1)) {
          if (days.includes(wd(d)) && (gap(monday, plus(d, -wd(d))) / 7) % every === 0) return d;
        }
      }
      const step = every * (r.unit === 'years' ? 12 : 1);
      const pick = r.unit === 'months' && r.monthly === 'nth' ? onNth(r.nth, r.wd) : onDay(r.day || D(due).getUTCDate());
      for (let k = 1; ; k++) { const d = inMonth(due, k * step, pick); if (d > after) return d; }
    }
    // The first date on or after `from` that fits a weekday pattern.
    function firstFit(r, from) {
      if (r.from !== 'due') return from;
      if (r.unit === 'weeks' && r.days.length) { let d = from; while (!r.days.includes(wd(d))) d = plus(d, 1); return d; }
      if (r.unit === 'months' && r.monthly === 'nth') {
        const d = inMonth(from, 0, onNth(r.nth, r.wd));
        return d >= from ? d : inMonth(from, 1, onNth(r.nth, r.wd));
      }
      return from;
    }
    const ruleOf = n => { try { return JSON.parse(n.getLabelValue('tmRule')) || null; } catch (e) { return null; } };
    const superseded = n => !!(n.getLabelValue('tmNext') && api.getNote(n.getLabelValue('tmNext')));

    // A fresh, open copy of a task and its sub-tasks, with dates moved along by `shift` days.
    function copy(src, parent, due, shift, today) {
      const start = src.getLabelValue('tmStart');
      const n = api.createNewNote({ parentNoteId: parent.noteId, title: src.title, content: src.getContent() || '', type: 'text' }).note;
      n.setLabel('tmRole', 'task'); n.setLabel('tmStatus', 'open'); n.setLabel('tmCreated', today);
      n.setLabel('tmAuto', '1'); n.setLabel('iconClass', 'bx bx-task');
      if (due) n.setLabel('tmDue', due);
      if (start) n.setLabel('tmStart', plus(start, shift));
      ['tmPriority', 'tmImpact', 'tmRule', 'tmSeq'].forEach(k => { const v = src.getLabelValue(k); if (v) n.setLabel(k, v); });
      ['tmContext', 'tmTag'].forEach(k => src.getOwnedLabels(k).forEach(l => n.addLabel(k, l.value)));
      kids(src).filter(c => !c.hasLabel('tmArchived') && !superseded(c)).forEach(c => {
        const d = c.getLabelValue('tmDue');
        copy(c, n, d ? plus(d, shift) : '', shift, today);
      });
      return n;
    }
    // Called when a task is completed in its own right: creates the next occurrence, once.
    function repeat(n, today) {
      const r = ruleOf(n), due = n.getLabelValue('tmDue');
      if (!r || !due || superseded(n)) return {};
      const seq = Number(n.getLabelValue('tmSeq')) || 1;
      if (r.count && seq >= r.count) return { ended: true };
      const next = nextDate(r, due, n.getLabelValue('tmDone') || today, today);
      if (r.until && next > r.until) return { ended: true };
      const made = copy(n, parentTask(n) || book(), next, gap(due, next), today);
      made.setLabel('tmSeq', String(seq + 1));
      n.setLabel('tmNext', made.noteId);
      reopenAbove(made, today);
      return { next: next };
    }

    function collect() {
      const tasks = [];
      const walk = (n, parentId) => kids(n).forEach(c => {
        const many = name => {
          const raw = c.getOwnedLabels(name).map(l => l.value);
          const clean = Array.from(new Set(raw.map(v => String(v).trim().toLowerCase()).filter(Boolean)));
          if (clean.join('\n') !== raw.join('\n')) setMany(c, name, clean);   // tidy up anything saved by v1
          return clean;
        };
        tasks.push({
          id: c.noteId, parent: parentId, title: c.title, status: statusOf(c), begun: c.getLabelValue('tmBegun') || '',
          waiting: c.getLabelValue('tmWaiting') || '', start: c.getLabelValue('tmStart') || '', due: c.getLabelValue('tmDue') || '',
          priority: Number(c.getLabelValue('tmPriority')) || 3, impact: Number(c.getLabelValue('tmImpact')) || 3,
          created: c.getLabelValue('tmCreated') || '', done: c.getLabelValue('tmDone') || '',
          archived: c.hasLabel('tmArchived'), star: c.hasLabel('tmStar') && statusOf(c) !== 'done', contexts: many('tmContext'), tags: many('tmTag'),
          rule: ruleOf(c), seq: Number(c.getLabelValue('tmSeq')) || 1, auto: c.hasLabel('tmAuto')
        });
        walk(c, c.noteId);
      });
      walk(book(), null);
      return tasks;
    }
    // Saved views are small notes (tmRole=view) in the Views book; the filters are JSON in the body.
    function viewBook() {   // made when first needed
      let b = root.getChildNotes().find(c => c.getLabelValue('tmRole') === 'views');
      if (!b) {
        b = api.createNewNote({ parentNoteId: root.noteId, title: 'Views', content: '', type: 'book' }).note;
        b.setLabel('tmRole', 'views');
        b.setLabel('iconClass', 'bx bx-filter-alt');
      }
      return b;
    }
    function viewNotes() {
      const viewsIn = b => b ? b.getChildNotes().filter(c => c.getLabelValue('tmRole') === 'view') : [];
      // Up to v14 views were kept among the tasks. Move any found there: added to the new place first, so none can be lost.
      viewsIn(book()).forEach(v => {
        api.ensureNoteIsPresentInParent(v.noteId, viewBook().noteId, '');
        api.ensureNoteIsAbsentFromParent(v.noteId, book().noteId);
      });
      const all = viewsIn(root.getChildNotes().find(c => c.getLabelValue('tmRole') === 'views')).concat(viewsIn(book()));
      return all.filter((v, i) => all.findIndex(x => x.noteId === v.noteId) === i);
    }
    function views() {
      return viewNotes().map(c => {
        let def = {};
        try { def = JSON.parse(c.getContent() || '{}') || {}; } catch (e) { /* unreadable: opens with no filters */ }
        return { id: c.noteId, name: c.title, def: def, isDefault: c.hasLabel('tmDefault') };
      }).sort((a, b) => a.name.localeCompare(b.name));
    }
    const viewNote = id => { const v = id ? api.getNote(id) : null; return v && v.getLabelValue('tmRole') === 'view' ? v : null; };
    if (op === 'load') return { rootId: root.noteId, tasks: collect(), views: views() };
    if (op === 'saveView') {
      const name = String(p.name || '').trim().slice(0, 100);
      if (!name) return { error: 'name' };
      let v = viewNote(p.id);
      if (p.id && !v) return { error: 'gone' };
      if (views().some(x => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) return { error: 'exists' };
      const body = JSON.stringify(p.def || {});
      if (body.length > 5000) return { error: 'too big' };
      if (!v) {
        v = api.createNewNote({ parentNoteId: viewBook().noteId, title: name, content: body, type: 'code', mime: 'application/json' }).note;
        v.setLabel('tmRole', 'view');
        v.setLabel('iconClass', 'bx bx-filter-alt');
      } else {
        if (v.title !== name) { v.title = name; v.save(); }
        v.setContent(body);
      }
      return { ok: true, id: v.noteId };
    }
    if (op === 'deleteView') {
      const v = viewNote(p.id);
      if (!v) return { error: 'gone' };
      v.deleteNote();
      return { ok: true };
    }
    if (op === 'setDefaultView') {
      const v = p.id ? viewNote(p.id) : null;
      if (p.id && !v) return { error: 'gone' };
      views().forEach(x => { const n = api.getNote(x.id); if (n && n.hasLabel('tmDefault')) n.removeLabel('tmDefault'); });
      if (v) v.setLabel('tmDefault', '1');
      return { ok: true };
    }

    if (op === 'journal') {
      const tasks = collect();
      const byId = new Map(tasks.map(t => [t.id, t]));
      const hidden = t => { for (let x = t; x; x = byId.get(x.parent)) if (x.archived) return true; return false; };
      const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const link = t => '<a class="reference-link" href="#root/' + t.id + '">' + esc(t.title) + '</a>';
      const group = (label, items) => items.length ? '<li>' + label + '<ul>' + items.map(x => '<li>' + x + '</li>').join('') + '</ul></li>' : '';
      const days = d => Math.round((Date.parse(d) - Date.parse(p.today)) / 86400000);
      const rank = (a, b) => a.due.localeCompare(b.due) || b.priority * b.impact - a.priority * a.impact || a.title.localeCompare(b.title);

      // P and I badges, in the dashboard's colours (level 1 to 5).
      const LV = [['#2e9e57', '#ffffff'], ['#8bc34a', '#14240a'], ['#f5c518', '#2b2200'], ['#f08a24', '#2b1500'], ['#d9363e', '#ffffff']];
      const badge = (letter, v) => { const c = LV[v - 1] || LV[2]; return '<span style="background-color:' + c[0] + ';color:' + c[1] + ';"><strong>&nbsp;' + letter + v + '&nbsp;</strong></span>'; };
      const live = tasks.filter(t => t.due && t.status !== 'done' && !hidden(t)).sort(rank);
      const bands = [['Overdue', -Infinity, -1], ['Today', 0, 0], ['Tomorrow', 1, 1], ['Within 3 days', 2, 3], ['Within 7 days', 4, 7]];
      const dueList = bands.map(b => group(b[0], live.filter(t => days(t.due) >= b[1] && days(t.due) <= b[2]).map(t =>
        link(t) + ' ' + badge('P', t.priority) + ' ' + badge('I', t.impact) + (days(t.due) === 0 || days(t.due) === 1 ? '' : ' (' + t.due.split('-').reverse().join('/') + ')') +
        (t.status === 'waiting' ? ', waiting on: ' + esc(t.waiting || 'not said') : '')))).join('');
      const logList = group('Completed', tasks.filter(t => t.done === p.today && t.status === 'done').map(link)) +
        group('Created', tasks.filter(t => t.created === p.today && !t.auto).map(link));

      let note = api.getNotesWithLabel('dateNote', p.today)[0] || null;
      if (!note) {
        if (!p.create || !logList) return { ok: true, wrote: false };
        note = api.getDayNote(p.today);
      }

      // Finds "<h3>heading</h3>" and the one list straight after it (lists nest, so count depth).
      function find(html, heading) {
        const m = new RegExp('<h3[^>]*>(?:\\s|&nbsp;)*' + heading + '(?:\\s|&nbsp;)*</h3>', 'i').exec(html);
        if (!m) return null;
        const start = m.index;
        let end = start + m[0].length;
        const first = /^\s*<ul[\s>]/i.exec(html.slice(end));
        if (first) {
          const tag = /<(\/?)ul(?=[\s>])[^>]*>/gi;
          tag.lastIndex = end;
          let depth = 0, t;
          while ((t = tag.exec(html))) {
            depth += t[1] ? -1 : 1;
            if (!depth) { end = tag.lastIndex; break; }
          }
        }
        const rule = /^\s*<hr\b[^>]*>/i.exec(html.slice(end));
        if (rule && heading === 'Tasks due') end += rule[0].length;
        return { start: start, end: end };
      }
      // The editor adds attributes and spacing of its own, so compare words and links only.
      const gist = h => (/<hr\b/i.test(h) ? 'line|' : '') + (h.match(/#root\/[\w\/]+/g) || []).map(x => x.split('/').pop()).join() + '|' +
        h.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, '').replace(/&quot;|&#34;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, '');
      function put(html, heading, list, atTop) {
        const block = list ? '<h3>' + heading + '</h3><ul>' + list + '</ul>' + (atTop ? '<hr>' : '') : '';
        const at = find(html, heading);
        if (at) return gist(html.slice(at.start, at.end)) === gist(block) ? html : html.slice(0, at.start) + block + html.slice(at.end);
        if (!block) return html;
        return atTop ? block + html : html + block;
      }

      const before = String(note.getContent() || '');
      const after = put(put(before, 'Tasks due', dueList, true), 'Task log', logList, false);
      if (after !== before) note.setContent(after);
      return { ok: true, wrote: after !== before };
    }

    let n = p.id ? api.getNote(p.id) : null;
    if (p.id && !isTask(n)) return { error: 'gone' };

    if (op === 'save') {
      const d = p.data;
      const fresh = !n;
      if (fresh) {
        const parent = p.parentId ? api.getNote(p.parentId) : book();
        if (!parent) return { error: 'gone' };
        n = api.createNewNote({ parentNoteId: parent.noteId, title: d.title, content: '', type: 'text' }).note;
        n.setLabel('tmRole', 'task');
        n.setLabel('tmCreated', p.today);
        n.setLabel('iconClass', 'bx bx-task');
      } else if (n.title !== d.title) { n.title = d.title; n.save(); }
      const was = fresh ? null : statusOf(n);
      let closed = 0, reopened = 0;
      if (was !== d.status) {
        if (d.status === 'done') {
          below(n).filter(c => statusOf(c) !== 'done').forEach(c => { setStatus(c, 'done', p.today); closed++; });
        }
        setStatus(n, d.status, p.today);
      }
      const oldRule = fresh ? null : ruleOf(n), oldDue = fresh ? '' : (n.getLabelValue('tmDue') || '');
      const start = d.start || '';
      let due = d.due, moved = '';
      if (d.status === 'waiting') n.setLabel('tmWaiting', d.waiting);
      if (d.status !== 'done') reopened = reopenAbove(n, p.today);
      const begunAbove = was !== d.status && (d.status === 'progress' || d.status === 'done') ? startAbove(n, p.today) : 0;
      if (d.rule) {
        const rule = Object.assign({}, d.rule);
        const shape = x => x ? JSON.stringify([x.unit, x.from, x.days, x.monthly, x.nth, x.wd]) : '';
        if (shape(oldRule) !== shape(rule)) {
          const fit = firstFit(rule, due || (start > p.today ? start : p.today));
          if (fit !== due) { due = fit; moved = fit; }
        }
        rule.day = oldRule && oldRule.day && due === oldDue ? oldRule.day : D(due).getUTCDate();
        n.setLabel('tmRule', JSON.stringify(rule));
        if (!n.getLabelValue('tmSeq')) n.setLabel('tmSeq', '1');
      } else n.removeLabel('tmRule');
      if (start) n.setLabel('tmStart', start); else n.removeLabel('tmStart');
      if (due) n.setLabel('tmDue', due); else n.removeLabel('tmDue');
      n.setLabel('tmPriority', String(d.priority));
      n.setLabel('tmImpact', String(d.impact));
      setMany(n, 'tmContext', d.contexts);
      setMany(n, 'tmTag', d.tags);
      const starFrom = d.status !== 'done' ? setStar(n, !!d.star) : '';
      const rep = was !== 'done' && d.status === 'done' ? repeat(n, p.today) : {};
      return Object.assign({ ok: true, id: n.noteId, closed: closed, reopened: reopened, moved: moved, starFrom: starFrom, begunAbove: begunAbove }, rep);
    }

    if (op === 'complete') {
      const open = below(n).filter(c => statusOf(c) !== 'done');
      const was = statusOf(n);
      open.concat([n]).forEach(c => setStatus(c, 'done', p.today));
      return Object.assign({ ok: true, closed: open.length, begunAbove: startAbove(n, p.today) }, was === 'done' ? {} : repeat(n, p.today));
    }
    if (op === 'star') {
      if (statusOf(n) === 'done') return { error: 'done' };
      return { ok: true, starFrom: setStar(n, p.on) };
    }
    if (op === 'start') {   // the row's Start and Resume buttons
      const s = statusOf(n);
      if (s === 'done') return { error: 'done' };
      setStatus(n, s === 'waiting' ? resumeState(n) : 'progress', p.today);
      const now = statusOf(n);
      return { ok: true, status: now, begunAbove: now === 'progress' ? startAbove(n, p.today) : 0 };
    }
    if (op === 'reopen') {
      setStatus(n, resumeState(n), p.today);
      return { ok: true, reopened: reopenAbove(n, p.today) };
    }
    if (op === 'archive') {
      if (p.on) { n.setLabel('tmArchived', '1'); n.removeLabel('tmStar'); } else n.removeLabel('tmArchived');
      return { ok: true };
    }
    if (op === 'delete') { n.deleteNote(); return { ok: true }; }
    return { error: 'unknown' };
  }

  const CSS = `
.tm{color:var(--main-text-color,inherit);max-width:1100px;margin:0 auto;padding:6px 2px 24px;container-type:inline-size}
.tm *{box-sizing:border-box}
.tm h2{margin:0 10px 0 0;font-size:1.3em}
.tm h3{margin:18px 0 6px;font-size:1.05em}
.tm-head,.tm-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0}
.tm-sp{flex:1}
.tm-btn{border:1px solid var(--main-border-color,#8886);background:transparent;color:inherit;padding:4px 11px;border-radius:6px;cursor:pointer;font:inherit}
.tm-btn:hover{background:#8883}
.tm-btn.primary,.tm-btn.sel{background:#2f7dd1;color:#fff;border-color:transparent}
.tm-btn.add{background:#2e9e57;color:#fff;border-color:transparent}
.tm-btn.add:hover{background:#278a4b}
.tm-btn.danger{border-color:#c0392b88;color:#d9534f}
.tm-btn.small{padding:1px 8px;font-size:.82em}
.tm input,.tm select{background:var(--input-background-color,transparent);color:inherit;border:1px solid var(--main-border-color,#8886);border-radius:6px;padding:5px 8px;font:inherit}
.tm option{background:var(--main-background-color,#fff);color:var(--main-text-color,#000)}
.tm label{display:flex;flex-direction:column;gap:2px;font-size:.82em;color:var(--muted-text-color,#888)}
.tm-grow{flex:1;min-width:200px}
.tm-pickers{align-items:flex-start}
.tm input.tm-num{width:6em}
.tm-picker{display:flex;flex-direction:column;gap:3px}
.tm-chosen{display:flex;gap:4px;flex-wrap:wrap}
.tm-x{background:none;border:0;color:inherit;cursor:pointer;padding:0 0 0 5px;font:inherit}
.tm-x:hover{color:#d9534f}
.tm-pickbox{position:relative}
.tm-pickbox input{width:100%}
.tm-suggest{position:absolute;left:0;right:0;top:100%;z-index:10;max-height:180px;overflow:auto;border:1px solid var(--main-border-color,#8886);border-radius:8px;background:var(--main-background-color,#fff);padding:3px}
.tm-opt{display:block;width:100%;text-align:left;background:none;border:0;color:inherit;font:inherit;padding:3px 8px;border-radius:6px;cursor:pointer}
.tm-opt:hover{background:#8883}
.tm-opt.sel{background:#2f7dd1;color:#fff}
.tm-panel{border:1px solid var(--main-border-color,#8886);border-radius:10px;padding:10px 14px;margin:12px 0;background:#8881}
.tm-panel h3{margin:0 0 6px}
.tm-duebox.closed h3{margin:0}
.tm-duehead{display:flex;flex-wrap:wrap;gap:8px;align-items:center;width:100%;background:none;border:0;padding:0;color:inherit;font:inherit;text-align:left;cursor:pointer}
.tm-arrow{display:inline-block;width:1em;font-size:1.3em;line-height:1;text-align:center}
.tm-count{font-size:.75em;font-weight:600;border:1px solid #8884;border-radius:6px;padding:0 7px;background:#8881}
.tm-count.overdue{background:#d9534f2b;border-color:#d9534f88}
.tm-count.today,.tm-count.tomorrow{background:#e0a8002e;border-color:#e0a80099}
.tm-panel.warn{border-color:#e0a80099;background:#e0a8002e}
.tm-due{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px}
.tm-band{border:1px solid #8884;border-radius:8px;padding:6px 10px;background:#8881}
.tm-band b{display:block;font-size:.85em;margin-bottom:2px}
.tm .tm-band ul{list-style:disc;margin:0;padding-left:1.1em}
.tm .tm-band li{margin:4px 0;line-height:1.3}
.tm .tm-band li .tm-link{display:inline-block;vertical-align:top;width:100%;line-height:inherit}
.tm-band.overdue{background:#d9534f2b;border-color:#d9534f88}
.tm-band.today,.tm-band.tomorrow{background:#e0a8002e;border-color:#e0a80099}
.tm-link{background:none;border:0;padding:0;color:inherit;cursor:pointer;font:inherit;text-align:left}
.tm-link:hover{color:#2f7dd1}
.tm-task{display:flex;gap:8px;align-items:center;border:1px solid #8884;border-radius:8px;padding:6px 10px;margin:4px 0;background:#8881}
.tm-task.begun{background:#8e6fd826;border-color:#8e6fd899}
.tm-chip.begun{background:#8e6fd84d}
.tm-task.waiting{background:#78a0c426;border-color:#78a0c477}
.tm-task.done{background:#2e9e5b1f;border-color:#2e9e5b66}
.tm-task.done .tm-title{text-decoration:line-through;opacity:.7}
.tm-task.context{opacity:.55}
.tm-tick{width:22px;height:22px;flex:none;border-radius:6px;border:2px solid #8888;background:transparent;color:#fff;cursor:pointer;padding:0;line-height:1;font-weight:700}
.tm-fold{flex:none;background:none;border:0;padding:0;margin:0 -4px 0 -4px;color:inherit;cursor:pointer}
.tm-fold.gap{visibility:hidden}
.tm-foldall{display:flex;gap:6px;justify-content:flex-end;margin:0 0 6px}
.tm-star{flex:none;background:none;border:0;padding:0 2px;font-size:1.25em;line-height:1;color:#8888;cursor:pointer}
.tm-star.gap{visibility:hidden}
.tm-form .tm-check{align-self:flex-end;padding-bottom:6px}
.tm-star:hover{color:#35c46f}
.tm-star.on{color:#35c46f}
.tm-tick:hover{border-color:#2e9e5b}
.tm-task.done .tm-tick{background:#2e9e5b;border-color:#2e9e5b}
.tm-main{flex:1;min-width:0}
.tm-title{font-weight:600}
.tm-meta{display:flex;gap:6px;flex-wrap:wrap;font-size:.8em;color:var(--muted-text-color,#888);margin-top:2px}
.tm-chip{border-radius:6px;padding:0 6px;background:#8882}
.tm-chip.late{background:#d9534f33;color:#d9534f;font-weight:600}
.tm-chip.soon{background:#e0a80033}
.tm-acts{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}
.tm-note{color:var(--muted-text-color,#888);font-size:.85em}
.tm-error{border:1px solid #d9534f88;background:#d9534f2b;border-radius:8px;padding:6px 10px;margin:6px 0;white-space:pre-wrap;user-select:text}
.tm-lv{border-radius:6px;padding:0 6px;font-weight:700}
.tm .tm-lv1{background:#2e9e57;color:#fff}
.tm .tm-lv2{background:#8bc34a;color:#14240a}
.tm .tm-lv3{background:#f5c518;color:#2b2200}
.tm .tm-lv4{background:#f08a24;color:#2b1500}
.tm .tm-lv5{background:#d9363e;color:#fff}
.tm select.tm-lv{padding:5px 8px}
.tm-when{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.tm-tagbox{position:relative}
.tm-tagpanel{position:absolute;z-index:20;top:calc(100% + 4px);left:0;width:260px;max-width:85vw;border:1px solid var(--main-border-color,#8886);border-radius:10px;background:var(--main-background-color,#fff);padding:8px;box-shadow:0 6px 20px #0004}
.tm-tagpanel[hidden]{display:none}
.tm-taglist{max-height:240px;overflow:auto}
.tm .tm-check{display:flex;flex-direction:row;align-items:center;gap:8px;padding:3px 4px;border-radius:6px;cursor:pointer;color:inherit;font-size:1em}
.tm .tm-check:hover{background:#8883}
.tm .tm-check input{width:auto;margin:0}
.tm-seg{display:flex;gap:4px;margin:8px 0 2px;flex-wrap:wrap;align-items:center}
.tm-bad{color:#d9534f}
@container (max-width:600px){.tm-task{flex-wrap:wrap}.tm-acts{width:100%}.tm-task{margin-left:0!important}}
`;

  /* ---- helpers ---- */
  const host = (typeof api !== 'undefined' && api && api.$container) ? api.$container[0] : null;
  const be = (op, payload) => api.runOnBackend(BE, [op, payload || {}]);
  function h(tag, attrs) {
    const el = document.createElement(tag);
    for (const k in (attrs || {})) {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (let i = 2; i < arguments.length; i++) {
      const c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return el;
  }
  const pad = x => String(x).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => iso(new Date());
  const daysUntil = s => Math.round((Date.parse(s) - Date.parse(today())) / 86400000);
  const nice = s => new Date(s + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: s.slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric' });
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const NTHS = [[1, 'first'], [2, 'second'], [3, 'third'], [4, 'fourth'], [-1, 'last']];
  const weekdayOf = s => (new Date(s + 'T12:00:00').getDay() + 6) % 7;
  function describe(r) {
    const unit = r.unit.replace(/s$/, '');
    let text = r.every > 1 ? 'every ' + r.every + ' ' + r.unit : 'every ' + unit;
    if (r.from === 'done') text += ' after completion';
    else if (r.unit === 'weeks' && r.days.length) text += ' on ' + r.days.map(d => DAYS[d]).join(', ');
    else if (r.unit === 'months' && r.monthly === 'nth') text += ' on the ' + NTHS.find(x => x[0] === r.nth)[1] + ' ' + DAY_NAMES[r.wd];
    if (r.until) text += ', until ' + nice(r.until);
    if (r.count) text += ', ' + r.count + ' times';
    return text;
  }
  // Form fields <-> stored rule.
  function toFields(r, due) {
    const day = due || today();
    return { unit: r ? r.unit : '', every: r ? r.every : 1, from: r ? r.from : 'due', days: r && r.days ? r.days.slice() : [],
      monthly: r && r.monthly || 'day', nth: r && r.nth || Math.min(4, Math.ceil(Number(day.slice(8)) / 7)), wd: r && r.wd !== undefined ? r.wd : weekdayOf(day),
      end: r && r.until ? 'until' : r && r.count ? 'count' : 'never', until: r && r.until || '', count: r && r.count || 10 };
  }
  function toRule(x) {
    if (!x.unit) return null;
    const fixed = x.from === 'due';
    return { unit: x.unit, every: Math.max(1, Math.floor(Number(x.every)) || 1), from: x.from,
      days: fixed && x.unit === 'weeks' ? x.days.slice().sort() : [],
      monthly: fixed && x.unit === 'months' ? x.monthly : 'day',
      nth: fixed && x.unit === 'months' && x.monthly === 'nth' ? Number(x.nth) : 0,
      wd: fixed && x.unit === 'months' && x.monthly === 'nth' ? Number(x.wd) : 0,
      until: x.end === 'until' ? x.until : '', count: x.end === 'count' ? Math.max(1, Math.floor(Number(x.count)) || 1) : 0 };
  }
  const BANDS = [
    { key: 'overdue', label: 'Overdue', test: n => n < 0 },
    { key: 'today', label: 'Today', test: n => n === 0 },
    { key: 'tomorrow', label: 'Tomorrow', test: n => n === 1 },
    { key: 'three', label: 'Within 3 days', test: n => n >= 2 && n <= 3 },
    { key: 'seven', label: 'Within 7 days', test: n => n >= 4 && n <= 7 }
  ];

  // Brings today's day note up to date. A failure here never loses the task itself.
  async function journal(create) {
    try {
      const r = await be('journal', { today: today(), create: create });
      return r && r.ok ? '' : 'The day note was not updated (' + (r && r.error) + ').';
    } catch (e) {
      console.error(e); return 'The day note was not updated: ' + (e && e.message || e);
    }
  }

  // Run at Trilium startup there is no dashboard to draw: just keep today's note current.
  // Checking every minute catches a day note made later on, and the change of date.
  if (!host) {
    journal(false);
    setInterval(() => journal(false), 60000);
    return;
  }

  const state = { tasks: [], byId: new Map(), view: 'open', contexts: [], contextMode: 'any', tags: [], tagMode: 'any', star: false, stall: null, openPanel: '', due: { kind: 'any', from: '', to: '', n: 7, unit: 'days' }, pri: { op: '', v: 3 }, imp: { op: '', v: 3 }, search: '', views: [], viewId: '', viewForm: null, booted: false, form: null, ask: null, msg: '', rootId: null, error: null, loading: true, quick: '' };
  let root;

  async function load() {
    const r = await be('load');
    state.loading = false;
    if (r.error) { state.error = r.error; return; }
    state.error = null; state.rootId = r.rootId; state.tasks = r.tasks; state.views = r.views || [];
    state.byId = new Map(r.tasks.map(t => [t.id, t]));
    if (state.viewId && !state.views.some(v => v.id === state.viewId)) state.viewId = '';
    if (!state.booted) {   // the first load only: open on the default view, if there is one
      state.booted = true;
      const first = state.views.find(v => v.isDefault);
      if (first) applyView(first);
    }
  }
  async function act(op, payload, after) {
    const before = state.tasks;
    try {
      const r = await be(op, Object.assign({ today: today() }, payload));
      if (r.error) state.msg = r.error === 'gone' ? 'That task no longer exists.' : 'Something went wrong (' + r.error + ').';
      else {
        state.msg = after ? after(r) : '';
        const note = await journal(true);
        if (note) state.msg = (state.msg + ' ' + note).trim();
      }
      await load();
      noteStall(before);
    } catch (e) {
      console.error(e); state.msg = 'Error: ' + (e && e.message || e);
    }
    render();
  }
  // When a starred sub-task is finished, archived or deleted and work remains beside it, ask for the next one.
  const candidates = id => childrenOf(id).filter(c => c.status !== 'done' && !hidden(c)).sort(order);
  const needsStar = id => { const q = state.byId.get(id), c = q && q.status !== 'done' ? candidates(id) : []; return c.length > 0 && !c.some(x => x.star); };
  function noteStall(before) {
    before.forEach(b => {
      if (!b.star || !b.parent) return;
      const now = state.byId.get(b.id);
      if ((!now || now.status === 'done' || now.archived) && needsStar(b.parent)) state.stall = b.parent;
    });
  }
  const begunMsg = r => r.begunAbove ? 'Marked ' + plural(r.begunAbove, 'parent task') + ' as In progress.' : '';
  const start = t => act('start', { id: t.id }, r => ((t.status === 'waiting' ? 'Resumed "' + t.title + '": ' + (r.status === 'progress' ? 'In progress' : 'Not started') + '. ' : 'Started "' + t.title + '". ') + begunMsg(r)).trim());
  const starMsg = r => r.starFrom ? 'The next action was "' + r.starFrom + '"; the arrow has moved here.' : '';
  const star = (t, on) => act('star', { id: t.id, on: on }, starMsg);
  function stallPanel() {
    if (!state.stall || !needsStar(state.stall)) { state.stall = null; return null; }
    return h('div', { class: 'tm-panel tm-stall' },
      h('div', {}, '"' + state.byId.get(state.stall).title + '" has no next action. Choose one:'),
      h('div', { class: 'tm-row' },
        ...candidates(state.stall).map(c => h('button', { class: 'tm-btn', onclick: () => star(c, true) }, '➤ ' + c.title + (c.status === 'waiting' ? ' (waiting)' : c.status === 'progress' ? ' (in progress)' : ''))),
        h('button', { class: 'tm-btn small', onclick: () => { state.stall = null; render(); } }, 'Not now')));
  }
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const reopenedMsg = r => r.reopened ? 'Reopened ' + plural(r.reopened, 'parent task') + ', since there is unfinished work under it.' : '';

  const repeatMsg = r => r.next ? 'Next one due ' + nice(r.next) + '.' : r.ended ? 'That was the last in the series.' : '';
  const childrenOf = id => state.tasks.filter(t => t.parent === id);
  function descendants(id) {
    let out = [];
    childrenOf(id).forEach(c => { if (!c.archived) out = out.concat([c], descendants(c.id)); });
    return out;
  }
  const hidden = t => { for (let x = t; x; x = state.byId.get(x.parent)) if (x.archived) return true; return false; };
  const order = (a, b) => (a.status === 'done') - (b.status === 'done') ||
    (a.status === 'done' ? b.done.localeCompare(a.done) : 0) ||
    (a.due || '9999').localeCompare(b.due || '9999') ||
    b.priority * b.impact - a.priority * a.impact || a.title.localeCompare(b.title);

  /* ---- filters and saved views ---- */
  // Active: in progress, or not started but free to start. The start day itself counts, and so does having no start date.
  // A sub-task with no start date of its own goes by the nearest task above it that has one.
  const startOf = t => { for (let x = t; x; x = state.byId.get(x.parent)) { if (x.begun) return ''; if (x.start) return x.start; } return ''; };
  const isActive = t => t.status === 'progress' || (t.status === 'open' && startOf(t) <= today());
  const TABS = ['open', 'active', 'progress', 'waiting', 'done', 'archived'];
  const DUE_KINDS = ['any', 'overdue', 'between', 'next', 'none'];
  const UNITS = ['days', 'weeks', 'months'];
  const OPS = [['', 'any'], ['=', '='], ['!=', '≠'], ['>', '>'], ['<', '<'], ['>=', '≥'], ['<=', '≤']];
  const level = x => { x = x || {}; const op = OPS.some(o => o[0] && o[0] === x.op) ? x.op : ''; const v = Math.min(5, Math.max(1, parseInt(x.v, 10) || 3)); return op ? { op: op, v: v } : { op: '' }; };
  const levelOk = (n, x) => !x.op || (x.op === '=' ? n === x.v : x.op === '!=' ? n !== x.v : x.op === '>' ? n > x.v : x.op === '<' ? n < x.v : x.op === '>=' ? n >= x.v : n <= x.v);
  const isDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
  const addDays = (s, n) => { const q = s.split('-').map(Number); return iso(new Date(q[0], q[1] - 1, q[2] + n)); };
  const addMonths = (s, n) => {   // same day n months on, or the month's last day when it is shorter
    const q = s.split('-').map(Number), first = new Date(q[0], q[1] - 1 + n, 1);
    const len = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return iso(new Date(first.getFullYear(), first.getMonth(), Math.min(q[2], len)));
  };
  const spanN = d => Math.max(1, parseInt(d && d.n, 10) || 1);
  const spanEnd = d => d.unit === 'months' ? addMonths(today(), spanN(d)) : addDays(today(), spanN(d) * (d.unit === 'weeks' ? 7 : 1));
  // One shape for a set of filters, used for saving, applying and for telling whether a view was changed.
  function cleanDef(def) {
    def = def || {};
    const d = def.due || {};
    const kind = DUE_KINDS.includes(d.kind) ? d.kind : 'any';
    const tags = Array.isArray(def.tags) ? def.tags.filter(x => typeof x === 'string' && x).sort() : [];
    const contexts = Array.isArray(def.contexts) ? def.contexts.filter(x => typeof x === 'string' && x).sort()
      : typeof def.context === 'string' && def.context ? [def.context] : [];   // a view saved with a single context
    return {
      tab: TABS.includes(def.tab) ? def.tab : 'open',
      contexts: contexts, contextMode: contexts.length > 1 && def.contextMode === 'all' ? 'all' : 'any',
      tags: tags, tagMode: tags.length > 1 && def.tagMode === 'all' ? 'all' : 'any',
      due: kind === 'between' ? { kind: kind, from: isDay(d.from) ? d.from : '', to: isDay(d.to) ? d.to : '' }
        : kind === 'next' ? { kind: kind, n: spanN(d), unit: UNITS.includes(d.unit) ? d.unit : 'days' } : { kind: kind },
      pri: level(def.pri), imp: level(def.imp), star: def.star === true,
      search: typeof def.search === 'string' ? def.search.trim() : ''
    };
  }
  const currentDef = () => cleanDef({ tab: state.view, contexts: state.contexts, contextMode: state.contextMode, tags: state.tags, tagMode: state.tagMode, due: state.due, pri: state.pri, imp: state.imp, star: state.star, search: state.search });
  function applyDef(def) {
    const c = cleanDef(def);
    state.view = c.tab; state.contexts = c.contexts; state.contextMode = c.contextMode; state.tags = c.tags; state.tagMode = c.tagMode;
    state.due = Object.assign({ kind: 'any', from: '', to: '', n: 7, unit: 'days' }, c.due);
    state.pri = Object.assign({ op: '', v: 3 }, c.pri); state.imp = Object.assign({ op: '', v: 3 }, c.imp);
    state.star = c.star; state.search = c.search; state.openPanel = '';
  }
  const applyView = v => { applyDef(v.def); state.viewId = v.id; };
  const resetFilters = () => { applyDef({}); state.viewId = ''; };
  const chosenView = () => state.views.find(v => v.id === state.viewId) || null;
  const isDirty = () => { const v = chosenView(); return !!v && JSON.stringify(currentDef()) !== JSON.stringify(cleanDef(v.def)); };
  const filtering = () => !!(state.contexts.length || state.tags.length || state.due.kind !== 'any' || state.pri.op || state.imp.op || state.star || state.search);
  // Within one filter you choose: a task needs any one of the ticked values (OR) or all of them (AND). Different filters always combine with AND.
  const anyAll = (chosen, mode, have) => !chosen.length || (mode === 'all' ? chosen.every(x => have.includes(x)) : chosen.some(x => have.includes(x)));
  const tagsOk = t => anyAll(state.tags, state.tagMode, t.tags);
  const contextsOk = t => anyAll(state.contexts, state.contextMode, t.contexts);
  function dueOk(t) {
    const d = state.due;
    if (d.kind === 'any') return true;
    if (d.kind === 'none') return !t.due;
    if (!t.due) return false;
    if (d.kind === 'overdue') return t.due < today() && t.status !== 'done';
    if (d.kind === 'between') return (!d.from || t.due >= d.from) && (!d.to || t.due <= d.to);
    return t.due >= today() && t.due <= spanEnd(d);
  }
  // New tasks start with the tags being filtered on: always for one tag, for several only when all are required.
  const prefillOf = (list, mode) => list.length === 1 || (list.length > 1 && mode === 'all') ? list.slice() : [];
  const prefillTags = () => prefillOf(state.tags, state.tagMode);
  const prefillContexts = () => prefillOf(state.contexts, state.contextMode);
  const hid = id => { const t = state.byId.get(id); return t && t.status !== 'done' && !matches(t) ? 'The current filters hide it.' : ''; };
  const viewErr = code => code === 'exists' ? 'A view with that name already exists.' : code === 'name' ? 'Give the view a name.'
    : code === 'gone' ? 'That view no longer exists.' : 'Something went wrong (' + code + ').';
  async function viewRun(op, payload, message, after) {
    try {
      const r = await be(op, payload);
      if (!r || r.error) return { error: viewErr(r && r.error) };
      await load();
      if (after) after(r);
      state.msg = message;
      return r;
    } catch (e) { console.error(e); return { error: 'Error: ' + (e && e.message || e) }; }
  }
  const afterView = r => { if (r.error) state.msg = r.error; render(); };
  async function submitViewForm() {
    const f = state.viewForm, name = f.name.trim(), v = chosenView();
    if (!name) { f.error = 'Give the view a name.'; return render(); }
    if (f.busy) return;
    f.busy = true;
    const r = f.mode === 'rename'
      ? await viewRun('saveView', { id: v.id, name: name, def: v.def }, 'Renamed the view to "' + name + '".')
      : await viewRun('saveView', { name: name, def: currentDef() }, 'Saved the view "' + name + '".', x => { state.viewId = x.id; });
    f.busy = false;
    if (r.error) { f.error = r.error; return render(); }
    state.viewForm = null; render();
  }
  function openViewForm(mode) {
    const v = chosenView();
    state.viewForm = { mode: mode, name: mode === 'rename' && v ? v.name : '', error: '', busy: false };
    render();
    const i = root.querySelector('.tm-viewform input'); if (i) { i.focus(); i.select(); }
  }
  const updateView = async () => { const v = chosenView(); if (v) afterView(await viewRun('saveView', { id: v.id, name: v.name, def: currentDef() }, 'Updated the view "' + v.name + '".')); };
  const toggleDefault = async () => {
    const v = chosenView(); if (!v) return;
    const on = !v.isDefault;
    afterView(await viewRun('setDefaultView', { id: on ? v.id : null }, on ? '"' + v.name + '" now opens when the dashboard starts.' : 'No default view: the dashboard opens on all tasks.'));
  };
  function deleteView() {
    const v = chosenView(); if (!v) return;
    state.ask = { text: 'Delete the view "' + v.name + '"? Your tasks are not affected.', yes: 'Delete view', danger: true,
      go: async () => { state.ask = null; afterView(await viewRun('deleteView', { id: v.id }, 'Deleted the view "' + v.name + '".', () => { state.viewId = ''; })); } };
    render();
  }
  function viewsBar() {
    const v = chosenView(), f = state.viewForm;
    const sel = h('select', { 'data-filter': 'view', title: 'Saved views', onchange: e => {
        const x = state.views.find(y => y.id === e.target.value);
        if (x) applyView(x); else resetFilters();
        state.viewForm = null; state.msg = ''; render();
      } },
      h('option', { value: '' }, 'All tasks'), ...state.views.map(x => h('option', { value: x.id }, x.name + (x.isDefault ? ' ★' : ''))));
    sel.value = state.viewId;
    const btn = (label, fn, cls, title) => h('button', { type: 'button', class: 'tm-btn small ' + (cls || ''), title: title || '', onclick: fn }, label);
    const bits = [h('span', { class: 'tm-note' }, 'View'), sel];
    if (v && isDirty()) bits.push(h('span', { class: 'tm-chip soon' }, 'changed'), btn('Update view', updateView, 'primary', 'Save the current filters into "' + v.name + '"'));
    if (!f) bits.push(btn('Save as new view…', () => openViewForm('new'), '', 'Save the current filters under a new name'));
    if (v) bits.push(btn('Rename', () => openViewForm('rename')),
      btn(v.isDefault ? '★ Default' : '☆ Make default', toggleDefault, '', v.isDefault ? 'Opens when the dashboard starts. Click to stop.' : 'Open this view when the dashboard starts'),
      btn('Delete', deleteView, 'danger'));
    if (v || filtering() || state.view !== 'open') bits.push(btn('Reset', () => { resetFilters(); state.viewForm = null; state.msg = ''; render(); }, '', 'Back to all open tasks'));
    return h('div', { class: 'tm-viewsbar' }, h('div', { class: 'tm-row' }, ...bits),
      f ? h('div', { class: 'tm-row tm-viewform' },
        h('input', { class: 'tm-grow', 'aria-label': 'View name', placeholder: 'Name, for example Garden: May', value: f.name,
          oninput: e => { f.name = e.target.value; f.error = ''; },
          onkeydown: e => { if (e.key === 'Enter') submitViewForm(); else if (e.key === 'Escape') { state.viewForm = null; render(); } } }),
        btn(f.mode === 'rename' ? 'Rename' : 'Save view', submitViewForm, 'primary'), btn('Cancel', () => { state.viewForm = null; render(); }),
        f.error ? h('span', { class: 'tm-bad' }, f.error) : null) : null);
  }
  // A drop-down of tick boxes, used for both contexts and tags. Only one panel is open at a time.
  function multiBox(key, noun, allLabel) {
    const modeKey = key === 'tags' ? 'tagMode' : 'contextMode', open = state.openPanel === key, chosen = state[key];
    const known = Array.from(new Set(state.tasks.flatMap(t => t[key]).concat(chosen))).sort();
    const toggle = v => { state[key] = chosen.includes(v) ? chosen.filter(x => x !== v) : chosen.concat(v); render(); };
    const seg = (mode, label) => h('button', { type: 'button', class: 'tm-btn small' + (state[modeKey] === mode ? ' sel' : ''), 'aria-pressed': String(state[modeKey] === mode),
      onclick: () => { state[modeKey] = mode; render(); } }, label);
    return h('div', { class: 'tm-tagbox', 'data-multi': key, onkeydown: e => { if (e.key === 'Escape' && state.openPanel === key) { state.openPanel = ''; render(); } } },
      h('button', { type: 'button', class: 'tm-btn' + (chosen.length ? ' sel' : ''), 'aria-expanded': String(open), title: 'Filter by ' + noun,
        onclick: () => { state.openPanel = state.openPanel === key ? '' : key; render(); } }, (chosen.length ? noun[0].toUpperCase() + noun.slice(1) + ' (' + chosen.length + ')' : allLabel) + ' ▾'),
      h('div', { class: 'tm-tagpanel', hidden: !open },
        h('div', { class: 'tm-taglist' }, ...(known.length ? known.map(v => h('label', { class: 'tm-check' },
          h('input', { type: 'checkbox', checked: chosen.includes(v), onchange: () => toggle(v) }), v)) : [h('span', { class: 'tm-note' }, 'No ' + noun + ' yet.')])),
        chosen.length > 1 ? h('div', { class: 'tm-seg' }, seg('any', 'Any of these'), seg('all', 'All of these')) : null,
        chosen.length ? h('div', { class: 'tm-seg' }, h('button', { type: 'button', class: 'tm-btn small', onclick: () => { state[key] = []; render(); } }, 'Clear ' + noun)) : null));
  }
  function dueFilter() {
    const d = state.due;
    const live = fn => e => { fn(e.target.value); refreshBits(); };   // no full redraw, so typing is not interrupted
    const kind = h('select', { 'data-filter': 'due', title: 'Filter by due date', onchange: e => { d.kind = e.target.value; render(); } },
      ...[['any', 'Any due date'], ['overdue', 'Overdue'], ['between', 'Due between'], ['next', 'Due in the next'], ['none', 'No due date']].map(o => h('option', { value: o[0] }, o[1])));
    kind.value = d.kind;
    const bits = [kind];
    if (d.kind === 'between') bits.push(h('input', { type: 'date', 'aria-label': 'Due from', 'data-due': 'from', value: d.from, oninput: live(x => { d.from = x; }) }),
      h('span', { class: 'tm-note' }, 'and'), h('input', { type: 'date', 'aria-label': 'Due to', 'data-due': 'to', value: d.to, oninput: live(x => { d.to = x; }) }));
    if (d.kind === 'next') {
      const unit = h('select', { 'data-due': 'unit', 'aria-label': 'Unit', onchange: e => { d.unit = e.target.value; refreshBits(); } }, ...UNITS.map(u => h('option', { value: u }, u)));
      unit.value = d.unit;
      bits.push(h('input', { type: 'number', min: 1, class: 'tm-num', 'aria-label': 'How many', 'data-due': 'n', value: d.n, oninput: live(x => { d.n = x; }) }), unit);
    }
    return h('div', { class: 'tm-when' }, ...bits);
  }
  // Priority and impact: "any", or a comparison with a level from 1 to 5.
  function levelFilter(key, name) {
    const x = state[key];
    const op = h('select', { 'data-filter': key + '-op', title: 'Filter by ' + name.toLowerCase(), onchange: e => { x.op = e.target.value; render(); } },
      ...OPS.map(o => h('option', { value: o[0] }, o[0] ? name + ' ' + o[1] : name + ': any')));
    op.value = x.op;
    const bits = [op];
    if (x.op) {
      const v = h('select', { 'data-filter': key + '-v', class: 'tm-lv tm-lv' + x.v, 'aria-label': name + ' level', onchange: e => { x.v = Number(e.target.value); render(); } },
        ...[1, 2, 3, 4, 5].map(n => h('option', { value: n }, n)));
      v.value = String(x.v);
      bits.push(v);
    }
    return h('div', { class: 'tm-when' }, ...bits);
  }
  function rangeNote() {
    const d = state.due;
    const text = d.kind === 'next' ? 'Showing tasks due from ' + nice(today()) + ' to ' + nice(spanEnd(d)) + '.'
      : d.kind === 'between' && d.from && d.to && d.from > d.to ? 'The start date is after the end date, so nothing can match.'
      : d.kind === 'between' && !d.from && !d.to ? 'Showing every task that has a due date. Choose a start and/or an end date.'
      : d.kind === 'overdue' ? 'Showing unfinished tasks due before today.'
      : d.kind === 'none' ? 'Showing only tasks with no due date.' : '';
    return h('div', { class: 'tm-note tm-rangenote' }, text);
  }
  function refreshBits() {
    const swap = (sel, fresh) => { const old = root.querySelector(sel); if (old) old.replaceWith(fresh); };
    swap('.tm-viewsbar', viewsBar()); swap('.tm-rangenote', rangeNote()); swap('.tm-listwrap', listBox());
  }

  /* ---- actions ---- */
  function complete(t) {
    const open = descendants(t.id).filter(c => c.status !== 'done');
    const go = () => { state.ask = null; act('complete', { id: t.id }, r => ('Completed "' + t.title + '"' + (r.closed ? ' and ' + plural(r.closed, 'sub-task') : '') + '. ' + [begunMsg(r), repeatMsg(r)].filter(Boolean).join(' ')).trim()); };
    if (!open.length) return go();
    state.ask = { text: '"' + t.title + '" has ' + plural(open.length, 'open sub-task') + '. Complete ' + (open.length === 1 ? 'it' : 'them all') + ' with today\'s date too?', list: open.map(c => c.title), yes: 'Complete all', go: go };
    render();
  }
  function remove(t) {
    let count = 0;
    const walk = id => childrenOf(id).forEach(c => { count++; walk(c.id); });
    walk(t.id);
    state.ask = { text: 'Delete "' + t.title + '"' + (count ? ' and its ' + plural(count, 'sub-task') : '') + '? Archive keeps the history; delete does not.' + (t.rule && t.status !== 'done' ? ' This also ends the repeating series.' : ''), yes: 'Delete', danger: true,
      go: () => { state.ask = null; state.form = null; act('delete', { id: t.id }); } };
    render();
  }
  function openForm(t, parentId) {
    state.ask = null; state.msg = '';
    state.form = t ? { id: t.id, parentId: t.parent, title: t.title, status: t.status, waiting: t.waiting, star: t.star, start: t.start, due: t.due, priority: t.priority, impact: t.impact, contexts: t.contexts.slice(), tags: t.tags.slice(), typing: {}, rep: toFields(t.rule, t.due) }
      : { id: null, parentId: parentId || null, title: state.quick, status: 'open', waiting: '', star: false, start: '', due: '', priority: 3, impact: 3, contexts: prefillContexts(), tags: prefillTags(), typing: {}, rep: toFields(null, '') };
    render();
    const i = root.querySelector('.tm-form input'); if (i) { i.focus(); root.querySelector('.tm-form').scrollIntoView({ block: 'nearest' }); }
  }
  const clean = s => String(s).replace(/,/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[@#]+/, '').toLowerCase();
  const merge = (have, typed) => Array.from(new Set(have.concat(clean(typed || '')).filter(Boolean)));
  function save() {
    const f = state.form;
    if (!f.title.trim()) { state.msg = 'A task needs a title.'; return render(); }
    const data = { title: f.title.trim(), status: f.status, waiting: f.waiting.trim(), star: f.star, start: f.start, due: f.due, priority: Number(f.priority), impact: Number(f.impact), contexts: merge(f.contexts, f.typing.contexts), tags: merge(f.tags, f.typing.tags), rule: toRule(f.rep) };
    const r0 = data.rule;
    const fail = msg => { f.error = msg; render(); };
    if (data.start && data.due && data.start > data.due) return fail('The start date is after the due date.');
    if (r0 && f.rep.end === 'until' && !r0.until) return fail('Choose the date the repeats end.');
    const pattern = r0 && r0.from === 'due' && (r0.days.length || r0.monthly === 'nth');
    if (r0 && !data.due && !pattern) return fail('A repeating task needs a due date.');
    // The form stays open, with what you typed, until the task is confirmed saved.
    const go = async () => {
      if (f.busy) return;
      f.busy = true; f.error = ''; state.ask = null; state.msg = '';
      let problem = '';
      const before = state.tasks;
      try {
        const r = await be('save', { today: today(), id: f.id, parentId: f.parentId, data: data });
        if (!r || !r.ok) problem = r && r.error === 'gone' ? 'The task or its parent no longer exists.' : 'Trilium returned: ' + JSON.stringify(r);
        else {
          await load();
          noteStall(before);
          if (!state.byId.has(r.id)) problem = 'Trilium reported success (note ' + r.id + ') but the task is not in the list.';
          else {
            if (state.form === f) state.form = null;
            if (!f.id) { state.quick = ''; unfoldAbove(r.id); }   // a new sub-task should be seen
            state.msg = [r.closed ? 'Also completed ' + plural(r.closed, 'sub-task') + '.' : reopenedMsg(r),
              r.moved ? 'Due date set to ' + nice(r.moved) + ' to fit the pattern.' : '', begunMsg(r), repeatMsg(r), starMsg(r), hid(r.id)].filter(Boolean).join(' ');
            const note = await journal(true);
            if (note) state.msg = (state.msg + ' ' + note).trim();
          }
        }
      } catch (e) {
        console.error(e); problem = String(e && e.message || e);
      }
      f.busy = false;
      if (problem) f.error = 'Not saved. ' + problem;
      render();
    };
    const t = f.id && state.byId.get(f.id);
    const open = t && data.status === 'done' && t.status !== 'done' ? descendants(t.id).filter(c => c.status !== 'done') : [];
    if (!open.length) return go();
    state.ask = { text: '"' + data.title + '" has ' + plural(open.length, 'open sub-task') + '. Complete ' + (open.length === 1 ? 'it' : 'them all') + ' with today\'s date too?', list: open.map(c => c.title), yes: 'Complete all', go: go };
    render();
  }
  function quickAdd() {
    const title = state.quick.trim();
    if (!title) return;
    state.quick = '';
    act('save', { data: { title: title, status: 'open', waiting: '', start: '', due: '', priority: 3, impact: 3, contexts: prefillContexts(), tags: prefillTags() } },
      () => state.star ? 'Added. It is not marked as a next action, so the Next actions filter hides it.' : state.due.kind === 'any' || state.due.kind === 'none' ? '' : 'Added. It has no due date, so the due-date filter hides it.')
      .then(() => { const i = root.querySelector('.tm-quick'); if (i) i.focus(); });
  }

  /* ---- views ---- */
  function askPanel() {
    const a = state.ask;
    return h('div', { class: 'tm-panel warn tm-ask' },
      h('div', {}, a.text),
      a.list ? h('ul', {}, ...a.list.map(x => h('li', {}, x))) : null,
      h('div', { class: 'tm-row' },
        h('button', { class: 'tm-btn ' + (a.danger ? 'danger' : 'primary'), onclick: a.go }, a.yes),
        h('button', { class: 'tm-btn', onclick: () => { state.ask = null; render(); } }, 'Cancel')));
  }
  // Type-ahead for contexts and tags. The list is whatever is already on any task.
  function picker(key, label, all) {
    const f = state.form;
    const known = Array.from(new Set(all.flatMap(t => t[key]))).sort();
    let at = 0, options = [];
    const chosen = h('span', { class: 'tm-chosen' });
    const list = h('div', { class: 'tm-suggest', hidden: true });
    const box = h('input', { 'data-pick': key, value: f.typing[key] || '', autocomplete: 'off', placeholder: 'Type to find or add' });
    function drawChosen() {
      chosen.replaceChildren(...f[key].map(v => h('span', { class: 'tm-chip' }, v,
        h('button', { class: 'tm-x', title: 'Remove ' + v, onclick: () => { f[key] = f[key].filter(x => x !== v); drawChosen(); } }, '×'))));
    }
    function choose(v) {
      f[key] = merge(f[key], v); f.typing[key] = ''; box.value = ''; at = 0;
      drawChosen(); draw(false);
    }
    function draw(show) {
      const q = clean(box.value);
      const free = known.filter(v => !f[key].includes(v));
      const hits = free.filter(v => v.startsWith(q)).concat(free.filter(v => !v.startsWith(q) && v.includes(q)));
      options = hits.map(v => ({ value: v, text: v }));
      if (q && !known.includes(q) && !f[key].includes(q)) options.push({ value: q, text: 'Add "' + q + '" as new' });
      at = Math.max(0, Math.min(at, options.length - 1));
      list.replaceChildren(...options.map((o, i) => h('button', { type: 'button', tabindex: '-1', class: 'tm-opt' + (i === at ? ' sel' : ''),
        onmousedown: e => e.preventDefault(), onclick: () => choose(o.value) }, o.text)));
      list.hidden = show === false || !options.length || document.activeElement !== box;
      const on = list.children[at];
      if (on && !list.hidden) on.scrollIntoView({ block: 'nearest' });
    }
    box.addEventListener('focus', () => draw());
    box.addEventListener('click', () => draw());
    box.addEventListener('blur', () => { list.hidden = true; });
    box.addEventListener('input', () => { f.typing[key] = box.value; at = 0; draw(); });
    box.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at += e.key === 'ArrowDown' ? 1 : -1; draw(); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        if (!list.hidden && clean(box.value)) choose(options[at] ? options[at].value : box.value);
        else if (!list.hidden && options[at] && at > 0) choose(options[at].value);
        else save();
      } else if (e.key === ',') { e.preventDefault(); if (clean(box.value)) choose(box.value); }
      else if (e.key === 'Escape') { list.hidden = true; }
      else if (e.key === 'Backspace' && !box.value && f[key].length) { f[key] = f[key].slice(0, -1); drawChosen(); draw(false); }
    });
    drawChosen();
    return h('div', { class: 'tm-picker tm-grow' }, h('span', { class: 'tm-note' }, label), h('div', { class: 'tm-pickbox' }, box, list), chosen);
  }
  function repeatFields(f) {
    const x = f.rep;
    const pickOne = (key, options, numeric) => {
      const s = h('select', { 'data-r': key, onchange: e => { x[key] = numeric ? Number(e.target.value) : e.target.value; render(); } }, ...options.map(o => h('option', { value: o[0] }, o[1])));
      s.value = String(x[key]); return s;
    };
    const summary = h('div', { class: 'tm-note tm-summary' });
    const say = () => { const r = toRule(x); summary.textContent = r ? 'Repeats ' + describe(r) + '.' : ''; };
    const box = (key, attrs) => h('input', Object.assign({ 'data-r': key, value: x[key], oninput: e => { x[key] = e.target.value; say(); }, onkeydown: e => { if (e.key === 'Enter') save(); } }, attrs));
    say();
    const rows = [h('div', { class: 'tm-row' },
      h('label', {}, 'Repeat', pickOne('unit', [['', 'Never'], ['days', 'Days'], ['weeks', 'Weeks'], ['months', 'Months'], ['years', 'Years']])),
      x.unit ? h('label', {}, 'Every', box('every', { type: 'number', min: 1, class: 'tm-num' })) : null,
      x.unit ? h('label', {}, 'Counted from', pickOne('from', [['due', 'the due date'], ['done', 'completion']])) : null,
      x.unit ? h('label', {}, 'Ends', pickOne('end', [['never', 'Never'], ['until', 'On a date'], ['count', 'After a number of times']])) : null,
      x.unit && x.end === 'until' ? h('label', {}, 'Last date', box('until', { type: 'date' })) : null,
      x.unit && x.end === 'count' ? h('label', {}, 'Times in total', box('count', { type: 'number', min: 1, class: 'tm-num' })) : null)];
    if (x.unit === 'weeks' && x.from === 'due') rows.push(h('div', { class: 'tm-row' }, h('span', { class: 'tm-note' }, 'On'),
      ...DAYS.map((d, i) => h('button', { type: 'button', class: 'tm-btn small' + (x.days.includes(i) ? ' sel' : ''), 'aria-pressed': String(x.days.includes(i)),
        onclick: () => { x.days = x.days.includes(i) ? x.days.filter(v => v !== i) : x.days.concat(i); render(); } }, d))));
    if (x.unit === 'months' && x.from === 'due') rows.push(h('div', { class: 'tm-row' },
      h('label', {}, 'On', pickOne('monthly', [['day', 'the same day of the month'], ['nth', 'a weekday of the month']])),
      x.monthly === 'nth' ? h('label', {}, 'Which', pickOne('nth', NTHS, true)) : null,
      x.monthly === 'nth' ? h('label', {}, 'Day', pickOne('wd', DAY_NAMES.map((d, i) => [i, d]), true)) : null));
    return h('div', { class: 'tm-repeat' }, ...rows, summary);
  }
  function formPanel(all) {
    const f = state.form;
    const input = (key, attrs) => h('input', Object.assign({ value: f[key], 'data-f': key, oninput: e => { f[key] = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') save(); } }, attrs));
    const select = (key, options, onchange) => {
      const s = h('select', { 'data-f': key, onchange: e => { f[key] = e.target.value; if (onchange) render(); } }, ...options.map(o => h('option', { value: o[0] }, o[1])));
      s.value = String(f[key]);
      if (key === 'priority' || key === 'impact') {
        s.className = 'tm-lv tm-lv' + f[key];
        s.addEventListener('change', () => { s.className = 'tm-lv tm-lv' + s.value; });
      }
      return s;
    };
    const scale = [[1, '1 (low)'], [2, '2'], [3, '3'], [4, '4'], [5, '5 (high)']];
    const parent = f.parentId && state.byId.get(f.parentId);
    const t = f.id && state.byId.get(f.id);
    return h('div', { class: 'tm-panel tm-form' },
      h('h3', {}, (f.id ? 'Edit task' : 'New task') + (parent ? ' under "' + parent.title + '"' : '')),
      h('div', { class: 'tm-row' }, h('label', { class: 'tm-grow' }, 'Title', input('title'))),
      h('div', { class: 'tm-row' },
        h('label', {}, 'State', select('status', [['open', 'Not started'], ['progress', 'In progress'], ['waiting', 'Waiting'], ['done', 'Done']], true)),
        f.status === 'waiting' ? h('label', { class: 'tm-grow' }, 'Waiting on', input('waiting', { placeholder: 'e.g. reply from the plumber' })) : null,
        h('label', {}, 'Start', input('start', { type: 'date' })),
        h('label', {}, 'Due', input('due', { type: 'date' })),
        h('label', {}, 'Priority', select('priority', scale)),
        h('label', {}, 'Impact', select('impact', scale)),
        f.status === 'done' ? null : h('label', { class: 'tm-check', title: 'One per parent task: choosing this one takes the arrow from its neighbours' },
          h('input', { type: 'checkbox', 'data-f': 'star', checked: f.star, onchange: e => { f.star = e.target.checked; } }), '➤ Next action')),
      repeatFields(f),
      h('div', { class: 'tm-row tm-pickers' }, picker('contexts', 'Contexts', all), picker('tags', 'Tags', all)),
      f.error ? h('div', { class: 'tm-error', role: 'alert' }, f.error) : null,
      h('div', { class: 'tm-row' },
        h('button', { class: 'tm-btn primary', onclick: save }, 'Save'),
        h('button', { class: 'tm-btn', onclick: () => { state.form = null; state.ask = null; render(); } }, 'Cancel'),
        h('span', { class: 'tm-sp' }),
        t ? h('button', { class: 'tm-btn', title: 'Open the task note to write details (save your changes here first)', onclick: () => api.activateNote(t.id) }, 'Open note') : null,
        t ? h('button', { class: 'tm-btn danger', onclick: () => remove(t) }, 'Delete') : null));
  }
  function startChip(t) {
    if (t.status === 'progress') return h('span', { class: 'tm-chip begun' }, 'In progress' + (t.begun ? ' since ' + (t.begun === today() ? 'today' : nice(t.begun)) : ''));
    if (t.begun) return h('span', { class: 'tm-chip' }, 'Begun ' + (t.begun === today() ? 'today' : nice(t.begun)));
    if (!t.start) return null;
    const n = daysUntil(t.start);
    return h('span', { class: 'tm-chip' }, (n < 0 ? 'Planned start ' : 'Starts ') + (n === 0 ? 'today' : n === 1 ? 'tomorrow' : nice(t.start)));
  }
  function dueChip(t) {
    if (!t.due) return null;
    const n = daysUntil(t.due), live = t.status !== 'done';
    return h('span', { class: 'tm-chip' + (live && n < 0 ? ' late' : live && n <= 1 ? ' soon' : '') }, 'Due ' + (n === 0 ? 'today' : n === 1 ? 'tomorrow' : nice(t.due)));
  }
  // Whether the Due panel is open is remembered on this device only.
  const DUE_KEY = 'tmDueClosed';
  let dueClosed = false;
  try { dueClosed = localStorage.getItem(DUE_KEY) === '1'; } catch (e) { /* no storage: starts open */ }
  function toggleDue() {
    dueClosed = !dueClosed;
    try { localStorage.setItem(DUE_KEY, dueClosed ? '1' : '0'); } catch (e) { /* not remembered */ }
    render();
    const btn = root.querySelector('.tm-duehead'); if (btn) btn.focus();
  }
  function dueSection() {
    const live = state.tasks.filter(t => t.due && t.status !== 'done' && !hidden(t)).sort(order);
    const bands = BANDS.map(b => ({ b: b, items: live.filter(t => b.test(daysUntil(t.due))) })).filter(x => x.items.length);
    if (!bands.length) return null;
    const head = h('h3', {}, h('button', { type: 'button', class: 'tm-duehead', 'aria-expanded': String(!dueClosed), title: dueClosed ? 'Show the due tasks' : 'Hide the due tasks', onclick: toggleDue },
      h('span', { class: 'tm-arrow' }, dueClosed ? '▸' : '▾'), ' Due',
      ...(dueClosed ? bands.map(x => h('span', { class: 'tm-count ' + x.b.key }, x.b.label + ' - ' + x.items.length)) : [])));
    return h('div', { class: 'tm-panel tm-duebox' + (dueClosed ? ' closed' : '') }, head,
      dueClosed ? null : h('div', { class: 'tm-due' }, ...bands.map(x => h('div', { class: 'tm-band ' + x.b.key }, h('b', {}, x.b.label),
        h('ul', {}, ...x.items.map(t => h('li', {}, h('button', { class: 'tm-link', onclick: () => openForm(t) }, t.title),
          t.status === 'waiting' ? h('span', { class: 'tm-note' }, ' (waiting: ' + (t.waiting || 'not said') + ')') : null)))))));
  }
  function matches(t) {
    if (!contextsOk(t) || (state.star && !t.star)) return false;
    if (!tagsOk(t) || !dueOk(t) || !levelOk(t.priority, state.pri) || !levelOk(t.impact, state.imp)) return false;
    if (state.search && !(t.title + ' ' + t.waiting).toLowerCase().includes(state.search.toLowerCase())) return false;
    if (state.view === 'archived') return hidden(t);
    if (hidden(t)) return false;
    if (state.view === 'open') return t.status !== 'done';
    if (state.view === 'active') return isActive(t);
    return t.status === state.view;
  }
  // Folding sub-tasks. With no filters on, what you close is remembered on this device. While filters are on, and under
  // a greyed parent, everything starts open so that no match is hidden; closing there lasts until the filters change.
  const FOLD_KEY = 'tmClosedTasks';
  let closed = new Set(), passing = new Set(), passingFor = '';
  try { closed = new Set(JSON.parse(localStorage.getItem(FOLD_KEY) || '[]')); } catch (e) { /* nothing remembered: all open */ }
  const saveFolds = () => { try { localStorage.setItem(FOLD_KEY, JSON.stringify(Array.from(closed).filter(id => state.byId.has(id)))); } catch (e) { /* not remembered */ } };
  const foldSet = matched => filtering() || !matched ? passing : closed;
  function setFold(ids, matched, on) {
    const set = foldSet(matched);
    ids.forEach(id => on ? set.add(id) : set.delete(id));
    if (set === closed) saveFolds();
  }
  function unfoldAbove(id) { for (let x = state.byId.get(id); x; x = state.byId.get(x.parent)) { closed.delete(x.id); passing.delete(x.id); } saveFolds(); }
  // fold: null when no row in the list has sub-tasks, else { n: shown sub-tasks at every level below, closed }
  function foldButton(t, matched, fold) {
    if (!fold) return null;
    if (!fold.n) return h('span', { class: 'tm-fold gap', 'aria-hidden': 'true' }, h('span', { class: 'tm-arrow' }, '▾'));
    return h('button', { type: 'button', class: 'tm-fold', 'aria-expanded': String(!fold.closed), title: (fold.closed ? 'Show ' : 'Hide ') + plural(fold.n, 'sub-task'),
      onclick: () => { setFold([t.id], matched, !fold.closed); render(); const b = root.querySelector('.tm-task[data-id="' + t.id + '"] .tm-fold'); if (b) b.focus(); } },
      h('span', { class: 'tm-arrow' }, fold.closed ? '▸' : '▾'));
  }
  function row(t, depth, matched, fold) {
    const done = t.status === 'done';
    const arch = state.view === 'archived';
    const btn = (label, fn, cls) => h('button', { class: 'tm-btn small ' + (cls || ''), onclick: fn }, label);
    // not the bare word "progress": Trilium's Bootstrap styles squash anything with that class into a thin bar
    return h('div', { class: 'tm-task ' + (t.status === 'progress' ? 'begun' : t.status) + (matched ? '' : ' context'), style: 'margin-left:' + Math.min(depth, 5) * 26 + 'px', 'data-id': t.id },
      foldButton(t, matched, fold),
      h('button', { class: 'tm-tick', title: done ? 'Reopen' : 'Complete', disabled: arch, onclick: () => done ? act('reopen', { id: t.id }, reopenedMsg) : complete(t) }, done ? '✓' : ''),
      arch ? null : done ? h('span', { class: 'tm-star gap', 'aria-hidden': 'true' }, '➤') : h('button', { class: 'tm-star' + (t.star ? ' on' : ''), 'aria-pressed': String(t.star), title: t.star ? 'Next action. Click to remove the arrow.' : 'Make this the next action', onclick: () => star(t, !t.star) }, '➤'),
      h('div', { class: 'tm-main' },
        h('button', { class: 'tm-link tm-title', title: 'Edit', onclick: () => openForm(t) }, t.title),
        h('div', { class: 'tm-meta' },
          t.status === 'waiting' ? h('span', { class: 'tm-chip' }, 'Waiting on: ' + (t.waiting || 'not said')) : null,
          startChip(t), dueChip(t),
          t.rule ? h('span', { class: 'tm-chip' }, '↻ ' + describe(t.rule) + (t.rule.count ? ' (no. ' + t.seq + ')' : '')) : null,
          h('span', { class: 'tm-lv tm-lv' + t.priority, title: 'Priority ' + t.priority }, 'P' + t.priority),
          h('span', { class: 'tm-lv tm-lv' + t.impact, title: 'Impact ' + t.impact }, 'I' + t.impact),
          ...t.contexts.map(c => h('span', { class: 'tm-chip' }, '@' + c)),
          ...t.tags.map(c => h('span', { class: 'tm-chip' }, '#' + c)),
          done && t.done ? h('span', {}, 'Done ' + nice(t.done)) : null,
          fold && fold.n && fold.closed ? h('span', { class: 'tm-chip' }, plural(fold.n, 'sub-task') + ' hidden') : null)),
      h('div', { class: 'tm-acts' },
        arch ? null : t.status === 'open' ? btn('Start', () => start(t)) : t.status === 'waiting' ? btn('Resume', () => start(t)) : null,
        arch ? null : btn('+ Sub-task', () => { state.quick = ''; openForm(null, t.id); }),
        t.archived ? btn('Unarchive', () => act('archive', { id: t.id, on: false }))
          : arch ? null : btn('Archive', () => act('archive', { id: t.id, on: true }, () => 'Archived "' + t.title + '".'))));
  }
  function list() {
    const hits = new Set(state.tasks.filter(matches).map(t => t.id));
    // keep parents of a hit so sub-tasks stay in context
    const shown = new Set();
    hits.forEach(id => { for (let x = state.byId.get(id); x; x = state.byId.get(x.parent)) shown.add(x.id); });
    // finished sub-tasks stay visible under their parent in the Open view
    if (state.view === 'open' && !filtering()) {
      state.tasks.forEach(t => { if (t.status === 'done' && !hidden(t) && shown.has(t.parent)) shown.add(t.id); });
    }
    const key = JSON.stringify(currentDef());
    if (key !== passingFor) { passing = new Set(); passingFor = key; }
    const out = [];
    const isHit = t => hits.has(t.id) || t.status === 'done' && state.view === 'open';
    const kidsOf = id => state.tasks.filter(t => t.parent === id && shown.has(t.id)).sort(order);
    const below = id => kidsOf(id).reduce((n, c) => n + 1 + below(c.id), 0);
    const parents = state.tasks.filter(t => shown.has(t.id) && kidsOf(t.id).length);
    const isClosed = t => foldSet(isHit(t)).has(t.id);
    const walk = (parent, depth) => kidsOf(parent).forEach(t => {
      const n = parents.length ? below(t.id) : 0, shut = n > 0 && isClosed(t);
      out.push(row(t, depth, isHit(t), parents.length ? { n: n, closed: shut } : null));
      if (!shut) walk(t.id, depth + 1);
    });
    walk(null, 0);
    const all = (label, on) => h('button', { type: 'button', class: 'tm-btn small', disabled: !parents.some(t => isClosed(t) !== on),
      onclick: () => { parents.forEach(t => setFold([t.id], isHit(t), on)); render(); } }, label);
    const foldAll = parents.length ? h('div', { class: 'tm-foldall' }, all('Expand all', false), all('Collapse all', true)) : null;
    return out.length ? h('div', { class: 'tm-list' }, foldAll, ...out) : h('div', { class: 'tm-note' }, state.tasks.length ? 'Nothing matches these filters.' : 'No tasks yet. Type one above and press Enter.');
  }
  const listBox = () => h('div', { class: 'tm-listwrap' }, list());
  function render() {
    const tl = root.querySelector('.tm-tagpanel:not([hidden]) .tm-taglist'), tlTop = tl ? tl.scrollTop : 0;
    const keep = document.activeElement && root.contains(document.activeElement) && document.activeElement.getAttribute('data-keep');
    const pos = keep ? document.activeElement.selectionStart : null;
    root.replaceChildren();
    if (state.loading) return root.appendChild(h('div', { class: 'tm-note' }, 'Loading...'));
    if (state.error) return root.appendChild(h('div', { class: 'tm-panel warn' }, 'Add the label #tmRoot to the Render Note that shows this dashboard, then press Ctrl+R.'));
    const count = v => state.tasks.filter(t => !hidden(t) && (v === 'open' ? t.status !== 'done' : v === 'active' ? isActive(t) : t.status === v)).length;
    const tab = (v, label, title) => h('button', { title: title || '', class: 'tm-btn' + (state.view === v ? ' sel' : ''), 'data-view': v, onclick: () => { state.view = v; render(); } }, label);
    const parts = [
      h('div', { class: 'tm-head' }, h('h2', {}, 'Tasks'), h('span', { class: 'tm-sp' }), h('button', { class: 'tm-btn add', onclick: () => openForm(null) }, '+ Task')),
      h('div', { class: 'tm-row' },
        h('input', { class: 'tm-grow tm-quick', 'data-keep': 'quick', value: state.quick, placeholder: 'Quick add: type a task and press Enter', oninput: e => { state.quick = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') quickAdd(); } })),
      state.ask ? askPanel() : null,
      stallPanel(),
      state.form ? formPanel(state.tasks) : null,
      state.msg ? h('div', { class: 'tm-note tm-msg' }, state.msg) : null,
      dueSection(),
      viewsBar(),
      h('div', { class: 'tm-row' },
        tab('open', 'Open (' + count('open') + ')'), tab('active', 'Active (' + count('active') + ')', 'What you could work on now: in progress, or free to start'), tab('progress', 'In progress (' + count('progress') + ')'), tab('waiting', 'Waiting (' + count('waiting') + ')'), tab('done', 'Done'), tab('archived', 'Archived')),
      h('div', { class: 'tm-row tm-filters' },
        multiBox('contexts', 'contexts', 'All contexts'), multiBox('tags', 'tags', 'All tags'), dueFilter(), levelFilter('pri', 'Priority'), levelFilter('imp', 'Impact'),
        h('button', { type: 'button', class: 'tm-btn' + (state.star ? ' sel' : ''), 'data-filter': 'star', 'aria-pressed': String(state.star), title: 'Show only next actions', onclick: () => { state.star = !state.star; render(); } }, '➤ Next actions'),
        h('input', { 'data-keep': 'search', placeholder: 'Search', value: state.search, oninput: e => { state.search = e.target.value; render(); } })),
      rangeNote(),
      listBox()
    ];
    parts.forEach(x => { if (x) root.appendChild(x); });
    const tl2 = root.querySelector('.tm-tagpanel:not([hidden]) .tm-taglist'); if (tl2) tl2.scrollTop = tlTop;
    const pn = root.querySelector('.tm-tagpanel:not([hidden])');   // keep the tag panel on screen on a narrow window
    if (pn) { const over = pn.getBoundingClientRect().right - root.getBoundingClientRect().right; if (over > 0) pn.style.left = (-over) + 'px'; }
    if (keep) { const i = root.querySelector('[data-keep="' + keep + '"]'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }
  }

  const onDown = e => {
    if (!root.isConnected) { document.removeEventListener('mousedown', onDown); return; }
    if (state.openPanel && !e.target.closest('.tm-tagbox')) { state.openPanel = ''; root.querySelectorAll('.tm-tagpanel').forEach(q => { q.hidden = true; }); }
  };
  document.addEventListener('mousedown', onDown);

  /* ---- boot ---- */
  host.replaceChildren();
  host.appendChild(h('style', {}, CSS));
  root = h('div', { class: 'tm' });
  host.appendChild(root);
  render();
  load().then(render).then(() => journal(false)).catch(e => { console.error(e); state.loading = false; state.msg = 'Error: ' + (e && e.message || e); render(); });
})();
