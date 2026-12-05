# WISE Platform — Sitemap & Routes Reference

Полный реестр всех маршрутов приложения (`src/app/**/page.jsx`), ролей доступа, защитных редиректов и назначения каждой страницы.

---

## Сводная карта путей

```text
/
├── /login
├── /admin
│   ├── /admin/dashboard
│   ├── /admin/students
│   │   └── /admin/students/[id]
│   ├── /admin/curators
│   ├── /admin/assignments
│   ├── /admin/goals
│   ├── /admin/deadlines
│   ├── /admin/resources
│   ├── /admin/notifications
│   ├── /admin/reports
│   └── /admin/settings
├── /curator
│   ├── /curator/dashboard
│   ├── /curator/students
│   │   └── /curator/students/[id]
│   ├── /curator/assignments
│   ├── /curator/goals
│   ├── /curator/deadlines
│   └── /curator/notifications
├── /profile
│   └── /profile/curator
└── /student
    ├── /student/dashboard
    ├── /student/profile
    │   ├── ?tab=overview
    │   ├── ?tab=goals
    │   ├── ?tab=assignments
    │   ├── ?tab=deadlines
    │   ├── ?tab=resources
    │   ├── ?tab=history
    │   └── ?tab=feedback
    ├── /student/assignments
    ├── /student/universities
    ├── /student/resources
    └── /student/messages
```

---

## 1. Публичные страницы и аутентификация

| Маршрут  | Файл                                               | Доступ | Назначение                                                                                 |
| -------- | -------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------ |
| `/`      | [src/app/page.jsx](./src/app/page.jsx)             | Все    | Главная страница платформы WISE (Landing Page).                                            |
| `/login` | [src/app/login/page.jsx](./src/app/login/page.jsx) | Все    | Страница входа по email/паролю и быстрый выбор демо-ролей (`Admin`, `Curator`, `Student`). |

---

## 2. Admin Panel (`/admin/*`)

> **Guard:** доступ только для единственного **Admin** (`admin@wise.edu`). При попытке входа под ролью `Curator` или `Student` через прямой URL интерфейс не рендерится, срабатывает редирект на `/curator/dashboard` или `/student/dashboard`.

