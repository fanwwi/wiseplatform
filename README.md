# Техническое задание WISE

**WISE Admissions Management Platform · Product Requirements & Database Design · Version 1.0**

WISE — образовательная платформа для сопровождения поступления в зарубежные университеты. Платформа объединяет в едином рабочем пространстве **единственного Администратора (Admin)**, **Кураторов (Curator)** и **Студентов (Student)** с строгим разделением прав доступа, индивидуальными маршрутами поступления и прозрачным контролем сроков и качества.

> Полная карта маршрутов и путей приложения вынесена в [SITEMAP.md](./SITEMAP.md).

---

## 1. Основные цели продукта

1. **Управление студентами, кураторами и их распределением** — ведение единого реестра студентов и кураторов, назначение и перераспределение нагрузки, контроль пропускной способности кураторов.
2. **Хранение полных профилей студентов и данных о поступлении** — персональные данные, школы, академические записи, GPA и шкала оценивания, тесты (SAT, IELTS, TOEFL, AP/IB и др.), внеучебная активность, проекты, исследования, награды, документы и список целевых университетов.
3. **Создание долгосрочных целей и индивидуальных планов** — поэтапный маршрут поступления со стадиями, вехами (milestones), критериями завершения, приоритетами, весами целей и подтверждением завершения куратором/администратором.
4. **Назначение общих и персональных заданий** — библиотека шаблонов заданий, собственные категории, массовое назначение группам или выбранным студентам с индивидуальными дедлайнами, персональными инструкциями и привязкой к долгосрочным целям.
5. **Приём и проверка работ, хранение версий и обратной связи** — отправка текстовых ответов, внешних ссылок и множественных вложений; сохранение всех попыток сдачи и пересдачи без перезаписи; проверка, одобрение и возврат на доработку с историей ревью.
6. **Отслеживание дедлайнов, просрочек и нарушений сроков** — фиксация первоначального и текущего дедлайнов, фактической даты сдачи, количества дней опоздания, счётчика переносов и причины каждого переноса.
7. **Фиксация истории проблем, ошибок и невыполненных обязательств студента** — учёт пропущенных встреч, нарушенных договорённостей, повторных пересдач и просрочек с разделением активных и закрытых инцидентов без удаления истории.
8. **Библиотека заданий и образовательных материалов** — публикация, редактирование, архивирование и таргетирование материалов (`PDF`, `Video`, `Article`, `Link`, `Guide`) на всех студентов, группу или конкретного студента.
9. **Автоматическая отправка уведомлений о событиях** — однонаправленная система уведомлений для всех трёх ролей о новых заданиях, целях, изменениях и напоминаниях о дедлайнах, просрочках, обратной связи, принятии/возврате работ и новых версиях плана.
10. **Расчёт реального прогресса студента** — вычисление общего прогресса на основе **весов подтверждённых целей** (`Completed`), а не просто по количеству закрытых задач.

---

## 2. Ролевая модель и разделение прав

Реализовано строгое разделение интерфейсов, маршрутов (`AdminShell` / `CuratorShell` / Student Workspace) и проверок прав на уровне контекста ([permissions.js](./src/app/admin/context/permissions.js), [AdminContext.jsx](./src/app/admin/context/AdminContext.jsx)).

| Возможность                                                       |    Admin (единственный)    |                Curator                |          Student           |
| ----------------------------------------------------------------- | :------------------------: | :-----------------------------------: | :------------------------: |
| Доступ к `/admin/*` (Admin Panel, Reports, Settings)              |             Да             |          Запрещён (редирект)          |    Запрещён (редирект)     |
| Создание / редактирование / деактивация / удаление кураторов      |             Да             |                  Нет                  |            Нет             |
| Назначение и смена куратора студента                              |             Да             |                  Нет                  |            Нет             |
| Просмотр всех студентов и глобальной аналитики                    |             Да             |           Нет (только свои)           |     Нет (только себя)      |
| Управление глобальными шаблонами, ресурсами, категориями, циклами |             Да             |       Только чтение библиотеки        | Только чтение назначенного |
| Просмотр подробного профиля назначенного студента                 |        Все студенты        |          Только назначенные           |    Только свой профиль     |
| Создание / редактирование / подтверждение Goals & Plans           |             Да             |          По своим студентам           | Просмотр и запрос проверки |
| Назначение заданий, проверка работ, перенос дедлайнов             |             Да             |          По своим студентам           |  Сдача и пересдача работ   |
| Issues & Feedback и Internal Notes                                | Все + `Admin-only` заметки | По своим студентам (без `Admin-only`) |     Скрыто от студента     |
| Редактирование своего профиля и настроек уведомлений              |       Профиль Admin        |     Только свой профиль куратора      |  Разрешённые поля профиля  |
| Чтение уведомлений                                                |       Да + рассылки        |    Свои уведомления (без рассылок)    | Только чтение (без ответа) |

