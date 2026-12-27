/**
 * Centralized human-readable error formatting for the WISE frontend.
 *
 * Ensures users never see raw code strings, stack traces, camelCase DTO field
 * names, raw JSON/HTML payloads, Prisma/SQL errors, or generic HTTP status codes.
 */

const FIELD_LABELS = {
  meetingSummary: { en: "Meeting Summary", ru: "Краткое резюме встречи" },
  topicsDiscussed: { en: "Topics Discussed", ru: "Обсуждённые темы" },
  studentProgress: { en: "Student Progress", ru: "Прогресс студента" },
  problemsOrQuestions: { en: "Problems or Questions", ru: "Проблемы и вопросы" },
  additionalComments: { en: "Additional Comments", ru: "Дополнительные комментарии" },
  internalStaffNotes: { en: "Internal Staff Notes", ru: "Внутренние заметки персонала" },
  internalNotes: { en: "Internal Notes", ru: "Внутренние заметки" },
  title: { en: "Title", ru: "Название" },
  titleRu: { en: "Russian Title", ru: "Название на русском" },
  name: { en: "Name", ru: "Имя" },
  nameEn: { en: "English Name", ru: "Название на английском" },
  nameRu: { en: "Russian Name", ru: "Название на русском" },
  fullName: { en: "Full Name", ru: "Полное имя" },
  firstName: { en: "First Name", ru: "Имя" },
  lastName: { en: "Last Name", ru: "Фамилия" },
  email: { en: "Email", ru: "Электронная почта" },
  password: { en: "Password", ru: "Пароль" },
  currentPassword: { en: "Current Password", ru: "Текущий пароль" },
  newPassword: { en: "New Password", ru: "Новый пароль" },
  phone: { en: "Phone Number", ru: "Номер телефона" },
  parentPhone: { en: "Parent Phone Number", ru: "Телефон родителя" },
  topic: { en: "Discussion Topic", ru: "Тема обсуждения" },
  notes: { en: "Notes", ru: "Заметки" },
  note: { en: "Note", ru: "Заметка" },
  description: { en: "Description", ru: "Описание" },
  descriptionRu: { en: "Russian Description", ru: "Описание на русском" },
  instructions: { en: "Instructions", ru: "Инструкции" },
  additionalInstructions: { en: "Additional Instructions", ru: "Дополнительные инструкции" },
  personalInstruction: { en: "Personal Instructions", ru: "Индивидуальные инструкции" },
  submissionRequirements: { en: "Submission Requirements", ru: "Требования к сдаче" },
  submissionNote: { en: "Submission Note", ru: "Комментарий к работе" },
  feedback: { en: "Feedback", ru: "Обратная связь" },
  curatorComment: { en: "Curator Comment", ru: "Комментарий куратора" },
  historyComment: { en: "Comment", ru: "Комментарий" },
  reason: { en: "Reason", ru: "Причина" },
  changeReason: { en: "Change Reason", ru: "Причина изменения" },
  rescheduleReason: { en: "Reschedule Reason", ru: "Причина переноса" },
  rejectionReason: { en: "Rejection Reason", ru: "Причина отклонения" },
  overrideReason: { en: "Override Reason", ru: "Причина изменения" },
  attentionReason: { en: "Attention Reason", ru: "Причина внимания" },
  meetingUrl: { en: "Meeting Link", ru: "Ссылка на встречу" },
  externalUrl: { en: "External Link", ru: "Внешняя ссылка" },
  externalLink: { en: "External Link", ru: "Внешняя ссылка" },
  externalVideoUrl: { en: "Video Link", ru: "Ссылка на видео" },
  url: { en: "Link", ru: "Ссылка" },
  website: { en: "Website", ru: "Веб-сайт" },
  photoUrl: { en: "Photo URL", ru: "Ссылка на фото" },
  reportUrl: { en: "Report Link", ru: "Ссылка на отчёт" },
  roadmapUrl: { en: "Roadmap Link", ru: "Ссылка на дорожную карту" },
  scheduledStartAt: { en: "Meeting Date & Time", ru: "Дата и время встречи" },
  durationMinutes: { en: "Meeting Duration", ru: "Длительность встречи" },
  slotDurationMinutes: { en: "Slot Duration", ru: "Длительность слота" },
  deadlineAt: { en: "Deadline", ru: "Дедлайн" },
  defaultDeadlineAt: { en: "Default Deadline", ru: "Дедлайн по умолчанию" },
  currentDeadlineAt: { en: "Current Deadline", ru: "Текущий дедлайн" },
  applicationDeadlineAt: { en: "Application Deadline", ru: "Дедлайн подачи" },
  dueAt: { en: "Due Date", ru: "Срок выполнения" },
  newDueAt: { en: "New Due Date", ru: "Новый срок" },
  startAt: { en: "Start Time", ru: "Время начала" },
  endAt: { en: "End Time", ru: "Время окончания" },
  startDate: { en: "Start Date", ru: "Дата начала" },
  endDate: { en: "End Date", ru: "Дата окончания" },
  startTime: { en: "Start Time", ru: "Время начала" },
  endTime: { en: "End Time", ru: "Время окончания" },
  date: { en: "Date", ru: "Дата" },
  targetDate: { en: "Target Date", ru: "Целевая дата" },
  testDate: { en: "Test Date", ru: "Дата экзамена" },
  awardDate: { en: "Award Date", ru: "Дата награды" },
  registrationDate: { en: "Registration Date", ru: "Дата регистрации" },
  programStartDate: { en: "Program Start Date", ru: "Дата начала программы" },
  programEndDate: { en: "Program End Date", ru: "Дата окончания программы" },
  timezone: { en: "Timezone", ru: "Часовой пояс" },
  defaultTimezone: { en: "Default Timezone", ru: "Часовой пояс по умолчанию" },
  locale: { en: "Language", ru: "Язык" },
  language: { en: "Language", ru: "Язык" },
  country: { en: "Country", ru: "Страна" },
  targetCountry: { en: "Target Country", ru: "Целевая страна" },
  targetCountries: { en: "Target Countries", ru: "Целевые страны" },
  city: { en: "City", ru: "Город" },
  region: { en: "Region", ru: "Регион" },
  citizenship: { en: "Citizenship", ru: "Гражданство" },
  gpa: { en: "GPA", ru: "Средний балл (GPA)" },
  gradingScale: { en: "Grading Scale", ru: "Шкала оценок" },
  grade: { en: "Grade", ru: "Класс / курс" },
  classRank: { en: "Class Rank", ru: "Рейтинг в классе" },
  graduationYear: { en: "Graduation Year", ru: "Год выпуска" },
  academicYear: { en: "Academic Year", ru: "Учебный год" },
  satScore: { en: "SAT Score", ru: "Балл SAT" },
  actScore: { en: "ACT Score", ru: "Балл ACT" },
  ieltsScore: { en: "IELTS Score", ru: "Балл IELTS" },
  toeflScore: { en: "TOEFL Score", ru: "Балл TOEFL" },
  score: { en: "Score", ru: "Балл" },
  maxScore: { en: "Maximum Score", ru: "Максимальный балл" },
  progressPercent: { en: "Progress", ru: "Прогресс" },
  weight: { en: "Weight", ru: "Вес" },
  priority: { en: "Priority", ru: "Приоритет" },
  status: { en: "Status", ru: "Статус" },
  studentStatus: { en: "Student Status", ru: "Статус студента" },
  readinessStatus: { en: "Readiness Status", ru: "Статус готовности" },
  verificationStatus: { en: "Verification Status", ru: "Статус проверки" },
  resultStatus: { en: "Result Status", ru: "Статус результата" },
  severity: { en: "Severity", ru: "Важность" },
  role: { en: "Role", ru: "Роль" },
  category: { en: "Category", ru: "Категория" },
  subcategory: { en: "Subcategory", ru: "Подкатегория" },
  type: { en: "Type", ru: "Тип" },
  documentType: { en: "Document Type", ru: "Тип документа" },
  assignmentType: { en: "Assignment Type", ru: "Тип задания" },
  applicationType: { en: "Application Type", ru: "Тип заявки" },
  requestType: { en: "Request Type", ru: "Тип запроса" },
  resourceType: { en: "Resource Type", ru: "Тип ресурса" },
  universityType: { en: "University Type", ru: "Тип университета" },
  degreeLevel: { en: "Degree Level", ru: "Уровень образования" },
  educationLevel: { en: "Education Level", ru: "Уровень образования" },
  major: { en: "Major", ru: "Специальность" },
  intendedMajors: { en: "Intended Majors", ru: "Выбранные специальности" },
  intendedProgramName: { en: "Intended Program", ru: "Выбранная программа" },
  specialization: { en: "Specialization", ru: "Специализация" },
  organization: { en: "Organization", ru: "Организация" },
  bio: { en: "Bio", ru: "О себе" },
  body: { en: "Message", ru: "Текст сообщения" },
  message: { en: "Message", ru: "Сообщение" },
  content: { en: "Content", ru: "Содержимое" },
  textContent: { en: "Text Content", ru: "Текст" },
  prompt: { en: "Prompt", ru: "Задание" },
  explanation: { en: "Explanation", ru: "Пояснение" },
  impact: { en: "Impact", ru: "Результат" },
  nextAction: { en: "Next Action", ru: "Следующий шаг" },
  academicSummary: { en: "Academic Summary", ru: "Академическая сводка" },
  fileName: { en: "File Name", ru: "Имя файла" },
  originalFileName: { en: "File Name", ru: "Имя файла" },
  fileSizeBytes: { en: "File Size", ru: "Размер файла" },
  mimeType: { en: "File Type", ru: "Тип файла" },
  studentId: { en: "Student", ru: "Студент" },
  targetStudentId: { en: "Student", ru: "Студент" },
  curatorId: { en: "Curator", ru: "Куратор" },
  primaryCuratorId: { en: "Primary Curator", ru: "Основной куратор" },
  mentorId: { en: "Mentor", ru: "Ментор" },
  universityId: { en: "University", ru: "Университет" },
  programId: { en: "Program", ru: "Программа" },
  admissionCycleId: { en: "Admission Cycle", ru: "Цикл поступления" },
  applicationId: { en: "Application", ru: "Заявка" },
  assignmentId: { en: "Assignment", ru: "Задание" },
  documentId: { en: "Document", ru: "Документ" },
  goalId: { en: "Goal", ru: "Цель" },
  milestoneId: { en: "Milestone", ru: "Этап" },
  meetingId: { en: "Meeting", ru: "Встреча" },
  groupId: { en: "Group", ru: "Группа" },
  mainGroupId: { en: "Main Group", ru: "Основная группа" },
  subgroupId: { en: "Subgroup", ru: "Подгруппа" },
  slotId: { en: "Time Slot", ru: "Временной слот" },
  moduleId: { en: "Module", ru: "Модуль" },
  lessonId: { en: "Lesson", ru: "Урок" },
  categoryId: { en: "Category", ru: "Категория" },
  templateId: { en: "Template", ru: "Шаблон" },
  page: { en: "Page", ru: "Страница" },
  limit: { en: "Page Size", ru: "Количество записей" },
  capacity: { en: "Capacity", ru: "Вместимость" },
  maxAttempts: { en: "Maximum Attempts", ru: "Максимум попыток" },
  passingScorePercent: { en: "Passing Score", ru: "Проходной балл" },
  estimatedMinutes: { en: "Estimated Duration", ru: "Ориентировочное время" },
  hoursPerWeek: { en: "Hours per Week", ru: "Часов в неделю" },
  weeksPerYear: { en: "Weeks per Year", ru: "Недель в году" },
  year: { en: "Year", ru: "Год" },
  month: { en: "Month", ru: "Месяц" },
};