| Маршрут                | Файл                                                                           | Доступ | Назначение                                                                                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------ | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/admin`               | [src/app/admin/page.jsx](./src/app/admin/page.jsx)                             | Admin  | Серверный редирект на `/admin/dashboard`.                                                                                                                                                                              |
| `/admin/dashboard`     | [src/app/admin/dashboard/page.jsx](./src/app/admin/dashboard/page.jsx)         | Admin  | Глобальная сводка платформы: метрики, студенты без куратора, распределение заданий, дедлайны, активность.                                                                                                              |
| `/admin/students`      | [src/app/admin/students/page.jsx](./src/app/admin/students/page.jsx)           | Admin  | Каталог всех студентов: создание, архивация, назначение кураторов, фильтры (`?status=`, `?curator=`).                                                                                                                  |
| `/admin/students/[id]` | [src/app/admin/students/[id]/page.jsx](./src/app/admin/students/[id]/page.jsx) | Admin  | Полный 360° профиль студента (10 вкладок: Overview, Goals & Plan, Assignments, Deadlines, Documents & Essays, Universities, Resources, Activity History, Issues & Feedback, Internal Notes + `Admin-only` заметки).    |
| `/admin/curators`      | [src/app/admin/curators/page.jsx](./src/app/admin/curators/page.jsx)           | Admin  | Управление кураторами: создание, редактирование, просмотр профиля и нагрузки, распределение студентов, деактивация/удаление аккаунтов.                                                                                 |
| `/admin/assignments`   | [src/app/admin/assignments/page.jsx](./src/app/admin/assignments/page.jsx)     | Admin  | Библиотека шаблонов (создание, редактирование, копирование, архивирование), создание категорий, назначение группам/студентам с индивидуальными сроками и инструкциями, история назначений, проверка сдач (`?status=`). |
| `/admin/goals`         | [src/app/admin/goals/page.jsx](./src/app/admin/goals/page.jsx)                 | Admin  | Глобальное управление долгосрочными целями, весами, вехами и подтверждением завершения.                                                                                                                                |
| `/admin/deadlines`     | [src/app/admin/deadlines/page.jsx](./src/app/admin/deadlines/page.jsx)         | Admin  | Списочный и календарный контроль дедлайнов, переносы с причиной, отметка просрочек.                                                                                                                                    |
| `/admin/resources`     | [src/app/admin/resources/page.jsx](./src/app/admin/resources/page.jsx)         | Admin  | Библиотека материалов: создание, редактирование, архивирование, удаление, категории, типы (`PDF`, `Video`, `Article`, `Link`, `Guide`) и таргетинг.                                                                    |
| `/admin/notifications` | [src/app/admin/notifications/page.jsx](./src/app/admin/notifications/page.jsx) | Admin  | Рассылка уведомлений (студентам, группам, кураторам), фильтры по 9 типам событий и ролям, переходы к связанным объектам.                                                                                               |
| `/admin/reports`       | [src/app/admin/reports/page.jsx](./src/app/admin/reports/page.jsx)             | Admin  | Аналитика и отчёты по прогрессу студентов, просрочкам и эффективности кураторов.                                                                                                                                       |
| `/admin/settings`      | [src/app/admin/settings/page.jsx](./src/app/admin/settings/page.jsx)           | Admin  | Настройки платформы: профиль Admin, циклы поступления, группы, категории заданий/ресурсов, уведомления.                                                                                                                |

---

## 3. Curator Workspace (`/curator/*` и `/profile/curator`)

> **Guard:** доступ только для **Curator** (`cur-*`). Отдельный `CuratorShell` и собственный Sidebar. Все данные фильтруются строго по назначенным данному куратору студентам. При доступе под ролью `Admin` или `Student` выполняется редирект на `/admin/dashboard` или `/student/dashboard`.

| Маршрут                  | Файл                                                                               | Доступ                        | Назначение                                                                                                                                                                                                                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/curator/dashboard`     | [src/app/curator/dashboard/page.jsx](./src/app/curator/dashboard/page.jsx)         | Curator                       | Рабочий дашборд куратора: количество назначенных студентов, очередь проверок, просрочки, средний прогресс, ближайшие дедлайны и своя активность.                                                                                                                                        |
| `/curator/students`      | [src/app/curator/students/page.jsx](./src/app/curator/students/page.jsx)           | Curator                       | Список только назначенных текущему куратору студентов (поиск, фильтры по статусу и циклу).                                                                                                                                                                                              |
| `/curator/students/[id]` | [src/app/curator/students/[id]/page.jsx](./src/app/curator/students/[id]/page.jsx) | Curator (только свой студент) | Детальный профиль назначенного студента (Goals & Plan, Assignments, Deadlines, Documents & Essays, Universities, Resources read-only, Issues & Feedback, Internal Notes без `Admin-only`, Activity History). Чужие/неназначенные студенты недоступны (редирект на `/curator/students`). |
| `/curator/assignments`   | [src/app/curator/assignments/page.jsx](./src/app/curator/assignments/page.jsx)     | Curator                       | Проверка работ назначенных студентов (`Approve` / `Request Revision` / история попыток) и назначение заданий из read-only библиотеки шаблонов своим студентам.                                                                                                                          |
| `/curator/goals`         | [src/app/curator/goals/page.jsx](./src/app/curator/goals/page.jsx)                 | Curator                       | Создание, редактирование и подтверждение целей только для своих студентов.                                                                                                                                                                                                              |
| `/curator/deadlines`     | [src/app/curator/deadlines/page.jsx](./src/app/curator/deadlines/page.jsx)         | Curator                       | Планирование, перенос с причиной и закрытие дедлайнов своих студентов.                                                                                                                                                                                                                  |
| `/curator/notifications` | [src/app/curator/notifications/page.jsx](./src/app/curator/notifications/page.jsx) | Curator                       | Входящие уведомления куратора о сдачах, просрочках и дедлайнах своих студентов с переходом в профиль студента.                                                                                                                                                                          |
| `/profile/curator`       | [src/app/profile/curator/page.jsx](./src/app/profile/curator/page.jsx)             | Curator                       | Личный профиль куратора (Personal Information, Work Overview, My Students, Submissions & Reviews, My Activity, Notifications, Settings — редактирование собственного профиля, фото, языка и уведомлений).                                                                               |

---

## 4. Student Workspace (`/student/*`)

> **Guard / Scope:** интерфейс студента (демо-профиль `stu-1` Alex Morgan). Студент видит только свои данные, не имеет доступа к Admin Panel, другим студентам и внутренним заметкам (`Internal Notes`).

| Маршрут                 | Файл                                                                             | Доступ  | Назначение                                                                                                                                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/student`              | [src/app/student/page.jsx](./src/app/student/page.jsx)                           | Student | Полноценная страница **My Profile**: Personal Information, Academic Background (школы, GPA, шкала, записи, SAT/IELTS/TOEFL/прочие тесты), Activities & Achievements, Universities, загрузка фото и быстрые переходы. |
| `/student/dashboard`    | [src/app/student/dashboard/page.jsx](./src/app/student/dashboard/page.jsx)       | Student | Основной Student Dashboard: общий прогресс, статистика задач, цели, дедлайны, карточка куратора, быстрые действия.                                                                                                   |
| `/student/profile`      | [src/app/student/profile/page.jsx](./src/app/student/profile/page.jsx)           | Student | Вкладочный профиль и план поступления (`?tab=overview\|goals\|assignments\|deadlines\|resources\|history\|feedback`), включая запрос проверки целей без права самостоятельного подтверждения `Completed`.            |
| `/student/assignments`  | [src/app/student/assignments/page.jsx](./src/app/student/assignments/page.jsx)   | Student | Список заданий со всеми 7 статусами, индикатором возврата на доработку, формой сдачи/пересдачи (текст, ссылка, множественные файлы) и историей всех попыток.                                                         |
| `/student/universities` | [src/app/student/universities/page.jsx](./src/app/student/universities/page.jsx) | Student | Шортлист университетов с фильтрацией по стране и добавлением нового вуза.                                                                                                                                            |
| `/student/resources`    | [src/app/student/resources/page.jsx](./src/app/student/resources/page.jsx)       | Student | Библиотека опубликованных материалов, доступных студенту/его группе, с фильтрами по категориям и типам.                                                                                                              |
| `/student/messages`     | [src/app/student/messages/page.jsx](./src/app/student/messages/page.jsx)         | Student | Однонаправленный центр уведомлений (без возможности ответа), фильтры по статусу прочтения и типу события, `Mark as read` / `Mark all as read` и переход к связанным объектам.                                        |