### Правила защиты маршрутов

- При попытке открыть `/admin/*` под ролью `curator` или `student` административные компоненты не рендерятся, пользователь перенаправляется на `/curator/dashboard` или `/student/dashboard`.
- При попытке открыть `/curator/*` или `/profile/curator` под ролью `admin` или `student` пользователь перенаправляется на `/admin/dashboard` или `/student/dashboard`.
- При прямом переходе куратора на `/curator/students/[id]` для неназначенного или чужого студента выполняется редирект на `/curator/students`.

---

## 3. Функциональные модули

### 3.1 Личный профиль студента (`/student` и `/student/profile`)

- **Personal Information**: ФИО, email, страна проживания, целевые страны, специальность, класс, год выпуска, цикл поступления, дата старта программы, назначенный куратор (только чтение), фото профиля.
- **Academic Background**: школы, GPA, шкала оценивания, академические записи по семестрам, SAT, IELTS, TOEFL и дополнительные экзамены (AP/IB/олимпиады).
- **Activities & Achievements**: Extracurricular Activities, Projects, Research, Work Experience, Awards & Honors, External Links (добавление/редактирование/удаление через модальные окна).
- **Universities**: университет, страна, целевая программа, тип подачи (`Early Action`, `Early Decision`, `Regular Decision`, `UCAS`, `Rolling`), дедлайн, статус.

### 3.2 Профиль и рабочий кабинет куратора (`/curator/*` и `/profile/curator`)

- **Work Overview**: Assigned Students, Active Students, Completed Students, Pending Reviews, Overdue Assignments, Average Student Progress.
- **My Students**: фильтрация по статусу, циклу, просрочкам и проверкам, переход в карточку назначенного студента.
- **My Activity**: фильтрация по недавно проверенным и назначенным заданиям, изменённым целям, перенесённым дедлайнам и комментариям.
- **Settings**: редактирование разрешённых полей собственного профиля, фото, язык интерфейса (`English`, `Русский`, `Кыргызча`) и настройки уведомлений.

### 3.3 Задания, сдача и проверка

- **Шаблоны (`assignmentTemplates`)**: создание, редактирование, копирование, архивирование и собственные категории. Изменение шаблона **не изменяет** уже назначенные задания; редактирование задания одного студента **не влияет** на других.
- **Статусы заданий**: `Assigned`, `In Progress`, `Submitted`, `Under Review`, `Revision Required`, `Approved`, `Overdue`.
- **Попытки сдачи**: текстовый ответ, внешняя ссылка, загрузка нескольких файлов-вложений. При возврате на доработку отображается красный индикатор, комментарий куратора и кнопка `Resubmit`; каждая повторная сдача добавляется новой записью в `submissions[]`.

### 3.4 Цели и реальный прогресс (`Goals & Plans`)

- **Стадии**: `Discovery`, `Profile Building`, `Testing`, `Shortlisting`, `Essays & Docs`, `Submission`.
- **Статусы целей**: `Not Started`, `In Progress`, `Ready for Review`, `Completed`, `On Hold`.
- **Формула прогресса студента**:
  $$\text{Progress (\%)} = \text{round}\left(\frac{\sum_{g \in \text{Completed}} \text{weight}(g)}{\sum_{g \in \text{AllGoals}} \text{weight}(g)} \times 100\right)$$
- Студент может отметить готовность (`Ready for Review`), но подтвердить завершение цели (`Completed`) могут только куратор или администратор.

### 3.5 Дедлайны и история проблем (`Deadlines & Student Issues`)

- Хранит `initialDate`, текущую `date`, `actualSubmittedAt`, `rescheduleCount`, `rescheduleHistory[]` с причинами, `historicalOverdue` и вычисляемые дни опоздания.
- Инциденты (`Missed Meeting`, `Broken Agreement`, `Repeated Resubmission`, `Overdue Escalation`, `Other Issue`) разделяются на активные (`Open`, `In Progress`) и закрытые (`Resolved`, `Closed`) и не удаляются после закрытия.

### 3.6 Уведомления (`Notifications`)

