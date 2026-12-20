"use client";

import { useEffect, useMemo, useState } from "react";
import { Globe, Lock, Search, ShieldCheck, X } from "lucide-react";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { studentsApi } from "../../../../lib/services/studentsApi";
import styles from "./ModuleAccessSelector.module.css";

const STUDENT_PAGE_SIZE = 10;

export default function ModuleAccessSelector({
  mode = "create",
  accessMode,
  groupIds = [],
  subgroupIds = [],
  studentIds = [],
  initialSelectedStudents = [],
  hiddenStudentsCount = 0,
  onChange,
}) {
  const { tr } = useLanguage();

  const [groups, setGroups] = useState([]);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [groupFilter, setGroupFilter] = useState("");

  const [studentSearch, setStudentSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [studentPage, setStudentPage] = useState(1);
  const [studentList, setStudentList] = useState([]);
  const [studentTotal, setStudentTotal] = useState(0);
  const [studentTotalPages, setStudentTotalPages] = useState(1);
  const [studentsLoading, setStudentsLoading] = useState(false);

  // Cache display metadata for selected students across searches/pages
  const [knownStudents, setKnownStudents] = useState(() => {
    const map = {};
    for (const s of initialSelectedStudents || []) {
      if (s?.id) {
        map[s.id] = {
          id: s.id,
          fullName: s.fullName || s.name || "Student",
          email: s.email || "",
          groupLabel: Array.isArray(s.groupNames) ? s.groupNames.join(", ") : "",
        };
      }
    }
    return map;
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(studentSearch.trim());
      setStudentPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [studentSearch]);

  useEffect(() => {
    let active = true;
    async function loadGroups() {
      setGroupsLoading(true);
      try {
        const list = await studentsApi.listGroups();
        if (!active) return;
        setGroups(Array.isArray(list) ? list : []);
      } catch {
        if (active) setGroups([]);
      } finally {
        if (active) setGroupsLoading(false);
      }
    }
    void loadGroups();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (accessMode === "ALL_STUDENTS") return;
    let active = true;
    async function loadStudents() {
      setStudentsLoading(true);
      try {
        const res = await studentsApi.list({
          status: "ACTIVE",
          search: debouncedSearch || undefined,
          page: studentPage,
          limit: STUDENT_PAGE_SIZE,
        });
        if (!active) return;
        const rows = Array.isArray(res?.data) ? res.data : [];
        setStudentList(rows);
        setStudentTotal(Number(res?.meta?.total ?? rows.length));
        setStudentTotalPages(Math.max(1, Number(res?.meta?.totalPages ?? 1)));
        setKnownStudents((prev) => {
          const next = { ...prev };
          for (const st of rows) {
            const groupLabel =
              st.subgroupName && st.groupName
                ? `${st.groupName} — ${st.subgroupName}`
                : st.groupName || st.group || "";
            next[st.id] = {
              id: st.id,
              fullName: st.fullName || st.name || "Student",
              email: st.email || "",
              groupLabel,
            };
          }
          return next;
        });
      } catch {
        if (active) {
          setStudentList([]);
          setStudentTotal(0);
          setStudentTotalPages(1);
        }
      } finally {
        if (active) setStudentsLoading(false);
      }
    }
    void loadStudents();
    return () => {
      active = false;
    };
  }, [accessMode, debouncedSearch, studentPage]);

  const { mainGroups, subgroupsByParent } = useMemo(() => {
    const q = groupFilter.trim().toLowerCase();
    const mains = groups.filter((g) => !g.parentGroupId);
    const subs = groups.filter((g) => Boolean(g.parentGroupId));

    const filteredMains = q
      ? mains.filter(
          (g) =>
            g.name.toLowerCase().includes(q) ||
            (g.category || "").toLowerCase().includes(q),
        )
      : mains;

    const parentNameMap = new Map(mains.map((m) => [m.id, m.name]));
    const grouped = new Map();

    for (const sub of subs) {
      const parentName = sub.parentGroup?.name || parentNameMap.get(sub.parentGroupId) || tr("Other", "Другие");
      const matchesFilter =
        !q ||
        sub.name.toLowerCase().includes(q) ||
        parentName.toLowerCase().includes(q);
      if (!matchesFilter) continue;

      const key = sub.parentGroupId || "other";
      if (!grouped.has(key)) {
        grouped.set(key, { parentId: key, parentName, items: [] });
      }
      grouped.get(key).items.push(sub);
    }

    return {
      mainGroups: filteredMains,
      subgroupsByParent: Array.from(grouped.values()),
    };
  }, [groups, groupFilter, tr]);

  const isEveryone = accessMode === "ALL_STUDENTS";
  const totalSelectedTargets =
    groupIds.length + subgroupIds.length + studentIds.length;

  const toggleId = (list, id) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const handleToggleEveryone = (checked) => {
    onChange({
      accessMode: checked ? "ALL_STUDENTS" : "RESTRICTED",
      groupIds,
      subgroupIds,
      studentIds,
    });
  };

  const handleToggleGroup = (id) => {
    onChange({
      accessMode: "RESTRICTED",
      groupIds: toggleId(groupIds, id),
      subgroupIds,
      studentIds,
    });
  };

  const handleToggleSubgroup = (id) => {
    onChange({
      accessMode: "RESTRICTED",
      groupIds,
      subgroupIds: toggleId(subgroupIds, id),
      studentIds,
    });
  };

  const handleToggleStudent = (id) => {
    onChange({
      accessMode: "RESTRICTED",
      groupIds,
      subgroupIds,
      studentIds: toggleId(studentIds, id),
    });
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <span className={styles.heading}>
          <ShieldCheck size={14} />
          {tr("Access to this module", "Доступ к модулю")}
        </span>
        <span
          className={`${styles.summaryBadge} ${
            isEveryone
              ? styles.summaryAll
              : totalSelectedTargets > 0 || hiddenStudentsCount > 0
                ? styles.summaryRestricted
                : styles.summaryEmpty
          }`}
        >
          {isEveryone
            ? tr("Everyone (All students)", "Все студенты")
            : totalSelectedTargets > 0
              ? tr(
                  `Restricted (${groupIds.length} gr · ${subgroupIds.length} sub · ${studentIds.length} st)`,
                  `Ограничен (${groupIds.length} гр · ${subgroupIds.length} подгр · ${studentIds.length} ст)`,
                )
              : tr("No students selected", "Доступ не назначен")}
        </span>
      </div>

      {/* Everyone checkbox */}
      <label
        className={`${styles.everyoneCard} ${isEveryone ? styles.everyoneCardActive : ""}`}
      >
        <input
          type="checkbox"
          checked={isEveryone}
          onChange={(e) => handleToggleEveryone(e.target.checked)}
        />
        <span className={styles.everyoneText}>
          <span className={styles.everyoneTitle}>
            <Globe size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
            {tr("All students", "Все студенты")}
          </span>
          <span className={styles.everyoneDesc}>
            {tr(
              "Every active student can access this module. Uncheck to restrict to specific groups, subgroups, or individual students.",
              "Все активные студенты смогут видеть этот модуль. Снимите галочку, чтобы ограничить доступ по группам, подгруппам или студентам.",
            )}
          </span>
        </span>
      </label>

      {!isEveryone && (
        <>
          {totalSelectedTargets === 0 && hiddenStudentsCount === 0 && (
            <div className={styles.warningNote}>
              <Lock size={12} style={{ verticalAlign: "-2px", marginRight: 5 }} />
              {mode === "create"
                ? tr(
                    "Select \"All students\" or choose at least one group, subgroup, or student below. Empty selections are never public.",
                    "Выберите «Все студенты» или хотя бы одну группу, подгруппу или студента ниже. Пустой выбор не делает модуль публичным.",
                  )
                : tr(
                    "No targets selected — this module is currently hidden from all students until you grant access.",
                    "Получатели не выбраны — модуль скрыт от всех студентов, пока не будет выдан доступ.",
                  )}
            </div>
          )}

          {/* Filter groups & subgroups */}
          <div className={styles.section}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionTitle}>
                {tr("Groups & Subgroups", "Группы и подгруппы")}
              </span>
            </div>
            <div className={styles.searchWrap}>
              <Search size={13} className={styles.searchIcon} />
              <input
                type="text"
                className={styles.searchInput}
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                placeholder={tr(
                  "Filter groups or subgroups...",
                  "Фильтр групп и подгрупп...",
                )}
              />
            </div>

            {/* Main Groups */}
            <div className={styles.sectionTitle}>{tr("Groups", "Группы")}</div>
            {groupsLoading ? (
              <div className={styles.emptyHint}>{tr("Loading groups...", "Загрузка групп...")}</div>
            ) : mainGroups.length === 0 ? (
              <div className={styles.emptyHint}>
                {tr("No groups match this filter.", "Группы не найдены.")}
              </div>
            ) : (
              <div className={styles.checkGrid}>
                {mainGroups.map((g) => {
                  const checked = groupIds.includes(g.id);
                  return (
                    <label
                      key={g.id}
                      className={`${styles.checkItem} ${checked ? styles.checkItemSelected : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleGroup(g.id)}
                      />
                      <span className={styles.itemName} title={g.name}>
                        {g.name}
                      </span>
                      <span className={styles.countPill}>{g.memberCount ?? 0}</span>
                    </label>
                  );
                })}
              </div>
            )}

            {/* Subgroups grouped under parent groups */}
            <div className={styles.sectionTitle} style={{ marginTop: 4 }}>
              {tr("Subgroups", "Подгруппы")}
            </div>
            {groupsLoading ? (
              <div className={styles.emptyHint}>{tr("Loading subgroups...", "Загрузка подгрупп...")}</div>
            ) : subgroupsByParent.length === 0 ? (
              <div className={styles.emptyHint}>
                {tr("No subgroups available.", "Подгрупп нет.")}
              </div>
            ) : (
              <div className={styles.subgroupParents}>
                {subgroupsByParent.map((parent) => (
                  <div key={parent.parentId} className={styles.parentBlock}>
                    <div className={styles.parentLabel}>{parent.parentName}</div>
                    <div className={styles.checkGrid}>
                      {parent.items.map((sub) => {
                        const checked = subgroupIds.includes(sub.id);
                        const label = `${parent.parentName} — ${sub.name}`;
                        return (
                          <label
                            key={sub.id}
                            className={`${styles.checkItem} ${checked ? styles.checkItemSelected : ""}`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleSubgroup(sub.id)}
                            />
                            <span className={styles.itemName} title={label}>
                              {sub.name}
                            </span>
                            <span className={styles.countPill}>{sub.memberCount ?? 0}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Individual Students (searchable & paginated) */}
          <div className={styles.section}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionTitle}>
                {tr("Individual Students", "Отдельные студенты")} ({studentIds.length})
              </span>
            </div>

            {studentIds.length > 0 && (
              <div className={styles.chipsWrap}>
                {studentIds.map((sid) => {
                  const info = knownStudents[sid];
                  return (
                    <span key={sid} className={styles.chip}>
                      <span>{info?.fullName || sid.slice(0, 8)}</span>
                      <button
                        type="button"
                        className={styles.chipRemove}
                        onClick={() => handleToggleStudent(sid)}
                        aria-label={tr("Remove student", "Удалить студента")}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {hiddenStudentsCount > 0 && (
              <div className={styles.hiddenNote}>
                {tr(
                  `+${hiddenStudentsCount} additional student(s) outside your assigned students retain individual access.`,
                  `+${hiddenStudentsCount} других студентов вне списка ваших назначенных студентов сохраняют индивидуальный доступ.`,
                )}
              </div>
            )}

            <div className={styles.searchWrap}>
              <Search size={13} className={styles.searchIcon} />
              <input
                type="text"
                className={styles.searchInput}
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder={tr(
                  "Search students by name or email...",
                  "Поиск студента по имени или email...",
                )}
              />
            </div>

            {studentsLoading ? (
              <div className={styles.emptyHint}>
                {tr("Searching students...", "Поиск студентов...")}
              </div>
            ) : studentList.length === 0 ? (
              <div className={styles.emptyHint}>
                {tr("No students found.", "Студенты не найдены.")}
              </div>
            ) : (
              <div className={styles.studentList}>
                {studentList.map((st) => {
                  const checked = studentIds.includes(st.id);
                  const groupInfo =
                    st.subgroupName && st.groupName
                      ? `${st.groupName} — ${st.subgroupName}`
                      : st.groupName || st.group || tr("No group", "Без группы");
                  return (
                    <label
                      key={st.id}
                      className={`${styles.studentRow} ${checked ? styles.studentRowSelected : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleStudent(st.id)}
                      />
                      <span className={styles.studentMeta}>
                        <span className={styles.studentName}>
                          {st.fullName || st.name}
                        </span>
                        <span className={styles.studentSub}>
                          {st.email} · {groupInfo}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            {studentTotalPages > 1 && (
              <div className={styles.paginationRow}>
                <span>
                  {tr("Page", "Стр.")} {studentPage} / {studentTotalPages} ({studentTotal}{" "}
                  {tr("students", "студентов")})
                </span>
                <div className={styles.pageBtns}>
                  <button
                    type="button"
                    className={styles.pageBtn}
                    disabled={studentPage <= 1 || studentsLoading}
                    onClick={() => setStudentPage((p) => Math.max(1, p - 1))}
                  >
                    {tr("Prev", "Назад")}
                  </button>
                  <button
                    type="button"
                    className={styles.pageBtn}
                    disabled={studentPage >= studentTotalPages || studentsLoading}
                    onClick={() =>
                      setStudentPage((p) => Math.min(studentTotalPages, p + 1))
                    }
                  >
                    {tr("Next", "Далее")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
