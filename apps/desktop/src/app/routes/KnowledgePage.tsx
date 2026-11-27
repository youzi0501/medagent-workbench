import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/cn";
import css from "@/features/medical/Medical.module.css";
import { KNOWLEDGE, KNOWLEDGE_CATEGORIES, searchKnowledge, type KnowledgeCategory } from "@/features/medical/knowledge";

/**
 * 医学知识库：读片速查、HU 参考、征象鉴别、随访策略与报告规范。
 *
 * 支持全文关键词检索与分类过滤；条目默认展开第一个。内容是智能体
 * 提示词的知识底座，也是会诊对话时可查的速查表。
 */
export function KnowledgePage() {
  const { t } = useTranslation("pages");
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<KnowledgeCategory | "all">("all");
  const [openIds, setOpenIds] = useState<Set<string>>(new Set([KNOWLEDGE[0].id]));

  const entries = useMemo(() => {
    const hits = searchKnowledge(query);
    return cat === "all" ? hits : hits.filter((e) => e.category === cat);
  }, [query, cat]);

  const toggle = (id: string) =>
    setOpenIds((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[900px] px-6 py-6">
        <header className="mb-4 flex items-start gap-3">
          <div className={css.iconTile}>
            <BookOpen size={17} strokeWidth={1.8} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-xl leading-tight text-text">{t("medical.knowledge.title")}</h1>
            <p className="mt-0.5 text-sm text-muted">{t("medical.knowledge.subtitle")}</p>
          </div>
        </header>

        {/* 搜索 + 分类 */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2">
            <Search size={14} className="shrink-0 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("medical.knowledge.search")}
              className="w-full bg-transparent text-[13px] text-text outline-none placeholder:text-muted"
            />
          </div>
          <button
            onClick={() => setCat("all")}
            className={cn(css.presetChip, cat === "all" && "border-accent bg-accent text-accent-fg")}
          >
            {t("medical.knowledge.all")}
          </button>
          {KNOWLEDGE_CATEGORIES.map((c) => (
            <button
              key={c.id}
              onClick={() => setCat(c.id)}
              title={c.hint}
              className={cn(css.presetChip, cat === c.id && "border-accent bg-accent text-accent-fg")}
            >
              {c.name}
            </button>
          ))}
        </div>

        {/* 条目卡片 */}
        <div className="flex flex-col gap-3">
          {entries.length === 0 && (
            <p className="py-10 text-center text-sm text-muted">{t("medical.knowledge.empty")}</p>
          )}
          {entries.map((e) => {
            const open = openIds.has(e.id);
            return (
              <article key={e.id} className={css.knowledgeCard}>
                <button className={css.knowledgeHead} onClick={() => toggle(e.id)}>
                  <span className={css.knowledgeTitle}>{e.title}</span>
                  <ChevronDown
                    size={15}
                    className={cn("shrink-0 text-muted transition-transform", open && "rotate-180")}
                  />
                </button>
                <div className={cn(css.knowledgeBody, !open && "hidden")}>
                  {e.sections.map((s, i) => (
                    <div key={i} className="flex flex-col gap-1.5">
                      <div className={css.knowledgeH}>{s.heading}</div>
                      {s.paragraphs?.map((p, j) => (
                        <p key={j} className={css.knowledgeP}>
                          {p}
                        </p>
                      ))}
                      {s.table && (
                        <table className={css.knowledgeTable}>
                          <thead>
                            <tr>
                              {s.table.head.map((h) => (
                                <th key={h}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {s.table.rows.map((r, ri) => (
                              <tr key={ri}>
                                {r.map((c, ci) => (
                                  <td key={ci}>{c}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  ))}
                </div>
                <p className={cn(css.knowledgeBrief, "pb-3")}>{e.brief}</p>
              </article>
            );
          })}
        </div>
        <p className="mt-5 text-center text-[10.5px] text-muted">{t("medical.knowledge.disclaimer")}</p>
      </div>
    </div>
  );
}
