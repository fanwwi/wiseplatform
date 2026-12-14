"use client";

import { useCallback } from "react";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { curatorsApi } from "../../../../lib/services/curatorsApi";
import EntitySelector from "../EntitySelector/EntitySelector";

export default function CuratorSelector({ selected, onSelect, onClear }) {
  const { tr } = useLanguage();

  const fetchCurators = useCallback(async (search) => {
    const res = await curatorsApi.list({
      page: 1,
      limit: 20,
      search: search || undefined,
    });
    return (res.data || []).map((c) => ({
      id: c.id,
      name: c.name || c.fullName,
      sublabel: c.email,
      meta: c.rawStatus || c.status || "",
    }));
  }, []);

  return (
    <EntitySelector
      label={tr("Individual Curator", "Отдельный куратор")}
      placeholder={tr("Search curator by full name...", "Поиск куратора по имени...")}
      selected={selected}
      onSelect={onSelect}
      onClear={onClear}
      fetchOptions={fetchCurators}
      loadingLabel={tr("Searching curators...", "Поиск кураторов...")}
      emptyLabel={tr("No matching curators found.", "Кураторы не найдены.")}
      changeLabel={tr("Switch", "Сменить")}
    />
  );
}