// Reverse index from humanized English label (lowercased) -> bilingual pair
const ENGLISH_LABEL_TO_PAIR = Object.values(FIELD_LABELS).reduce((acc, pair) => {
  acc[pair.en.toLowerCase()] = pair;
  return acc;
}, {});

const EXACT_TRANSLATIONS = {
  "internal server error": {
    en: "Something went wrong on the server. Please try again later.",
    ru: "Произошла внутренняя ошибка сервера. Пожалуйста, попробуйте чуть позже.",
  },
  "something went wrong on the server. please try again later.": {
    en: "Something went wrong on the server. Please try again later.",
    ru: "Произошла внутренняя ошибка сервера. Пожалуйста, попробуйте чуть позже.",
  },
  "the service is temporarily unavailable. please try again in a moment.": {
    en: "The service is temporarily unavailable. Please try again in a moment.",
    ru: "Сервис временно недоступен. Пожалуйста, попробуйте через минуту.",
  },
  "unable to reach the wise server. please check your connection and try again.": {
    en: "Unable to reach the server. Please check your internet connection and try again.",
    ru: "Не удалось связаться с сервером. Проверьте подключение к интернету и попробуйте снова.",
  },
  "unable to reach the server. please check your internet connection and try again.": {
    en: "Unable to reach the server. Please check your internet connection and try again.",
    ru: "Не удалось связаться с сервером. Проверьте подключение к интернету и попробуйте снова.",
  },
  "your session has expired. please sign in again.": {
    en: "Your session has expired. Please sign in again.",
    ru: "Сессия истекла. Пожалуйста, войдите в аккаунт снова.",
  },
  "unauthorized": {
    en: "Your session has expired. Please sign in again.",
    ru: "Сессия истекла. Пожалуйста, войдите в аккаунт снова.",
  },
  "authentication is required.": {
    en: "Please sign in to continue.",
    ru: "Для продолжения необходимо войти в систему.",
  },
  "invalid email or password.": {
    en: "Invalid email or password.",
    ru: "Неверный email или пароль.",
  },
  "forbidden": {
    en: "You do not have permission to perform this action.",
    ru: "Недостаточно прав для выполнения этого действия.",
  },
  "forbidden resource": {
    en: "You do not have permission to perform this action.",
    ru: "Недостаточно прав для выполнения этого действия.",
  },
  "access denied.": {
    en: "You do not have permission to perform this action.",
    ru: "Недостаточно прав для выполнения этого действия.",
  },
  "you do not have permission to perform this action.": {
    en: "You do not have permission to perform this action.",
    ru: "Недостаточно прав для выполнения этого действия.",
  },
  "blocked cross-origin request.": {
    en: "Security check failed. Please refresh the page and try again.",
    ru: "Ошибка проверки безопасности. Обновите страницу и попробуйте снова.",
  },
  "not found": {
    en: "The requested item was not found.",
    ru: "Запрашиваемые данные не найдены.",
  },
  "the requested item was not found.": {
    en: "The requested item was not found.",
    ru: "Запрашиваемые данные не найдены.",
  },
  "the requested resource was not found.": {
    en: "The requested item was not found.",
    ru: "Запрашиваемые данные не найдены.",
  },
  "a record with the provided unique value already exists.": {
    en: "A record with these details already exists.",
    ru: "Запись с такими данными уже существует.",
  },
  "this item is linked to another record and cannot be changed or removed.": {
    en: "This item is linked to another record and cannot be changed or removed.",
    ru: "Эта запись связана с другими данными и не может быть изменена или удалена.",
  },
  "referenced entity does not exist or cannot be removed.": {
    en: "This item is linked to another record and cannot be changed or removed.",
    ru: "Эта запись связана с другими данными и не может быть изменена или удалена.",
  },
  "one of the entered values is too long. please shorten it and try again.": {
    en: "One of the entered values is too long. Please shorten it and try again.",
    ru: "Одно из введённых значений слишком длинное. Сократите текст и попробуйте снова.",
  },
  "the submitted data is too large. please shorten the text or reduce the file size and try again.": {
    en: "The submitted data is too large. Please shorten the text or reduce the file size and try again.",
    ru: "Переданные данные слишком велики. Сократите текст или уменьшите размер файла и попробуйте снова.",
  },
  "invalid request format. please refresh the page and try again.": {
    en: "Invalid request format. Please refresh the page and try again.",
    ru: "Некорректный формат запроса. Обновите страницу и попробуйте снова.",
  },
  "some submitted fields have an invalid format. please check the form and try again.": {
    en: "Some submitted fields have an invalid format. Please check the form and try again.",
    ru: "Некоторые поля заполнены в неверном формате. Проверьте форму и попробуйте снова.",
  },
  "please check the entered data and try again.": {
    en: "Please check the entered data and try again.",
    ru: "Проверьте введённые данные и попробуйте снова.",
  },
  "too many requests. please wait a moment and try again.": {
    en: "Too many requests. Please wait a moment and try again.",
    ru: "Слишком много запросов. Подождите немного и попробуйте снова.",
  },
  "too many requests. please wait a few minutes and try again.": {
    en: "Too many requests. Please wait a few minutes and try again.",
    ru: "Слишком много запросов. Подождите несколько минут и попробуйте снова.",
  },
  "could not save or process the data. please try again.": {
    en: "Could not save or process the data. Please try again.",
    ru: "Не удалось сохранить или обработать данные. Попробуйте ещё раз.",
  },
  "the requested item link or identifier is invalid.": {
    en: "The requested item link or identifier is invalid.",
    ru: "Некорректная ссылка или идентификатор записи.",
  },
  "invalid identifier format provided.": {
    en: "The requested item link or identifier is invalid.",
    ru: "Некорректная ссылка или идентификатор записи.",
  },
  "please write at least one meeting note field before publishing to the student.": {
    en: "Please fill in at least one meeting note field before publishing to the student.",
    ru: "Заполните хотя бы одно поле заметок встречи перед публикацией для студента.",
  },
  "cannot modify notes, tasks, or homework on a cancelled meeting.": {
    en: "Cannot modify notes, tasks, or homework on a cancelled meeting.",
    ru: "Нельзя изменять заметки, задачи или домашние задания у отменённой встречи.",
  },
  "students cannot create or modify staff meeting notes, tasks, or homework.": {
    en: "Students cannot edit staff meeting notes, tasks, or homework.",
    ru: "Студенты не могут редактировать заметки, задачи или домашние задания встречи.",
  },
  "file exceeds the 5 mb upload limit for assignment submissions.": {
    en: "File exceeds the 5 MB upload limit for assignment submissions.",
    ru: "Размер файла превышает лимит 5 МБ для загрузки работы.",
  },
  "unsupported file type. allowed: pdf, doc, docx, txt, rtf, png, jpg, webp.": {
    en: "Unsupported file type. Allowed formats: PDF, DOC, DOCX, TXT, RTF, PNG, JPG, WEBP.",
    ru: "Неподдерживаемый формат файла. Допустимые форматы: PDF, DOC, DOCX, TXT, RTF, PNG, JPG, WEBP.",
  },
};

