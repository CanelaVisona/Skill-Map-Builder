import { useMemo } from "react";
import { useTheme } from "next-themes";
import { useSkillTree } from "@/lib/skill-context";

// URL del iframe del mapa (también lo usa el cubo "Mapa de habilidades" del modal de feedback).
// Solo cambia (y recarga el iframe) si cambian los nombres de las áreas o el tema.
export function useRadarSkillMapSrc(): string {
  const { areas } = useSkillTree();
  const { resolvedTheme } = useTheme();
  const areaNames = (Array.isArray(areas) ? areas : [])
    .filter((a) => !a.upcoming)
    .map((a) => a.name.trim())
    .filter(Boolean);
  const areasKey = JSON.stringify(Array.from(new Set(areaNames)));
  const theme = resolvedTheme === "dark" ? "dark" : "light";
  return useMemo(
    () => `/mapa-habilidades.html#${new URLSearchParams({ areas: areasKey, theme }).toString()}`,
    [areasKey, theme]
  );
}
