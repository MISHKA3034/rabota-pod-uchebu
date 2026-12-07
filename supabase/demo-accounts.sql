-- Выполняется после schema.sql и candidate-resumes.sql.
-- Для запуска через SQL Editor в строке ниже задай пароль демонстрационных аккаунтов.
do $demo$
begin
-- perform set_config('rpu.demo_password', 'ПАРОЛЬ', true);
-- perform set_config('rpu.demo_password_hash', 'ХЕШ_BCRYPT', true);

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
perform set_config('search_path', 'public, extensions, pg_catalog', true);
perform pg_advisory_xact_lock(hashtextextended('rpu:career-catalog-v1', 0));

create temporary table demo_catalog (
  number integer primary key, company text, employer_name text, seeker_name text,
  title text, city text, skills text[], summary text, experience text, education text
) on commit drop;

insert into demo_catalog values
(1, 'Линия кода', 'Артём Зорин', 'София Руднева', 'Начинающий frontend-разработчик', 'Минск',
 array['JavaScript','HTML','CSS','Git'], 'Ищу частичную занятость во frontend-разработке.', 'Собрала каталог на JavaScript с поиском, фильтрами и адаптивной вёрсткой.', 'Прикладная информатика, 2 курс'),
(2, 'Пиксельная мастерская', 'Дарья Волкова', 'Виктория Арсеньева', 'Помощник UX/UI-дизайнера', 'Гродно',
 array['Figma','Прототипирование','UI-дизайн'], 'Интересуют интерфейсы и тестирование прототипов.', 'Спроектировала мобильную форму записи и проверила её на учебных интервью.', 'Дизайн, 3 курс'),
(3, 'Точка проверки', 'Павел Миронов', 'Кирилл Беляев', 'Стажёр QA', 'Брест',
 array['Тест-кейсы','Postman','SQL','Git'], 'Ищу стажировку в ручном тестировании.', 'Проверял учебный API в Postman и оформлял отчёты об ошибках.', 'Программная инженерия, 2 курс'),
(4, 'Мастерская данных', 'Алина Ковалева', 'Никита Громов', 'Начинающий аналитик данных', 'Гомель',
 array['Excel','SQL','Python','Power BI'], 'Хочу работать с отчётами и проверять качество данных.', 'Сделал сводный отчёт о продажах и дашборд с фильтрами по периоду.', 'Экономическая информатика, 3 курс'),
(5, 'Текст и кадр', 'Антон Лисов', 'Елизавета Крылова', 'Помощник SMM-специалиста', 'Витебск',
 array['SMM','Копирайтинг','Canva','Контент-план'], 'Могу готовить тексты и визуалы для соцсетей.', 'Вела контент-план учебного клуба и сравнивала охваты публикаций.', 'Маркетинг, 2 курс'),
(6, 'Студия Дубль', 'Мария Нестерова', 'Даниил Соколов', 'Монтажёр коротких видео', 'Могилёв',
 array['Видеомонтаж','DaVinci Resolve','Субтитры'], 'Ищу проектную работу по вечерам.', 'Смонтировал серию коротких роликов с субтитрами для студенческих мероприятий.', 'Медиакоммуникации, 2 курс'),
(7, 'Связь рядом', 'Роман Ершов', 'Анастасия Мельникова', 'Оператор поддержки', 'Барановичи',
 array['Работа с клиентами','Переписка','CRM'], 'Могу работать в чате поддержки после пар.', 'Отвечала на вопросы участников учебного мероприятия и вела журнал обращений.', 'Менеджмент, 1 курс'),
(8, 'Простой учёт', 'Ольга Давыдова', 'Андрей Селиванов', 'Помощник бухгалтера', 'Пинск',
 array['Excel','1С','Первичные документы'], 'Ищу практику по учёту и обработке документов.', 'В учебной базе 1С оформлял поступления и сверял остатки с таблицей.', 'Бухгалтерский учёт, 3 курс'),