const ENTITY_NOT_FOUND_LABELS = {
  assignment: { en: "Assignment", ru: "Задание" },
  submission: { en: "Submission", ru: "Отправленная работа" },
  application: { en: "Application", ru: "Заявка" },
  student: { en: "Student", ru: "Студент" },
  "active student": { en: "Student", ru: "Студент" },
  curator: { en: "Curator", ru: "Куратор" },
  mentor: { en: "Mentor", ru: "Ментор" },
  meeting: { en: "Meeting", ru: "Встреча" },
  document: { en: "Document", ru: "Документ" },
  goal: { en: "Goal", ru: "Цель" },
  milestone: { en: "Milestone", ru: "Этап" },
  university: { en: "University", ru: "Университет" },
  "admission cycle": { en: "Admission cycle", ru: "Цикл поступления" },
  deadline: { en: "Deadline", ru: "Дедлайн" },
  group: { en: "Group", ru: "Группа" },
  subgroup: { en: "Subgroup", ru: "Подгруппа" },
  slot: { en: "Time slot", ru: "Временной слот" },
  task: { en: "Task", ru: "Задача" },
  request: { en: "Request", ru: "Запрос" },
  resource: { en: "Resource", ru: "Ресурс" },
  module: { en: "Module", ru: "Модуль" },
  lesson: { en: "Lesson", ru: "Урок" },
  note: { en: "Note", ru: "Заметка" },
  issue: { en: "Issue", ru: "Проблема" },
  user: { en: "User", ru: "Пользователь" },
};

