(() => {
  'use strict';
  const S = window.Scheduler;
  const main = document.querySelector('#main');
  const dock = document.querySelector('#dock');
  const actions = document.querySelector('#actions');
  const status = document.querySelector('#status');
  const embedded = document.querySelector('#embedded-topics');
  const storageKey = 'ielts-part2-progress-v1';
  const routeKey = storageKey + '-view';
  const ratings = {smooth: '顺畅', prompt: '需提示', stuck: '卡住'};
  const kinds = {new:'新学', quick:'到期快复', blind:'完整盲讲', retry:'错项回炉', mock:'考前盲抽'};
  const escape = (value) => String(value).replace(/[&<>"']/g, (c) =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const btn = (action, label, classes = '', disabled = false) =>
    '<button type="button" class="btn ' + classes + '" data-action="' + action + '"' +
    (disabled ? ' disabled' : '') + '>' + label + '</button>';
  const link = (action, label) => '<button type="button" class="link" data-action="' + action +
    '">' + label + '<span aria-hidden="true">›</span></button>';
  const back = (action = 'home', label = '返回首页') =>
    '<button type="button" class="back" data-action="' + action + '">‹ ' + label + '</button>';
  const dateLabel = (date, week = false) => {
    const [,m,d] = date.split('-').map(Number);
    const weekday = '日一二三四五六'[new Date(date + 'T00:00:00Z').getUTCDay()];
    return m + '/' + d + (week ? ' 周' + weekday : '');
  };
  let topics, state, route = 'home', today = S.localDate();
  let note = '', offline = '', storageProblem = '';

  function showStatus() {
    status.textContent = [note, storageProblem, offline].filter(Boolean).join(' · ');
  }
  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      localStorage.setItem(routeKey, route);
      storageProblem = '';
    } catch {
      storageProblem = '当前浏览器无法保存进度，请在离开前导出备份。';
    }
    showStatus();
  }
  function notice(message) {
    note = message;
    showStatus();
  }
  function active() {
    if (route === 'practice') return state.days[today];
    if (route === 'mock') return state.mock;
    return null;
  }
  function page(next) {
    route = next;
    note = '';
    save();
    render(true);
  }
  const sessionDone = (session) => session && session.results.length === session.queue.length;

  function renderHome() {
    const i = S.dayOffset(state.start, today);
    const label = i >= 0 && i < 8 ? 'Day ' + (i + 1) + ' · ' : i === 8 ? 'Day 9 · ' : '';
    const stamped = Boolean(state.stamps[today]);
    const count = Object.keys(state.covered).length;
    const mockDate = dateLabel(S.plusDays(state.start, 8));
    const todaySession = state.days[today];
    const plan = S.plan(topics, state, today);
    const summary = todaySession?.summary || (plan && {new:plan.newIds.length,quick:plan.quick.length,
      blind:plan.blind.length,minutes:plan.minutes});
    let practice = '<p class="muted section">' + (i < 0 ?
      '练习将于 ' + dateLabel(state.start, true) + ' 开始。现在可以查阅题目或先做一组盲抽。' :
      '八天练习已结束。可以查阅题目，或做一组考前盲抽。') + '</p>';
    if (summary) {
      const metrics = [['新学',summary.new],['快复',summary.quick],['盲讲',summary.blind]];
      const progress = todaySession ? '已完成 ' + todaySession.results.length + ' / ' + todaySession.queue.length + ' 张 · ' : '';
      practice = '<article class="paper section"><h2>今日练习</h2><div class="metrics">' +
        metrics.map(([label, value]) => '<div><strong>' + value + '</strong>' + label + '</div>').join('') +
        '</div><p class="muted home-note">' + (stamped ? '今日练习已完成' :
          progress + '预计最多 ' + summary.minutes + ' 分钟（含回炉预算）') + '</p>' +
        (stamped ? '' : btn('start', todaySession ? '继续练习' : '开始今日打卡', 'primary full')) + '</article>';
    }
    const calendar = Array.from({length:8}, (_, j) => {
      const date = S.plusDays(state.start,j);
      return '<li class="' + (date === today ? 'today ' : '') + (state.stamps[date] ? 'done' : '') +
        '" aria-label="第 ' + (j + 1) + ' 天，' + dateLabel(date) + (state.stamps[date] ? '，已打卡' : '') +
        '"' + (date === today ? ' aria-current="date"' : '') + '>' + dateLabel(date) +
        '<strong aria-hidden="true">' + (state.stamps[date] ? '✓' : '·') + '</strong></li>';
    }).join('');
    return '<div class="home-head"><h1>' + label + dateLabel(today,true) + '</h1>' +
      (summary ? '<span class="stamp' + (stamped ? ' done' : '') + '">' + (stamped ? '已打卡' : '待打卡') + '</span>' : '') +
      '</div><ol class="calendar" aria-label="八天打卡日历">' + calendar + '</ol>' +
      '<div class="coverage"><span>已盲讲 ' + count + '/20</span><progress max="20" value="' + count +
      '" aria-label="完整盲讲覆盖"></progress></div>' + practice +
      '<nav class="links" aria-label="更多练习">' + link('catalog','20 题总览与查阅') +
      link('open-mock',mockDate + ' 考前盲抽模考') + link('settings','备份与设置') + '</nav>';
  }

  function prompts(topic) {
    return '<div class="prompt"><h3>练习提示</h3><ol lang="en">' +
      topic.cuePrompts.map((p) => '<li>' + escape(p) + '</li>').join('') + '</ol></div>';
  }
  const skeleton = (topic) => '<h3>故事骨架</h3><ol class="skeleton">' +
    topic.skeleton.map((p) => '<li>' + escape(p) + '</li>').join('') + '</ol>';
  const anchors = (topic) => '<p class="section"><strong>核心表达</strong> <span lang="en">' +
    topic.corePhrases.map((p) => escape(p.en)).join(' · ') + '</span></p>';
  const sample = (topic) => '<div class="sample" lang="en">' + topic.paragraphs.map((p) => '<p>' +
    p.map(({text, highlight}) => highlight ? '<mark>' + escape(text) + '</mark>' : escape(text)).join('') + '</p>').join('') + '</div>';
  const speechButton = (index) => btn('say-' + index,'朗读');
  const phraseTable = (topic) => '<details><summary>原表词组（' + topic.phrases.length + '）</summary>' +
    topic.phrases.map((p,i) => '<div class="phrase"><p lang="en"><strong>' + escape(p.en) + '</strong></p><p>' +
      escape(p.zh) + '</p><div class="row">' + speechButton(i) + '</div></div>').join('') + '</details>';

  function assess(topic, draft, isMock) {
    return '<section class="paper section"><h2>口述自评</h2>' +
      (isMock ? '<label class="option"><input type="checkbox" id="independent"' +
        (draft.independent ? ' checked' : '') + (draft.elapsed ? '' : ' disabled') +
        '>我独立说了约两分钟</label>' + (!draft.elapsed ? '<p class="muted">这次提前结束了计时。</p>' : '') : '') +
      '<div class="choices" role="group" aria-label="口述顺畅程度">' + Object.entries(ratings).map(([value,label]) =>
        '<label class="option"><input type="radio" name="rating" value="' + value + '"' +
        (draft.rating === value ? ' checked' : '') + '>' + label + '</label>').join('') + '</div>' +
      '<h3>这次实际说出的表达</h3><p class="muted">可多选，也可以不选。</p>' +
      topic.phrases.map((p,i) => '<label class="option" lang="en"><input type="checkbox" data-used="' + i + '"' +
        (draft.used.includes(p.en) ? ' checked' : '') + '>' + escape(p.en) + '</label>').join('') + '</section>';
  }

  function learn(topic, draft) {
    if (draft.step === 2) {
      return {body:assess(topic, draft, false), controls:btn('previous-step','上一步') +
        btn('finish','保存并继续','primary',!draft.rating)};
    }
    if (draft.step === 1) {
      return {body:'<section class="paper section"><p class="cardstep">2 / 3</p>' + skeleton(topic) + anchors(topic) +
        '<div class="row">' + btn('sample', draft.sample ? '收起范文' : '展开范文') + '</div>' +
        (draft.sample ? sample(topic) : '') + phraseTable(topic) + '</section>',
      controls:btn('previous-step','上一步') + btn('next-step','开始试说','primary')};
    }
    const rows = topic.corePhrases.map((p,i) => {
      const index = topic.phrases.findIndex((item) => item.en === p.en);
      return '<div class="phrase"><p>' + escape(p.cue) + '</p>' + (draft.reveal > i ?
        '<p lang="en"><strong>' + escape(p.en) + '</strong></p><div class="row">' + speechButton(index) +
        '<label class="option"><input type="checkbox" data-known="' + index + '"' +
        (draft.known.includes(p.en) ? ' checked' : '') + '>已掌握</label></div>' :
        '<div class="row">' + btn('reveal','揭晓表达', '', draft.reveal !== i) + '</div>') + '</div>';
    }).join('');
    return {body:'<section class="paper section"><p class="cardstep">1 / 3</p><h2>先想两个核心表达</h2>' +
      rows + phraseTable(topic) + '</section>', controls:btn('next-step','看故事骨架','primary',draft.reveal < 2)};
  }

  function recall(topic, draft) {
    if (draft.phase === 'rate') {
      return {body:assess(topic,draft,false),controls:btn('finish','保存并继续','primary',!draft.rating)};
    }
    const reveal = draft.reveal === 0 ? '' : '<section class="paper section">' +
      skeleton(topic) + (draft.reveal >= 2 ? anchors(topic) : '') +
      (draft.reveal >= 3 ? sample(topic) : '') + '</section>';
    const hint = ['看故事骨架','看核心表达','看完整范文'][draft.reveal];
    return {body:reveal,controls:(hint ? btn('reveal',hint) : '') + btn('rate','口述完毕，去自评','primary')};
  }

  function timed(topic, draft, isMock) {
    if (draft.phase === 'rate') {
      return {body:assess(topic,draft,isMock),controls:btn('finish','保存并继续','primary',!draft.rating)};
    }
    if (draft.phase === 'ready') {
      return {body:'<section class="paper section"><h2>闭卷口述</h2><p class="muted">先准备 1 分钟，再口述 2 分钟。也可直接开始。</p></section>',
        controls:btn('speak','跳过准备') + btn('prep','开始准备','primary')};
    }
    const prep = draft.phase === 'prep';
    return {body:'<section class="paper section"><h2>' + (prep ? '准备时间' : '口述时间') +
      '</h2><p class="timer" id="timer" role="timer"></p></section>',
      controls:prep ? btn('speak','跳过准备，开始口述','primary') : btn('rate','提前结束，去自评','primary')};
  }

  function renderSession(session) {
    const isMock = route === 'mock';
    if (!session) return renderHome();
    if (sessionDone(session)) {
      const results = session.results.map((r) => {
        const topic = topics[r.id - 1];
        const detail = isMock ? (r.independent ? '独立说满约两分钟' : '未勾选独立说满') + ' · ' +
          (r.used.length ? r.used.map(escape).join('、') : '无已选表达') : '';
        return isMock ? '<div class="phrase"><strong lang="en">' + escape(topic.title) + '</strong><p>' +
          ratings[r.rating] + ' · ' + detail + '</p></div>' : '';
      }).join('');
      return '<div class="topline">' + back() + '</div><section class="paper"><h1>' +
        (isMock ? '盲抽完成' : '今天已打卡') + '</h1>' + results +
        (isMock ? '<div class="row">' + btn('new-mock','再抽两道题') + '</div>' :
          '<p class="section muted">今天完成了 ' + session.results.length + ' 张练习卡。</p>') + '</section>';
    }
    const entry = session.queue[session.results.length];
    const topic = topics[entry.id - 1];
    const draft = session.draft;
    const activity = entry.kind === 'new' ? learn(topic,draft) :
      ['blind','mock'].includes(entry.kind) ? timed(topic,draft,isMock) : recall(topic,draft);
    actions.innerHTML = activity.controls;
    return '<div class="topline">' + back() + '<span class="eyebrow">' + kinds[entry.kind] + ' · ' +
      (session.results.length + 1) + '/' + session.queue.length + '</span></div><article class="paper">' +
      '<p class="cardstep">' + topic.code + ' · ' + topic.category +
      '</p><h1 class="english" lang="en">' + escape(topic.title) + '</h1>' +
      (entry.kind === 'new' ? '' : prompts(topic)) + '</article>' + activity.body;
  }

  function settings() {
    return '<div class="topline">' + back() + '</div><h1>备份与设置</h1>' +
      '<section class="paper section"><h2>打卡起始日期</h2><label for="start-date" class="muted">修改后按新起点安排未来练习，已有日期和进度会保留。</label>' +
      '<input class="date" type="date" id="start-date" value="' + state.start +
      '">' + btn('save-date','保存日期') + '</section><section class="paper section"><h2>进度备份</h2>' +
      '<p class="muted">换手机或浏览器前先导出。导入成功后会替换此浏览器中的进度。</p><div class="row">' +
      btn('export','导出进度 JSON') + btn('choose-file','导入进度 JSON') +
      '<input id="backup-file" type="file" accept=".json,application/json" hidden></div><p id="backup-result" class="muted" role="status"></p></section>';
  }

  function render(resetScroll = false) {
    actions.innerHTML = '';
    if (route === 'catalog') {
      main.innerHTML = '<div class="topline">' + back() + '</div><h1>20 题总览</h1><nav class="links">' +
        topics.map((t) => link('topic-' + t.id,'<span class="topic-id">' + t.code + '</span><span class="topic-title" lang="en">' +
          escape(t.title) + '</span>')).join('') + '</nav>';
    } else if (route.startsWith('topic-')) {
      const topic = topics[Number(route.slice(6)) - 1];
      main.innerHTML = '<div class="topline">' + back('catalog','返回题目总览') + '</div><article class="paper"><p class="cardstep">' +
        topic.code + ' · ' + topic.category + ' · PDF 第 ' + topic.pages.join('、') + ' 页</p><h1 class="english" lang="en">' +
        escape(topic.title) + '</h1>' + prompts(topic) + '</article><section class="paper section">' +
        skeleton(topic) + anchors(topic) + phraseTable(topic) + '<h2 class="section">原文范文</h2>' + sample(topic) + '</section>';
    } else if (route === 'settings') main.innerHTML = settings();
    else if (route === 'practice' || route === 'mock') main.innerHTML = renderSession(active());
    else main.innerHTML = renderHome();
    dock.hidden = !actions.childElementCount;
    document.body.classList.toggle('docked', !dock.hidden);
    drawClock();
    if (resetScroll) scrollTo(0,0);
  }

  function drawClock() {
    const clock = document.querySelector('#timer');
    if (!clock) return;
    const seconds = Math.max(0, Math.ceil((active().draft.deadline - Date.now()) / 1000));
    clock.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0');
  }
  function tick() {
    if (!state) return;
    const date = S.localDate();
    if (date !== today) {
      today = date;
      if (route === 'practice') page('home');
      else if (route === 'home') render();
    }
    const session = active();
    if (!session || sessionDone(session)) return;
    const was = session.draft.phase;
    if (S.syncTimer(session.draft)) {
      save();
      render(was !== session.draft.phase && session.draft.phase === 'rate');
    } else drawClock();
  }
  function currentTopic() {
    if (route.startsWith('topic-')) return topics[Number(route.slice(6))-1];
    const session = active();
    const entry = session?.queue[session.results.length];
    return entry ? topics[entry.id-1] : null;
  }
  function speak(phrase, button) {
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) {
      button.textContent = '当前设备不可朗读';
      return;
    }
    const voices = synth.getVoices();
    const voice = voices.find((v) => v.lang === 'en-GB') || voices.find((v) => v.lang === 'en-US') ||
      voices.find((v) => /^en\b/i.test(v.lang));
    if (!voice) {
      button.textContent = '暂无英语语音，可再试';
      return;
    }
    const utterance = new SpeechSynthesisUtterance(phrase);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.onstart = () => { button.textContent = '正在朗读'; };
    utterance.onend = () => { button.textContent = '朗读'; };
    utterance.onerror = () => { button.textContent = '朗读失败，可重试'; };
    synth.cancel();
    synth.speak(utterance);
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button || !state) return;
    const action = button.dataset.action;
    tick();
    if (!button.isConnected) return;
    if (['home','catalog','settings'].includes(action)) return page(action);
    if (action.startsWith('topic-')) {
      const id = Number(action.slice(6));
      if (!state.viewed.includes(id)) state.viewed.push(id);
      return page(action);
    }
    if (action === 'start') {
      if (S.startDay(topics,state,today)) page('practice');
      return;
    }
    if (action === 'open-mock' || action === 'new-mock') {
      if (!state.mock || action === 'new-mock') state.mock = S.mock(topics,state);
      return page('mock');
    }
    if (action.startsWith('say-')) {
      return speak(currentTopic().phrases[Number(action.slice(4))].en, button);
    }
    if (action === 'save-date') {
      const date = document.querySelector('#start-date');
      if (!date.value || !/^\d{4}-\d{2}-\d{2}$/.test(date.value) || date.value > '9999-12-23') {
        return notice('请选择有效的起始日期。');
      }
      state.start = date.value;
      save();
      return notice('起始日期已更新。');
    }
    if (action === 'export') {
      const file = new Blob([S.exportProgress(state)], {type:'application/json'});
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = '英语打卡进度-' + today + '.json';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      return;
    }
    if (action === 'choose-file') return document.querySelector('#backup-file').click();
    const session = active();
    if (!session || sessionDone(session)) return;
    const draft = session.draft;
    let resetScroll = false;
    if (action === 'prep' || action === 'speak') {
      draft.phase = action;
      draft.deadline = Date.now() + (action === 'prep' ? 60000 : 120000);
    } else if (action === 'reveal') draft.reveal++;
    else if (action === 'sample') draft.sample = !draft.sample;
    else if (action === 'previous-step' || action === 'next-step') {
      draft.step += action === 'next-step' ? 1 : -1;
      resetScroll = true;
    } else if (action === 'rate') {
      draft.phase = 'rate';
      draft.deadline = null;
      resetScroll = true;
    } else if (action === 'finish' && draft.rating) {
      S.finishCard(state,today,session,{rating:draft.rating, used:draft.used, known:draft.known,
        independent:draft.independent, elapsed:draft.elapsed},S.localDate());
      resetScroll = true;
    }
    save();
    render(resetScroll);
  });

  document.addEventListener('change', async ({target}) => {
    if (target.id === 'backup-file') {
      const output = document.querySelector('#backup-result');
      const file = target.files[0];
      if (!file) return;
      try {
        if (file.size > 2_000_000) throw new Error('file too large');
        const candidate = S.importProgress(await file.text(),topics);
        localStorage.setItem(storageKey, JSON.stringify(candidate));
        state = candidate;
        save();
        document.querySelector('#start-date').value = state.start;
        output.textContent = '导入成功。';
      } catch {
        output.textContent = '导入失败。备份格式、版本或浏览器存储不可用，原进度已保留。';
      }
      target.value = '';
      return;
    }
    const session = active();
    const topic = currentTopic();
    if (!session || !topic) return;
    const draft = session.draft;
    if (target.name === 'rating') {
      draft.rating = target.value;
      actions.querySelector('[data-action="finish"]').disabled = false;
    } else if (target.id === 'independent') draft.independent = target.checked;
    else {
      const group = target.dataset.used !== undefined ? 'used' : 'known';
      const expression = topic.phrases[Number(target.dataset[group])]?.en;
      if (!expression) return;
      draft[group] = draft[group].filter((value) => value !== expression);
      if (target.checked) draft[group].push(expression);
    }
    save();
  });

  async function registerOffline() {
    if (embedded) {
      offline = '单文件便携版 · 题库已内置';
    } else if (!window.isSecureContext || !navigator.serviceWorker) {
      offline = '局域网 HTTP 版 · 连接电脑时可用';
    } else {
      try {
        await navigator.serviceWorker.register('./sw.js');
        const registration = await navigator.serviceWorker.ready;
        const verify = () => {
          const worker = navigator.serviceWorker.controller || registration.active;
          if (!worker) return;
          const channel = new MessageChannel();
          channel.port1.onmessage = ({data}) => {
            offline = data.ready && navigator.serviceWorker.controller ? '已支持离线使用' : '';
            showStatus();
            channel.port1.close();
          };
          worker.postMessage('CACHE_STATUS',[channel.port2]);
        };
        navigator.serviceWorker.addEventListener('controllerchange',verify);
        verify();
      } catch {
        offline = '离线缓存暂未就绪';
      }
    }
    showStatus();
  }

  async function boot() {
    try {
      topics = embedded ? JSON.parse(embedded.textContent) : await fetch('./data/topics.json').then((r) => {
        if (!r.ok) throw new Error('topic data unavailable');
        return r.json();
      });
      state = S.fresh();
      try {
        const raw = localStorage.getItem(storageKey);
        const saved = raw && JSON.parse(raw);
        if (saved && S.validState(saved,topics)) state = saved;
        else if (raw) note = '检测到无法读取的本地记录，可在设置中导入备份。';
        const previous = localStorage.getItem(routeKey);
        if (previous === 'practice' && state.days[today] && !sessionDone(state.days[today])) route = previous;
        if (previous === 'mock' && state.mock) route = previous;
      } catch {
        storageProblem = '本地进度无法读取，请确认浏览器允许本地存储。';
      }
      document.querySelector('#wechat').hidden = !/MicroMessenger/i.test(navigator.userAgent);
      tick();
      render();
      showStatus();
      setInterval(tick,250);
      document.addEventListener('visibilitychange',tick);
      window.addEventListener('pageshow',tick);
      registerOffline();
    } catch {
      main.textContent = '题库读取失败。请从局域网、HTTPS 地址或单文件便携版打开。';
    }
  }
  boot();
})();
