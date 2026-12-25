/**
 * Bilingual (EN / RU) Terms of Service and Privacy Policy content tailored to
 * the WISE Admissions Management Platform (Students, Curators, Mentors, Admins,
 * Assignments, Meetings, Google Calendar integration, Documents, and LMS).
 */

export const LEGAL_EFFECTIVE_DATE = {
  en: "December 25, 2026",
  ru: "25 декабря 2026 г.",
};

export const LEGAL_CONTACT = {
  whatsappPhone: "13154030957",
  whatsappUrl:
    "https://wa.me/13154030957?text=" +
    encodeURIComponent(
      "Hello! I have a question regarding WISE Terms of Service or Privacy Policy.",
    ),
  email: "support@wiseplatform.edu",
};

export const LEGAL_DOCUMENTS = {
  terms: {
    eyebrow: {
      en: "LEGAL · TERMS OF SERVICE",
      ru: "ПРАВОВАЯ ИНФОРМАЦИЯ · УСЛОВИЯ ИСПОЛЬЗОВАНИЯ",
    },
    titleStart: {
      en: "Terms of",
      ru: "Условия",
    },
    titleAccent: {
      en: "Service",
      ru: "использования",
    },
    lead: {
      en: "These Terms of Service govern your access to and use of the WISE platform, including admissions planning, mentoring workspaces, assignments, meetings, document storage, and learning modules.",
      ru: "Настоящие Условия использования регулируют ваш доступ к платформе WISE и её использование, включая планирование поступления, рабочие пространства менторов и кураторов, задания, встречи, хранение документов и учебные модули.",
    },
    highlights: {
      en: [
        "Role-based accounts for Students, Curators, Mentors, and Administrators",
        "Strict workspace isolation and protection of student educational records",
        "Respect for intellectual property across WISE learning videos and templates",
      ],
      ru: [
        "Ролевой доступ для студентов, кураторов, менторов и администраторов",
        "Строгая изоляция рабочих пространств и защита учебных данных студентов",
        "Защита интеллектуальной собственности на видеоуроки и материалы WISE",
      ],
    },
    sections: [
      {
        id: "acceptance",
        title: {
          en: "1. Acceptance of Terms",
          ru: "1. Принятие условий",
        },
        paragraphs: {
          en: [
            "By accessing or signing in to the WISE Admissions Management Platform (“WISE”, “Platform”, “we”, or “us”), you agree to be bound by these Terms of Service and our Privacy Policy. If you are using WISE on behalf of an educational organization or as a parent/legal guardian of a minor student, you confirm that you have authority to accept these Terms on their behalf.",
            "If you do not agree with these Terms, please discontinue use of the Platform immediately and contact our support team.",
          ],
          ru: [
            "Получая доступ к образовательной платформе WISE («WISE», «Платформа», «мы») или входя в свой аккаунт, вы соглашаетесь соблюдать настоящие Условия использования и нашу Политику конфиденциальности. Если вы используете WISE от имени образовательной организации или в качестве родителя/законного представителя несовершеннолетнего студента, вы подтверждаете наличие полномочий принять данные Условия от их имени.",
            "Если вы не согласны с настоящими Условиями, пожалуйста, прекратите использование Платформы и свяжитесь с нашей службой поддержки.",
          ],
        },
      },
      {
        id: "accounts-roles",
        title: {
          en: "2. Accounts, Roles & Access Security",
          ru: "2. Аккаунты, роли и безопасность доступа",
        },
        paragraphs: {
          en: [
            "WISE provides role-based workspaces for Students, Curators, Mentors, and Administrators. Accounts are provisioned or authorized by WISE administrators to maintain a verified admissions community.",
          ],
          ru: [
            "WISE предоставляет специализированные рабочие пространства для студентов, кураторов, менторов и администраторов. Учётные записи создаются и авторизуются администраторами WISE для поддержания безопасной образовательной среды.",
          ],
        },
        bullets: {
          en: [
            "Keep your login credentials confidential and do not share your account with third parties.",
            "Notify WISE immediately if you suspect unauthorized access to your account or session.",
            "Curators and Mentors may only access records of students actively assigned to them and must preserve confidentiality of private notes and personal operational tasks.",
            "Administrators are responsible for managing user provisioning, role permissions, and compliance within their organization.",
          ],
          ru: [
            "Храните данные для входа в тайне и не передавайте свой аккаунт третьим лицам.",
            "Незамедлительно сообщайте команде WISE при подозрении на несанкционированный доступ к аккаунту или сессии.",
            "Кураторы и менторы имеют доступ только к данным закреплённых за ними студентов и обязаны соблюдать конфиденциальность внутренних заметок и рабочих задач.",
            "Администраторы отвечают за корректное управление ролями, правами доступа и соблюдение правил внутри организации.",
          ],
        },
      },
      {
        id: "platform-services",
        title: {
          en: "3. Educational Services & Platform Scope",
          ru: "3. Образовательные сервисы и рамки платформы",
        },
        paragraphs: {
          en: [
            "WISE provides digital tools for university admissions tracking, academic profiles, standardized test logs, goal milestones, student assignments, submission reviews, student requests, scheduling, and curated learning libraries.",
            "While WISE facilitates mentorship, deadline tracking, and application readiness, final university admission decisions, scholarship awards, and visa outcomes remain solely at the discretion of the respective universities and official authorities. WISE does not guarantee admission to any specific institution.",
          ],
          ru: [
            "WISE предоставляет цифровые инструменты для сопровождения поступления в университеты: академические профили, результаты экзаменов, цели и этапы, задания и проверки работ, запросы студентов, расписание встреч и библиотеку видеоуроков.",
            "WISE помогает структурировать подготовку, отслеживать дедлайны и работать с менторами, однако окончательные решения о зачислении, стипендиях и визах принимаются исключительно университетами и официальными органами. WISE не гарантирует поступление в конкретное учебное заведение.",
          ],
        },
      },
      {
        id: "acceptable-use",
        title: {
          en: "4. Acceptable Use & Prohibited Conduct",
          ru: "4. Правила допустимого использования",
        },
        paragraphs: {
          en: [
            "You agree to use WISE strictly for lawful educational and admissions-support purposes. The following actions are strictly prohibited:",
          ],
          ru: [
            "Вы обязуетесь использовать WISE исключительно в законных образовательных целях и для сопровождения поступления. Строго запрещаются следующие действия:",
          ],
        },
        bullets: {
          en: [
            "Attempting to bypass role-based access controls, inspect another staff member’s private workspace, or access unauthorized student files.",
            "Uploading malicious files, unsafe links (e.g. phishing or executable scripts), or fraudulent academic documents.",
            "Downloading, recording, redistributing, or publicly sharing protected WISE video lessons, templates, or proprietary learning materials.",
            "Disrupting Platform stability through automated scraping, excessive automated requests, or reverse engineering.",
          ],
          ru: [
            "Попытки обойти ролевые ограничения доступа, просмотреть чужое рабочее пространство сотрудника или получить доступ к документам других студентов.",
            "Загрузка вредоносных файлов, небезопасных ссылок или поддельных академических документов.",
            "Скачивание, запись с экрана, распространение или публикация защищённых видеоуроков, шаблонов и учебных материалов WISE.",
            "Нарушение стабильности Платформы с помощью автоматического парсинга, массовых запросов или обратной разработки.",
          ],
        },
      },
      {
        id: "user-content",
        title: {
          en: "5. User Content & Intellectual Property",
          ru: "5. Контент пользователей и интеллектуальная собственность",
        },
        paragraphs: {
          en: [
            "Students and staff retain ownership of the essays, documents, transcripts, and materials they upload to WISE. By uploading content, you grant WISE a limited, non-exclusive license to securely store, process, and display that content exclusively to authorized participants (such as your assigned Curator, Mentor, and Platform Administrators) for delivering admissions support.",
            "All WISE branding, interface designs, software code, assignment templates, and LMS video lessons are the exclusive intellectual property of WISE and are protected by applicable copyright and intellectual property laws.",
          ],
          ru: [
            "Студенты и сотрудники сохраняют право собственности на эссе, документы, транскрипты и иные материалы, загруженные в WISE. Загружая материалы, вы предоставляете WISE ограниченную неисключительную лицензию на их безопасное хранение, обработку и отображение исключительно авторизованным участникам (вашему куратору, ментору и администраторам) для оказания образовательной поддержки.",
            "Все элементы бренда WISE, дизайн интерфейса, программный код, шаблоны заданий и видеоуроки являются исключительной интеллектуальной собственностью WISE и защищены законодательством об авторском праве.",
          ],
        },
      },
      {
        id: "third-party",
        title: {
          en: "6. Third-Party Integrations",
          ru: "6. Сторонние интеграции",
        },
        paragraphs: {
          en: [
            "WISE supports optional integrations with third-party services such as Google Calendar for meeting synchronization and cloud storage providers for document hosting. Your use of connected third-party services is also governed by their respective terms and privacy policies. You may disconnect your Google Calendar integration at any time from your account settings.",
          ],
          ru: [
            "WISE поддерживает опциональные интеграции со сторонними сервисами, такими как Google Calendar для синхронизации встреч и защищённые облачные хранилища для документов. Использование сторонних сервисов также регулируется их собственными условиями и политиками конфиденциальности. Вы можете отключить интеграцию с Google Calendar в любой момент в настройках профиля.",
          ],
        },
      },
      {
        id: "termination",
        title: {
          en: "7. Suspension, Archiving & Termination",
          ru: "7. Приостановка доступа, архивация и прекращение",
        },
        paragraphs: {
          en: [
            "WISE may suspend or archive accounts upon completion of an admission cycle, organizational offboarding, or violation of these Terms. Where appropriate, student records are soft-archived rather than immediately destroyed so legitimate academic histories and audit trails can be preserved in accordance with our Privacy Policy.",
          ],
          ru: [
            "WISE вправе приостанавливать или архивировать учётные записи по завершении цикла поступления, при прекращении сотрудничества или при нарушении настоящих Условий. В предусмотренных случаях данные переводятся в архив для сохранения истории обучения и аудита в соответствии с Политикой конфиденциальности.",
          ],
        },
      },
      {
        id: "liability-changes",
        title: {
          en: "8. Disclaimers, Limitation of Liability & Updates",
          ru: "8. Ограничение ответственности и изменения условий",
        },
        paragraphs: {
          en: [
            "WISE is provided on an “as is” and “as available” basis. While we maintain rigorous engineering, uptime, and security practices, we cannot guarantee uninterrupted or error-free operation at all times. To the maximum extent permitted by law, WISE is not liable for indirect, incidental, or consequential damages arising from missed external university deadlines or third-party service outages.",
            "We may update these Terms from time to time to reflect new platform features or legal requirements. Material updates will be indicated by updating the “Last updated” date at the top of this page. Continued use of WISE after changes take effect constitutes acceptance of the revised Terms.",
          ],
          ru: [
            "Платформа WISE предоставляется по принципу «как есть» и «по мере доступности». Мы применяем современные меры обеспечения стабильности и безопасности, однако не можем гарантировать абсолютно бесперебойную работу. В максимальной степени, допустимой законом, WISE не несёт ответственности за косвенные убытки, связанные с внешними дедлайнами университетов или сбоями сторонних сервисов.",
            "Мы можем периодически обновлять настоящие Условия по мере развития функциональности или изменения законодательства. Дата последнего обновления всегда указывается в верхней части страницы. Продолжение использования WISE после вступления изменений в силу означает согласие с обновлённой редакцией.",
          ],
        },
      },
    ],
  },

  privacy: {
    eyebrow: {
      en: "LEGAL · PRIVACY POLICY",
      ru: "ПРАВОВАЯ ИНФОРМАЦИЯ · ПОЛИТИКА КОНФИДЕНЦИАЛЬНОСТИ",
    },
    titleStart: {
      en: "Privacy",
      ru: "Политика",
    },
    titleAccent: {
      en: "Policy",
      ru: "конфиденциальности",
    },
    lead: {
      en: "Your privacy and the confidentiality of student educational records are foundational to WISE. This policy explains what information we collect, how we use and isolate it, and the rights you hold over your data.",
      ru: "Защита вашей приватности и конфиденциальность учебных данных студентов — базовый принцип WISE. В этой политике описано, какие данные мы собираем, как используем и изолируем их, а также какие права у вас есть.",
    },
    highlights: {
      en: [
        "HttpOnly encrypted session cookies — never stored in browser localStorage",
        "Strict server-side isolation between Curators, Mentors, and unassigned Students",
        "We never sell personal data or use student records for advertising",
      ],
      ru: [
        "Защищённые HttpOnly-сессии — токены не хранятся в localStorage браузера",
        "Строгая серверная изоляция данных между кураторами, менторами и студентами",
        "Мы никогда не продаём персональные данные и не используем их для рекламы",
      ],
    },
    sections: [
      {
        id: "data-we-collect",
        title: {
          en: "1. Information We Collect",
          ru: "1. Какие данные мы собираем",
        },
        paragraphs: {
          en: [
            "We collect only the information reasonably necessary to operate WISE’s admissions counseling, learning, and scheduling services:",
          ],
          ru: [
            "Мы собираем только те сведения, которые действительно необходимы для работы сервисов поступления, обучения и планирования встреч в WISE:",
          ],
        },
        bullets: {
          en: [
            "Account & Profile Information: full name, email address, phone number, timezone, preferred language (EN/RU), role (Student, Curator, Mentor, Admin), and optional parent/guardian contact details for students.",
            "Academic & Admissions Records: schools attended, GPA, standardized test scores (SAT, IELTS, TOEFL, AP, IB, etc.), extracurricular activities, university shortlists, goals, milestones, essays, and assignment submissions.",
            "Uploaded Documents & Links: academic transcripts, recommendation materials, assignment attachments, and external links submitted via Student Requests.",
            "Scheduling & Communication Data: booked meetings, availability slots, published meeting notes, review comments, and in-app/email notifications.",
            "Technical & Security Telemetry: authentication logs, presence timestamps, audit trails for sensitive administrative actions, and basic browser/timezone preferences.",
          ],
          ru: [
            "Данные аккаунта и профиля: имя и фамилия, email, номер телефона, часовой пояс, язык интерфейса (EN/RU), роль (студент, куратор, ментор, администратор) и опциональные контакты родителя/опекуна.",
            "Академические данные и поступление: учебные заведения, GPA, результаты экзаменов (SAT, IELTS, TOEFL, AP, IB и др.), внеучебная активность, список университетов, цели, этапы, эссе и выполненные задания.",
            "Загруженные документы и ссылки: транскрипты, рекомендательные материалы, вложения к заданиям и внешние ссылки в запросах студентов.",
            "Встречи и коммуникации: расписание встреч, слоты доступности, опубликованные заметки по встречам, комментарии проверки и уведомления.",
            "Технические данные и аудит безопасности: журналы аутентификации, отметки активности, аудит административных действий и настройки часового пояса.",
          ],
        },
      },
      {
        id: "how-we-use",
        title: {
          en: "2. How We Use Your Information",
          ru: "2. Как мы используем данные",
        },
        paragraphs: {
          en: [
            "WISE processes personal data exclusively to deliver and secure the Platform:",
          ],
          ru: [
            "WISE обрабатывает персональные данные исключительно для предоставления и защиты функциональности Платформы:",
          ],
        },
        bullets: {
          en: [
            "Deliver personalized admissions workspaces, assignment tracking, deadline reminders, and learning progress tracking.",
            "Enable secure collaboration between each Student and their explicitly assigned Curator and Mentor.",
            "Verify uploaded academic documents and maintain transparent review histories.",
            "Send essential operational notifications (e.g. upcoming meeting reminders, assignment reviews, deadline alerts).",
            "Protect against unauthorized access, fraud, duplicate approvals, and security incidents.",
          ],
          ru: [
            "Обеспечение работы личных кабинетов, отслеживания заданий, дедлайнов и прогресса по видеоурокам.",
            "Организация безопасного взаимодействия между студентом и его закреплённым куратором и ментором.",
            "Проверка академических документов и ведение прозрачной истории ревью.",
            "Отправка важных рабочих уведомлений (напоминания о встречах, проверки заданий, приближающиеся дедлайны).",
            "Защита от несанкционированного доступа, злоупотреблений и инцидентов безопасности.",
          ],
        },
      },
      {
        id: "google-calendar",
        title: {
          en: "3. Google Calendar Integration & Limited Use",
          ru: "3. Интеграция с Google Calendar и ограниченное использование",
        },
        callout: {
          en: "WISE’s use and transfer of information received from Google APIs strictly adheres to the Google API Services User Data Policy, including the Limited Use requirements.",
          ru: "Использование и передача данных, полученных через Google API в WISE, строго соответствуют политике Google API Services User Data Policy, включая требования ограниченного использования (Limited Use).",
        },
        paragraphs: {
          en: [
            "When a Curator, Mentor, or Administrator optionally connects Google Calendar, WISE uses OAuth tokens solely to create, update, or cancel synced WISE meeting events and check scheduling availability. We never read unrelated personal emails, never sell Google user data, and never use Google Calendar data for advertising or AI model training. You can revoke access at any time in WISE settings or via your Google Account permissions page.",
          ],
          ru: [
            "Когда куратор, ментор или администратор добровольно подключает Google Calendar, WISE использует OAuth-токены исключительно для создания, обновления и отмены синхронизированных встреч WISE и проверки занятости. Мы не читаем постороннюю переписку, не продаём данные Google и не используем их для рекламы или обучения сторонних ИИ-моделей. Доступ можно отозвать в любой момент в настройках WISE или в аккаунте Google.",
          ],
        },
      },
      {
        id: "access-isolation",
        title: {
          en: "4. Role-Based Data Isolation & Visibility",
          ru: "4. Ролевая изоляция данных и видимость",
        },
        paragraphs: {
          en: [
            "WISE enforces strict server-side authorization and ownership checks on every request:",
          ],
          ru: [
            "WISE применяет строгую серверную авторизацию и проверку прав владения на каждый запрос:",
          ],
        },
        bullets: {
          en: [
            "Students can only access their own profile, assignments, documents, meetings, and published feedback — private internal staff notes and parent phone fields remain hidden.",
            "Curators and Mentors can only access their own actively assigned students, their own authorized assignments, and their own private tasks and meeting follow-ups.",
            "Private staff notes, personal tasks, and post-meeting staff follow-ups are never exposed to students or unrelated staff peers.",
            "Authorized Platform Administrators retain centralized oversight solely for admissions operations, quality assurance, and account support, with sensitive actions recorded in audit logs.",
          ],
          ru: [
            "Студенты видят только свой профиль, задания, документы, встречи и опубликованную обратную связь — внутренние заметки сотрудников и приватные поля скрыты.",
            "Кураторы и менторы имеют доступ только к своим закреплённым студентам, своим заданиям и собственным личным задачам после встреч.",
            "Приватные заметки сотрудников и личные задачи никогда не отображаются студентам или другим коллегам без прав доступа.",
            "Авторизованные администраторы имеют централизованный обзор исключительно для управления платформой и поддержки пользователей с фиксацией ключевых действий в журнале аудита.",
          ],
        },
      },
      {
        id: "security-cookies",
        title: {
          en: "5. Security, Cookies & Data Storage",
          ru: "5. Безопасность, Cookie и хранение данных",
        },
        paragraphs: {
          en: [
            "We protect your data using industry-standard technical safeguards, including password hashing with Argon2, TLS encryption in transit, private cloud object storage with time-limited signed URLs for documents, CSRF protections, and strict Content-Security-Policy and private cache-control headers.",
            "WISE uses essential HttpOnly authentication cookies solely to keep you securely signed in and lightweight preferences (such as language EN/RU and Light/Dark theme). We do not use invasive third-party advertising trackers or cross-site marketing cookies.",
          ],
          ru: [
            "Мы защищаем данные с помощью современных технических мер: хэширование паролей Argon2, шифрование трафика по TLS, приватное облачное хранилище документов с временными подписанными ссылками, защиту от CSRF и строгие заголовки приватного кэширования.",
            "WISE использует необходимые HttpOnly cookie исключительно для безопасной авторизации, а также локальные настройки интерфейса (язык EN/RU и светлая/тёмная тема). Мы не используем рекламные трекеры и сторонние маркетинговые cookie.",
          ],
        },
      },
      {
        id: "sharing-retention",
        title: {
          en: "6. Data Sharing & Retention",
          ru: "6. Передача третьим лицам и сроки хранения",
        },
        paragraphs: {
          en: [
            "We do not sell, rent, or trade your personal information. Data is shared only with trusted infrastructure sub-processors (hosting, database, email delivery, and encrypted object storage) bound by confidentiality obligations, or when required by applicable law.",
            "We retain educational records for the duration of your active admissions program and a reasonable archive period afterward so students and organizations can reference completed milestones, or until a valid deletion request is fulfilled subject to legal retention obligations.",
          ],
          ru: [
            "Мы не продаём и не передаём персональные данные в коммерческих целях. Данные могут обрабатываться только доверенными инфраструктурными провайдерами (хостинг, база данных, отправка писем, облачное хранилище), связанными обязательствами конфиденциальности, либо по законному требованию уполномоченных органов.",
            "Мы храним учебные данные в течение срока участия в программе поступления и разумного архивного периода после её завершения, либо до исполнения запроса на удаление в рамках применимого законодательства.",
          ],
        },
      },
      {
        id: "your-rights",
        title: {
          en: "7. Your Privacy Rights & Minors",
          ru: "7. Ваши права и защита несовершеннолетних",
        },
        paragraphs: {
          en: [
            "Depending on your jurisdiction, you have the right to request access to your personal data, correct inaccurate records, request deletion or archiving of your account, or revoke optional third-party integrations such as Google Calendar.",
            "Because WISE serves high-school and university applicants, some users may be under 18. Student accounts are provisioned through authorized educational enrollment with parent/guardian awareness where required by law. Parents or legal guardians may contact us at any time to review, update, or request removal of a minor student’s personal information.",
          ],
          ru: [
            "В соответствии с применимым законодательством вы вправе запросить доступ к своим персональным данным, исправление неточностей, удаление или архивацию аккаунта, а также отозвать согласие на опциональные интеграции (например, Google Calendar).",
            "Поскольку WISE используется старшеклассниками и абитуриентами, часть пользователей может быть младше 18 лет. Доступ студентов предоставляется в рамках образовательной программы с уведомлением родителей/законных представителей. Родители и опекуны могут в любой момент обратиться к нам для проверки, обновления или удаления данных несовершеннолетнего студента.",
          ],
        },
      },
      {
        id: "contact-updates",
        title: {
          en: "8. Contact Us & Policy Updates",
          ru: "8. Контакты и обновление политики",
        },
        paragraphs: {
          en: [
            "If you have any questions about this Privacy Policy, data protection practices, or wish to exercise your privacy rights, please reach out to our team via WhatsApp or email. We will respond promptly to every inquiry.",
            "We may periodically update this Privacy Policy to reflect improvements in our services or regulatory requirements. The effective date at the top of this page always reflects the latest revision.",
          ],
          ru: [
            "Если у вас есть вопросы по настоящей Политике конфиденциальности, обработке данных или вы хотите реализовать свои права, свяжитесь с командой WISE через WhatsApp или по электронной почте — мы оперативно ответим на каждый запрос.",
            "Мы можем периодически обновлять Политику конфиденциальности при развитии сервисов или изменении требований закона. Актуальная дата редакции всегда указана в верхней части страницы.",
          ],
        },
      },
    ],
  },
};
