"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Search,
  Plus,
  GraduationCap,
  MapPin,
  ExternalLink,
  ArrowUpRight,
  ChevronRight,
  Building2,
  Globe2,
} from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Universities.module.css";
import AddUniversityModal from "./AddUniversityModal/AddUniversityModal";
import { useLanguage } from "../../../i18n/LanguageContext";

const initialUniversities = [
  {
    id: 1,
    name: "Princeton University",
    location: "Princeton, New Jersey, USA",
    country: "USA",
    major: "Computer Science",
    deadline: "2027-01-01",
    status: "Applying",
    website: "https://www.princeton.edu",
    color: "#e87522",
    initials: "PU",
  },
  {
    id: 2,
    name: "Massachusetts Institute of Technology",
    location: "Cambridge, Massachusetts, USA",
    country: "USA",
    major: "Computer Science & AI",
    deadline: "2027-01-05",
    status: "Shortlisted",
    website: "https://www.mit.edu",
    color: "#a31f34",
    initials: "MIT",
  },
  {
    id: 3,
    name: "Stanford University",
    location: "Stanford, California, USA",
    country: "USA",
    major: "Computer Science",
    deadline: "2027-01-05",
    status: "Researching",
    website: "https://www.stanford.edu",
    color: "#8c1515",
    initials: "SU",
  },
  {
    id: 4,
    name: "Carnegie Mellon University",
    location: "Pittsburgh, Pennsylvania, USA",
    country: "USA",
    major: "Artificial Intelligence",
    deadline: "2027-01-05",
    status: "Applying",
    website: "https://www.cmu.edu",
    color: "#c41230",
    initials: "CMU",
  },
  {
    id: 5,
    name: "Columbia University",
    location: "New York City, New York, USA",
    country: "USA",
    major: "Computer Science",
    deadline: "2027-01-01",
    status: "Shortlisted",
    website: "https://www.columbia.edu",
    color: "#75aadb",
    initials: "CU",
  },
  {
    id: 6,
    name: "New York University",
    location: "New York City, New York, USA",
    country: "USA",
    major: "Computer Science",
    deadline: "2027-01-05",
    status: "Researching",
    website: "https://www.nyu.edu",
    color: "#57068c",
    initials: "NYU",
  },
];

function formatDate(date, tr) {
  if (!date) return tr ? tr("Not set", "Не указано") : "Not set";

  return new Date(`${date}T12:00:00`).toLocaleDateString(
    tr ? tr("en-US", "ru-RU") : "en-US",
    {
      month: "short",
      day: "numeric",
      year: "numeric",
    },
  );
}

