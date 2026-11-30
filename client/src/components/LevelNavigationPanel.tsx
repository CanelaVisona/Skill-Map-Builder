import React, { useState } from "react";
import { Flag } from "lucide-react";

export interface LevelNavItem {
  id: string;
  title: string;
  // Cumbre que cierra este nivel (milestoneLevels), con su nombre y si ya se alcanzó.
  cumbre?: { title: string; reached: boolean } | null;
}

interface LevelNavigationPanelProps {
  levels: LevelNavItem[];
  activeLevelId?: string | null;
  onSelect: (levelId: string) => void;
  title?: string;
  side?: "left" | "right";
  widthPx?: number;
  className?: string;
}

export function LevelNavigationPanel({
  levels,
  activeLevelId,
  onSelect,
  title = "NIVELES",
  side = "right",
  widthPx = 300,
  className,
}: LevelNavigationPanelProps) {
  const [isRailHovered, setIsRailHovered] = useState(false);
  const isLeft = side === "left";
  const sideClass = isLeft ? "left-3" : "right-3";
  const lineOffsetClass = isLeft ? "left-0" : "right-0";
  const labelOffsetClass = isLeft ? "left-6" : "right-6";
  const expandedWidth = Math.max(200, Math.min(widthPx, 320));

  if (levels.length === 0) return null;

  return (
    <aside
      aria-label={title}
      className={[
        "fixed z-40 hidden lg:flex",
        sideClass,
        "top-1/2 -translate-y-1/2",
        className || "",
      ].join(" ")}
      onMouseEnter={() => setIsRailHovered(true)}
      onMouseLeave={() => setIsRailHovered(false)}
    >
      <div
        className="overflow-hidden transition-[width] duration-200 ease-out"
        style={{ width: isRailHovered ? `${expandedWidth}px` : "20px" }}
      >
        <nav
          className={[
            "max-h-[62vh] overflow-y-auto overflow-x-hidden",
            "scrollbar-hide",
          ].join(" ")}
        >
          <ul className="flex flex-col gap-2 py-2">
            {levels.map((level, index) => {
              const isActive = level.id === activeLevelId;
              const showLabel = isRailHovered;
              const displayTitle = `Lvl ${index + 1} › ${level.title}`;
              const fullTitle = level.cumbre
                ? `${displayTitle} · Cumbre${level.cumbre.reached ? " alcanzada" : ""}: ${level.cumbre.title}`
                : displayTitle;

              return (
                // Con cumbre la fila es más alta: su pastilla va debajo de la del nivel.
                <li key={level.id} className={["relative", level.cumbre ? "h-[52px]" : "h-6"].join(" ")}>
                  <button
                    type="button"
                    onClick={() => onSelect(level.id)}
                    className="group relative block h-full w-full cursor-pointer"
                    aria-label={fullTitle}
                    title={fullTitle}
                  >
                    <span
                      className={[
                        `absolute ${lineOffsetClass} -translate-y-1/2 rounded-full transition-all duration-200`,
                        // La raya queda a la altura de la pastilla del nivel (primer renglón).
                        level.cumbre ? "top-3" : "top-1/2",
                        level.cumbre
                          ? (isActive ? "w-4 h-0.5 bg-emerald-400" : "w-3 h-0.5 bg-emerald-500/85 group-hover:w-4 group-hover:bg-emerald-400")
                          : (isActive ? "w-4 h-px bg-zinc-100" : "w-3 h-px bg-zinc-300/85 group-hover:w-4 group-hover:bg-zinc-100"),
                      ].join(" ")}
                    />
                  </button>

                  {/* Etiqueta del nivel y, debajo, la de la cumbre. */}
                  <div
                    className={[
                      "pointer-events-none absolute",
                      level.cumbre ? "top-0" : "top-1/2 -translate-y-1/2",
                      "flex flex-col gap-1 whitespace-nowrap text-[11px] font-level font-bold",
                      isLeft ? "items-start" : "items-end",
                      "transition-all duration-150",
                      labelOffsetClass,
                      showLabel ? "opacity-100 translate-x-0" : "opacity-0 translate-x-1",
                    ].join(" ")}
                  >
                    <span className="max-w-[220px] truncate rounded-md bg-zinc-800/95 px-2 py-1 text-zinc-100 shadow-[0_8px_22px_rgba(0,0,0,0.35)]">
                      {displayTitle}
                    </span>
                    {level.cumbre && (
                      <span
                        className={[
                          "flex max-w-[220px] items-center gap-1 rounded-md border border-emerald-500/40 bg-zinc-800/95 px-2 py-1",
                          "shadow-[0_8px_22px_rgba(0,0,0,0.35)]",
                          level.cumbre.reached ? "text-emerald-400" : "text-emerald-400/80",
                        ].join(" ")}
                        data-testid="level-nav-cumbre"
                      >
                        <Flag className="h-3 w-3 flex-shrink-0 fill-current" />
                        <span className="truncate">{level.cumbre.title}</span>
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </aside>
  );
}

export default LevelNavigationPanel;