- Поддерживаемые типы событий: `New Assignment`, `New Goal`, `Deadline Changed`, `Deadline Reminder`, `Overdue`, `New Feedback`, `Submission Approved`, `Revision Required`, `New Plan Version`.
- Поддерживает индикатор непрочитанных, `Mark as Read`, `Mark All as Read`, фильтры и переход по ссылке к связанному заданию, цели, дедлайну или профилю студента.

---

## 4. Проектирование базы данных (Database Design v1.0)

Ниже приведена целевая реляционная/документная модель данных, полностью согласованная со структурами текущего frontend state в [mockAdminData.js](./src/app/admin/data/mockAdminData.js).

```mermaid
erDiagram
    USERS ||--o| CURATORS : "has profile"
    USERS ||--o| STUDENTS : "has profile"
    CURATORS ||--o{ STUDENTS : "mentors (curator_id)"
    STUDENTS ||--o{ STUDENT_SCHOOLS : "attends"
    STUDENTS ||--o{ ACADEMIC_RECORDS : "has"
    STUDENTS ||--o{ TEST_SCORES : "has"
    STUDENTS ||--o{ STUDENT_ACTIVITIES : "logs"
    STUDENTS ||--o{ STUDENT_UNIVERSITIES : "applies"
    STUDENTS ||--o{ STUDENT_DOCUMENTS : "uploads"
    STUDENTS ||--o{ GOALS : "owns"
    GOALS ||--o{ GOAL_MILESTONES : "contains"
    ASSIGNMENT_TEMPLATES ||--o{ ASSIGNMENTS : "instantiates"
    STUDENTS ||--o{ ASSIGNMENTS : "receives"
    GOALS ||--o{ ASSIGNMENTS : "links (goal_id)"
    ASSIGNMENTS ||--o{ ASSIGNMENT_SUBMISSIONS : "versions"
    ASSIGNMENTS ||--o{ ASSIGNMENT_REVIEWS : "reviews"
    STUDENTS ||--o{ DEADLINES : "tracks"
    DEADLINES ||--o{ DEADLINE_RESCHEDULES : "audit"
    STUDENTS ||--o{ STUDENT_ISSUES : "incidents"
    STUDENTS ||--o{ INTERNAL_NOTES : "staff notes"
    STUDENTS ||--o{ NOTIFICATIONS : "receives"
```

### Основные таблицы и поля

1. **`admin_settings` (единая конфигурация и единственный Admin)**
   - `id`, `admin_name`, `admin_email` (`admin@wise.edu`), `admin_role`, `platform_name`, `default_cycle`, `cycles[]`, `groups[]`, `assignment_categories[]`, `resource_categories[]`, `auto_deadline_reminders`, `escalate_overdue_tasks`, `require_curator_approval`, `digest_frequency`.
2. **`curators`**
   - `id` (`cur-*`), `name`, `initials`, `photo_url`, `email` (unique), `phone`, `specialization`, `region`, `capacity`, `status` (`Active` | `On Leave` | `Inactive`), `joined`, `rating`, `language`, `notification_prefs` (JSON), `bio`.
3. **`students`**
   - `id` (`stu-*`), `curator_id` (FK -> `curators.id`, nullable), `name`, `initials`, `photo_url`, `email` (unique), `phone`, `country`, `city`, `target_country`, `target_countries[]`, `major`, `grade`, `graduation_year`, `program_start_date`, `gpa`, `grading_scale`, `sat_score`, `ielts_score`, `toefl_score`, `group`, `cycle`, `status` (`Active` | `Archived`), `joined_date`, `attention_reason`.
   - Связанные коллекции профиля:
     - `student_schools`: `id`, `student_id`, `name`, `location`, `years`, `curriculum`
     - `academic_records`: `id`, `student_id`, `term`, `gpa`, `rank`, `status`
     - `test_scores`: `id`, `student_id`, `name`, `score`, `date`
     - `student_activities`: `id`, `student_id`, `category`, `title`, `role`, `period`, `impact`, `link`
     - `student_universities`: `id`, `student_id`, `name`, `country`, `intended_program`, `application_type`, `deadline`, `status`
     - `student_documents`: `id`, `student_id`, `name`, `type`, `status`, `uploaded_at`
4. **`goals` и `goal_milestones`**
   - `goals`: `id`, `student_id`, `curator_id`, `title`, `description`, `stage`, `priority`, `weight` (numeric), `target_date`, `progress`, `status` (`Not Started` | `In Progress` | `Ready for Review` | `Completed` | `On Hold`), `completion_criteria`, `confirmed_by`, `confirmed_at`, `notes`.
   - `goal_milestones`: `id`, `goal_id`, `title`, `completed`, `due_date`.