const TECHNICAL_ERROR_PATTERNS = [
  /^cannot\s+(get|post|put|patch|delete|head|options)\s+\//i,
  /^request failed with status\s+\d+/i,
  /^http[_\s]\d{3}$/i,
  /^(failed to fetch|load failed|networkerror when attempting to fetch resource)/i,
  /\b(typeerror|referenceerror|syntaxerror|rangeerror|urierror|evalerror|domexception)\b/i,
  /\b(prismaclient|invalid `prisma\.|sqlstate|postgres|pg_catalog|database_error_p\d+)\b/i,
  /\b(econnrefused|etimedout|enotfound|econnreset|epipe|eacces|err_network|err_connection)\b/i,
  /\bunexpected token\b|\bunexpected end of json\b|\bjson at position\b|\binvalid json\b/i,
  /\bcannot read propert(?:y|ies) of\b|\bis not a function\b|\bis not defined\b/i,
  /\brequest entity too large\b|\bentity\.too\.large\b/i,
  /\n\s+at\s+/,
  /webpack-internal:\/\/|node_modules\//i,
  /^\s*<!doctype\s+html/i,
  /^\s*<html[\s>]/i,
];

export function getActiveUiLanguage(overrideLang) {
  if (overrideLang === "ru" || overrideLang === "en") return overrideLang;
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem("wise_lang");
      if (saved === "ru" || saved === "en") return saved;
    } catch {
      // Ignore storage access errors
    }
  }
  if (typeof document !== "undefined") {
    const htmlLang = (document.documentElement?.lang || "").toLowerCase();
    if (htmlLang.startsWith("ru")) return "ru";
  }
  return "en";
}

function formatNumber(raw, lang) {
  const numeric = Number(String(raw).replace(/,/g, "").replace(/\s+/g, ""));
  if (!Number.isFinite(numeric)) return String(raw);
  return numeric.toLocaleString(lang === "ru" ? "ru-RU" : "en-US");
}

function resolveFieldLabel(rawField, lang) {
  const clean = String(rawField || "").trim();
  if (!clean) return lang === "ru" ? "Поле" : "Field";

  const byEnglishLabel = ENGLISH_LABEL_TO_PAIR[clean.toLowerCase()];
  if (byEnglishLabel) {
    return byEnglishLabel[lang];
  }

  const parts = clean
    .split(".")
    .filter((segment) => segment && !/^\d+$/.test(segment));
  const leaf = parts[parts.length - 1] || clean;

  if (FIELD_LABELS[leaf]) {
    return FIELD_LABELS[leaf][lang];
  }

  const spaced = leaf
    .replace(/_/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/\bId$/i, "")
    .trim();

  if (!spaced) return lang === "ru" ? "Поле" : "Field";
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function getDefaultMessageForStatus(status, code, overrideLang) {
  const lang = getActiveUiLanguage(overrideLang);
  const ru = lang === "ru";

  if (code === "NETWORK_ERROR" || status === 0) {
    return ru
      ? "Не удалось связаться с сервером. Проверьте подключение к интернету и попробуйте снова."
      : "Unable to reach the server. Please check your internet connection and try again.";
  }

  if (code === "PAYLOAD_TOO_LARGE" || status === 413) {
    return ru
      ? "Переданные данные слишком велики. Сократите текст или уменьшите размер файла и попробуйте снова."
      : "The submitted data is too large. Please shorten the text or reduce the file size and try again.";
  }

  if (code === "DATABASE_UNAVAILABLE" || status === 502 || status === 503 || status === 504) {
    return ru
      ? "Сервис временно недоступен. Пожалуйста, попробуйте через минуту."
      : "The service is temporarily unavailable. Please try again in a moment.";
  }

  switch (status) {
    case 400:
      return ru
        ? "Проверьте правильность введённых данных и попробуйте снова."
        : "Please check the entered data and try again.";
    case 401:
      return ru
        ? "Сессия истекла. Пожалуйста, войдите в аккаунт снова."
        : "Your session has expired. Please sign in again.";
    case 403:
      return ru
        ? "Недостаточно прав для выполнения этого действия."
        : "You do not have permission to perform this action.";
    case 404:
      return ru
        ? "Запрашиваемые данные не найдены. Возможно, они были удалены."
        : "The requested item was not found. It may have been deleted.";
    case 405:
      return ru
        ? "Это действие сейчас недоступно."
        : "This action is not supported.";
    case 408:
      return ru
        ? "Превышено время ожидания ответа сервера. Попробуйте ещё раз."
        : "The request timed out. Please try again.";
    case 409:
      return ru
        ? "Конфликт данных. Обновите страницу и попробуйте снова."
        : "This action conflicts with existing data. Please refresh and try again.";
    case 415:
      return ru
        ? "Этот формат файла не поддерживается."
        : "This file format is not supported.";
    case 422:
      return ru
        ? "Не удалось обработать введённые данные. Проверьте форму и попробуйте снова."
        : "Some of the submitted data could not be processed. Please review the form and try again.";
    case 429:
      return ru
        ? "Слишком много запросов. Подождите немного и попробуйте снова."
        : "Too many requests. Please wait a moment and try again.";
    default:
      if (status >= 500) {
        return ru
          ? "Произошла внутренняя ошибка сервера. Пожалуйста, попробуйте чуть позже."
          : "Something went wrong on the server. Please try again later.";
      }
      return ru
        ? "Не удалось выполнить запрос. Попробуйте ещё раз."
        : "Unable to complete your request. Please try again.";
  }
}

export function looksLikeTechnicalError(text) {
  if (typeof text !== "string") return true;
  const trimmed = text.trim();
  if (!trimmed) return true;
  return TECHNICAL_ERROR_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function tryFormatValidationSentence(raw, lang) {
  const msg = raw.trim();
  const ru = lang === "ru";
  let match;

  // 1. Unsupported / non-whitelisted property (raw or backend-humanized)
  if (
    /^property [a-zA-Z0-9_.]+ should not exist$/i.test(msg) ||
    /^unsupported field ".+" was included in the request\.?$/i.test(msg)
  ) {
    return ru
      ? "Отправлено неподдерживаемое поле. Обновите страницу и попробуйте снова."
      : "An unsupported field was sent. Please refresh the page and try again.";
  }

  // Strip "each value in " prefix
  const normalized = msg.replace(/^each value in\s+/i, "");

  // 2. Max length (raw class-validator OR backend-humanized)
  match =
    normalized.match(
      /^(.+?)\s+must be shorter than or equal to\s+([\d,\s]+)\s+characters?\.?$/i,
    ) ||
    normalized.match(
      /^(.+?)\s+must be at most\s+([\d,\s]+)\s+characters?\.?$/i,
    );
  if (match) {
    const label = resolveFieldLabel(match[1], lang);
    const limit = formatNumber(match[2], lang);
    return ru
      ? `Поле «${label}» не должно превышать ${limit} символов.`
      : `${label} must be at most ${limit} characters.`;
  }

  // 3. Min length
  match =
    normalized.match(
      /^(.+?)\s+must be longer than or equal to\s+([\d,\s]+)\s+characters?\.?$/i,
    ) ||
    normalized.match(
      /^(.+?)\s+must be at least\s+([\d,\s]+)\s+characters?\.?$/i,
    );
  if (match) {
    const label = resolveFieldLabel(match[1], lang);
    const limit = formatNumber(match[2], lang);
    return ru
      ? `Поле «${label}» должно содержать не менее ${limit} символов.`
      : `${label} must be at least ${limit} characters.`;
  }

  // 4. Required / empty
  match =
    normalized.match(/^(.+?)\s+should not be (?:empty|null or undefined)\.?$/i) ||
    normalized.match(/^(.+?)\s+is required\.?$/i);
  if (match) {
    const label = resolveFieldLabel(match[1], lang);
    return ru ? `Заполните поле «${label}».` : `${label} is required.`;
  }

  // 5. Email
  if (
    /^(.+?)\s+must be an email\.?$/i.test(normalized) ||
    /^please enter a valid email address\.?$/i.test(normalized)
  ) {
    return ru
      ? "Укажите корректный адрес электронной почты."
      : "Please enter a valid email address.";
  }

  // 6. URL
  match =
    normalized.match(/^(.+?)\s+must be a valid (?:http or https url|link starting with http)/i) ||
    normalized.match(/^(.+?)\s+must be a url address\.?$/i);
  if (match) {
    const label = resolveFieldLabel(match[1], lang);
    return ru
      ? `Поле «${label}» должно содержать корректную ссылку (http:// или https://).`
      : `${label} must be a valid link starting with http:// or https://.`;
  }

  // 7. ISO Date
  match =
    normalized.match(/^(.+?)\s+must be a valid iso 8601 date string\.?$/i) ||
    normalized.match(/^(.+?)\s+must be a valid date\.?$/i);
  if (match) {
    const label = resolveFieldLabel(match[1], lang);
    return ru
      ? `Укажите корректную дату в поле «${label}».`
      : `${label} must be a valid date.`;
  }

  // 8. UUID
  match =
    normalized.match(/^(.+?)\s+must be a uuid\.?$/i) ||
    normalized.match(/^please select a valid (.+?)\.?$/i);
  if (match) {
    const label = resolveFieldLabel(match[1], lang);
    return ru
      ? `Выберите корректное значение в поле «${label}».`
      : `Please select a valid ${label}.`;
  }

  // 9. Max numeric value
  match =
    normalized.match(/^(.+?)\s+must not be greater than\s+(-?[\d,.\s]+)\.?$/i) ||
    normalized.match(/^(.+?)\s+must be no greater than\s+(-?[\d,.\s]+)\.?$/i);
  if (match) {
    const label = resolveFieldLabel(match[1], lang);
    const maxVal = formatNumber(match[2], lang);
    return ru
      ? `Значение поля «${label}» не должно превышать ${maxVal}.`
      : `${label} must be no greater than ${maxVal}.`;
  }

  // 10. Min numeric value
  match =
    normalized.match(/^(.+?)\s+must not be less than\s+(-?[\d,.\s]+)\.?$/i) ||
    normalized.match(/^(.+?)\s+must be at least\s+(-?[\d,.\s]+)\.?$/i);
  if (match && !/characters?/i.test(normalized) && !/items?/i.test(normalized)) {
    const label = resolveFieldLabel(match[1], lang);
    const minVal = formatNumber(match[2], lang);
    return ru
      ? `Значение поля «${label}» должно быть не менее ${minVal}.`
      : `${label} must be at least ${minVal}.`;
  }

  // 11. Integer
  match =
    normalized.match(/^(.+?)\s+must be an integer number\.?$/i) ||
    normalized.match(/^(.+?)\s+must be a whole number\.?$/i);
  if (match) {
    const label = resolveFieldLabel(match[1], lang);
    return ru
      ? `Поле «${label}» должно содержать целое число.`
      : `${label} must be a whole number.`;
  }

  // 12. Number
  match =
    normalized.match(/^(.+?)\s+must be a (?:valid )?number/i);
  if (match) {
    const label = resolveFieldLabel(match[1], lang);
    return ru
      ? `Поле «${label}» должно содержать число.`
      : `${label} must be a valid number.`;
  }

  // 13. Boolean
  match =
    normalized.match(/^(.+?)\s+must be a boolean value\.?$/i) ||
    normalized.match(/^(.+?)\s+must be either enabled or disabled\.?$/i);
  if (match) {
    const label = resolveFieldLabel(match[1], lang);
    return ru
      ? `Некорректное значение параметра «${label}».`
      : `${label} has an invalid toggle value.`;
  }

  // 14. String
  match =
    normalized.match(/^(.+?)\s+must be (?:a string|text)\.?$/i);
  if (match) {
    const label = resolveFieldLabel(match[1], lang);
    return ru
      ? `Поле «${label}» должно быть текстом.`
      : `${label} must be text.`;
  }

  // 15. Array
  match =
    normalized.match(/^(.+?)\s+must be (?:an array|a list of items)\.?$/i);
  if (match) {
    const label = resolveFieldLabel(match[1], lang);
    return ru
      ? `Поле «${label}» должно содержать список значений.`
      : `${label} must be a list of items.`;
  }

  // 16. Enum / invalid choice
  match =
    normalized.match(/^(.+?)\s+must be one of the following values:/i) ||
    normalized.match(/^please select a valid value for (.+?)\.?$/i);
  if (match) {
    const label = resolveFieldLabel(match[1], lang);
    return ru
      ? `Выбрано недопустимое значение для поля «${label}».`
      : `Please select a valid value for ${label}.`;
  }

  // 17. Regex / format
  match =
    normalized.match(/^(.+?)\s+must match .+ regular expression\.?$/i) ||
    normalized.match(/^(.+?)\s+has an invalid format\.?$/i);
  if (match) {
    const label = resolveFieldLabel(match[1], lang);
    return ru
      ? `Некорректный формат поля «${label}».`
      : `${label} has an invalid format.`;
  }

  // 18. Entity with raw UUID not found, e.g. `Assignment "550e8400-..." not found.`
  match = normalized.match(
    /^([a-zA-Z ]+?)\s+"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"\s+not found\.?$/i,
  );
  if (match) {
    const key = match[1].trim().toLowerCase();
    const mapped = ENTITY_NOT_FOUND_LABELS[key];
    if (mapped) {
      return ru
        ? `Объект «${mapped.ru}» не найден.`
        : `${mapped.en} was not found.`;
    }
    return ru ? "Запрашиваемая запись не найдена." : "The requested item was not found.";
  }

  return null;
}

function formatSingleMessage(raw, { status = 0, code = "", lang }) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";

  // If the string itself is a JSON error payload (e.g. from res.text()), unwrap it
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object") {
        return formatApiErrorMessage(parsed, {
          status: Number(parsed.statusCode) || status,
          code: parsed.error || code,
          lang,
        });
      }
    } catch {
      // Fall through to technical error check
      return getDefaultMessageForStatus(status, code, lang);
    }
  }

  const exact = EXACT_TRANSLATIONS[trimmed.toLowerCase()];
  if (exact) {
    return exact[lang];
  }

  const validationFormatted = tryFormatValidationSentence(trimmed, lang);
  if (validationFormatted) {
    return validationFormatted;
  }

  if (status >= 500 || looksLikeTechnicalError(trimmed)) {
    return getDefaultMessageForStatus(status, code, lang);
  }

  return trimmed;
}

