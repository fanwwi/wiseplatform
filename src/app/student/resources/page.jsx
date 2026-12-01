"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Search,
  ExternalLink,
  BookOpen,
  GraduationCap,
  FileText,
  Lightbulb,
  Clock3,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Globe2,
  Video,
  Link2,
} from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Resources.module.css";
import { useAdmin } from "../../admin/context/AdminContext";
import { useLanguage } from "../../../i18n/LanguageContext";

const typeIcons = {
  PDF: { icon: FileText, color: "orange" },
  Video: { icon: Video, color: "red" },
  Article: { icon: BookOpen, color: "blue" },
  Link: { icon: Link2, color: "purple" },
  Guide: { icon: GraduationCap, color: "green" },
};

export default function ResourcesPage() {
  const { resources, students, settings } = useAdmin();
  const { tr, translateStatus } = useLanguage();
  const student = students.find((s) => s.id === "stu-1") || students[0];

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState("All");
  const [activeType, setActiveType] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [savedResources, setSavedResources] = useState([]);

  const visibleResources = useMemo(() => {
    return resources.filter((r) => {
      if (r.archived || r.visibility !== "Published") return false;
      if (r.audienceType === "All Students") return true;
      if (r.audienceType === "Group") return r.audienceTarget === student?.group;
      if (r.audienceType === "Individual Student")
        return r.audienceTarget === student?.name;
      return true;
    });
  }, [resources, student]);

  const filteredResources = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return visibleResources.filter((resource) => {
      const matchesCategory =
        activeCategory === "All" || resource.category === activeCategory;
      const matchesType =
        activeType === "All" || resource.type === activeType;
      const matchesSearch =
        !query ||
        resource.title.toLowerCase().includes(query) ||
        resource.description.toLowerCase().includes(query) ||
        resource.type.toLowerCase().includes(query);

      return matchesCategory && matchesType && matchesSearch;
    });
  }, [visibleResources, activeCategory, activeType, searchQuery]);

  const toggleSaved = (id) => {
    setSavedResources((prev) =>
      prev.includes(id)
        ? prev.filter((resourceId) => resourceId !== id)
        : [...prev, id],
    );
  };

  const featuredResource = visibleResources[0];

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <div className={styles.page}>
          <div className={styles.breadcrumb}>
            <Link href="/student/dashboard" style={{ color: "inherit", textDecoration: "none" }}>
              {tr("Dashboard", "Главная")}
            </Link>
            <span className={styles.breadcrumbDivider}>/</span>
            <span className={styles.currentBreadcrumb}>{tr("Resources", "Материалы")}</span>
          </div>

          <section className={styles.pageHeading}>
            <div>
              <h1>{tr("Resources", "Материалы")}</h1>
              <p>{tr("Guides, PDFs, videos, articles, and links shared with you.", "Гайды, PDF, видео, статьи и полезные ссылки для вас.")}</p>
            </div>

            <div className={styles.resourceCount}>
              <BookOpen size={17} />
              <span>{visibleResources.length} {tr("resources available", "доступно материалов")}</span>
            </div>
          </section>

          {featuredResource && (
            <section className={styles.featuredSection}>
              <div className={styles.featuredContent}>
                <div className={styles.featuredLabel}>
                  <span className={styles.featuredDot} />
                  {tr("FEATURED RESOURCE", "РЕКОМЕНДУЕМЫЙ МАТЕРИАЛ")}
                </div>

                <h2>{featuredResource.title}</h2>
                <p>{featuredResource.description}</p>

                <a
                  href={featuredResource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.featuredButton}
                >
                  {tr("Explore resource", "Открыть материал")}
                  <ArrowUpRight size={17} />
                </a>
              </div>

              <div className={styles.featuredIllustration}>
                <div className={styles.featuredCircle}>
                  <GraduationCap size={76} strokeWidth={1.35} />
                </div>
                <div className={styles.floatingIconOne}>
                  <FileText size={22} />
                </div>
                <div className={styles.floatingIconTwo}>
                  <Globe2 size={22} />
                </div>
                <div className={styles.floatingIconThree}>
                  <BookOpen size={21} />
                </div>
              </div>
            </section>
          )}

          <section className={styles.librarySection}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>{tr("Resource library", "Библиотека материалов")}</h2>
                <p>{tr("Filter by category, resource format, or search keywords.", "Фильтруйте по категории, формату или ключевым словам.")}</p>
              </div>

              <span className={styles.resultCount}>
                {filteredResources.length} {tr("results", "результатов")}
              </span>
            </div>

            <div className={styles.toolbar}>
              <div className={styles.searchBox}>
                <Search size={18} />
                <input
                  type="search"
                  placeholder={tr("Search resources...", "Поиск материалов...")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <select
                aria-label={tr("Filter by resource type", "Фильтр по типу материала")}
                value={activeType}
                onChange={(e) => setActiveType(e.target.value)}
                className={styles.typeSelect}
              >
                <option value="All">{tr("All Types", "Все типы")}</option>
                {["PDF", "Video", "Article", "Link", "Guide"].map((t) => (
                  <option key={t} value={t}>
                    {translateStatus(t)}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.categoryList}>
              {["All", ...settings.resourceCategories].map((category) => (
                <button
                  key={category}
                  type="button"
                  className={`${styles.categoryButton} ${
                    activeCategory === category ? styles.categoryActive : ""
                  }`}
                  onClick={() => setActiveCategory(category)}
                >
                  {category === "All" ? translateStatus("All") : category}
                </button>
              ))}
            </div>

            <div className={styles.resourceGrid}>
              {filteredResources.length > 0 ? (
                filteredResources.map((resource) => {
                  const meta = typeIcons[resource.type] || {
                    icon: BookOpen,
                    color: "blue",
                  };
                  const Icon = meta.icon;
                  const isSaved = savedResources.includes(resource.id);

                  return (
                    <article className={styles.resourceCard} key={resource.id}>
                      <div className={styles.cardTop}>
                        <div
                          className={`${styles.resourceIcon} ${
                            styles[meta.color]
                          }`}
                        >
                          <Icon size={23} strokeWidth={1.9} />
                        </div>

                        <button
                          type="button"
                          className={`${styles.saveButton} ${
                            isSaved ? styles.saved : ""
                          }`}
                          onClick={() => toggleSaved(resource.id)}
                          aria-label={
                            isSaved
                              ? tr("Remove bookmark", "Удалить закладку")
                              : tr("Save resource", "Сохранить материал")
                          }
                          title={
                            isSaved
                              ? tr("Remove bookmark", "Удалить закладку")
                              : tr("Save resource", "Сохранить материал")
                          }
                        >
                          {isSaved ? (
                            <BookmarkCheck size={19} />
                          ) : (
                            <Bookmark size={19} />
                          )}
                        </button>
                      </div>

                      <div className={styles.cardContent}>
                        <span className={styles.resourceType}>
                          {translateStatus(resource.type)} · {resource.category}
                        </span>

                        <h3>{resource.title}</h3>
                        <p>{resource.description}</p>
                      </div>

                      <div className={styles.cardBottom}>
                        <div className={styles.duration}>
                          <Clock3 size={14} />
                          <span>{resource.audienceTarget}</span>
                        </div>

                        <a
                          href={resource.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.openLink}
                          aria-label={tr(`Open ${resource.title}`, `Открыть ${resource.title}`)}
                        >
                          <span>{tr("Open", "Открыть")}</span>
                          <ExternalLink size={15} />
                        </a>
                      </div>
                    </article>
                  );
                })
              ) : (
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcon}>
                    <Search size={27} />
                  </div>
                  <h3>{tr("No resources found", "Материалы не найдены")}</h3>
                  <p>{tr("Try changing your search, type, or category filter.", "Попробуйте изменить поиск, тип или категорию.")}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setActiveCategory("All");
                      setActiveType("All");
                    }}
                  >
                    {tr("Clear filters", "Сбросить фильтры")}
                  </button>
                </div>
              )}
            </div>
          </section>

          <section className={styles.helpBanner}>
            <div className={styles.helpIcon}>
              <Lightbulb size={22} />
            </div>
            <div>
              <h3>{tr("Need help with your application?", "Нужна помощь с поступлением?")}</h3>
              <p>
                {tr(
                  "Your curator shares personalized guides and links tailored to your target universities.",
                  "Ваш куратор делится персональными гайдами и ссылками под ваши целевые университеты.",
                )}
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