5. **`assignment_templates` и `assignments`**
   - `assignment_templates`: `id`, `title`, `description`, `category`, `priority`, `default_days`, `archived`, `created_at`, `updated_at`.
   - `assignments` (независимый экземпляр на студента): `id`, `template_id` (nullable FK), `student_id` (FK), `curator_id` (FK), `goal_id` (nullable FK), `title`, `description`, `personal_instruction`, `category`, `priority`, `initial_deadline`, `deadline`, `actual_submitted_at`, `reschedule_count`, `revision_count`, `status`, `feedback`, `archived`.
   - `assignment_submissions`: `id`, `assignment_id`, `attempt_number`, `submitted_at`, `text`, `external_link`, `attachments[]` (`{ id, name, size, type }`).
   - `assignment_reviews`: `id`, `assignment_id`, `reviewer_name`, `reviewed_at`, `decision`, `feedback`.
   - `assignment_history`: `id`, `template_id`, `template_title`, `assigned_by`, `assigned_at`, `target_label`, `student_ids[]`, `deadline_summary`, `goal_title`.
6. **`deadlines` и `deadline_reschedules`**
   - `deadlines`: `id`, `student_id`, `title`, `category`, `initial_date`, `date`, `actual_submitted_at`, `reschedule_count`, `reschedule_reason`, `historical_overdue`, `urgent`, `completed`, `notes`.
   - `deadline_reschedules`: `id`, `deadline_id` / `assignment_id`, `from_date`, `to_date`, `reason`, `by`, `at`.
7. **`student_issues` и `internal_notes`**
   - `student_issues`: `id`, `student_id`, `category`, `title`, `description`, `status` (`Open` | `In Progress` | `Resolved` | `Closed`), `severity`, `reported_by`, `created_at`, `resolved_at`, `curator_comment`.
   - `internal_notes`: `id`, `student_id`, `author`, `role`, `admin_only` (boolean), `created_at`, `text`.
8. **`resources`**
   - `id`, `title`, `description`, `category`, `type` (`PDF` | `Video` | `Article` | `Link` | `Guide`), `visibility` (`Published` | `Draft`), `archived`, `audience_type` (`All Students` | `Group` | `Individual Student`), `audience_target`, `url`, `date`.
9. **`notifications` и `activity_logs`**
   - `notifications`: `id`, `title`, `message`, `type` (9 event types), `target_role`, `student_id`, `curator_id`, `related_type`, `related_id`, `target_href`, `admin_href`, `recipient_type`, `recipient_label`, `total_recipients`, `read_count`, `sent_at`, `status`, `read`.
   - `activity_logs`: `id`, `student_id`, `curator_id`, `actor`, `action`, `time`, `type`, `category`.

---

## 5. Стек и структура проекта

- **Framework**: Next.js `16.4.5` (App Router, Turbopack)
- **UI**: React `19.3.0`, CSS Modules, `lucide-react`
- **State**: Общий клиентский React Context ([Providers.jsx](./src/app/providers/Providers.jsx) → `WiseStateRoot` в [AdminContext.jsx](./src/app/admin/context/AdminContext.jsx)) + mock-данные в [mockAdminData.js](./src/app/admin/data/mockAdminData.js).

```text
src/
├── app/
│   ├── page.jsx                  # Homepage (Landing)
│   ├── login/                    # Вход в систему и выбор демо-роли
│   ├── admin/                    # Закрытый кабинет единственного Admin
│   ├── curator/                  # Изолированный рабочий кабинет Curator
│   ├── profile/curator/          # Личный профиль и настройки Curator
│   ├── student/                  # Личный профиль, задания, ресурсы, вузы, уведомления студента
│   └── providers/                # Корневой провайдер состояния
└── components/layout/            # Публичный Header и Footer
```

---

## 6. Запуск и тестирование (Frontend Demo)

```bash
npm install
npm run dev
```

Откройте [http://localhost:3000/login](http://localhost:3000/login). Для проверки прав доступны встроенные демо-аккаунты (пароль любой непустой при вводе вручную или вход в один клик):

- **Admin (единственный)**: `admin@wise.edu` → `/admin/dashboard`
- **Curator 1**: `sarah.johnson@wise.edu` → `/curator/dashboard`
- **Curator 2**: `michael.brown@wise.edu` → `/curator/dashboard`
- **Student**: `alex.morgan@student.wise.edu` → `/student/dashboard`

Команды проверки кода:

```bash
npm run lint
npm run build
```