export function formatApiErrorMessage(
  payload,
  { status = 0, code = "", fallback = "", lang: overrideLang } = {},
) {
  const lang = getActiveUiLanguage(overrideLang);
  const resolvedCode =
    code ||
    (payload && typeof payload === "object" && typeof payload.error === "string"
      ? payload.error
      : "");

  const defaultMsg =
    fallback && !looksLikeTechnicalError(fallback)
      ? fallback
      : getDefaultMessageForStatus(status, resolvedCode, lang);

  if (!payload) {
    return defaultMsg;
  }

  if (typeof payload === "string") {
    const formatted = formatSingleMessage(payload, {
      status,
      code: resolvedCode,
      lang,
    });
    return formatted || defaultMsg;
  }

  if (typeof payload === "object") {
    if (Array.isArray(payload.message)) {
      const parts = Array.from(
        new Set(
          payload.message
            .map((item) =>
              formatSingleMessage(String(item || ""), {
                status,
                code: resolvedCode,
                lang,
              }),
            )
            .filter(Boolean),
        ),
      );
      if (parts.length > 0) {
        return parts.join(" ");
      }
    }

    if (typeof payload.message === "string" && payload.message.trim()) {
      const formatted = formatSingleMessage(payload.message, {
        status,
        code: resolvedCode,
        lang,
      });
      if (formatted) return formatted;
    }

    if (typeof payload.error === "string" && payload.error.trim()) {
      const formatted = formatSingleMessage(payload.error, {
        status,
        code: resolvedCode,
        lang,
      });
      if (formatted && formatted !== payload.error) return formatted;
    }
  }

  return defaultMsg;
}

/**
 * Safely converts ANY thrown error (ApiError, Error, string, unknown) into a
 * clean user-facing message in the active UI language.
 */
export function getFriendlyErrorMessage(err, fallback = "", overrideLang) {
  const lang = getActiveUiLanguage(overrideLang);

  if (!err) {
    return fallback || getDefaultMessageForStatus(500, "", lang);
  }

  const status = typeof err === "object" && typeof err.status === "number" ? err.status : 0;
  const code = typeof err === "object" && typeof err.code === "string" ? err.code : "";

  if (typeof err === "string") {
    return formatApiErrorMessage(err, { status, code, fallback, lang });
  }

  if (typeof err === "object") {
    // Prefer original payload details if available on ApiError so language switches work seamlessly
    if (err.details && (typeof err.details === "object" || typeof err.details === "string")) {
      return formatApiErrorMessage(err.details, {
        status,
        code,
        fallback,
        lang,
      });
    }

    if (typeof err.message === "string" && err.message.trim()) {
      return formatApiErrorMessage(err.message, {
        status,
        code,
        fallback,
        lang,
      });
    }
  }

  return fallback || getDefaultMessageForStatus(status || 500, code, lang);
}