(9, 'Городской приём', 'Максим Фролов', 'Наталья Касаткина', 'Администратор на ресепшен', 'Лида',
 array['Организация записи','Excel','Работа с клиентами'], 'Удобны вечерние смены и выходные.', 'Регистрировала гостей студенческой конференции и обновляла расписание.', 'Туризм, 2 курс'),
(10, 'Кофе у окна', 'Ксения Демина', 'Полина Власова', 'Бариста', 'Минск',
 array['Эспрессо','Касса','Сервис'], 'Ищу смены в кофейне по выходным.', 'На учебной практике готовила базовые напитки и обслуживала гостей.', 'Организация общественного питания, 2 курс'),
(11, 'Утренний стол', 'Илья Наумов', 'Егор Кузьмин', 'Помощник повара', 'Брест',
 array['Подготовка продуктов','ХАССП','Работа в команде'], 'Готов к дневным сменам в выходные.', 'Помогал готовить блюда по техкартам на занятиях и вёл маркировку заготовок.', 'Технология питания, 2 курс'),
(12, 'Витрина плюс', 'Вероника Котова', 'Юлия Денисова', 'Продавец-консультант', 'Гродно',
 array['Консультации','Касса','Мерчандайзинг'], 'Могу работать вечером и в выходные.', 'Помогала посетителям учебной ярмарки, принимала оплату и вела остатки.', 'Торговое дело, 2 курс'),
(13, 'Складский маршрут', 'Олег Орлов', 'Владислав Шилов', 'Комплектовщик на склад', 'Гомель',
 array['Комплектация','Сканер штрихкодов','Инвентаризация'], 'Ищу короткие смены на складе.', 'На практике маркировал коробки и комплектовал заказы по накладным.', 'Логистика, 2 курс'),
(14, 'Пешком рядом', 'Инна Лебедева', 'Матвей Козлов', 'Пеший курьер', 'Минск',
 array['Навигация','Доставка','Пунктуальность'], 'Могу доставлять заказы пешком после пар.', 'Помогал развозить материалы для студенческих мероприятий и планировать маршрут.', 'Логистика, 1 курс'),
(15, 'Чистый этаж', 'Сергей Афанасьев', 'Кристина Сафонова', 'Сотрудник клининга', 'Витебск',
 array['Уборка помещений','Работа с инвентарём','Аккуратность'], 'Удобны ранние или вечерние смены.', 'На практике готовила помещения к мероприятиям и вела учёт расходных материалов.', 'Гостиничное дело, 1 курс'),
(16, 'Книжное место', 'Ирина Субботина', 'Глеб Мартынов', 'Помощник в книжном магазине', 'Пинск',
 array['Выкладка товара','Консультации','Инвентаризация'], 'Готов помогать с каталогом и покупателями.', 'Сортировал книги и обновлял журнал выдачи в студенческой библиотеке.', 'Издательское дело, 2 курс'),
(17, 'Сцена и зал', 'Степан Захаров', 'Валерия Борисова', 'Ассистент мероприятий', 'Могилёв',
 array['Регистрация гостей','Организация мероприятий','Работа в команде'], 'Ищу подработку на мероприятиях по выходным.', 'Встречала гостей двух учебных форумов и координировала переходы между залами.', 'Социальные коммуникации, 2 курс'),
(18, 'Зелёный участок', 'Татьяна Ильина', 'Роман Агапов', 'Помощник по благоустройству', 'Бобруйск',
 array['Уход за растениями','Ручной инструмент','Благоустройство'], 'Готов работать на улице в свободные дни.', 'Участвовал в посадке растений и уходе за учебным участком.', 'Ландшафтный дизайн, 2 курс'),
(19, 'Языковой клуб', 'Лев Шаров', 'Милана Климова', 'Ассистент преподавателя английского', 'Минск',
 array['Английский B2','Подготовка материалов','Работа с детьми'], 'Могу помогать с разговорными занятиями и карточками.', 'Готовила упражнения и вела небольшие разговорные группы в учебном клубе.', 'Лингвистика, 3 курс'),
