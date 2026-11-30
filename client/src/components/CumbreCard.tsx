import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Flag, Lock, Check, Star } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Area, Project, Skill } from "@/lib/skill-context";

// Cumbre = nivel marcado con la bandera (milestoneLevels): cierra un tramo sin terminar el
// área/quest. La estrella (endOfAreaLevel) sigue siendo el nodo final final que termina todo.
// Muestra la próxima cumbre aunque su nivel siga bloqueado; al tocarla abre el recorrido del
// tramo (CumbreDialog). Hay dos versiones de la tarjeta: una a lo ancho, en el flujo, debajo del
// nodo final del árbol; y una fija en pantalla que solo se ve mientras la de abajo está fuera de vista.

const DEFAULT_TITLE = "Asigná un paso";

// La tarjeta es fija; para no tapar títulos ni nodos se ubica en el margen libre a la derecha
// de la columna del mapa (marcada con data-cumbre-anchor en SkillTree). Si ese margen no
// alcanza, se achica a una pastilla junto al botón de "ir al nodo pendiente".
const CARD_WIDTH = 260;
const EDGE = 16;

function useRightGutter(): number {
  const [gutter, setGutter] = useState(0);
  useEffect(() => {
    const measure = () => {
      const anchor = document.querySelector("[data-cumbre-anchor]");
      if (!anchor) return setGutter(0);
      setGutter(window.innerWidth - anchor.getBoundingClientRect().right);
    };
    measure();
    const anchor = document.querySelector("[data-cumbre-anchor]");
    const ro = anchor ? new ResizeObserver(measure) : null;
    if (anchor && ro) ro.observe(anchor);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  return gutter;
}

function finalNodeOf(skills: Skill[], level: number): Skill | undefined {
  const inLevel = skills.filter(s => s.level === level);
  if (inLevel.length === 0) return undefined;
  return inLevel.reduce((a, b) => ((b.levelPosition ?? 0) > (a.levelPosition ?? 0) ? b : a));
}

// El primer nodo de cada nivel (levelPosition 1) y los auto-completados solo marcan el inicio
// del nivel; no son pasos reales, así que no se listan en el recorrido.
const isRealStep = (s: Skill) => s.levelPosition !== 1 && s.isAutoComplete !== 1;

// Sugerencia para el nombre de la cumbre: subtítulo del nivel o título de su nodo final.
export function suggestedCumbreTitle(container: Area | Project, level: number): string {
  const node = finalNodeOf(container.skills || [], level);
  const nodeTitle = node && node.title !== DEFAULT_TITLE ? node.title.trim() : "";
  return container.levelSubtitles?.[level]?.trim() || nodeTitle;
}

// Nombre de la cumbre (elegido al marcarla); si no tiene, la sugerencia.
export function cumbreTitleOf(container: Area | Project, level: number): string {
  return container.milestoneTitles?.[level]?.trim() || suggestedCumbreTitle(container, level) || "Sin nombre todavía";
}

export function isCumbreReached(container: Area | Project, level: number): boolean {
  return finalNodeOf(container.skills || [], level)?.status === "mastered";
}

// true mientras el elemento está en pantalla (también dentro del contenedor con scroll del mapa).
function useInView<T extends Element>(ref: RefObject<T | null>, deps: unknown[]): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return setInView(false);
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.01 });
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return inView;
}

