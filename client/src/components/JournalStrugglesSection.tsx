import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mountain, Pencil, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLongPress } from "@/lib/use-long-press";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { struggleStatusForLevel, type JournalStruggle, type StruggleHistoryEntry, type StruggleStatus } from "@shared/schema";

// "Me cuesta" del Journal: como Learnings (lista a la izquierda, detalle a la derecha), más el
// chip de cuánto cuesta (0-5, editable) y el de estado, que sale del nivel (ver
// struggleStatusForLevel). Cada cambio queda en el historial (lo registra el server). Las que
// llegan a 0 ("No me cuesta") van abajo, en "Me dejaron de costar".

const QUERY_KEY = ["/api/journal/struggles"];

export const STRUGGLE_STATUS_OPTIONS: Array<{ id: StruggleStatus; label: string; style: string }> = [
  { id: "me-cuesta-mucho", label: "Me cuesta mucho aún", style: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40" },
  { id: "me-cuesta-aun", label: "Me cuesta aún", style: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40" },
  { id: "no-me-cuesta-tanto", label: "No me cuesta tanto", style: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40" },
  { id: "no-me-cuesta", label: "No me cuesta", style: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40" },
];

const LEVEL_STYLES: Record<number, string> = {
  0: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40",
  1: "bg-lime-500/15 text-lime-700 dark:text-lime-300 border-lime-500/40",
  2: "bg-lime-500/15 text-lime-700 dark:text-lime-300 border-lime-500/40",
  3: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40",
  4: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/40",
  5: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40",
};

const statusOption = (status: string) =>
  STRUGGLE_STATUS_OPTIONS.find((o) => o.id === status) ?? STRUGGLE_STATUS_OPTIONS[1];

const chipBase = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium normal-case tracking-normal whitespace-nowrap";

function LevelChip({ level, onClick, className }: { level: number; onClick?: () => void; className?: string }) {
  const Comp = onClick ? "button" : "span";
  return (
    <Comp type={onClick ? "button" : undefined} onClick={onClick} className={cn(chipBase, LEVEL_STYLES[level] ?? LEVEL_STYLES[3], onClick && "hover:opacity-80", className)} title="Cuánto me cuesta (0-5)">
      <span className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={cn("h-1.5 w-1.5 rounded-full", n <= level ? "bg-current" : "bg-current opacity-20")} />
        ))}
      </span>
      {level}/5
    </Comp>
  );
}

function StatusChip({ status, onClick, className }: { status: string; onClick?: () => void; className?: string }) {
  const option = statusOption(status);
  const Comp = onClick ? "button" : "span";
  return (
    <Comp type={onClick ? "button" : undefined} onClick={onClick} className={cn(chipBase, option.style, onClick && "hover:opacity-80", className)}>
      {option.label}
    </Comp>
  );
}

function LevelPicker({ value, onChange }: { value: number; onChange: (level: number) => void }) {
  return (
    <div className="grid grid-cols-6 gap-1.5">
      {[0, 1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onChange(n)}
          className={cn(
            "rounded border py-1.5 text-sm font-medium transition-colors",
            value === n ? LEVEL_STYLES[n] : "border-border/60 text-muted-foreground hover:bg-secondary/50"
          )}
          data-testid={`struggle-level-${n}`}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

const formatDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

function describeChange(entry: StruggleHistoryEntry) {
  if (entry.field === "level") {
    return entry.from == null ? `Nivel inicial: ${entry.to}/5` : `Nivel: ${entry.from}/5 → ${entry.to}/5`;
  }
  const to = statusOption(String(entry.to)).label;
  return entry.from == null ? `Estado inicial: ${to}` : `${statusOption(String(entry.from)).label} → ${to}`;
}

const fieldLabel = "text-[11px] text-muted-foreground uppercase tracking-wide";

function AddStruggleDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [sentence, setSentence] = useState("");
  const [level, setLevel] = useState(3);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle("");
      setSentence("");
      setLevel(3);
      setSaving(false);
    }
  }, [open]);

  const save = async () => {
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/journal/struggles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), sentence: sentence.trim(), level }),
      });
      if (!res.ok) throw new Error(`POST failed: ${res.status}`);
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      onOpenChange(false);
    } catch (error) {
      console.error("[AddStruggleDialog] Failed to save:", error);
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[400px] max-h-[90dvh] overflow-y-auto minimal-scrollbar">
        <DialogHeader>
          <DialogTitle>Nuevo "Me cuesta"</DialogTitle>
          <DialogDescription className="sr-only">Agregá algo que te cuesta y cuánto te cuesta</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <p className={fieldLabel}>Título</p>
            <Input
              placeholder="TÍTULO"
              value={title}
              onChange={(e) => setTitle(e.target.value.toUpperCase())}
              className="uppercase"
              autoFocus
              data-testid="struggle-add-title"
            />
          </div>
          <div className="space-y-1.5">
            <p className={fieldLabel}>Descripción</p>
            <Textarea placeholder="Descripción" value={sentence} onChange={(e) => setSentence(e.target.value)} rows={3} className="resize-none" data-testid="struggle-add-description" />
          </div>
          <div className="space-y-1.5">
            <p className={fieldLabel}>Cuánto me cuesta</p>
            <LevelPicker value={level} onChange={setLevel} />
            <StatusChip status={struggleStatusForLevel(level)} className="mt-1" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>Cancelar</Button>
          <Button onClick={save} disabled={!title.trim() || saving} data-testid="struggle-add-save">
            {saving ? "Guardando..." : "Guardar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function JournalStrugglesSection({ enabled }: { enabled: boolean }) {
  const queryClient = useQueryClient();
  const { data: entries = [], isLoading } = useQuery<JournalStruggle[]>({ queryKey: QUERY_KEY, enabled });
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editSentence, setEditSentence] = useState("");
  const [isLevelPickerOpen, setIsLevelPickerOpen] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const titleLongPress = useLongPress(() => setIsAddOpen(true));

  const viewing = entries.find((e) => e.id === viewingId) ?? null;
  const activeEntries = entries.filter((e) => e.status !== "no-me-cuesta");
  const overcomeEntries = entries.filter((e) => e.status === "no-me-cuesta");

  useEffect(() => {
    setIsLevelPickerOpen(false);
    setIsEditMode(false);
    setShowDeleteConfirm(false);
  }, [viewingId]);

  const patch = async (id: string, data: Partial<Pick<JournalStruggle, "title" | "sentence" | "level">>) => {
    // Optimista: los chips cambian al toque; el historial llega con la respuesta del server.
    const optimistic = data.level !== undefined ? { ...data, status: struggleStatusForLevel(data.level) } : data;
    queryClient.setQueryData<JournalStruggle[]>(QUERY_KEY, (old) => old?.map((e) => (e.id === id ? { ...e, ...optimistic } : e)));
    try {
      const res = await fetch(`/api/journal/struggles/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error(`PATCH failed: ${res.status}`);
    } catch (error) {
      console.error("[JournalStrugglesSection] Failed to update:", error);
    } finally {
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    }
  };

  const handleDelete = async () => {
    if (!viewing) return;
    const id = viewing.id;
    setViewingId(null);
    setShowDeleteConfirm(false);
    await fetch(`/api/journal/struggles/${id}`, { method: "DELETE" });
    queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  };

  const handleSaveEdit = () => {
    if (!viewing || !editTitle.trim()) return;
    void patch(viewing.id, { title: editTitle.trim(), sentence: editSentence.trim() });
    setIsEditMode(false);
  };

  if (isLoading) {
    return <div className="flex items-center justify-center py-12 text-muted-foreground text-sm">Loading...</div>;
  }

  const renderRow = (entry: JournalStruggle, index: number, group: JournalStruggle[]) => (
    <div key={entry.id}>
      <button
        type="button"
        onClick={() => setViewingId(entry.id)}
        className={cn(
          "w-full text-left px-3 py-2 rounded text-sm uppercase transition-all cursor-pointer select-none",
          viewingId === entry.id ? "bg-secondary text-foreground shadow-sm" : "text-muted-foreground hover:bg-secondary/50 hover:text-foreground/80"
        )}
        data-testid={`card-struggles-${entry.id}`}
      >
        <span className="block min-w-0 break-words">{entry.title}</span>
        <span className="mt-1 flex flex-wrap gap-1">
          <LevelChip level={entry.level} />
          <StatusChip status={entry.status} />
        </span>
      </button>
      {index < group.length - 1 && <div className="h-px bg-border/30 mx-2" />}
    </div>
  );

  const history = [...(viewing?.history ?? [])].reverse();

  return (
    <div className="h-full flex flex-col">
      <div className="mb-3 pb-2 border-b border-border select-none flex items-end justify-between gap-2">
        <div {...titleLongPress} data-testid="journal-struggles-title">
          <span className="text-xs text-muted-foreground uppercase tracking-wider">
            {activeEntries.length} me cuestan
            {overcomeEntries.length > 0 && ` · ${overcomeEntries.length} me dejaron de costar`}
          </span>
          <div className="h-px w-8 bg-gradient-to-r from-muted-foreground to-transparent mt-1" />
        </div>
        <Button size="sm" variant="ghost" onClick={() => setIsAddOpen(true)} className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground" title="Agregar" data-testid="button-add-struggle">
          <Plus className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex flex-1 min-h-0 flex-col sm:flex-row gap-5 sm:gap-4">
        <div className="w-full sm:w-1/2 flex flex-col bg-secondary/30 rounded border border-border/50 p-3 min-h-0">
          <ScrollArea className="h-full">
            {entries.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Mountain className="h-8 w-8 text-muted-foreground/50 mb-3" />
                <p className="text-muted-foreground text-sm">Todavía no hay nada que te cueste</p>
              </div>
            ) : (
              <div className="space-y-0.5">
                {activeEntries.length === 0 && (
                  <p className="px-3 py-2 text-xs text-muted-foreground/70">Nada te cuesta ahora mismo</p>
                )}
                {activeEntries.map(renderRow)}
                {overcomeEntries.length > 0 && (
                  <>
                    <div className="pt-4 pb-1 px-1" data-testid="struggles-overcome-header">
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Me dejaron de costar</span>
                      <div className="h-px bg-emerald-500/30 mt-1" />
                    </div>
                    {overcomeEntries.map(renderRow)}
                  </>
                )}
              </div>
            )}
          </ScrollArea>
        </div>

        <div className="w-full sm:w-1/2 h-full min-h-0 overflow-hidden flex flex-col bg-secondary/20 rounded border border-border/50 p-4 shadow-[inset_0_2px_4px_rgba(0,0,0,0.15)]">
          {viewing ? (
            <>
              <div className="border-b border-border/50 pb-2 mb-3 flex-shrink-0 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-medium text-foreground uppercase tracking-wide break-words">{viewing.title}</h3>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <LevelChip level={viewing.level} onClick={() => setIsLevelPickerOpen((v) => !v)} />
                    <StatusChip status={viewing.status} />
                  </div>
                  <div className="h-px w-12 bg-gradient-to-r from-muted-foreground to-transparent mt-2" />
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditTitle(viewing.title);
                      setEditSentence(viewing.sentence || "");
                      setIsEditMode((v) => !v);
                    }}
                    className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setShowDeleteConfirm(true)} className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto minimal-scrollbar pr-1 space-y-3">
                {isLevelPickerOpen && (
                  <div className="space-y-1.5">
                    <p className={fieldLabel}>Cuánto me cuesta</p>
                    <LevelPicker value={viewing.level} onChange={(level) => { setIsLevelPickerOpen(false); void patch(viewing.id, { level }); }} />
                    <p className="text-[11px] text-muted-foreground/70">0: no me cuesta · 1-2: no me cuesta tanto · 3-4: me cuesta aún · 5: me cuesta mucho aún</p>
                  </div>
                )}

                {isEditMode ? (
                  <div className="space-y-3">
                    <Input placeholder="Title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="bg-secondary border-border text-foreground" />
                    <Textarea placeholder="Description" value={editSentence} onChange={(e) => setEditSentence(e.target.value)} rows={3} className="bg-secondary border-border text-foreground resize-none" />
                    <div className="flex gap-2">
                      <Button size="sm" onClick={handleSaveEdit}>Save</Button>
                      <Button size="sm" variant="ghost" onClick={() => setIsEditMode(false)} className="text-muted-foreground hover:text-foreground">Cancel</Button>
                    </div>
                  </div>
                ) : (
                  viewing.sentence && <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">{viewing.sentence}</p>
                )}

                {history.length > 0 && (
                  <div className="pt-3 border-t border-border/50 space-y-2" data-testid="struggle-history">
                    <span className="text-xs text-muted-foreground uppercase tracking-wider">Cambios</span>
                    {history.map((entry, i) => (
                      <div key={`${entry.at}-${entry.field}-${i}`}>
                        <span className="text-[11px] text-muted-foreground/70">{formatDate(entry.at)}</span>
                        <p className="text-sm text-foreground/90">{describeChange(entry)}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="h-full flex items-center justify-center text-muted-foreground/50 text-sm">Seleccioná una entrada</div>
          )}
        </div>
      </div>

      {showDeleteConfirm && viewing && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-background border border-border rounded-lg p-4 max-w-sm">
            <p className="text-sm text-muted-foreground mb-4">¿Borrar esta entrada?</p>
            <div className="flex gap-2">
              <Button size="sm" onClick={handleDelete} className="bg-red-500/20 text-red-700 dark:text-red-400 hover:bg-red-500/30 border border-red-500/50">
                Delete
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowDeleteConfirm(false)} className="text-muted-foreground hover:text-foreground">
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      <AddStruggleDialog open={isAddOpen} onOpenChange={setIsAddOpen} />
    </div>
  );
}
