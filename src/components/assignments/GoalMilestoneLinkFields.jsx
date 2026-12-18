"use client";

import { Flag, Milestone, Plus, Unlink } from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import WiseSelect from "../common/WiseSelect";
import { useLanguage } from "../../i18n/LanguageContext";

/**
 * Reusable 4-way Goal & Milestone linkage control for Assignment creation:
 * - "none": standalone assignment (no Goal or Milestone)
 * - "goal": attach directly to an existing Goal
 * - "milestone": attach to an existing Milestone under a Goal
 * - "new_milestone": create a new Milestone inline under a Goal and attach immediately
 */
export default function GoalMilestoneLinkFields({
  goals = [],
  loadingGoals = false,
  linkMode = "none",
  onLinkModeChange,
  goalId = "",
  onGoalIdChange,
  milestoneId = "",
  onMilestoneIdChange,
  newMilestone = { title: "", description: "", dueAt: "" },
  onNewMilestoneChange,
  allowNewMilestone = true,
}) {
  const { tr } = useLanguage();

  const selectedGoal = goals.find((g) => g.id === goalId) || null;
  const milestones = Array.isArray(selectedGoal?.milestones)
    ? selectedGoal.milestones
    : [];

  const modeOptions = [
    {
      id: "none",
      icon: Unlink,
      label: tr("No Goal / Milestone", "Без привязки"),
    },
    {
      id: "goal",
      icon: Flag,
      label: tr("Existing Goal", "К существующей цели"),
    },
    {
      id: "milestone",
      icon: Milestone,
      label: tr("Existing Milestone", "К существующему этапу"),
    },
    ...(allowNewMilestone
      ? [
          {
            id: "new_milestone",
            icon: Plus,
            label: tr("Create New Milestone", "Создать новый этап"),
          },
        ]
      : []),
  ];

  return (
    <div
      style={{
        padding: 12,
        borderRadius: 12,
        border: "1px solid var(--wise-border)",
        background: "var(--wise-surface-alt)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <label
          style={{
            margin: 0,
            fontSize: 12.5,
            fontWeight: 700,
            color: "var(--wise-navy)",
          }}
        >
          {tr("Goal & Milestone Linkage", "Привязка к цели и этапу (Goal / Milestone)")}
        </label>
        {loadingGoals && (
          <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
            {tr("Loading student goals...", "Загрузка целей студента...")}
          </span>
        )}
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {modeOptions.map((opt) => {
          const Icon = opt.icon;
          const active = linkMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              className={`${styles.filterPill} ${active ? styles.filterPillActive : ""}`}
              onClick={() => {
                onLinkModeChange(opt.id);
                if (opt.id === "none") {
                  onGoalIdChange("");
                  onMilestoneIdChange("");
                } else if (opt.id === "goal") {
                  onMilestoneIdChange("");
                } else if (opt.id === "new_milestone") {
                  onMilestoneIdChange("");
                }
              }}
              style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <Icon size={12} />
              {opt.label}
            </button>
          );
        })}
      </div>

      {linkMode !== "none" && (
        <>
          {goals.length === 0 ? (
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--wise-muted)" }}>
              {tr(
                "This student has no active goals yet. Create a Goal first or assign without linkage.",
                "У этого студента пока нет активных целей. Сначала создайте цель или назначьте задание без привязки.",
              )}
            </p>
          ) : (
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Goal *", "Цель (Goal) *")}</label>
                <WiseSelect
                  value={goalId}
                  onChange={(val) => {
                    onGoalIdChange(val);
                    onMilestoneIdChange("");
                  }}
                  options={[
                    { value: "", label: tr("Select student goal...", "Выберите цель студента...") },
                    ...goals.map((g) => ({
                      value: g.id,
                      label: g.title,
                      sublabel: g.stage || g.status || "",
                    })),
                  ]}
                />
              </div>

              {linkMode === "milestone" && (
                <div className={styles.formField}>
                  <label>{tr("Existing Milestone *", "Существующий этап (Milestone) *")}</label>
                  <WiseSelect
                    value={milestoneId}
                    onChange={onMilestoneIdChange}
                    disabled={!goalId}
                    options={[
                      {
                        value: "",
                        label: goalId
                          ? milestones.length > 0
                            ? tr("Select milestone...", "Выберите этап...")
                            : tr("No milestones in this goal", "В этой цели нет этапов")
                          : tr("Select a goal first", "Сначала выберите цель"),
                      },
                      ...milestones.map((m) => ({
                        value: m.id,
                        label: m.title,
                        sublabel: m.dueDate ? `${tr("Due", "Срок")}: ${m.dueDate}` : "",
                      })),
                    ]}
                  />
                </div>
              )}
            </div>
          )}

          {linkMode === "new_milestone" && goalId && (
            <div
              style={{
                padding: 10,
                borderRadius: 10,
                border: "1px dashed var(--wise-accent-border, #93c5fd)",
                background: "var(--wise-surface)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <strong style={{ fontSize: 12, color: "var(--wise-accent-text)" }}>
                {tr(
                  "New Milestone (will be created and linked immediately)",
                  "Новый этап (будет создан и сразу связан с этим заданием)",
                )}
              </strong>
              <div className={styles.formGrid}>
                <div className={styles.formField}>
                  <label>{tr("Milestone Title *", "Название этапа *")}</label>
                  <input
                    type="text"
                    required
                    value={newMilestone.title}
                    onChange={(e) =>
                      onNewMilestoneChange({ ...newMilestone, title: e.target.value })
                    }
                    placeholder={tr(
                      "e.g., Personal Statement Drafts",
                      "Напр., Черновики мотивационного письма",
                    )}
                  />
                </div>
                <div className={styles.formField}>
                  <label>{tr("Milestone Deadline (optional)", "Срок этапа (опционально)")}</label>
                  <input
                    type="date"
                    value={newMilestone.dueAt}
                    onChange={(e) =>
                      onNewMilestoneChange({ ...newMilestone, dueAt: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className={styles.formField}>
                <label>{tr("Milestone Description (optional)", "Описание этапа (опционально)")}</label>
                <input
                  type="text"
                  value={newMilestone.description}
                  onChange={(e) =>
                    onNewMilestoneChange({
                      ...newMilestone,
                      description: e.target.value,
                    })
                  }
                  placeholder={tr("Expected outcome...", "Ожидаемый результат этапа...")}
                />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
