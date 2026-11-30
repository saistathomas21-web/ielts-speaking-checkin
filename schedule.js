((root) => {
  'use strict';
  const VERSION = 1;
  const DEFAULT_START = '2026-12-01';
  const RETRY_LIMIT = 3;
  const OFFSETS = [1, 3, 5];
  const KINDS = ['new', 'quick', 'blind', 'retry', 'mock'];
  const RATINGS = ['smooth', 'prompt', 'stuck'];
  const CATEGORIES = ['人物', '地点', '物品媒介', '经历'];
  const DAY_MS = 86400000;
  const localDate = (date = new Date()) => [
    date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-');
  const dateNumber = (date) => Date.parse(date + 'T00:00:00Z') / DAY_MS;
  const dayOffset = (start, date) => dateNumber(date) - dateNumber(start);
  const plusDays = (date, days) => new Date((dateNumber(date) + days) * DAY_MS).toISOString().slice(0, 10);
  const dayValid = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(dateNumber(value)) && plusDays(value, 0) === value;
  const fresh = () => ({
    version: VERSION, start: DEFAULT_START, stamps: {}, days: {}, covered: {},
    carry: {}, viewed: [], mock: null
  });
  const distinct = (items) => [...new Set(items)];
  const groups = (topics) => {
    const byCategory = CATEGORIES.map((category) => topics.filter((t) => t.category === category));
    return Array.from({length: 5}, (_, i) => byCategory.map((group) => group[i].id));
  };
  const card = (id, kind) => ({id, kind});

  function plan(topics, state, date) {
    const day = dayOffset(state.start, date);
    if (day < 0 || day > 7) return null;
    const batches = groups(topics);
    const newIds = batches[day] || [];
    const due = OFFSETS.flatMap((offset) => batches[day - offset] || []);
    const quota = [2, 2, 2, 2, 2, 4, 3, 3][day];
    const known = batches.slice(0, day + 1).flat();
    const holdsForLater = (id) => {
      const batch = batches.findIndex((ids) => ids.includes(id));
      return OFFSETS.some((offset) => batch + offset > day && batch + offset < 8);
    };
    // Save topics with another in-cycle review opportunity for that later day.
    if (day >= 5) due.sort((a,b) => Number(holdsForLater(a)) - Number(holdsForLater(b)));
    const unspoken = (id) => !state.covered[id];
    const available = distinct([...due, ...newIds, ...known]);
    const blind = day < 5
      ? distinct([...newIds.filter(unspoken), ...available.filter(unspoken), ...available]).slice(0, quota)
      : distinct([...available.filter(unspoken), ...available]).slice(0, quota);
    const quick = due.filter((id) => !blind.includes(id));
    const carry = Object.keys(state.carry).map(Number).filter((id) => state.carry[id] < date)
      .sort((a,b) => state.carry[a].localeCompare(state.carry[b]));
    const queue = [
      ...newIds.map((id) => card(id, 'new')),
      ...quick.map((id) => card(id, 'quick')),
      ...blind.map((id) => card(id, 'blind'))
    ];
    // A carried item with regular work today is placed first and serves as its next review.
    const extra = carry.filter((id) => !queue.some((entry) => entry.id === id)).slice(0, RETRY_LIMIT);
    const priority = carry.flatMap((id) => {
      const regular = queue.find((entry) => entry.id === id);
      if (regular) return [regular];
      return extra.includes(id) ? [card(id, 'retry')] : [];
    });
    return {newIds, due, quick, blind, queue: [...priority, ...queue.filter((entry) => !priority.includes(entry))],
      minutes: newIds.length * 5 + quick.length + blind.length * 3.5 + RETRY_LIMIT};
  }

  const freshDraft = () => ({step: 0, reveal: 0, known: [], used: [], sample: false,
    phase: 'ready', deadline: null, elapsed: false, independent: false, rating: null});
  const freshSession = (queue, summary = null) => ({queue, summary, results: [], draft: freshDraft()});

  function startDay(topics, state, date) {
    if (!state.days[date]) {
      const today = plan(topics, state, date);
      if (!today) return null;
      state.days[date] = freshSession(today.queue, {new: today.newIds.length, quick: today.quick.length,
        blind: today.blind.length, minutes: today.minutes});
    }
    return state.days[date];
  }

  function finishCard(state, date, session, result, today = date) {
    if (session !== state.mock && (date !== today || state.days[date] !== session)) return false;
    const current = session.queue[session.results.length];
    if (!current) return false;
    const {id, kind} = current;
    session.results.push({...current, ...result});
    session.draft = freshDraft();
    if (kind !== 'mock') {
      if (kind === 'blind') state.covered[id] ||= date;
      if (result.rating === 'smooth') {
        delete state.carry[id];
        const remaining = session.queue.findIndex((entry, i) =>
          i >= session.results.length && entry.kind === 'retry' && entry.id === id);
        if (remaining >= 0) session.queue.splice(remaining, 1);
      } else {
        state.carry[id] = date;
        const retries = session.queue.filter((entry) => entry.kind === 'retry');
        if (retries.length < RETRY_LIMIT && !retries.some((entry) => entry.id === id)) {
          session.queue.push(card(id, 'retry'));
        }
      }
      if (session.results.length === session.queue.length) state.stamps[date] ||= true;
    }
    return true;
  }

  function mock(topics, state, random = Math.random) {
    const pool = topics.map((t) => t.id);
    const queue = [];
    while (queue.length < 2) {
      const unseen = pool.filter((id) => !state.viewed.includes(id));
      const options = unseen.length ? unseen : pool;
      const id = options[Math.floor(random() * options.length)];
      queue.push(card(id, 'mock'));
      pool.splice(pool.indexOf(id), 1);
    }
    return freshSession(queue);
  }

  function syncTimer(draft, now = Date.now()) {
    if (draft.deadline === null || now < draft.deadline) return false;
    if (draft.phase === 'prep') {
      draft.phase = 'speak';
      draft.deadline += 120000;
    }
    if (draft.phase === 'speak' && now >= draft.deadline) {
      draft.phase = 'rate';
      draft.deadline = null;
      draft.elapsed = true;
    }
    return true;
  }

  const isRecord = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const exact = (x, keys) => isRecord(x) && Object.keys(x).length === keys.length && keys.every((k) => Object.hasOwn(x, k));
  const integer = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
  const idValid = (x) => integer(x, 1, 20);
  const dataMap = (x, keyTest, valueTest) => isRecord(x) && Object.entries(x).every(([k,v]) => keyTest(k) && valueTest(v));
  const idKey = (key) => /^[1-9]\d?$/.test(key) && idValid(Number(key));
  const uniqueArray = (x, test) => Array.isArray(x) && x.every(test) && distinct(x).length === x.length;
  const isBoolean = (x) => typeof x === 'boolean';
  const isCard = (x, mockMode) => exact(x, ['id', 'kind']) && idValid(x.id) &&
    (mockMode ? x.kind === 'mock' : KINDS.slice(0, -1).includes(x.kind));
  const phraseList = (x, topic) => uniqueArray(x, (p) => topic?.phrases.some(({en}) => p === en));
  function validSession(x, topics, mockMode) {
    if (!exact(x, ['queue', 'results', 'draft', 'summary']) || !Array.isArray(x.queue) ||
        !Array.isArray(x.results) || !x.queue.every((card) => isCard(card, mockMode)) ||
        x.results.length > x.queue.length || x.queue.length < 1 ||
        !uniqueArray(x.queue.map((q) => q.kind + ':' + q.id), () => true)) return false;
    const count = (kind) => x.queue.filter((q) => q.kind === kind).length;
    if (mockMode ? x.queue.length !== 2 || x.summary !== null :
      count('retry') > RETRY_LIMIT || !exact(x.summary, ['new', 'quick', 'blind', 'minutes']) ||
      ['new', 'quick', 'blind'].some((kind) => count(kind) !== x.summary[kind]) ||
      x.summary.minutes !== count('new')*5 + count('quick') + count('blind')*3.5 + RETRY_LIMIT) return false;
    if (!x.results.every((r, i) => {
      const q = x.queue[i];
      return exact(r, ['id', 'kind', 'rating', 'used', 'known', 'independent', 'elapsed']) &&
        r.id === q.id && r.kind === q.kind && RATINGS.includes(r.rating) &&
        phraseList(r.used, topics[r.id-1]) && phraseList(r.known, topics[r.id-1]) &&
        isBoolean(r.independent) && isBoolean(r.elapsed) && (!r.independent || r.elapsed);
    })) return false;
    const d = x.draft;
    const topic = topics[x.queue[x.results.length]?.id - 1];
    return exact(d, Object.keys(freshDraft())) && integer(d.step, 0, 2) && integer(d.reveal, 0, 3) &&
      phraseList(d.known, topic) && phraseList(d.used, topic) && isBoolean(d.sample) &&
      isBoolean(d.elapsed) && isBoolean(d.independent) && (!d.independent || d.elapsed) &&
      [null, ...RATINGS].includes(d.rating) && ['ready', 'prep', 'speak', 'rate'].includes(d.phase) &&
      (['prep', 'speak'].includes(d.phase) ? Number.isSafeInteger(d.deadline) && d.deadline > 0 : d.deadline === null);
  }

  function validState(x, topics) {
    return exact(x, Object.keys(fresh())) && x.version === VERSION && dayValid(x.start) && x.start <= '9999-12-23' &&
      dataMap(x.stamps, dayValid, (v) => v === true) &&
      dataMap(x.days, dayValid, (v) => validSession(v, topics, false)) &&
      Object.keys(x.stamps).every((date) => x.days[date]?.queue.length === x.days[date]?.results.length && Object.hasOwn(x.days,date)) &&
      dataMap(x.covered, idKey, dayValid) && dataMap(x.carry, idKey, dayValid) &&
      uniqueArray(x.viewed, idValid) && (x.mock === null || validSession(x.mock, topics, true));
  }

  const exportProgress = (state, now = new Date()) => JSON.stringify({
    version: VERSION, exportedAt: now.toISOString(), progress: state
  }, null, 2);
  function importProgress(raw, topics) {
    const file = JSON.parse(raw);
    if (!exact(file, ['version', 'exportedAt', 'progress']) || file.version !== VERSION ||
        typeof file.exportedAt !== 'string' || !Number.isFinite(Date.parse(file.exportedAt)) ||
        new Date(file.exportedAt).toISOString() !== file.exportedAt || !validState(file.progress, topics)) {
      throw new Error('备份的格式或版本不正确');
    }
    return file.progress;
  }

  const api = {VERSION, DEFAULT_START, localDate, plusDays, dayOffset, fresh, plan, startDay,
    finishCard, freshDraft, mock, syncTimer, validState, importProgress, exportProgress};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Scheduler = api;
})(globalThis);