// ---------------------------------------------------------------------------------------------
// Recorrido de una cumbre: todos los pasos del tramo que cierra (desde la cumbre anterior hasta
// ella), de arriba (la cumbre) hacia abajo, como se sube la montaña. Antes de alcanzarla: hecho =
// tilde, el nodo en proceso = círculo vacío resaltado, el resto = candado. Alcanzada: todo el
// recorrido con tildes y el nombre de la cumbre arriba.
// ---------------------------------------------------------------------------------------------
export function CumbreDialog({
  container,
  level,
  open,
  onOpenChange,
  isFinal = false,
}: {
  container: Area | Project;
  level: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isFinal?: boolean;
}) {
  const skills = container.skills || [];
  const title = cumbreTitleOf(container, level);
  const reached = isCumbreReached(container, level);
  const prevCumbre = Math.max(0, ...(container.milestoneLevels || []).filter(l => l < level));
  const levels = Array.from(new Set(skills.filter(s => s.level > prevCumbre && s.level <= level).map(s => s.level)))
    .sort((a, b) => b - a);
  const accent = isFinal ? "amber" : "emerald";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[85vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
        <DialogHeader className="items-center text-center sm:text-center">
          {isFinal ? (
            <Star className="h-6 w-6 fill-amber-400 text-amber-400" />
          ) : (
            <Flag className="h-6 w-6 fill-emerald-500 text-emerald-500" />
          )}
          <div className={cn("text-[11px] font-level font-bold tracking-wider", isFinal ? "text-amber-400" : "text-emerald-500")}>
            {reached ? (isFinal ? "FINAL ALCANZADO" : "CUMBRE ALCANZADA") : (isFinal ? "FINAL" : "CUMBRE")} · NIVEL {level}
          </div>
          <DialogTitle className="text-xl text-center">{title}</DialogTitle>
          <DialogDescription className="text-center">
            {reached ? "El recorrido hasta la cumbre." : "Lo que falta para llegar."}
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 minimal-scrollbar">
          {levels.map(l => {
            const steps = skills
              .filter(s => s.level === l && isRealStep(s))
              .sort((a, b) => (b.levelPosition ?? 0) - (a.levelPosition ?? 0));
            if (steps.length === 0) return null;
            const subtitle = container.levelSubtitles?.[l]?.trim();
            return (
              <div key={l} className="mb-3 last:mb-0">
                <div className="mb-1 px-2 text-[10px] font-level font-bold tracking-wider text-muted-foreground">
                  NIVEL {l}{subtitle ? ` · ${subtitle}` : ""}
                </div>
                <ol className="flex flex-col gap-1">
                  {steps.map(s => {
                    const done = s.status === "mastered";
                    const current = !done && s.status === "available" && s.level <= container.unlockedLevel;
                    const isSummit = l === level && s.id === finalNodeOf(skills, level)?.id;
                    return (
                      <li
                        key={s.id}
                        className={cn(
                          "flex items-start gap-2 rounded-md px-2 py-1.5 text-sm",
                          current && "bg-foreground/10 ring-1 ring-foreground/40 font-semibold",
                          !done && !current && "opacity-45",
                          isSummit && !current && (accent === "amber" ? "bg-amber-400/10" : "bg-emerald-500/10")
                        )}
                        data-testid={current ? "cumbre-step-current" : undefined}
                      >
                        {done ? (
                          <Check className={cn("mt-0.5 h-3.5 w-3.5 flex-shrink-0", reached ? (isFinal ? "text-amber-400" : "text-emerald-500") : "text-muted-foreground")} />
                        ) : current ? (
                          <span className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 rounded-full border-2 border-foreground" aria-label="En proceso" />
                        ) : (
                          <Lock className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-muted-foreground" />
                        )}
                        <div className="min-w-0">
                          <div className={cn("truncate", s.title === DEFAULT_TITLE && "text-muted-foreground italic")}>
                            {s.title}
                          </div>
                          {s.description?.trim() && (
                            <div className="text-xs font-normal text-muted-foreground line-clamp-2">{s.description}</div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------
// Nombre de la cumbre: se pide al marcar el nodo final como cumbre.
// useCumbreTitlePrompt().ask(sugerencia) devuelve el nombre elegido, o null si se canceló.
// ---------------------------------------------------------------------------------------------
export function useCumbreTitlePrompt(): { ask: (suggestion: string) => Promise<string | null>; dialog: ReactNode } {
  const [state, setState] = useState<{ value: string } | null>(null);
  const resolver = useRef<((v: string | null) => void) | null>(null);

  const finish = useCallback((v: string | null) => {
    resolver.current?.(v);
    resolver.current = null;
    setState(null);
  }, []);

  const ask = useCallback((suggestion: string) => {
    resolver.current?.(null);
    setState({ value: suggestion });
    return new Promise<string | null>(resolve => { resolver.current = resolve; });
  }, []);

  const value = state?.value ?? "";
  const dialog = (
    <Dialog open={state != null} onOpenChange={o => { if (!o) finish(null); }}>
      <DialogContent className="max-w-sm" onClick={e => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="h-4 w-4 fill-emerald-500 text-emerald-500" />
            Nombre de la cumbre
          </DialogTitle>
          <DialogDescription>¿Cómo se llama la cumbre a la que llegás al terminar este tramo?</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={e => {
            e.preventDefault();
            if (value.trim()) finish(value.trim());
          }}
        >
          <Input
            autoFocus
            value={value}
            onChange={e => setState({ value: e.target.value })}
            placeholder="Ej: Primer concierto"
            maxLength={80}
            data-testid="input-cumbre-title"
          />
          <DialogFooter className="mt-4">
            <Button type="button" variant="ghost" onClick={() => finish(null)}>Cancelar</Button>
            <Button type="submit" disabled={!value.trim()} data-testid="button-save-cumbre-title">Marcar cumbre</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );

  return { ask, dialog };
}

export function CumbreCard({ container }: { container: Area | Project }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const gutter = useRightGutter();
  const fitsInGutter = gutter >= CARD_WIDTH + EDGE * 2;
  const skills = container.skills || [];
  const endLevel = container.endOfAreaLevel || null;
  const finalDone = endLevel != null && finalNodeOf(skills, endLevel)?.status === "mastered";

  const cumbres = (container.milestoneLevels || [])
    .filter(l => !endLevel || l < endLevel)
    .sort((a, b) => a - b);
  const nextCumbre = cumbres.find(
    l => l >= container.unlockedLevel && finalNodeOf(skills, l)?.status !== "mastered"
  );

  // Sin cumbre pendiente, la tarjeta apunta al nodo final final (si hay y no está hecho).
  const target = nextCumbre ?? (endLevel != null && !finalDone ? endLevel : null);
  const inlineRef = useRef<HTMLButtonElement>(null);
  const inlineInView = useInView(inlineRef, [target, container.id]);
  if (target == null) return null;
  const isFinal = nextCumbre == null;

  const title = cumbreTitleOf(container, target);
  const kicker = isFinal ? "FINAL" : "CUMBRE";
  const icon = (cls: string) => isFinal
    ? <Star className={cn(cls, "flex-shrink-0 fill-amber-400 text-amber-400")} />
    : <Flag className={cn(cls, "flex-shrink-0 fill-emerald-500 text-emerald-500")} />;
  const borderCls = isFinal ? "border-amber-400/40" : "border-emerald-500/40";
  const kickerCls = isFinal ? "text-amber-400" : "text-emerald-500";
  // La fija desaparece (con fundido) cuando la de abajo entra en pantalla.
  const fixedHidden = inlineInView ? "opacity-0 pointer-events-none" : "opacity-100";

  return (
    <>
      {/* A lo ancho, debajo del nodo final del árbol. Título centrado. */}
      <button
        ref={inlineRef}
        type="button"
        onClick={() => setPreviewOpen(true)}
        className={cn(
          "mt-6 mb-24 w-full rounded-lg border px-4 py-3 text-center",
          "bg-background/80 hover:bg-muted/60 transition-colors",
          borderCls
        )}
        title="Ver el recorrido hasta la cumbre"
        data-testid="button-cumbre-card-inline"
      >
        <div className="flex items-center justify-center gap-1.5">
          {icon("h-4 w-4")}
          <span className={cn("text-xs font-level font-bold tracking-wider", kickerCls)}>{kicker}</span>
        </div>
        <div className="mt-1 text-base font-semibold break-words">{title}</div>
        <div className="mt-0.5 text-xs text-muted-foreground">Nivel {target}</div>
      </button>

      {/* Fija mientras no se ve la de abajo. */}
      {fitsInGutter ? (
        <button
          type="button"
          onClick={() => setPreviewOpen(true)}
          className={cn(
            "fixed bottom-16 z-40 rounded-lg border px-3 py-2 text-left backdrop-blur-md shadow-lg",
            "bg-background/85 hover:bg-muted/70 transition-[opacity,background-color] duration-200",
            borderCls,
            fixedHidden
          )}
          style={{ right: EDGE, width: CARD_WIDTH }}
          title="Ver el recorrido hasta la cumbre"
          aria-hidden={inlineInView}
          tabIndex={inlineInView ? -1 : 0}
          data-testid="button-cumbre-card"
        >
          <div className="flex items-center gap-2 min-w-0">
            {icon("h-3.5 w-3.5")}
            <span className={cn("text-[11px] font-level font-bold tracking-wider flex-shrink-0", kickerCls)}>{kicker}:</span>
            <span className="text-xs font-semibold truncate">{title}</span>
          </div>
          <div className="mt-0.5 pl-5 text-[11px] text-muted-foreground">Nivel {target}</div>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setPreviewOpen(true)}
          className={cn(
            "fixed bottom-4 right-16 z-40 flex h-10 items-center gap-1.5 rounded-full border px-3 backdrop-blur-md",
            "bg-background/80 hover:bg-muted/70 transition-[opacity,background-color] duration-200 text-xs text-muted-foreground",
            borderCls,
            fixedHidden
          )}
          title={`${isFinal ? "Final" : "Cumbre"}: ${title} · Nivel ${target}`}
          aria-hidden={inlineInView}
          tabIndex={inlineInView ? -1 : 0}
          data-testid="button-cumbre-card"
        >
          {icon("h-3.5 w-3.5")}
          <span className="font-medium tabular-nums">Nv {target}</span>
        </button>
      )}

      <CumbreDialog container={container} level={target} open={previewOpen} onOpenChange={setPreviewOpen} isFinal={isFinal} />
    </>
  );
}

export default CumbreCard;
