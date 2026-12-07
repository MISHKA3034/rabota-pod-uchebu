const candidatePageSize = 20;

function candidateDirectoryMarkup() {
  return `<section class="candidate-directory" aria-labelledby="candidateDirectoryTitle">
    <h2 id="candidateDirectoryTitle">Анкеты соискателей</h2>
    <form data-candidate-search>
      <div class="row">
        <div><label class="f" for="candidateQuery">Имя, должность или город</label>
          <input id="candidateQuery" name="query" type="search" maxlength="160" placeholder="Например, программист или Минск"></div>
        <div><label class="f" for="candidateSkills">Навыки через запятую</label>
          <input id="candidateSkills" name="skills" type="search" maxlength="400" placeholder="Например, JavaScript, Git"></div>
      </div>
      <div class="acts"><button type="submit" class="btn btn-primary">Найти соискателей</button></div>
    </form>
    <p class="small" data-candidate-status role="status"></p>
    <div data-candidate-results></div>
  </section>`;
}

function candidateCard(resume) {
  const sections = [
    ['О себе', resume.summary],
    ['Опыт и проекты', resume.experience],
    ['Образование', resume.education],
  ].filter(([, text]) => text);
  return `<article class="vac">
    <h3>${esc(resume.title)}</h3>
    <p class="meta">${[resume.full_name, resume.city].filter(Boolean).map(esc).join(' · ')}</p>
    <div class="chips" aria-label="Навыки">${resume.skills.map(skill => `<span class="tag">${esc(skill)}</span>`).join('')}</div>
    <details><summary>Посмотреть резюме</summary>
      ${sections.length ? sections.map(([label, text]) =>
        `<h4>${label}</h4><p class="candidate-text">${esc(text)}</p>`).join('') : '<p class="small">Соискатель указал должность и навыки.</p>'}
    </details>
  </article>`;
}

function mountCandidateDirectory(section, sb) {
  const form = section.querySelector('[data-candidate-search]');
  const status = section.querySelector('[data-candidate-status]');
  const results = section.querySelector('[data-candidate-results]');
  let filters = { p_query: '', p_skills: [] };
  let request = 0;

  async function search(page) {
    const version = ++request;
    status.textContent = 'Ищем анкеты…';
    results.setAttribute('aria-busy', 'true');
    const { data, error } = await Promise.resolve(sb.rpc('search_candidate_resumes', {
      ...filters, p_offset: page * candidatePageSize,
    })).catch(error => ({ error }));
    if (version !== request || !section.isConnected) return;
    results.removeAttribute('aria-busy');
    if (error) {
      status.textContent = 'Не удалось загрузить анкеты. Попробуй выполнить поиск ещё раз.';
      results.replaceChildren();
      return;
    }
    const resumes = data.slice(0, candidatePageSize);
    status.textContent = resumes.length
      ? `Показаны анкеты ${page * candidatePageSize + 1}–${page * candidatePageSize + resumes.length}`
      : 'По этим условиям анкеты не найдены.';
    const previous = page ? `<button type="button" class="btn btn-ghost" data-candidate-page="${page - 1}">Назад</button>` : '';
    const next = data.length > candidatePageSize
      ? `<button type="button" class="btn btn-ghost" data-candidate-page="${page + 1}">Далее</button>` : '';
    results.innerHTML = (resumes.length ? `<div class="vac-list">${resumes.map(candidateCard).join('')}</div>` : '') +
      (previous || next ? `<nav class="acts" aria-label="Страницы анкет">${previous}${next}</nav>` : '');
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    filters = { p_query: form.elements.query.value.trim(), p_skills: candidateSkills(form.elements.skills.value) };
    search(0);
  });
  results.addEventListener('click', event => {
    const button = event.target.closest('[data-candidate-page]');
    if (button) search(Number(button.dataset.candidatePage));
  });
  search(0);
}

function candidateSkills(value) {
  const labels = value.split(',').map(skill => skill.trim()).filter(Boolean);
  return [...new Map(labels.map(label => [label.toLowerCase(), label])).values()].slice(0, 20);
}