export default function UniversitiesPage() {
  const [universities, setUniversities] = useState(initialUniversities);
  const [search, setSearch] = useState("");
  const [country, setCountry] = useState("All countries");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const { tr } = useLanguage();

  const filteredUniversities = useMemo(() => {
    const query = search.trim().toLowerCase();

    return universities.filter((university) => {
      const matchesSearch =
        university.name.toLowerCase().includes(query) ||
        university.major.toLowerCase().includes(query) ||
        university.location.toLowerCase().includes(query);

      const matchesCountry =
        country === "All countries" || university.country === country;

      return matchesSearch && matchesCountry;
    });
  }, [universities, search, country]);

  function addUniversity(university) {
    setUniversities((prev) => [university, ...prev]);
    setSearch("");
    setCountry("All countries");
  }

  function clearFilters() {
    setSearch("");
    setCountry("All countries");
  }

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <div className={styles.page}>
          {/* Breadcrumb */}
          <div className={styles.breadcrumb}>
            <Link href="/student/dashboard">{tr("Dashboard", "Главная")}</Link>
            <ChevronRight size={14} />
            <span>{tr("Universities", "Университеты")}</span>
          </div>

          {/* Page heading */}
          <div className={styles.pageHeading}>
            <div>
              <h1>{tr("My Universities", "Мои университеты")}</h1>
              <p>{tr("Explore, organize and track your university applications.", "Изучайте, планируйте и отслеживайте заявки в университеты.")}</p>
            </div>

            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => setShowAddModal(true)}
            >
              <Plus size={18} />
              {tr("Add university", "Добавить вуз")}
            </button>
          </div>

          {/* Statistics */}
          <section className={styles.statsGrid}>
            <StatCard
              icon={<GraduationCap size={21} />}
              label={tr("Total universities", "Всего университетов")}
              value={universities.length}
              color="blue"
            />
          </section>

          {/* University list */}
          <section className={styles.contentCard}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>{tr("University list", "Список университетов")}</h2>
                <p>{tr("Keep track of your university shortlist and applications.", "Отслеживайте свой шортлист университетов и подачу заявок.")}</p>
              </div>

              <span className={styles.resultCount}>
                {filteredUniversities.length}{" "}
                {tr(
                  filteredUniversities.length === 1 ? "university" : "universities",
                  "унив.",
                )}
              </span>
            </div>

            {/* Search and country filter */}
            <div className={styles.toolbar}>
              <div className={styles.controls}>
                <div className={styles.searchBox}>
                  <Search size={17} />

                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={tr("Search universities...", "Поиск университетов...")}
                    aria-label={tr("Search universities", "Поиск университетов")}
                  />
                </div>

                <select
                  className={styles.countrySelect}
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  aria-label={tr("Filter by country", "Фильтр по стране")}
                >
                  <option value="All countries">{tr("All countries", "Все страны")}</option>
                  <option value="USA">{tr("United States", "США")}</option>
                  <option value="UK">{tr("United Kingdom", "Великобритания")}</option>
                  <option value="Canada">{tr("Canada", "Канада")}</option>
                  <option value="Korea">{tr("Korea", "Корея")}</option>
                  <option value="Hungary">{tr("Hungary", "Венгрия")}</option>
                  <option value="Italy">{tr("Italy", "Италия")}</option>
                  <option value="Singapore">{tr("Singapore", "Сингапур")}</option>
                  <option value="Other">{tr("Other", "Другое")}</option>
                </select>
              </div>
            </div>

            {/* Cards */}
            <div className={styles.universityGrid}>
              {filteredUniversities.length > 0 ? (
                filteredUniversities.map((university) => (
                  <UniversityCard key={university.id} university={university} />
                ))
              ) : (
                <div className={styles.emptyState}>
                  <Building2 size={36} />

                  <h3>{tr("No universities found", "Университеты не найдены")}</h3>

                  <p>{tr("Try changing your search or country filter.", "Попробуйте изменить поиск или фильтр страны.")}</p>

                  <button type="button" onClick={clearFilters}>
                    {tr("Clear filters", "Сбросить фильтры")}
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Information banner */}
          <div className={styles.infoBanner}>
            <div className={styles.infoIcon}>
              <Globe2 size={20} />
            </div>

            <div>
              <strong>{tr("Your university journey, organized.", "Ваше поступление под контролем.")}</strong>

              <p>
                {tr(
                  "Your mentor can help you review your shortlist, compare requirements and plan application deadlines.",
                  "Ваш куратор поможет оценить список вузов, сравнить требования и распланировать дедлайны.",
                )}
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Add university modal */}
      {showAddModal && (
        <AddUniversityModal
          onClose={() => setShowAddModal(false)}
          onAdd={addUniversity}
        />
      )}
    </div>
  );
}

function StatCard({ icon, label, value, color }) {
  return (
    <div className={styles.statCard}>
      <div className={`${styles.statIcon} ${styles[color]}`}>{icon}</div>

      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </div>
  );
}

function UniversityCard({ university }) {
  const { tr } = useLanguage();
  return (
    <article className={styles.universityCard}>
      <div className={styles.cardTop}>
        <div
          className={styles.universityLogo}
          style={{ "--university-color": university.color }}
        >
          {university.initials}
        </div>
      </div>

      <div className={styles.universityInfo}>
        <div className={styles.nameRow}>
          <h3>{university.name}</h3>
        </div>

        <div className={styles.location}>
          <MapPin size={14} />
          <span>{university.location}</span>
        </div>

        <div className={styles.cardDivider} />

        <div className={styles.detailRow}>
          <span>{tr("Intended major", "Специальность")}</span>
          <strong>{university.major || tr("Not specified", "Не указано")}</strong>
        </div>

        <div className={styles.detailRow}>
          <span>{tr("Application deadline", "Дедлайн подачи")}</span>
          <strong>{formatDate(university.deadline, tr)}</strong>
        </div>
      </div>

      <div className={styles.cardActions}>
        {university.website ? (
          <a
            href={university.website}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.websiteLink}
          >
            {tr("University website", "Сайт университета")}
            <ExternalLink size={15} />
          </a>
        ) : (
          <span className={styles.websiteLink}>{tr("Website not added", "Сайт не указан")}</span>
        )}

        <button
          type="button"
          className={styles.detailsButton}
          onClick={() => {
            if (university.website) {
              window.open(university.website, "_blank", "noopener,noreferrer");
            }
          }}
          aria-label={`Open ${university.name} website`}
          disabled={!university.website}
        >
          <ArrowUpRight size={17} />
        </button>
      </div>
    </article>
  );
}
