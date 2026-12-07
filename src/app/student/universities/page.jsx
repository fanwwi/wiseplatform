"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe2,
  GraduationCap,
  MapPin,
  RefreshCw,
  Search,
} from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Universities.module.css";
import adminStyles from "../../admin/Admin.module.css";
import { Modal } from "../../admin/components/AdminUI";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { universitiesApi } from "../../../lib/services/universitiesApi";
import StudentApplicationsPanel from "../../../components/phase3/StudentApplicationsPanel";

const CATALOG_PAGE_SIZE = 12;

export default function UniversitiesPage() {
  const { user, isLoading: authLoading } = useAuth();
  const { tr } = useLanguage();
  const studentId = user?.studentProfileId || null;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("applications"); // "applications" | "catalog"

  // Shared University Catalog state (strictly separate from student applications)
  const [catalog, setCatalog] = useState([]);
  const [catalogMeta, setCatalogMeta] = useState({
    page: 1,
    limit: CATALOG_PAGE_SIZE,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const [cycles, setCycles] = useState([]);
  const [catalogPage, setCatalogPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [aidOnly, setAidOnly] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [catalogReloadTick, setCatalogReloadTick] = useState(0);
  const [selectedUniversity, setSelectedUniversity] = useState(null);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const t = setTimeout(() => {
      setCatalogLoading(true);
      setDebouncedSearch(trimmed);
      setCatalogPage(1);
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput, debouncedSearch]);

  const reloadCatalog = useCallback(() => {
    setCatalogLoading(true);
    setCatalogReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (activeTab !== "catalog" || cycles.length > 0) return;
    let active = true;
    const controller = new AbortController();

    universitiesApi
      .listCycles({}, { signal: controller.signal })
      .then((cycleList) => {
        if (active && !controller.signal.aborted) setCycles(cycleList);
      })
      .catch(() => {});

    return () => {
      active = false;
      controller.abort();
    };
  }, [activeTab, cycles.length]);

  useEffect(() => {
    if (activeTab !== "catalog") return;
    let active = true;
    const controller = new AbortController();

    async function loadCatalog() {
      try {
        const uniRes = await universitiesApi.list(
          {
            page: catalogPage,
            limit: CATALOG_PAGE_SIZE,
            search: debouncedSearch || undefined,
            country: countryFilter || undefined,
            financialAidAvailable: aidOnly ? true : undefined,
            sortBy: "name",
            sortOrder: "asc",
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setCatalog(uniRes.data);
        setCatalogMeta(uniRes.meta);
        setCatalogError("");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setCatalogError(
          err instanceof Error
            ? err.message
            : tr("Failed to load university catalog.", "Не удалось загрузить каталог университетов."),
        );
      } finally {
        if (active && !controller.signal.aborted) setCatalogLoading(false);
      }
    }

    void loadCatalog();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    activeTab,
    catalogPage,
    debouncedSearch,
    countryFilter,
    aidOnly,
    catalogReloadTick,
    tr,
  ]);

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <div className={styles.page}>
          <div className={styles.breadcrumb}>
            <Link href="/student/dashboard">{tr("Dashboard", "Главная")}</Link>
            <ChevronRight size={14} />
            <span>{tr("Universities & Applications", "Университеты и заявки")}</span>
          </div>

          <div className={styles.pageHeading}>
            <div>
              <h1>{tr("Universities & Applications", "Университеты и заявки")}</h1>
              <p>
                {tr(
                  "Track your personal university applications and checklists separately from the shared WISE university catalog.",
                  "Отслеживайте ваши персональные заявки и требования отдельно от общего каталога университетов WISE.",
                )}
              </p>
            </div>
          </div>

          <div className={adminStyles.filterGroup} style={{ marginBottom: 18 }}>
            <button
              type="button"
              className={`${adminStyles.filterPill} ${
                activeTab === "applications" ? adminStyles.filterPillActive : ""
              }`}
              onClick={() => setActiveTab("applications")}
            >
              <GraduationCap size={14} />
              {tr("My Applications", "Мои заявки")}
            </button>
            <button
              type="button"
              className={`${adminStyles.filterPill} ${
                activeTab === "catalog" ? adminStyles.filterPillActive : ""
              }`}
              onClick={() => {
                setCatalogLoading(true);
                setActiveTab("catalog");
              }}
            >
              <Globe2 size={14} />
              {tr("University Catalog", "Каталог университетов")}
            </button>
          </div>

          {activeTab === "applications" ? (
            authLoading ? (
              <div className={adminStyles.panel}>
                <div className={adminStyles.emptyState}>
                  <h3>{tr("Loading...", "Загрузка...")}</h3>
                </div>
              </div>
            ) : studentId ? (
              <StudentApplicationsPanel studentId={studentId} mode="student" />
            ) : (
              <div className={adminStyles.panel}>
                <div className={adminStyles.emptyState}>
                  <h3>{tr("Student profile not linked.", "Профиль студента не найден.")}</h3>
                </div>
              </div>
            )
          ) : (
            <section className={styles.contentCard}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>{tr("Shared University Catalog", "Общий каталог университетов")}</h2>
                  <p>
                    {tr(
                      "Browse verified catalog institutions, programs, and admission cycles. Coordinate with your Primary Curator to add a university to your application list.",
                      "Изучайте университеты, программы и циклы поступления. Для добавления вуза в список заявок обратитесь к основному куратору.",
                    )}
                  </p>
                </div>
                <span className={styles.resultCount}>
                  {catalogMeta.total} {tr("total", "всего")}
                </span>
              </div>

              {cycles.length > 0 && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
                  {cycles.map((c) => (
                    <span key={c.id} className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                      {c.name} ({c.status})
                      {c.deadlineAt ? ` · ${c.deadlineAt}` : ""}
                    </span>
                  ))}
                </div>
              )}

              <div className={styles.toolbar}>
                <div className={styles.controls}>
                  <div className={styles.searchBox}>
                    <Search size={17} />
                    <input
                      type="search"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder={tr("Search catalog universities...", "Поиск в каталоге вузов...")}
                    />
                  </div>

                  <input
                    type="text"
                    value={countryFilter}
                    onChange={(e) => {
                      setCatalogLoading(true);
                      setCountryFilter(e.target.value);
                      setCatalogPage(1);
                    }}
                    placeholder={tr("Country (e.g. USA, UK)", "Страна (напр. USA, UK)")}
                    className={styles.countrySelect}
                  />

                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={aidOnly}
                      onChange={(e) => {
                        setCatalogLoading(true);
                        setAidOnly(e.target.checked);
                        setCatalogPage(1);
                      }}
                    />
                    {tr("Financial aid only", "Только с финпомощью")}
                  </label>
                </div>
              </div>

              {catalogError ? (
                <div className={styles.emptyState}>
                  <h3>{tr("Could not load catalog", "Ошибка загрузки каталога")}</h3>
                  <p>{catalogError}</p>
                  <button type="button" onClick={reloadCatalog}>
                    <RefreshCw size={14} /> {tr("Retry", "Повторить")}
                  </button>
                </div>
              ) : catalogLoading && catalog.length === 0 ? (
                <div className={styles.emptyState}>
                  <Building2 size={32} />
                  <h3>{tr("Loading catalog...", "Загрузка каталога...")}</h3>
                </div>
              ) : catalog.length === 0 ? (
                <div className={styles.emptyState}>
                  <Building2 size={32} />
                  <h3>{tr("No catalog universities found", "Университеты в каталоге не найдены")}</h3>
                  <p>
                    {tr(
                      "Try adjusting your search or check back once Admin adds universities to the catalog.",
                      "Измените фильтры поиска или подождите, пока администратор добавит университеты.",
                    )}
                  </p>
                </div>
              ) : (
                <>
                  <div className={styles.universityGrid}>
                    {catalog.map((u) => (
                      <article key={u.id} className={styles.universityCard}>
                        <div className={styles.universityInfo}>
                          <div className={styles.nameRow}>
                            <h3>{u.name}</h3>
                          </div>
                          <div className={styles.location}>
                            <MapPin size={14} />
                            <span>{u.location || u.country}</span>
                          </div>
                          <div className={styles.cardDivider} />
                          {u.universityType && (
                            <div className={styles.detailRow}>
                              <span>{tr("Type", "Тип")}</span>
                              <strong>{u.universityType}</strong>
                            </div>
                          )}
                          <div className={styles.detailRow}>
                            <span>{tr("Financial Aid", "Финпомощь")}</span>
                            <strong>
                              {u.financialAidAvailable
                                ? tr("Available", "Доступна")
                                : tr("Not specified", "Не указано")}
                            </strong>
                          </div>
                          {u.englishProficiencyReq && (
                            <div className={styles.detailRow}>
                              <span>{tr("English", "Английский")}</span>
                              <strong>{u.englishProficiencyReq}</strong>
                            </div>
                          )}
                          {u.programs?.length > 0 && (
                            <div className={styles.detailRow}>
                              <span>{tr("Programs", "Программы")}</span>
                              <strong>{u.programs.length}</strong>
                            </div>
                          )}
                        </div>
                        <div className={styles.cardActions} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <button
                            type="button"
                            className={adminStyles.smallButton}
                            onClick={() => setSelectedUniversity(u)}
                          >
                            {tr("Details & Programs", "Подробнее и программы")}
                          </button>
                          {u.website ? (
                            <a
                              href={u.website}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={styles.websiteLink}
                            >
                              {tr("Website", "Сайт")}
                              <ExternalLink size={14} />
                            </a>
                          ) : null}
                        </div>
                      </article>
                    ))}
                  </div>

                  {catalogMeta.totalPages > 1 && (
                    <div className={adminStyles.paginationBar} style={{ marginTop: 18 }}>
                      <span>
                        {tr(
                          `Page ${catalogMeta.page} of ${catalogMeta.totalPages} (${catalogMeta.total} universities)`,
                          `Страница ${catalogMeta.page} из ${catalogMeta.totalPages} (всего: ${catalogMeta.total})`,
                        )}
                      </span>
                      <div className={adminStyles.paginationControls}>
                        <button
                          type="button"
                          className={adminStyles.smallButton}
                          disabled={catalogLoading || !catalogMeta.hasPreviousPage}
                          onClick={() => {
                            setCatalogLoading(true);
                            setCatalogPage((p) => Math.max(1, p - 1));
                          }}
                        >
                          <ChevronLeft size={14} /> {tr("Previous", "Назад")}
                        </button>
                        <button
                          type="button"
                          className={adminStyles.smallButton}
                          disabled={catalogLoading || !catalogMeta.hasNextPage}
                          onClick={() => {
                            setCatalogLoading(true);
                            setCatalogPage((p) => Math.min(catalogMeta.totalPages, p + 1));
                          }}
                        >
                          {tr("Next", "Далее")} <ChevronRight size={14} />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          )}
        </div>

        {selectedUniversity && (
          <Modal
            title={selectedUniversity.name}
            onClose={() => setSelectedUniversity(null)}
          >
            <div className={adminStyles.formStack}>
              <div style={{ fontSize: 13, color: "#64748b" }}>
                {[
                  selectedUniversity.location || selectedUniversity.country,
                  selectedUniversity.universityType,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>

              {selectedUniversity.description && (
                <p style={{ margin: 0, fontSize: 13.5, color: "#334155", lineHeight: 1.5 }}>
                  {selectedUniversity.description}
                </p>
              )}

              <div className={adminStyles.listStack}>
                {selectedUniversity.tuitionInfo && (
                  <div className={adminStyles.listRow}>
                    <span style={{ color: "#64748b", fontSize: 13 }}>{tr("Tuition", "Обучение")}</span>
                    <strong style={{ fontSize: 13 }}>{selectedUniversity.tuitionInfo}</strong>
                  </div>
                )}
                {selectedUniversity.applicationFee && (
                  <div className={adminStyles.listRow}>
                    <span style={{ color: "#64748b", fontSize: 13 }}>{tr("Application Fee", "Взнос за подачу")}</span>
                    <strong style={{ fontSize: 13 }}>{selectedUniversity.applicationFee}</strong>
                  </div>
                )}
                <div className={adminStyles.listRow}>
                  <span style={{ color: "#64748b", fontSize: 13 }}>{tr("Financial Aid", "Финпомощь")}</span>
                  <strong style={{ fontSize: 13 }}>
                    {selectedUniversity.financialAidAvailable
                      ? selectedUniversity.financialAidInfo || tr("Available", "Доступна")
                      : tr("Not specified", "Не указано")}
                  </strong>
                </div>
                {selectedUniversity.englishProficiencyReq && (
                  <div className={adminStyles.listRow}>
                    <span style={{ color: "#64748b", fontSize: 13 }}>{tr("English Proficiency", "Английский")}</span>
                    <strong style={{ fontSize: 13 }}>{selectedUniversity.englishProficiencyReq}</strong>
                  </div>
                )}
                {selectedUniversity.standardizedTestPolicy && (
                  <div className={adminStyles.listRow}>
                    <span style={{ color: "#64748b", fontSize: 13 }}>{tr("Test Policy", "Тесты")}</span>
                    <strong style={{ fontSize: 13 }}>{selectedUniversity.standardizedTestPolicy}</strong>
                  </div>
                )}
              </div>

              {selectedUniversity.programs?.length > 0 && (
                <div>
                  <h4 style={{ margin: "6px 0 8px", fontSize: 13.5, color: "#142c4c" }}>
                    {tr("Available Programs", "Программы")} ({selectedUniversity.programs.length})
                  </h4>
                  <div className={adminStyles.listStack}>
                    {selectedUniversity.programs.map((prog) => (
                      <div key={prog.id} className={adminStyles.listItem}>
                        <div>
                          <strong style={{ fontSize: 13 }}>{prog.name}</strong>
                          <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                            {[
                              prog.degreeLevel,
                              prog.major,
                              prog.applicationDeadlineAt
                                ? `${tr("Deadline", "Дедлайн")}: ${prog.applicationDeadlineAt}`
                                : "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                          {prog.admissionRequirements && (
                            <p style={{ margin: "4px 0 0", fontSize: 12, color: "#475569" }}>
                              {prog.admissionRequirements}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className={adminStyles.modalActions}>
                {selectedUniversity.website && (
                  <a
                    href={selectedUniversity.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={adminStyles.secondaryButton}
                  >
                    {tr("Open Website", "Открыть сайт")}
                    <ExternalLink size={14} />
                  </a>
                )}
                <button
                  type="button"
                  className={adminStyles.primaryButton}
                  onClick={() => setSelectedUniversity(null)}
                >
                  {tr("Close", "Закрыть")}
                </button>
              </div>
            </div>
          </Modal>
        )}
      </main>
    </div>
  );
}
