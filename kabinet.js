// ===== Кабинет: вход, работодатель размещает вакансии, работник откликается, админ управляет платформой =====
// База — Supabase (supabase/schema.sql). Кто что видит и может менять, решают правила в базе (RLS),
// а не этот код: даже если подделать страницу, чужие данные база не отдаст.
(function () {
  const root = document.getElementById('cabRoot');
  const adminRoot = document.getElementById('adminRoot');
  const authBtn = document.getElementById('authBtn');
  const badgeName = document.querySelector('[data-badge-name]');
  const badgeInitials = document.querySelector('[data-badge-initials]');
  const badgeRole = document.querySelector('[data-badge-role]');
  const badgeLink = document.querySelector('[data-badge-link]');
  authBtn.addEventListener('click', event => openCabinet(event, 'login'));
  badgeLink?.addEventListener('click', event => openCabinet(event, 'register'));
  function openCabinet(event, mode) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!user) {
      const email = val('aEmail');
      if (mode !== authMode || !root.querySelector('#authForm')) {
        authMode = mode;
        if (root.querySelector('.auth-body')) renderAuthForm(email);
        else renderGuest();
      }
    }
    go('kabinet');
    const title = root.querySelector(user ? '.profile-card h2' : '#authFormTitle');
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
      title.closest('section').scrollIntoView({ block: matchMedia('(max-width: 720px)').matches ? 'start' : 'nearest' });
    }
  }
  const ROLE = { seeker: 'Ищу работу', employer: 'Работодатель', admin: 'Админ' };
  const BADGE_ROLE = { ...ROLE, seeker: 'Соискатель', admin: 'Администратор' };
  const APP_ST = { new: ['Новый', 'b-mute'], invited: ['Приглашён', 'b-ok'], rejected: ['Отказ', 'b-bad'] };
  const DEMO_COMPANY = 'Учебные вакансии';
  const DEMO_JOBS = [
    { title: '[Тест] Бариста на вечерние смены', city: 'Минск', pay: '8 руб./час', schedule: 'Будни, 17:00–21:00', description: 'Готовить напитки и принимать заказы. Можно без опыта.' },
    { title: '[Тест] Помощник в книжном магазине', city: 'Гродно', pay: '7 руб./час', schedule: 'Суббота и воскресенье, 11:00–16:00', description: 'Расставлять книги и помогать посетителям с поиском.' },
    { title: '[Тест] Оператор чата', city: 'Брест', pay: '9 руб./час', schedule: 'Удалённо, три вечера в неделю', description: 'Отвечать на вопросы клиентов по готовым инструкциям.' },
    { title: '[Тест] Помощник на мероприятиях', city: 'Гомель', pay: '35 руб./смену', schedule: 'Выходные, по 4 часа', description: 'Встречать гостей и помогать с регистрацией.' },
  ];
  const e = t => esc(t == null ? '' : t);
  const date = d => new Date(d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  const val = id => ((document.getElementById(id) || {}).value || '').trim();
  let sb = null, user = null, me = null, authMode = 'login', busy = false;
  let renderVersion = 0;
  const arrow = '<svg class="action-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6"/></svg>';

  const RU_ERR = [
    [/invalid login credentials/i, 'Неверная почта или пароль'],
    [/already registered|already been registered/i, 'Эта почта уже зарегистрирована — войди'],
    [/password should be at least|at least 6/i, 'Пароль — минимум 6 символов'],
    [/email not confirmed/i, 'Почта не подтверждена: открой письмо от Supabase и нажми ссылку'],
    [/unable to validate email|invalid email|email address .* is invalid/i, 'Проверь, правильно ли написана почта'],
    [/rate limit|too many/i, 'Слишком много попыток, подожди минуту'],
    [/duplicate key.*applications/i, 'Ты уже откликался(ась) на эту вакансию'],
    [/row-level security|permission denied/i, 'Нет прав на это действие'],
    [/failed to fetch|network/i, 'Нет связи с базой — проверь интернет'],
  ];
  const ruErr = err => { const m = (err && err.message) || String(err); const f = RU_ERR.find(([re]) => re.test(m)); return f ? f[1] : m; };
  async function run(fn, okText) {
    if (busy) return; busy = true;
    try { const r = await fn(); if (r && r.error) throw r.error; if (okText) toast(okText); return r; }
    catch (err) { toast(ruErr(err)); return null; }
    finally { busy = false; }
  }

  if (!window.SUPABASE_URL || !window.SUPABASE_ANON_KEY || !window.supabase) {
    renderGuest();
    adminRoot.textContent = 'Подключение к сервису аккаунтов недоступно.';
    return;
  }
  sb = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
  renderGuest();

  // ---------- состояние входа ----------
  sb.auth.onAuthStateChange((_ev, session) => {
    const was = user && user.id;
    user = session ? session.user : null;
    if ((user && user.id) !== was) {
      updateBadge();
      setTimeout(load, 0);
    }
  });
  sb.auth.getSession().then(({ data, error }) => {
    if (error) toast(ruErr(error));
    user = data.session ? data.session.user : null;
    load();
    const url = new URL(location.href);
    if (url.searchParams.has('auth-confirm')) {
      url.searchParams.delete('auth-confirm');
      url.hash = 'kabinet';
      history.replaceState(history.state, '', url);
      go('kabinet');
    }
  });

  async function load() {
    const version = ++renderVersion;
    const userId = user?.id;
    adminRoot.textContent = 'Проверяем доступ…';
    me = null;
    if (user) {
      authMode = 'login';   // после выхода покажем «Вход», а не «Регистрацию»
      const { data, error } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
      if (version !== renderVersion || user?.id !== userId) return;
      if (error) toast(ruErr(error));
      me = data;
    }
    updateHeader(); render();
  }
  function updateHeader() {
    authBtn.textContent = me ? (me.full_name || me.email || 'Кабинет').split(' ')[0] + (me.role === 'admin' ? ' · админ' : '') : 'Войти';
    updateBadge();
  }

  function updateBadge() {
    if (!badgeLink) return;
    const profile = user && me?.id === user.id ? me : null;
    const names = [profile?.full_name, user?.user_metadata?.full_name];
    const name = names.find(value => typeof value === 'string' && value.trim())?.trim();
    badgeName.textContent = user ? name || 'Мой профиль' : 'Зарегистрируйтесь';
    badgeInitials.textContent = user && name
      ? name.split(/\s+/u).slice(0, 2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase('ru')
      : '';
    const role = profile?.role;
    badgeRole.textContent = Object.hasOwn(BADGE_ROLE, role) ? BADGE_ROLE[role] : '';
    badgeRole.hidden = !badgeRole.textContent;
    badgeLink.textContent = user ? 'Открыть профиль' : 'Создать аккаунт';
  }

  // ---------- отрисовка ----------
  async function render() {
    const version = ++renderVersion;
    adminRoot.textContent = 'Эта страница доступна администраторам платформы.';
    if (!user) return renderGuest();
    if (!me) { root.innerHTML = `<section class="empty big"><h3>Не удалось загрузить профиль</h3><div class="acts"><button type="button" class="btn btn-primary" data-act="reload">Повторить</button></div>${logoutBtn()}</section>`; return; }
    if (me.blocked) { root.innerHTML = `<section class="empty big"><h3>Аккаунт заблокирован</h3><p class="small">Напиши администратору платформы.</p>${logoutBtn()}</section>`; return; }
    const role = me.role;
    if (role === 'seeker') {
      const currentSearch = root.querySelector('.quick-search');
      root.innerHTML = `<div class="cabinet-entry">${searchCard(true)}${profileCard()}</div>
        ${candidateResumeMarkup()}
        <div data-seeker-jobs><p class="small" role="status">Загружаем вакансии и отклики…</p></div>`;
      const searchHost = root.querySelector('[data-quick-mount]');
      if (currentSearch) searchHost.append(currentSearch);
      else mountQuickMatch(searchHost);
      mountCandidateResume(root.querySelector('[data-candidate-resume]'), sb, me.id);
      const parts = await Promise.all([jobsForSeeker(), myApplications()]);
      if (version === renderVersion) {
        root.querySelector('[data-seeker-jobs]').innerHTML = parts.join('');
        root.querySelector('[data-act="myApplications"]').disabled = false;
      }
      return;
    }
    root.innerHTML = `<p class="small" role="status">Загружаем…</p>`;
    const parts = [profileCard()];
    if (role === 'employer') parts.push(candidateDirectoryMarkup(), newJobForm(), await myJobs());
    if (version !== renderVersion) return;
    if (role === 'admin') parts.push('<section><a class="btn btn-primary" href="#admin">Админка платформы</a></section>');
    root.innerHTML = parts.join('');
    if (role === 'employer') mountCandidateDirectory(root.querySelector('.candidate-directory'), sb);
    if (role === 'admin') {
      adminRoot.textContent = 'Загружаем данные платформы…';
      const panel = await adminPanel();
      if (version === renderVersion) adminRoot.innerHTML = panel;
    }
  }
  const logoutBtn = () => `<div class="acts" style="justify-content:center"><button type="button" class="btn btn-ghost" data-act="logout">Выйти</button></div>`;

  function searchCard(signedIn) {
    return `<section class="cabinet-search" aria-labelledby="cabinetSearchTitle">
      <div class="cabinet-cover">
        <p class="cabinet-kicker">${signedIn ? 'Кабинет студента' : 'Подбор под расписание'}</p>
        <h1 id="cabinetSearchTitle">${signedIn && me.full_name ? `${e(me.full_name.trim().split(/\s+/)[0])}, подберём подработку?` : 'Найди подработку под себя'}</h1>
        <p>Выбери город и свободные часы. Навыки и точные дни можно добавить в анкете.</p>
      </div>
      <div class="cabinet-quick" data-quick-mount></div>
    </section>`;
  }

  function renderGuest() {
    if (root.querySelector('.cabinet-entry.guest')) return;
    root.innerHTML = `<div class="cabinet-entry guest">${searchCard(false)}
      <section class="auth" aria-labelledby="authFormTitle">
        <div class="auth-body"></div>
      </section></div><div id="publicJobs"></div>`;
    mountQuickMatch(root.querySelector('[data-quick-mount]'));
    renderAuthForm();
    const jobHost = root.querySelector('#publicJobs');
    if (sb) publicJobs().then(jobs => {
      if (jobHost.isConnected) jobHost.innerHTML = jobs;
    });
  }

  function renderAuthForm(email = '', focusHeading = false) {
    const host = root.querySelector('.auth-body');
    if (!sb) {
      host.innerHTML = `<h2 id="authFormTitle" tabindex="-1">Вход в кабинет</h2>
        <p class="auth-intro">Сервис аккаунтов сейчас недоступен. Подбор из каталога работает без входа.</p>`;
      return;
    }
    const reg = authMode === 'register';
    host.innerHTML = `<h2 id="authFormTitle" tabindex="-1">${reg ? 'Создать аккаунт' : 'Войти в кабинет'}</h2>
      <p class="auth-intro">${reg ? 'Выбери роль, чтобы откликаться или размещать вакансии.' : 'Войди, чтобы откликаться на вакансии и следить за ответами.'}</p>
      <div class="seg" role="group" aria-label="Способ входа">
        <button type="button" aria-pressed="${!reg}" data-act="mode" data-mode="login">Вход</button>
        <button type="button" aria-pressed="${reg}" data-act="mode" data-mode="register">Регистрация</button>
      </div>
      <form id="authForm" novalidate>
        ${reg ? `<fieldset class="who"><legend class="f">Кто ты?</legend>
          <label class="whoopt"><input type="radio" name="role" value="seeker" checked><span><b>Ищу работу</b><small>студент: откликаюсь на вакансии</small></span></label>
          <label class="whoopt"><input type="radio" name="role" value="employer"><span><b>Даю работу</b><small>работодатель: размещаю вакансии</small></span></label>
        </fieldset>
        <label class="f" for="aName">Имя и фамилия</label><input type="text" id="aName" autocomplete="name" required>
        <div id="aCompanyBox" hidden><label class="f" for="aCompany">Компания</label><input type="text" id="aCompany" autocomplete="organization" placeholder="например: Кофейня «Зерно»"></div>` : ''}
        <label class="f" for="aEmail">Почта</label><input type="email" id="aEmail" autocomplete="email" value="${e(email)}" required>
        <label class="f" for="aPass">Пароль <span class="hint">${reg ? '(минимум 6 символов)' : ''}</span></label>
        <div class="password-field">
          <input type="password" id="aPass" autocomplete="${reg ? 'new-password' : 'current-password'}" minlength="6" required>
          <button type="button" class="password-toggle" data-act="password" aria-controls="aPass">Показать</button>
        </div>
        <p class="err" id="aErr" role="alert"></p>
        <button class="main" type="submit"><span>${reg ? 'Зарегистрироваться' : 'Войти'}</span>${arrow}</button>
      </form>`;
    if (focusHeading) host.querySelector('#authFormTitle').focus({ preventScroll: true });
  }

  function profileCard() {
    const emp = me.role === 'employer';
    return `<section class="profile-card">
      <div class="res-head"><h2>${me.role === 'seeker' ? 'Мой профиль' : e(me.full_name || 'Мой профиль')}</h2><span class="badge b-ok">${ROLE[me.role]}</span></div>
      <p class="small" style="margin:0">${e(me.email || '')}</p>
      ${me.role === 'seeker' ? '<div class="profile-links"><button type="button" class="btn btn-secondary" data-act="candidateResume">Резюме для работодателей</button><button type="button" class="btn btn-secondary" data-act="myApplications" disabled>Мои отклики</button><a href="#rezume" class="btn btn-ghost">Конструктор резюме</a></div>' : ''}
      <details${me.full_name ? '' : ' open'}><summary>Изменить профиль</summary>
        <div class="row">
          <div><label class="f" for="pName">Имя и фамилия</label><input type="text" id="pName" value="${e(me.full_name)}"></div>
          <div><label class="f" for="pPhone">Телефон или Telegram</label><input type="text" id="pPhone" value="${e(me.phone)}"></div>
        </div>
        ${emp ? `<label class="f" for="pCompany">Компания</label><input type="text" id="pCompany" value="${e(me.company)}">` : ''}
        ${me.role === 'seeker' ? `<label class="f" for="pAbout">О себе <span class="hint">(его увидит работодатель, когда ты откликнешься)</span></label>
          <textarea id="pAbout">${e(me.about)}</textarea>` : ''}
        <div class="acts">
          <button type="button" class="btn btn-primary" data-act="saveProfile">Сохранить</button>
          ${me.role === 'seeker' ? `<button type="button" class="btn btn-ghost" data-act="fromResume">Заполнить из вкладки «Резюме»</button>` : ''}
        </div>
      </details>
      <div class="acts"><button type="button" class="btn btn-ghost" data-act="logout">Выйти</button></div>
    </section>`;
  }

  function jobCard(j, extra) {
    const meta = [j.company, j.city, j.schedule].filter(Boolean).map(e).join(' · ');
    return `<div class="vac${j.status === 'closed' ? ' dim' : ''}">
      <div class="top"><h3>${e(j.title)}</h3>${j.pay ? `<span class="price">${e(j.pay)}</span>` : ''}</div>
      ${meta ? `<p class="meta">${meta}</p>` : ''}
      ${j.description ? `<p class="jdesc">${e(j.description)}</p>` : ''}
      <p class="small" style="margin:6px 0 0">Размещена ${date(j.created_at)}${j.status === 'closed' ? ' · <b>закрыта</b>' : ''}</p>
      ${extra || ''}
    </div>`;
  }

  async function publicJobs() {
    const { data, error } = await sb.from('jobs').select('*').eq('status', 'open').order('created_at', { ascending: false }).limit(50);
    if (error) return `<section><p class="err">${e(ruErr(error))}</p></section>`;
    return `<section><h2>Вакансии от работодателей <span class="hint">(${data.length})</span></h2>
      <p class="small">Их разместили работодатели прямо на нашей платформе. ${user ? '' : 'Войди как «Ищу работу», чтобы откликнуться.'}</p>
      ${data.length ? data.map(j => jobCard(j)).join('') : '<div class="empty"><h3>Пока пусто</h3><p class="small">Работодатели ещё не разместили вакансий.</p></div>'}</section>`;
  }

  async function jobsForSeeker() {
    const [{ data: jobs, error }, { data: apps }] = await Promise.all([
      sb.from('jobs').select('*').eq('status', 'open').order('created_at', { ascending: false }).limit(50),
      sb.from('applications').select('job_id').eq('seeker_id', me.id)]);
    if (error) return `<section><p class="err">${e(ruErr(error))}</p></section>`;
    const done = new Set((apps || []).map(a => a.job_id));
    const about = (document.getElementById('about') || {}).value || '';
    return `<section><h2>Вакансии от работодателей <span class="hint">(${jobs.length})</span></h2>
      ${jobs.length ? jobs.map(j => jobCard(j, done.has(j.id)
        ? `<div class="acts"><span class="badge b-ok">Ты откликнулся(ась)</span></div>`
        : `<details class="apply"><summary>Откликнуться</summary>
            <label class="f" for="msg${j.id}">Сообщение работодателю</label>
            <textarea id="msg${j.id}" maxlength="2000">Здравствуйте! Меня зовут ${e(me.full_name || '…')}. Меня заинтересовала вакансия «${e(j.title)}».${about ? ' ' + e(about) : ''}</textarea>
            <div class="acts"><button type="button" class="btn btn-primary" data-act="apply" data-id="${j.id}">Отправить отклик</button></div>
          </details>`)).join('') : '<div class="empty"><h3>Пока пусто</h3><p class="small">Работодатели ещё не разместили вакансий. Загляни во вкладку «Вакансии» — там подборка с других сайтов.</p></div>'}
    </section>`;
  }

  async function myApplications() {
    const { data, error } = await sb.from('applications').select('id, status, created_at, message, jobs(title, company, city)').eq('seeker_id', me.id).order('created_at', { ascending: false });
    if (error) return `<section id="myApplications" tabindex="-1"><h2>Мои отклики</h2><p class="err">${e(ruErr(error))}</p></section>`;
    return `<section id="myApplications" tabindex="-1"><h2>Мои отклики <span class="hint">(${data.length})</span></h2>
      ${data.length ? data.map(a => `<div class="vac">
        <div class="top"><h3>${e(a.jobs ? a.jobs.title : 'Вакансия удалена')}</h3><span class="badge ${APP_ST[a.status][1]}">${APP_ST[a.status][0]}</span></div>
        <p class="meta">${e([a.jobs && a.jobs.company, a.jobs && a.jobs.city].filter(Boolean).join(' · '))} · отклик ${date(a.created_at)}</p>
        ${a.status === 'invited' ? '<p class="small" style="margin-top:6px">Работодатель приглашает тебя — он свяжется по телефону или почте из профиля.</p>' : ''}
        <div class="acts"><button type="button" class="btn btn-ghost" data-act="withdraw" data-id="${a.id}">Отозвать отклик</button></div>
      </div>`).join('') : '<p class="small">Ты ещё никуда не откликался(ась).</p>'}</section>`;
  }

  function newJobForm() {
    return `<section><h2>Новая вакансия</h2>
      <form id="jobForm" novalidate>
        <label class="f" for="jTitle">Должность</label><input type="text" id="jTitle" maxlength="120" placeholder="например: Бариста на вечерние смены" required>
        <div class="row">
          <div><label class="f" for="jCity">Город</label><input type="text" id="jCity" value="Минск"></div>
          <div><label class="f" for="jPay">Оплата</label><input type="text" id="jPay" placeholder="например: 8 р/час"></div>
        </div>
        <label class="f" for="jSchedule">График</label><input type="text" id="jSchedule" placeholder="например: вечером, смены по 4 часа, можно 2–3 дня в неделю">
        <label class="f" for="jDesc">Что делать и что нужно уметь</label><textarea id="jDesc" maxlength="4000"></textarea>
        <p class="err" id="jErr" role="alert"></p>
        <button class="main" type="submit">Разместить вакансию</button>
      </form></section>`;
  }

  async function myJobs() {
    const { data, error } = await sb.from('jobs')
      .select('*, applications(id, status, message, created_at, seeker:profiles(full_name, email, phone, about))')
      .eq('employer_id', me.id).order('created_at', { ascending: false });
    if (error) return `<section><p class="err">${e(ruErr(error))}</p></section>`;
    return `<section><h2>Мои вакансии <span class="hint">(${data.length})</span></h2>
      ${data.length ? data.map(j => jobCard(j, `
        <div class="acts">
          <button type="button" class="btn btn-ghost" data-act="toggleJob" data-id="${j.id}" data-st="${j.status}">${j.status === 'open' ? 'Закрыть набор' : 'Открыть снова'}</button>
          <button type="button" class="btn btn-ghost" data-act="delJob" data-id="${j.id}">Удалить</button>
        </div>
        <div class="apps"><h4>Отклики: ${j.applications.length}</h4>
          ${j.applications.map(a => `<div class="app">
            <div class="top"><b>${e(a.seeker ? a.seeker.full_name || a.seeker.email : 'Пользователь')}</b><span class="badge ${APP_ST[a.status][1]}">${APP_ST[a.status][0]}</span></div>
            <p class="small" style="margin:2px 0">${e([a.seeker && a.seeker.phone, a.seeker && a.seeker.email].filter(Boolean).join(' · '))} · ${date(a.created_at)}</p>
            ${a.message ? `<p class="jdesc">${e(a.message)}</p>` : ''}
            ${a.seeker && a.seeker.about ? `<p class="small">О себе: ${e(a.seeker.about)}</p>` : ''}
            <div class="acts">
              <button type="button" class="btn btn-primary" data-act="appSt" data-id="${a.id}" data-st="invited"${a.status === 'invited' ? ' disabled' : ''}>Пригласить</button>
              <button type="button" class="btn btn-ghost" data-act="appSt" data-id="${a.id}" data-st="rejected"${a.status === 'rejected' ? ' disabled' : ''}>Отказать</button>
            </div></div>`).join('') || '<p class="small">Пока никто не откликнулся.</p>'}
        </div>`)).join('') : '<p class="small">Ты ещё не разместил(а) ни одной вакансии.</p>'}</section>`;
  }

  async function adminPanel() {
    const adminId = me.id;
    const [u, j, a] = await Promise.all([
      sb.from('profiles').select('*').order('created_at', { ascending: false }),
      sb.from('jobs').select('*, owner:profiles(full_name, email), applications(id)').order('created_at', { ascending: false }),
      sb.from('applications').select('id', { count: 'exact', head: true })]);
    const err = u.error || j.error || a.error;
    if (err) return `<section><p class="err">${e(ruErr(err))}</p></section>`;
    const users = u.data, jobs = j.data, n = r => users.filter(x => x.role === r).length;
    return `<section><h2>Админка платформы</h2>
        <div class="kpis">
          <div><b>${users.length}</b><span>пользователей</span></div>
          <div><b>${n('seeker')}</b><span>ищут работу</span></div>
          <div><b>${n('employer')}</b><span>работодателей</span></div>
          <div><b>${jobs.filter(x => x.status === 'open').length}</b><span>открытых вакансий</span></div>
          <div><b>${a.count || 0}</b><span>откликов</span></div>
        </div>
      </section>
      <section><h2>Пользователи</h2>
        <div class="ulist">${users.map(x => `<div class="urow${x.blocked ? ' blocked' : ''}">
          <div class="uinfo"><span><b>${e(x.full_name || '—')}</b>${x.company ? ` <span class="small">· ${e(x.company)}</span>` : ''}</span>
            <span class="small">${e(x.email || '')} · с ${date(x.created_at)}${x.blocked ? ' · <b class="bad">заблокирован</b>' : ''}</span></div>
          ${x.id === adminId ? '<span class="badge b-ok">Это ты · админ</span>' : `<div class="uacts">
            <label class="sr" for="r${x.id}">Роль</label>
            <select id="r${x.id}" data-act="role" data-id="${x.id}">${Object.keys(ROLE).map(r => `<option value="${r}"${r === x.role ? ' selected' : ''}>${ROLE[r]}</option>`).join('')}</select>
            <button type="button" class="btn btn-ghost" data-act="block" data-id="${x.id}" data-b="${x.blocked}">${x.blocked ? 'Разблокировать' : 'Заблокировать'}</button>
          </div>`}</div>`).join('')}</div>
      </section>
      <section><h2>Все вакансии <span class="hint">(${jobs.length})</span></h2>
        <div class="acts"><button type="button" class="btn btn-ghost" data-act="addDemoJobs">Добавить тестовые вакансии</button></div>
        ${jobs.length ? jobs.map(x => jobCard(x, `<p class="small" style="margin:4px 0 0">Работодатель: ${e(x.owner ? x.owner.full_name || x.owner.email : '—')} · откликов: ${x.applications.length}</p>
          <div class="acts">
            <button type="button" class="btn btn-ghost" data-act="toggleJob" data-id="${x.id}" data-st="${x.status}">${x.status === 'open' ? 'Закрыть' : 'Открыть'}</button>
            <button type="button" class="btn btn-ghost" data-act="delJob" data-id="${x.id}">Удалить</button>
          </div>`)).join('') : '<p class="small">Вакансий пока нет.</p>'}
      </section>`;
  }

  // ---------- действия ----------
  async function addDemoJobs(adminId) {
    const { data, error } = await sb.from('jobs').select('title')
      .eq('employer_id', adminId).eq('company', DEMO_COMPANY)
      .in('title', DEMO_JOBS.map(job => job.title));
    if (error) throw error;
    const existing = new Set(data.map(job => job.title));
    const missing = DEMO_JOBS.filter(job => !existing.has(job.title)).map(job => ({
      ...job,
      company: DEMO_COMPANY,
      employer_id: adminId,
      description: 'Учебное объявление. Оплата и условия вымышлены. ' + job.description,
    }));
    if (!missing.length) { toast('Тестовые вакансии уже добавлены'); return; }
    const result = await sb.from('jobs').insert(missing);
    if (!result.error) toast('Тестовые вакансии добавлены');
    return result;
  }

  async function handleChange(ev) {
    const t = ev.target;
    if (t.name === 'role') document.getElementById('aCompanyBox').hidden = t.value !== 'employer';
    if (t.dataset.act === 'role') {
      await run(() => sb.from('profiles').update({ role: t.value }).eq('id', t.dataset.id), 'Роль изменена');
      render();
    }
  }
  root.addEventListener('change', handleChange);
  adminRoot.addEventListener('change', handleChange);

  root.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (ev.target.id === 'authForm') {
      const form = ev.target;
      if (form.getAttribute('aria-busy') === 'true') return;
      const err = document.getElementById('aErr'); err.textContent = '';
      const email = val('aEmail'), password = document.getElementById('aPass').value;
      if (!/^\S+@\S+\.\S+$/.test(email)) { err.textContent = 'Впиши почту, например name@mail.ru'; form.querySelector('#aEmail').focus(); return; }
      if (password.length < 6) { err.textContent = 'Пароль должен содержать минимум 6 символов'; form.querySelector('#aPass').focus(); return; }
      const reg = authMode === 'register';
      const role = form.querySelector('input[name=role]:checked')?.value || 'seeker';
      if (reg && !val('aName')) { err.textContent = 'Впиши имя и фамилию'; form.querySelector('#aName').focus(); return; }
      if (reg && role === 'employer' && !val('aCompany')) {
        err.textContent = 'Впиши название компании';
        form.querySelector('#aCompany').focus();
        return;
      }
      const submit = form.querySelector('button[type=submit]');
      const caption = submit.querySelector('span');
      const originalCaption = caption.textContent;
      form.setAttribute('aria-busy', 'true');
      submit.disabled = true;
      caption.textContent = reg ? 'Создаём аккаунт…' : 'Входим…';
      try {
        const r = reg
          ? await sb.auth.signUp({ email, password, options: {
              data: { role, full_name: val('aName'), company: role === 'employer' ? val('aCompany') : '' },
              emailRedirectTo: /^https?:/.test(location.protocol) ? location.origin + location.pathname + '?auth-confirm=1' : undefined } })
          : await sb.auth.signInWithPassword({ email, password });
        if (r.error) throw r.error;
        if (reg && !r.data.session && form.isConnected) {
          const host = root.querySelector('.auth-body');
          host.innerHTML = `<h2 id="authFormTitle" tabindex="-1">Проверь почту</h2>
            <p class="auth-intro">Мы отправили письмо на <b>${e(email)}</b>. Открой ссылку из письма, чтобы подтвердить аккаунт.</p>
            <button type="button" class="btn btn-ghost" data-act="mode" data-mode="login" data-email="${e(email)}">Вернуться ко входу</button>`;
          host.querySelector('#authFormTitle').focus({ preventScroll: true });
        }
      } catch (error) {
        err.textContent = ruErr(error);
      } finally {
        form.removeAttribute('aria-busy');
        submit.disabled = false;
        caption.textContent = originalCaption;
      }
    }
    if (ev.target.id === 'jobForm') {
      const err = document.getElementById('jErr'); err.textContent = '';
      if (val('jTitle').length < 2) { err.textContent = 'Впиши должность'; return; }
      const r = await run(() => sb.from('jobs').insert({ employer_id: me.id, title: val('jTitle'), company: me.company || '',
        city: val('jCity'), pay: val('jPay'), schedule: val('jSchedule'), description: val('jDesc') }), 'Вакансия размещена — её уже видят студенты');
      if (r) render();
    }
  });

  async function handleClick(ev) {
    const b = ev.target.closest('[data-act]');
    if (!b || b.tagName === 'SELECT') return;
    const id = b.dataset.id, act = b.dataset.act;
    if (act === 'mode') {
      if (b.getAttribute('aria-pressed') === 'true' || root.querySelector('#authForm[aria-busy=true]')) return;
      const email = b.dataset.email || val('aEmail');
      authMode = b.dataset.mode;
      renderAuthForm(email, true);
      return;
    }
    if (act === 'password') {
      const field = root.querySelector('#aPass');
      const show = field.type === 'password';
      field.type = show ? 'text' : 'password';
      b.textContent = show ? 'Скрыть' : 'Показать';
      return;
    }
    if (act === 'myApplications') {
      const section = document.getElementById('myApplications');
      section.focus({ preventScroll: true });
      scrollToElement(section);
      return;
    }
    if (act === 'candidateResume') {
      const title = document.getElementById('candidateResumeTitle');
      title.focus({ preventScroll: true });
      scrollToElement(title);
      return;
    }
    if (act === 'logout') { await run(() => sb.auth.signOut(), 'Ты вышел(ла) из аккаунта'); return; }
    if (act === 'reload') { load(); return; }
    if (act === 'addDemoJobs' && me?.role === 'admin' && !me.blocked && !busy) {
      const adminId = me.id;
      b.disabled = true;
      const result = await run(() => {
        const add = () => addDemoJobs(adminId);
        return navigator.locks ? navigator.locks.request('rpu.demo-jobs', add) : add();
      });
      if (result) render();
      else b.disabled = false;
      return;
    }
    if (act === 'fromResume') {
      const g = k => (document.getElementById(k) || {}).value || '';
      if (g('name')) document.getElementById('pName').value = g('name');
      if (g('contact')) document.getElementById('pPhone').value = g('contact');
      if (g('about')) document.getElementById('pAbout').value = g('about');
      toast(g('name') || g('about') ? 'Подставили из «Резюме» — нажми «Сохранить»' : 'Во вкладке «Резюме» пока пусто');
      return;
    }
    let r = null, after = render;
    if (act === 'saveProfile') {
      const upd = { full_name: val('pName'), phone: val('pPhone') };
      if (document.getElementById('pCompany')) upd.company = val('pCompany');
      if (document.getElementById('pAbout')) upd.about = val('pAbout');
      r = await run(() => sb.from('profiles').update(upd).eq('id', me.id), 'Профиль сохранён');
      after = load;
    }
    if (act === 'apply') r = await run(() => sb.from('applications').insert({ job_id: Number(id), seeker_id: me.id, message: val('msg' + id) }), 'Отклик отправлен');
    if (act === 'withdraw' && confirm('Отозвать отклик?')) r = await run(() => sb.from('applications').delete().eq('id', id), 'Отклик отозван');
    if (act === 'toggleJob') r = await run(() => sb.from('jobs').update({ status: b.dataset.st === 'open' ? 'closed' : 'open' }).eq('id', id), b.dataset.st === 'open' ? 'Набор закрыт' : 'Вакансия снова открыта');
    if (act === 'delJob' && confirm('Удалить вакансию вместе с откликами?')) r = await run(() => sb.from('jobs').delete().eq('id', id), 'Вакансия удалена');
    if (act === 'appSt') r = await run(() => sb.from('applications').update({ status: b.dataset.st }).eq('id', id), b.dataset.st === 'invited' ? 'Студент увидит, что ты его приглашаешь' : 'Отказ отправлен');
    if (act === 'block') r = await run(() => sb.from('profiles').update({ blocked: b.dataset.b !== 'true' }).eq('id', id), b.dataset.b === 'true' ? 'Пользователь разблокирован' : 'Пользователь заблокирован');
    if (r) after();
  }
  root.addEventListener('click', handleClick);
  adminRoot.addEventListener('click', handleClick);
})();
