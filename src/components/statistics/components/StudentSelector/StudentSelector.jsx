"use client";

import { useCallback } from "react";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { curatorsApi } from "../../../../lib/services/curatorsApi";
import { mentorsApi } from "../../../../lib/services/mentorsApi";
import { studentsApi } from "../../../../lib/services/studentsApi";
import EntitySelector from "../EntitySelector/EntitySelector";

export default function StudentSelector({ role = "ADMIN", selected, onSelect, onClear }) {
  const { tr } = useLanguage();

  const fetchStudents = useCallback(
    async (search) => {
      if (role === "CURATOR" || role === "MENTOR") {
        const res =
          role === "MENTOR"
            ? await mentorsApi.getMyStudents({ page: 1, limit: 100 })
            : await curatorsApi.getMyStudents({ page: 1, limit: 100 });
        const q = search.toLowerCase();
        return (res.data || [])
          .filter((r) => r.student)
          .map((r) => r.student)
          .filter((s) =>
            !q
              ? true
              : `${s.name || ""} ${s.email || ""}`.toLowerCase().includes(q),
          )
          .slice(0, 25)
          .map((s) => ({
            id: s.id,
            name: s.name || s.fullName,
            sublabel: s.email,
            meta: s.admissionCycleName || s.targetCountry || "",
          }));
      }

      const res = await studentsApi.list({
        page: 1,
        limit: 20,
        search: search || undefined,
      });
      return (res.data || []).map((s) => ({
        id: s.id,
        name: s.name || s.fullName,
        sublabel: s.email,
        meta: s.admissionCycleName || s.status || "",
      }));
    },
    [role],
  );

  return (
    <EntitySelector
      label={tr("Individual Student", "Отдельный студент")}
      placeholder={tr("Search student by full name...", "Поиск студента по имени...")}
      selected={selected}
      onSelect={onSelect}
      onClear={onClear}
      fetchOptions={fetchStudents}
      loadingLabel={tr("Searching students...", "Поиск студентов...")}
      emptyLabel={tr("No matching students found.", "Студенты не найдены.")}
      changeLabel={tr("Switch", "Сменить")}
    />
  );
}