function candidateResumeMarkup() {
  return `<section aria-labelledby="candidateResumeTitle">
    <h2 id="candidateResumeTitle" tabindex="-1">Резюме для работодателей</h2>
    <p class="small">После публикации работодатели увидят твоё имя и заполненные ниже поля. Почта и телефон из профиля в каталоге не показываются.</p>
    <form data-candidate-resume>
      <fieldset disabled>
        <div class="row">
          <div><label class="f" for="candidateTitle">Желаемая должность</label><input id="candidateTitle" name="title" maxlength="120"></div>
          <div><label class="f" for="candidateCity">Город</label><input id="candidateCity" name="city" maxlength="80"></div>
        </div>
        <label class="f" for="candidateOwnSkills">Навыки через запятую</label>
        <input id="candidateOwnSkills" name="skills" maxlength="800" placeholder="Например, Excel, работа с клиентами">
        <label class="f" for="candidateSummary">О себе</label><textarea id="candidateSummary" name="summary" maxlength="1200"></textarea>
        <label class="f" for="candidateExperience">Опыт и проекты</label><textarea id="candidateExperience" name="experience" maxlength="2000"></textarea>
        <label class="f" for="candidateEducation">Образование</label><input id="candidateEducation" name="education" maxlength="300">
        <label class="check"><input type="checkbox" name="is_published"> Показывать резюме работодателям</label>
        <div class="acts">
          <button type="submit" class="btn btn-primary">Сохранить резюме</button>
          <button type="button" class="btn btn-ghost" data-import-candidate>Перенести данные из вкладки «Резюме»</button>
        </div>
      </fieldset>
      <p class="small" data-resume-status role="status">Загружаем резюме…</p>
    </form>
  </section>`;
}

async function mountCandidateResume(form, sb, profileId) {
  const fields = form.elements;
  const inputs = ['title', 'city', 'summary', 'experience', 'education'];
  const controls = form.querySelector('fieldset');
  const status = form.querySelector('[data-resume-status]');
  const { data, error } = await Promise.resolve(sb.from('candidate_resumes')
    .select('title, city, skills, summary, experience, education, is_published')
    .eq('profile_id', profileId).maybeSingle()).catch(error => ({ error }));
  if (!form.isConnected) return;
  if (error) {
    status.textContent = 'Не удалось загрузить резюме. Обнови страницу, чтобы попробовать ещё раз.';
    return;
  }
  if (data) {
    for (const name of inputs) fields[name].value = data[name];
    fields.skills.value = data.skills.join(', ');
    fields.is_published.checked = data.is_published;
  }
  status.textContent = '';
  controls.disabled = false;

  form.querySelector('[data-import-candidate]').addEventListener('click', () => {
    const resume = buildResume();
    const city = readStudent().city;
    const imported = {
      title: resume.role, city: city === 'any' ? '' : city,
      skills: resume.skills.join(', '), summary: resume.about,
      experience: resume.projects.map(project => [project.title, project.meta, project.desc].filter(Boolean).join(' · ')).join('\n'),
      education: [resume.uni, resume.spec].filter(Boolean).join(' · '),
    };
    for (const [name, value] of Object.entries(imported)) {
      if (value) fields[name].value = value.slice(0, fields[name].maxLength);
    }
    status.textContent = 'Проверь данные и сохрани резюме.';
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (controls.disabled) return;
    const row = Object.fromEntries(inputs.map(name => [name, fields[name].value.trim()]));
    const skills = candidateSkills(fields.skills.value);
    const publish = fields.is_published.checked;
    if (publish && (!row.title || !skills.length)) {
      status.textContent = 'Для публикации укажи должность и хотя бы один навык.';
      fields[row.title ? 'skills' : 'title'].focus();
      return;
    }
    controls.disabled = true;
    status.textContent = 'Сохраняем резюме…';
    const { error: saveError } = await Promise.resolve(sb.from('candidate_resumes').upsert({
      ...row, skills, profile_id: profileId, is_published: publish, updated_at: new Date().toISOString(),
    })).catch(error => ({ error }));
    if (!form.isConnected) return;
    controls.disabled = false;
    status.textContent = saveError ? 'Не удалось сохранить резюме. Попробуй ещё раз.'
      : publish ? 'Резюме опубликовано в каталоге соискателей.' : 'Резюме сохранено как черновик.';
  });
}
