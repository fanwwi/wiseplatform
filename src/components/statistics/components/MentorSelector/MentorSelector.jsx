"use client";

import { useCallback } from "react";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { mentorsApi } from "../../../../lib/services/mentorsApi";
import EntitySelector from "../EntitySelector/EntitySelector";

export default function MentorSelector({ selected, onSelect, onClear }) {
  const { tr } = useLanguage();

  const fetchMentors = useCallback(async (search) => {
    const res = await mentorsApi.list({
      page: 1,
      limit: 20,
      search: search || undefined,
    });
    return (res.data || []).map((m) => ({
      id: m.id,
      name: m.name || m.fullName,
      sublabel: m.email,
      meta: m.rawStatus || m.status || "",
    }));
  }, []);

  return (
    <EntitySelector
      label={tr("Individual Mentor", "Отдельный ментор")}
      placeholder={tr("Search mentor by full name...", "Поиск ментора по имени...")}
      selected={selected}
      onSelect={onSelect}
      onClear={onClear}
      fetchOptions={fetchMentors}
      loadingLabel={tr("Searching mentors...", "Поиск менторов...")}
      emptyLabel={tr("No matching mentors found.", "Менторы не найдены.")}
      changeLabel={tr("Switch", "Сменить")}
    />
  );
}