(20, 'Мастерская печати', 'Елена Уварова', 'Арсений Петров', 'Помощник в типографии', 'Барановичи',
 array['Допечатная подготовка','CorelDRAW','Упаковка'], 'Интересует работа с печатными материалами в вечерние смены.', 'Проверял поля и размеры макетов, комплектовал учебные тиражи.', 'Полиграфическое производство, 2 курс');

create temporary table demo_accounts on commit drop as
select gen_random_uuid() as id, number, 'employer'::text as role, employer_name as full_name, 'Демо · ' || company as company,
       format('rpu-demo-employer-%s@example.com', lpad(number::text, 2, '0')) as email
from demo_catalog
union all
select gen_random_uuid(), number, 'seeker', seeker_name, '',
       format('rpu-demo-seeker-%s@example.com', lpad(number::text, 2, '0'))
from demo_catalog;

  if length(coalesce(current_setting('rpu.demo_password', true), '')) < 8
     and coalesce(current_setting('rpu.demo_password_hash', true), '') !~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$' then
    raise exception 'Задай пароль демонстрационных аккаунтов длиной от восьми символов.';
  end if;
  if exists (
    select 1 from auth.users u join demo_accounts d on lower(u.email) = d.email
    where u.raw_app_meta_data ->> 'rpu_demo_batch' is distinct from 'career-catalog-v1'
  ) then
    raise exception 'Один из демонстрационных адресов уже занят аккаунтом вне этой подборки.';
  end if;

update demo_accounts d set id = u.id from auth.users u
where u.email = d.email and u.raw_app_meta_data ->> 'rpu_demo_batch' = 'career-catalog-v1';

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, reauthentication_token
)
select '00000000-0000-0000-0000-000000000000', d.id, 'authenticated', 'authenticated', d.email,
       coalesce(nullif(current_setting('rpu.demo_password_hash', true), ''),
         crypt(current_setting('rpu.demo_password', true), gen_salt('bf', 10))), now(),
       jsonb_build_object('provider', 'email', 'providers', array['email'], 'rpu_demo_batch', 'career-catalog-v1'),
       jsonb_build_object('role', d.role, 'full_name', d.full_name, 'company', d.company),
       now(), now(), '', '', '', '', '', ''
from demo_accounts d
on conflict (id) do update set encrypted_password = excluded.encrypted_password, updated_at = now()
where auth.users.raw_app_meta_data ->> 'rpu_demo_batch' = 'career-catalog-v1';

insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
select gen_random_uuid(), d.id, d.id::text,
       jsonb_build_object('sub', d.id::text, 'email', d.email, 'email_verified', true, 'phone_verified', false),
       'email', now(), now()
from demo_accounts d
on conflict (provider_id, provider) do nothing;

insert into public.profiles (id, email, role, full_name, company)
select id, email, role, full_name, company from demo_accounts
on conflict (id) do nothing;

insert into public.jobs (employer_id, title, company, city, schedule, description)
select a.id, '[Демо] ' || c.title, a.company, c.city, 'Частичная занятость, график по договорённости',
       'Демонстрационная вакансия. Навыки: ' || array_to_string(c.skills, ', ') || '.'
from demo_accounts a join demo_catalog c using (number)
where a.role = 'employer' and not exists (
  select 1 from public.jobs j where j.employer_id = a.id and j.title = '[Демо] ' || c.title
);

insert into public.candidate_resumes (profile_id, title, city, skills, summary, experience, education, is_published)
select a.id, c.title, c.city, c.skills, 'Демонстрационное резюме. ' || c.summary, c.experience, c.education, true
from demo_accounts a join demo_catalog c using (number) where a.role = 'seeker'
on conflict (profile_id) do nothing;

end
$demo$;

-- Когда демонстрация закончится, эта команда удалит только данный набор, включая его резюме и вакансии:
-- delete from auth.users where raw_app_meta_data ->> 'rpu_demo_batch' = 'career-catalog-v1';
