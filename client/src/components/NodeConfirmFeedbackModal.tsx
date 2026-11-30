import { useEffect, useState } from "react";
import { Pentagon, BookOpen, Lightbulb, Telescope, Split, HelpCircle, Circle, CirclePlus, Wrench, Shield, Check, ChevronLeft, Plus, X, CircleCheck } from "lucide-react";
import { SkillsSparkIcon } from "@/components/SkillsSparkIcon";
import { type GlobalSkill } from "@/lib/skill-context";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { SkillLinkPicker } from "@/components/SkillLinkPicker";
import { BodyLinkPicker, type BodyLink } from "@/components/BodyLinkPicker";
import { SkillPickerList, ChipListInput } from "@/components/skill-node-pickers";
import { BugNombreAccionInputs, BugCategoriaPicker, BugBarModePicker, type BugCategoria, type BugBarMode } from "@/components/bug-wizard-fields";
import { SkillDesigner } from "@/components/SkillDesigner";
import { useRadarSkillMapSrc } from "@/lib/radar-skill-map";
import { useQuery } from "@tanstack/react-query";
import type { JournalStrategy, StrategyLabel } from "@shared/schema";
import { StrategyLabelPicker, StrategyLabelTag, StrategyCountBadge, findJournalStrategy, labelForUse } from "@/components/strategy-label";

// Modal de "feedback" que aparece al confirmar un nodo: después del pop-up de la barra de nivel
// del área/quest y antes de "Quest updated!" (ver confirmNode en SkillNode.tsx). Se divide en
// cubos (pensamiento, aprendizaje, descubrimiento, estrategia, pregunta, herramienta, error, XP, poder); cada cubo abre su formulario
// por pasos y, al guardarlo, vuelve a los cubos. Los cubos de error y poder sirven tanto para
// elegir uno existente como para crear uno nuevo. Si lo confirmado no tiene área/quest (una
// tarea suelta, un hábito o una práctica de "Tareas de hoy"), esos dos cubos primero preguntan
// a qué área/quest pertenece; sin ninguna, queda "suelto" (secciones "+ errores"/"+ poderes"
// del Journal). En todos los formularios la descripción va
// primero y el título después. Nada se registra acá adentro: todo queda en un borrador que se
// le entrega a onFinish al cerrar el modal (tocando afuera o con Escape), y recién ahí
// SkillNode lo guarda y muestra los pop-ups de lo que se cargó.

export interface NodeFeedbackEntry {
  title: string;
  sentence: string;
}

// Error nuevo: los pasos del error de nodo (¿cómo sí?, estrategias/disparadores, skills y
// componentes) más los del alta en el Journal (nombre -> estrategia + descripción, categoría,
// barra y reflexión). Se guarda en un solo lugar: error de nodo + su bug del Journal.
export interface NodeFeedbackError {
  nombre: string;
  comoSi: string;
  estrategias: string[];
  disparadores: string[];
  skillIds: string[];
  bodyLinks: BodyLink[];
  accion: string;
  desc: string;
  categoria: BugCategoria;
  barMode: BugBarMode;
  reflexion: string;
  // Etiqueta de la estrategia escrita en `accion` (va a la tab Estrategias del Journal).
  accionLabel: StrategyLabel;
}

// Movimiento sobre un error ya registrado (lo que antes era la tab "Bugs"): confirmar uno
// recién detectado, o +10p con una estrategia / -10p con un disparador. `isNew` marca que la
// estrategia/disparador se tipeó acá y hay que sumarla a la lista guardada del error.
// Área/quest a la que pertenece un error/poder; null = suelto.
export type FeedbackScope = { type: "area" | "project"; id: string } | null;

export interface NodeFeedbackExistingError {
  id: string;
  nombre: string;
  points: number;
  confirmed: 0 | 1;
  estrategias: string[];
  disparadores: string[];
  // Skills/componentes linkeados (suman con un +10).
  skillIds?: string[];
  bodyLinks?: BodyLink[];
}

export type NodeFeedbackErrorAction = { errorId: string; errorName: string; scope: FeedbackScope } & (
  | { type: "confirm" }
  | { type: "adjust"; delta: 10 | -10; value: string; isNew: boolean; savedOptions: string[]; links: { skillIds: string[]; bodyLinks: BodyLink[] }; strategyLabel?: StrategyLabel }
);

// Acierto ya registrado del área/quest (ver el cubo "Aciertos").
export interface NodeFeedbackAcierto {
  id: string;
  nombre: string;
  status: "identificado" | "debugueando" | "debugueado";
  victoryCount: number;
  estrategias: string[];
  disparadores: string[];
}

export interface NodeFeedbackPower {
  id: string;
  name: string;
  description: string;
  isUnlocked: 0 | 1 | 2;
}

export interface NodeFeedbackNewPower {
  name: string;
  description: string;
  scope: FeedbackScope;
}

export interface NodeFeedbackDraft {
  thoughts: NodeFeedbackEntry[];
  learnings: NodeFeedbackEntry[];
  discoveries: NodeFeedbackEntry[];
  strategies: Array<NodeFeedbackEntry & { label: StrategyLabel }>;
  questions: NodeFeedbackEntry[];
  // Un elemento por nodo agregado desde el cubo "Nodo nuevo" (el nodo ya está creado: esto solo
  // dispara su pop-up "¡Nueva tarea!" al cerrar el modal).
  newTasks: Array<{ scopeName: string }>;
  // Cubo "Aciertos": igual que los errores del Journal (source_bugs con kind "acierto"), siempre
  // de un área/quest. Aciertos nuevos, y registros (victoria con estrategia / derrota con
  // disparador) sobre aciertos ya existentes.
  // `estrategia`: la que se usó en el acierto ("" = ninguna); suma un uso en el Journal.
  aciertos: Array<{ nombre: string; desc: string; estrategia: string; estrategiaLabel: StrategyLabel; scope: { type: "area" | "project"; id: string } }>;
  aciertoRecords: Array<{
    aciertoId: string;
    aciertoName: string;
    resultado: "victoria" | "derrota";
    value: string;
    isNew: boolean;
    savedOptions: string[];
    scope: { type: "area" | "project"; id: string };
    strategyLabel?: StrategyLabel;
  }>;
  tools: NodeFeedbackEntry[];
  errors: Array<NodeFeedbackError & { scope: FeedbackScope }>;
  errorActions: NodeFeedbackErrorAction[];
  xpSkillIds: string[];
  powers: Array<{ power: NodeFeedbackPower; scope: FeedbackScope }>;
  newPowers: NodeFeedbackNewPower[];
}

const EMPTY_DRAFT: NodeFeedbackDraft = {
  thoughts: [],
  learnings: [],
  discoveries: [],
  strategies: [],
  questions: [],
  newTasks: [],
  aciertos: [],
  aciertoRecords: [],
  tools: [],
  errors: [],
  errorActions: [],
  xpSkillIds: [],
  powers: [],
  newPowers: [],
};

export const isNodeFeedbackDraftEmpty = (draft: NodeFeedbackDraft) =>
  draft.thoughts.length === 0 &&
  draft.learnings.length === 0 &&
  draft.discoveries.length === 0 &&
  draft.strategies.length === 0 &&
  draft.questions.length === 0 &&
  draft.newTasks.length === 0 &&
  draft.aciertos.length === 0 &&
  draft.aciertoRecords.length === 0 &&
  draft.tools.length === 0 &&
  draft.errors.length === 0 &&
  draft.errorActions.length === 0 &&
  draft.xpSkillIds.length === 0 &&
  draft.powers.length === 0 &&
  draft.newPowers.length === 0;

type CubeId = "thought" | "learning" | "discovery" | "strategy" | "question" | "tool" | "error" | "acierto" | "xp" | "power" | "node" | "map";

// Mismos íconos que el Journal (tabs de SkillTree.tsx): Learnings, Tools, Errores (círculo),
// Skills (XP) y Poderes; pensamiento usa el BookOpen de la sección "Thoughts". Estrategias
// usa el Split (flecha que se divide en dos) de su propia tab del Journal.
const CUBES: Array<{ id: CubeId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "thought", label: "Nuevo pensamiento", icon: BookOpen },
  { id: "learning", label: "Nuevo aprendizaje", icon: Lightbulb },
  { id: "discovery", label: "Nuevo descubrimiento", icon: Telescope },
  { id: "strategy", label: "Nuevas estrategias", icon: Split },
  { id: "question", label: "Preguntas", icon: HelpCircle },
  { id: "tool", label: "Nueva herramienta", icon: Wrench },
  { id: "error", label: "Error", icon: Circle },
  { id: "acierto", label: "Aciertos", icon: CircleCheck },
  { id: "xp", label: "Nuevo XP", icon: SkillsSparkIcon },
  { id: "power", label: "Poder", icon: Shield },
  // "Nodo nuevo": elegís el área/quest y se abre adentro su Skill Designer, para agregar el nodo
  // (y acomodarlo) ahí mismo. Lo que se hace en el designer se guarda en el momento, como
  // siempre; el cubo solo lleva la cuenta de en qué áreas/quests se editó.
  { id: "node", label: "Nodo nuevo", icon: CirclePlus },
  // "Mapa de habilidades": abre adentro el mapa radial (el mismo del botón del pentágono). Lo que
  // se hace ahí se guarda en el momento (localStorage del mapa / server); el cubo no carga nada.
  { id: "map", label: "Mapa de habilidades", icon: Pentagon },
];

// Cada paso de cada formulario. La lista de pasos de un cubo depende de lo elegido en su primer
// paso (error/poder nuevo vs. existente) -- ver stepKeys.
type StepKey =
  | "scope"
  | "skillMap"
  | "nodeScope"
  | "nodeDesigner"
  | "aciertoPick"
  | "aciertoDescription"
  | "aciertoName"
  | "aciertoStrategy"
  | "aciertoResult"
  | "aciertoOption"
  | "description"
  | "title"
  | "strategyLabel"
  | "errorPick"
  | "errorBug"
  | "errorAccionLabel"
  | "errorComoSi"
  | "errorChips"
  | "errorLinks"
  | "errorCategoria"
  | "errorBarra"
  | "errorReflexion"
  | "errorConfirm"
  | "errorDelta"
  | "errorOption"
  | "xpPick"
  | "xpConfirm"
  | "powerPick"
  | "powerConfirm"
  | "powerDescription"
  | "powerName";

const NEW = "__new__";

// Estado del formulario de un cubo. Se guarda por cubo al volver sin guardar, así lo escrito sigue
// ahí al reabrir ese cubo (ver leaveForm/startForm).
interface CubeForm {
  step: number;
  title: string;
  sentence: string;
  errorComoSi: string;
  errorEstrategias: string[];
  errorEstrategiaDraft: string;
  errorDisparadores: string[];
  errorDisparadorDraft: string;
  errorSkillIds: string[];
  errorBodyLinks: BodyLink[];
  errorAccion: string;
  errorCategoria: BugCategoria;
  errorBarMode: BugBarMode;
  errorReflexion: string;
  xpSkillIds: string[];
  errorTarget: string | null;
  powerTarget: string | null;
  actionDelta: 10 | -10 | null;
  actionValue: string | null;
  actionNewValue: string;
  // Etiqueta de la estrategia del formulario; null = la sugerida (ver labelForUse).
  strategyLabel: StrategyLabel | null;
  pickedScope: FeedbackScope | undefined;
}

const EMPTY_FORM: CubeForm = {
  step: 0,
  title: "",
  sentence: "",
  errorComoSi: "",
  errorEstrategias: [],
  errorEstrategiaDraft: "",
  errorDisparadores: [],
  errorDisparadorDraft: "",
  errorSkillIds: [],
  errorBodyLinks: [],
  errorAccion: "",
  errorCategoria: "",
  errorBarMode: "victorias",
  errorReflexion: "",
  xpSkillIds: [],
  errorTarget: null,
  powerTarget: null,
  actionDelta: null,
  actionValue: null,
  actionNewValue: "",
  strategyLabel: null,
  pickedScope: undefined,
};

const isFormEmpty = (form: CubeForm) => JSON.stringify(form) === JSON.stringify(EMPTY_FORM);

interface NodeConfirmFeedbackModalProps {
  open: boolean;
  onFinish: (draft: NodeFeedbackDraft) => void;
  xpAmount: number;
  skillDisplayName: (id: string) => string;
  // Área/quest de lo confirmado (un nodo). Si falta, los cubos de error/poder la preguntan.
  fixedScope?: { type: "area" | "project"; id: string };
  // Avisa qué área/quest se eligió en esos cubos, para que el llamador cargue `powers`/`errors`
  // de esa área/quest (o los sueltos, con null).
  onListScopeChange?: (scope: FeedbackScope) => void;
  // Poderes/errores del área/quest actual (fixedScope, o la elegida).
  powers: NodeFeedbackPower[];
  errors: NodeFeedbackExistingError[];
  // Aciertos del área/quest actual (fixedScope, o la elegida).
  aciertos: NodeFeedbackAcierto[];
  // Skill picker (XP) -- mismos datos que el picker del Step 3 del diálogo de edición.
  legacySkills: string[];
  scopedGlobalSkills: GlobalSkill[];
  areas: Array<{ id: string; name: string; skills?: Array<{ id: string }> }>;
  projects: Array<{ id: string; name: string; questType?: string | null; skills?: Array<{ id: string }> }>;
  currentAreaId?: string;
  currentProjectId?: string;
  getGlobalSkillsForArea: (areaId: string) => GlobalSkill[];
  getGlobalSkillsForProject: (projectId: string) => GlobalSkill[];
}

const fieldLabel = "text-[11px] text-muted-foreground uppercase tracking-wide block";
const inputClass = "border-0 bg-muted/50 focus-visible:ring-0 focus-visible:bg-muted";
const optionClass = (selected: boolean) =>
  cn(
    "w-full rounded-lg border p-3 text-left transition-colors",
    selected ? "border-primary/50 bg-primary/10" : "border-border/60 bg-muted/40 hover:bg-muted/60"
  );

export function NodeConfirmFeedbackModal({
  open,
  onFinish,
  xpAmount,
  skillDisplayName,
  fixedScope,
  onListScopeChange,
  powers,
  errors,
  aciertos,
  legacySkills,
  scopedGlobalSkills,
  areas,
  projects,
  currentAreaId,
  currentProjectId,
  getGlobalSkillsForArea,
  getGlobalSkillsForProject,
}: NodeConfirmFeedbackModalProps) {
  const [draft, setDraft] = useState<NodeFeedbackDraft>(EMPTY_DRAFT);
  const radarSrc = useRadarSkillMapSrc();
  const [activeCube, setActiveCube] = useState<CubeId | null>(null);
  const [step, setStep] = useState(0);

  // Dentro de un cubo: "list" = lo ya cargado en ese cubo + "Agregar otro"; "form" = el formulario.
  const [cubeView, setCubeView] = useState<"list" | "form">("form");
  // Áreas/quests editadas desde el cubo "Nodo nuevo" (solo para mostrarlo; lo editado ya quedó
  // guardado desde el Skill Designer).
  const [nodeEdits, setNodeEdits] = useState<Array<{ type: "area" | "project"; id: string; added: number }>>([]);
  // Nodos que tenía cada área/quest al entrar a su Skill Designer (una vez por apertura del
  // modal): al apretar Listo, los que no estaban son los nodos nuevos.
  const [nodeBaselines, setNodeBaselines] = useState<Record<string, string[]>>({});
  // Formularios a medio escribir, por cubo (ver CubeForm).
  const [formDrafts, setFormDrafts] = useState<Partial<Record<CubeId, CubeForm>>>({});

  // Campos del formulario abierto (se restauran de formDrafts al abrir cada cubo). title/sentence se usan para
  // pensamiento/aprendizaje/herramienta, el nombre del error nuevo y el nombre/descripción del
  // poder nuevo.
  const [title, setTitle] = useState("");
  const [sentence, setSentence] = useState("");
  const [errorComoSi, setErrorComoSi] = useState("");
  const [errorEstrategias, setErrorEstrategias] = useState<string[]>([]);
  const [errorEstrategiaDraft, setErrorEstrategiaDraft] = useState("");
  const [errorDisparadores, setErrorDisparadores] = useState<string[]>([]);
  const [errorDisparadorDraft, setErrorDisparadorDraft] = useState("");
  const [errorSkillIds, setErrorSkillIds] = useState<string[]>([]);
  const [errorBodyLinks, setErrorBodyLinks] = useState<BodyLink[]>([]);
  const [errorAccion, setErrorAccion] = useState("");
  const [errorCategoria, setErrorCategoria] = useState<BugCategoria>("");
  const [errorBarMode, setErrorBarMode] = useState<BugBarMode>("victorias");
  const [errorReflexion, setErrorReflexion] = useState("");
  const [xpSkillIds, setXpSkillIds] = useState<string[]>([]);
  // Error/poder elegido en el primer paso de su cubo: el id de uno existente, o NEW.
  const [errorTarget, setErrorTarget] = useState<string | null>(null);
  const [powerTarget, setPowerTarget] = useState<string | null>(null);
  const [actionDelta, setActionDelta] = useState<10 | -10 | null>(null);
  const [actionValue, setActionValue] = useState<string | null>(null);
  const [actionNewValue, setActionNewValue] = useState("");
  const [strategyLabel, setStrategyLabel] = useState<StrategyLabel | null>(null);
  // Estrategias del Journal: para sugerir su etiqueta al elegirlas y para el paso de estrategia
  // de un acierto nuevo.
  const { data: journalStrategies = [] } = useQuery<JournalStrategy[]>({ queryKey: ["/api/journal/strategies"], enabled: open });
  // Área/quest elegida en el primer paso de error/poder (solo sin fixedScope). undefined = todavía
  // sin elegir; null = ninguna (suelto).
  const [pickedScope, setPickedScope] = useState<FeedbackScope | undefined>(undefined);
  const entryScope: FeedbackScope = fixedScope ?? pickedScope ?? null;

  const scopeKey = (scope: FeedbackScope | undefined) => (scope === undefined ? "" : scope === null ? "none" : `${scope.type}:${scope.id}`);
  const pickScope = (scope: FeedbackScope) => {
    if (scopeKey(scope) !== scopeKey(pickedScope)) {
      setErrorTarget(null);
      setPowerTarget(null);
      setActionDelta(null);
      setActionValue(null);
      setActionNewValue("");
    }
    setPickedScope(scope);
    onListScopeChange?.(scope);
  };

  // Cada apertura arranca de cero, en la vista de cubos.
  useEffect(() => {
    if (open) {
      setDraft(EMPTY_DRAFT);
      setActiveCube(null);
      setStep(0);
      setFormDrafts({});
      setCubeView("form");
      setNodeEdits([]);
      setNodeBaselines({});
    }
  }, [open]);

  const currentForm = (): CubeForm => ({
    step,
    title,
    sentence,
    errorComoSi,
    errorEstrategias,
    errorEstrategiaDraft,
    errorDisparadores,
    errorDisparadorDraft,
    errorSkillIds,
    errorBodyLinks,
    errorAccion,
    errorCategoria,
    errorBarMode,
    errorReflexion,
    xpSkillIds,
    errorTarget,
    powerTarget,
    actionDelta,
    actionValue,
    actionNewValue,
    strategyLabel,
    pickedScope,
  });

  const applyForm = (form: CubeForm) => {
    setStep(form.step);
    setTitle(form.title);
    setSentence(form.sentence);
    setErrorComoSi(form.errorComoSi);
    setErrorEstrategias(form.errorEstrategias);
    setErrorEstrategiaDraft(form.errorEstrategiaDraft);
    setErrorDisparadores(form.errorDisparadores);
    setErrorDisparadorDraft(form.errorDisparadorDraft);
    setErrorSkillIds(form.errorSkillIds);
    setErrorBodyLinks(form.errorBodyLinks);
    setErrorAccion(form.errorAccion);
    setErrorCategoria(form.errorCategoria);
    setErrorBarMode(form.errorBarMode);
    setErrorReflexion(form.errorReflexion);
    setXpSkillIds(form.xpSkillIds);
    setErrorTarget(form.errorTarget);
    setPowerTarget(form.powerTarget);
    setActionDelta(form.actionDelta);
    setActionValue(form.actionValue);
    setActionNewValue(form.actionNewValue);
    setStrategyLabel(form.strategyLabel);
    setPickedScope(form.pickedScope);
    // Las listas de errores/poderes tienen que volver a ser las del área/quest elegida.
    if (form.pickedScope !== undefined) onListScopeChange?.(form.pickedScope);
  };

  // Abre el formulario del cubo: lo que había quedado escrito, o vacío.
  const startForm = (cube: CubeId) => {
    applyForm(formDrafts[cube] ?? EMPTY_FORM);
    setCubeView("form");
  };

  // Al salir del formulario sin guardar, lo escrito queda guardado para ese cubo.
  const leaveForm = () => {
    if (!activeCube) return;
    const form = currentForm();
    setFormDrafts((prev) => {
      const nextDrafts = { ...prev };
      if (isFormEmpty(form)) delete nextDrafts[activeCube];
      else nextDrafts[activeCube] = form;
      return nextDrafts;
    });
  };

  const backToCubes = () => {
    setActiveCube(null);
    setStep(0);
  };

  const finish = () => onFinish(draft);

  const cubeCount = (cube: CubeId): number => {
    switch (cube) {
      case "thought": return draft.thoughts.length;
      case "learning": return draft.learnings.length;
      case "discovery": return draft.discoveries.length;
      case "strategy": return draft.strategies.length;
      case "question": return draft.questions.length;
      case "tool": return draft.tools.length;
      case "error": return draft.errors.length + draft.errorActions.length;
      case "xp": return draft.xpSkillIds.length;
      case "power": return draft.powers.length + draft.newPowers.length;
      case "node": return nodeEdits.reduce((sum, e) => sum + Math.max(1, e.added), 0);
      case "map": return 0;
      case "acierto": return draft.aciertos.length + draft.aciertoRecords.length;
    }
  };

  // Si el cubo ya tiene algo cargado, abre en la lista (con "Agregar otro"); si no, directo al
  // formulario.
  const openCube = (cube: CubeId) => {
    setActiveCube(cube);
    if (cubeCount(cube) > 0) setCubeView("list");
    else startForm(cube);
  };

  const addChip = (draftText: string, items: string[], setItems: (v: string[]) => void, setDraftText: (v: string) => void) => {
    const text = draftText.trim();
    if (text && !items.includes(text)) setItems([...items, text]);
    setDraftText("");
  };

  // Un chip escrito pero sin apretar "+" igual cuenta al guardar el error.
  const withPendingChip = (items: string[], draftText: string) => {
    const text = draftText.trim();
    return text && !items.includes(text) ? [...items, text] : items;
  };

  const selectablePowers = powers.filter((p) => p.isUnlocked !== 2 && !draft.powers.some((d) => d.power.id === p.id));
  const selectedPower = powers.find((p) => p.id === powerTarget) || null;

  const actionError = errors.find((e) => e.id === errorTarget) || null;
  // Lo ya encolado en este modal cuenta para los topes -50/50 y para "ya confirmado".
  const effectiveError = (error: NodeFeedbackExistingError) => {
    const actions = draft.errorActions.filter((a) => a.errorId === error.id);
    return {
      points: error.points + actions.reduce((sum, a) => sum + (a.type === "adjust" ? a.delta : 0), 0),
      confirmed: error.confirmed === 1 || actions.some((a) => a.type === "confirm"),
    };
  };
  const actionErrorState = actionError ? effectiveError(actionError) : null;
  const actionOptions = actionError && actionDelta !== null
    ? (actionDelta === 10 ? actionError.estrategias : actionError.disparadores)
    : [];

  const selectedAcierto = activeCube === "acierto" ? aciertos.find((a) => a.id === errorTarget) ?? null : null;
  const aciertoOptions = selectedAcierto && actionDelta !== null
    ? (actionDelta === 10 ? selectedAcierto.estrategias : selectedAcierto.disparadores)
    : [];

  // Estrategia elegida/tipeada en el formulario (victoria de un error/acierto, o acierto nuevo).
  const chosenStrategy = (actionNewValue.trim() || actionValue || "").trim();
  // Etiqueta efectiva: la elegida, o la sugerida para esa estrategia (ver labelForUse). Una
  // estrategia que se crea (cubo "Nuevas estrategias" o la del error nuevo) arranca en la que ya
  // tenga en el Journal, o en "Para intentar".
  const usedStrategyLabel: StrategyLabel = strategyLabel ?? labelForUse(findJournalStrategy(journalStrategies, chosenStrategy));
  const createdStrategyLabel = (strategyTitle: string): StrategyLabel =>
    strategyLabel ?? findJournalStrategy(journalStrategies, strategyTitle)?.label ?? "para-intentar";

  const stepKeys = (cube: CubeId): StepKey[] => {
    const scopeStep: StepKey[] = fixedScope ? [] : ["scope"];
    switch (cube) {
      case "strategy":
        return ["description", "title", "strategyLabel"];
      case "thought":
      case "learning":
      case "discovery":
      case "question":
      case "tool":
        return ["description", "title"];
      case "error":
        if (errorTarget === NEW) return [...scopeStep, "errorPick", "errorBug", ...(errorAccion.trim() ? ["errorAccionLabel" as const] : []), "errorComoSi", "errorChips", "errorLinks", "errorCategoria", "errorBarra", "errorReflexion"];
        if (actionErrorState && !actionErrorState.confirmed) return [...scopeStep, "errorPick", "errorConfirm"];
        return [...scopeStep, "errorPick", "errorDelta", "errorOption"];
      case "xp":
        return ["xpPick", "xpConfirm"];
      case "power":
        if (powerTarget === NEW) return [...scopeStep, "powerPick", "powerDescription", "powerName"];
        return [...scopeStep, "powerPick", "powerConfirm"];
      case "node":
        // Siempre pregunta el área/quest (aunque lo confirmado ya tenga una).
        return ["nodeScope", "nodeDesigner"];
      case "map":
        return ["skillMap"];
      case "acierto": {
        // Un acierto siempre es de un área/quest: sin "Ninguna".
        const aciertoScope: StepKey[] = fixedScope ? [] : ["nodeScope"];
        if (errorTarget === NEW) return [...aciertoScope, "aciertoPick", "aciertoDescription", "aciertoName", "aciertoStrategy"];
        return [...aciertoScope, "aciertoPick", "aciertoResult", "aciertoOption"];
      }
    }
  };

  const keys = activeCube ? stepKeys(activeCube) : [];
  const currentKey: StepKey | null = keys[step] ?? null;
  const isLastStep = activeCube !== null && step === keys.length - 1;

  const canAdvance = (): boolean => {
    switch (currentKey) {
      case "scope":
        return pickedScope !== undefined;
      case "nodeScope":
        return !!pickedScope;
      case "title":
      case "errorBug":
      case "powerName":
      case "aciertoName":
        return !!title.trim();
      case "aciertoPick":
        return errorTarget === NEW || !!selectedAcierto;
      case "aciertoResult":
        return actionDelta !== null;
      case "aciertoOption":
        return !!actionValue || !!actionNewValue.trim();
      case "errorPick":
        return errorTarget === NEW || !!actionError;
      case "errorDelta":
        return actionDelta !== null;
      case "errorOption":
        return !!actionValue || !!actionNewValue.trim();
      case "xpPick":
        return xpSkillIds.length > 0;
      case "powerPick":
        return powerTarget === NEW || !!selectedPower;
      case null:
        return false;
      default:
        return true;
    }
  };

  const save = () => {
    if (!activeCube) return;
    if (activeCube === "node" && pickedScope) {
      const edited = pickedScope;
      const k = `${edited.type}:${edited.id}`;
      const before = new Set(nodeBaselines[k] ?? []);
      const nowIds = scopeSkillIds(edited);
      const added = nowIds.filter((id) => !before.has(id)).length;
      // Lo nuevo de esta vuelta pasa a ser parte de la base, así no se cuenta dos veces.
      setNodeBaselines((prev) => ({ ...prev, [k]: nowIds }));
      setNodeEdits((prev) => {
        const existing = prev.find((e) => e.type === edited.type && e.id === edited.id);
        if (existing) return prev.map((e) => (e === existing ? { ...e, added: e.added + added } : e));
        return [...prev, { ...edited, added }];
      });
      if (added > 0) {
        const name = scopeName(edited);
        setDraft((prev) => ({ ...prev, newTasks: [...prev.newTasks, ...Array.from({ length: added }, () => ({ scopeName: name }))] }));
      }
    }
    setDraft((prev) => {
      switch (activeCube) {
        case "node":
        case "map":
          return prev;
        case "acierto": {
          const scope = fixedScope ?? pickedScope;
          if (!scope) return prev;
          if (errorTarget === NEW) {
            return {
              ...prev,
              aciertos: [...prev.aciertos, {
                nombre: title.trim(),
                desc: sentence.trim(),
                estrategia: chosenStrategy,
                estrategiaLabel: usedStrategyLabel,
                scope,
              }],
            };
          }
          if (!selectedAcierto || actionDelta === null) return prev;
          const typed = actionNewValue.trim();
          const value = typed || actionValue;
          if (!value) return prev;
          const savedOptions = actionDelta === 10 ? selectedAcierto.estrategias : selectedAcierto.disparadores;
          return {
            ...prev,
            aciertoRecords: [...prev.aciertoRecords, {
              aciertoId: selectedAcierto.id,
              aciertoName: selectedAcierto.nombre,
              resultado: actionDelta === 10 ? "victoria" : "derrota",
              value,
              isNew: !!typed && !savedOptions.includes(typed),
              savedOptions,
              scope,
              ...(actionDelta === 10 ? { strategyLabel: usedStrategyLabel } : {}),
            }],
          };
        }
        case "thought":
          return { ...prev, thoughts: [...prev.thoughts, { title: title.trim(), sentence: sentence.trim() }] };
        case "learning":
          return { ...prev, learnings: [...prev.learnings, { title: title.trim(), sentence: sentence.trim() }] };
        case "discovery":
          return { ...prev, discoveries: [...prev.discoveries, { title: title.trim(), sentence: sentence.trim() }] };
        case "strategy":
          return { ...prev, strategies: [...prev.strategies, { title: title.trim(), sentence: sentence.trim(), label: createdStrategyLabel(title) }] };
        case "question":
          return { ...prev, questions: [...prev.questions, { title: title.trim(), sentence: sentence.trim() }] };
        case "tool":
          return { ...prev, tools: [...prev.tools, { title: title.trim(), sentence: sentence.trim() }] };
        case "xp":
          return { ...prev, xpSkillIds: Array.from(new Set([...prev.xpSkillIds, ...xpSkillIds])) };
        case "power":
          if (powerTarget === NEW) {
            return { ...prev, newPowers: [...prev.newPowers, { name: title.trim(), description: sentence.trim(), scope: entryScope }] };
          }
          return selectedPower ? { ...prev, powers: [...prev.powers, { power: selectedPower, scope: entryScope }] } : prev;
        case "error": {
          if (errorTarget === NEW) {
            return {
              ...prev,
              errors: [...prev.errors, {
                nombre: title.trim(),
                comoSi: errorComoSi.trim(),
                // La estrategia del primer paso también queda en la lista de estrategias.
                estrategias: withPendingChip(withPendingChip(errorEstrategias, errorEstrategiaDraft), errorAccion),
                disparadores: withPendingChip(errorDisparadores, errorDisparadorDraft),
                skillIds: errorSkillIds,
                bodyLinks: errorBodyLinks,
                accion: errorAccion.trim(),
                desc: sentence.trim(),
                categoria: errorCategoria,
                barMode: errorBarMode,
                reflexion: errorReflexion.trim(),
                accionLabel: createdStrategyLabel(errorAccion),
                scope: entryScope,
              }],
            };
          }
          if (!actionError || !actionErrorState) return prev;
          if (!actionErrorState.confirmed) {
            return { ...prev, errorActions: [...prev.errorActions, { type: "confirm", errorId: actionError.id, errorName: actionError.nombre, scope: entryScope }] };
          }
          if (actionDelta === null) return prev;
          const typed = actionNewValue.trim();
          const value = typed || actionValue;
          if (!value) return prev;
          const savedOptions = actionDelta === 10 ? actionError.estrategias : actionError.disparadores;
          return {
            ...prev,
            errorActions: [...prev.errorActions, {
              type: "adjust",
              errorId: actionError.id,
              errorName: actionError.nombre,
              delta: actionDelta,
              value,
              isNew: !!typed && !savedOptions.includes(typed),
              savedOptions,
              links: { skillIds: actionError.skillIds ?? [], bodyLinks: actionError.bodyLinks ?? [] },
              scope: entryScope,
              ...(actionDelta === 10 ? { strategyLabel: usedStrategyLabel } : {}),
            }],
          };
        }
      }
    });
    const savedCube = activeCube;
    setFormDrafts((prev) => {
      const nextDrafts = { ...prev };
      delete nextDrafts[savedCube];
      return nextDrafts;
    });
    backToCubes();
  };

  const scopeSkillIds = (scope: { type: "area" | "project"; id: string }) =>
    ((scope.type === "area" ? areas : projects).find((x) => x.id === scope.id)?.skills ?? []).map((sk) => sk.id);

  const next = () => {
    if (!canAdvance()) return;
    // Entrando al Skill Designer: se anotan los nodos que ya tenía esa área/quest.
    if (currentKey === "nodeScope" && pickedScope) {
      const k = `${pickedScope.type}:${pickedScope.id}`;
      if (!nodeBaselines[k]) {
        const ids = scopeSkillIds(pickedScope);
        setNodeBaselines((prev) => ({ ...prev, [k]: ids }));
      }
    }
    if (isLastStep) save();
    else setStep((s) => s + 1);
  };

  const back = () => {
    if (step > 0) {
      setStep((s) => s - 1);
      return;
    }
    leaveForm();
    if (activeCube && cubeCount(activeCube) > 0) setCubeView("list");
    else backToCubes();
  };

  // Lo ya cargado en un cubo, para su vista de lista (cada uno se puede quitar).
  type DraftArrayField = "thoughts" | "learnings" | "discoveries" | "strategies" | "questions" | "tools" | "errors" | "errorActions" | "xpSkillIds" | "powers" | "newPowers" | "aciertos" | "aciertoRecords";
  const removeAt = (field: DraftArrayField, index: number) =>
    setDraft((prev) => ({ ...prev, [field]: (prev[field] as unknown[]).filter((_, i) => i !== index) }));

  const scopeName = (scope: { type: "area" | "project"; id: string }) =>
    (scope.type === "area" ? areas : projects).find((x) => x.id === scope.id)?.name ?? "Área/quest";

  const listItems = (cube: CubeId): Array<{ key: string; label: string; detail?: string; strategyLabel?: StrategyLabel; onRemove?: () => void }> => {
    const entries = (field: "thoughts" | "learnings" | "discoveries" | "strategies" | "questions" | "tools") =>
      draft[field].map((entry, i) => ({ key: `${field}-${i}`, label: entry.title, detail: entry.sentence || undefined, onRemove: () => removeAt(field, i) }));
    switch (cube) {
      case "map": return [];
      case "thought": return entries("thoughts");
      case "learning": return entries("learnings");
      case "discovery": return entries("discoveries");
      case "strategy":
        return draft.strategies.map((entry, i) => ({ key: `strategies-${i}`, label: entry.title, detail: entry.sentence || undefined, strategyLabel: entry.label, onRemove: () => removeAt("strategies", i) }));
      case "question": return entries("questions");
      case "tool": return entries("tools");
      case "error":
        return [
          ...draft.errors.map((e, i) => ({ key: `errors-${i}`, label: `Nuevo: ${e.nombre}${e.accion ? ` → ${e.accion}` : ""}`, detail: e.desc || undefined, onRemove: () => removeAt("errors", i) })),
          ...draft.errorActions.map((a, i) => ({
            key: `errorActions-${i}`,
            label: a.type === "confirm" ? `Confirmar: ${a.errorName}` : `${a.delta > 0 ? "+10p" : "-10p"} ${a.errorName}`,
            detail: a.type === "adjust" ? a.value : undefined,
            strategyLabel: a.type === "adjust" ? a.strategyLabel : undefined,
            onRemove: () => removeAt("errorActions", i),
          })),
        ];
      case "xp":
        return draft.xpSkillIds.map((id, i) => ({ key: `xp-${id}`, label: `+${xpAmount}xp ${skillDisplayName(id)}`, onRemove: () => removeAt("xpSkillIds", i) }));
      case "power":
        return [
          ...draft.powers.map((p, i) => ({ key: `powers-${p.power.id}`, label: `${p.power.isUnlocked === 0 ? "Desbloquear" : "Dominar"}: ${p.power.name}`, onRemove: () => removeAt("powers", i) })),
          ...draft.newPowers.map((p, i) => ({ key: `newPowers-${i}`, label: `Nuevo: ${p.name}`, detail: p.description || undefined, onRemove: () => removeAt("newPowers", i) })),
        ];
      case "acierto":
        return [
          ...draft.aciertos.map((a, i) => ({
            key: `aciertos-${i}`,
            label: `Nuevo: ${a.nombre}`,
            detail: [a.estrategia && `Estrategia: ${a.estrategia}`, a.desc].filter(Boolean).join(" · ") || undefined,
            strategyLabel: a.estrategia ? a.estrategiaLabel : undefined,
            onRemove: () => removeAt("aciertos", i),
          })),
          ...draft.aciertoRecords.map((r, i) => ({
            key: `aciertoRecords-${i}`,
            label: `${r.resultado === "victoria" ? "Victoria" : "Derrota"}: ${r.aciertoName}`,
            detail: r.value,
            strategyLabel: r.strategyLabel,
            onRemove: () => removeAt("aciertoRecords", i),
          })),
        ];
      case "node":
        // Sin X: lo editado en el designer ya está guardado.
        return nodeEdits.map((e) => ({
          key: `node-${e.type}-${e.id}`,
          label: e.added > 0 ? `+${e.added} tarea${e.added > 1 ? "s" : ""} en ${scopeName(e)}` : `Editado: ${scopeName(e)}`,
          detail: e.type === "project" ? "Quest" : undefined,
        }));
    }
  };

  const submitOnEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      next();
    }
  };

  const activeCubeMeta = CUBES.find((c) => c.id === activeCube) || null;

  const renderTitleInput = (label: string, placeholder: string) => (
    <div className="space-y-1.5">
      <Label className={fieldLabel}>{label}</Label>
      <Input
        placeholder={placeholder}
        value={title}
        onChange={(e) => setTitle(e.target.value.toUpperCase())}
        onKeyDown={submitOnEnter}
        className={cn("uppercase", inputClass)}
        data-testid={`confirm-feedback-${activeCube}-title`}
        autoFocus
      />
    </div>
  );

  const renderDescriptionInput = (label: string, placeholder: string, value: string, onChange: (v: string) => void) => (
    <div className="space-y-1.5">
      <Label className={fieldLabel}>{label}</Label>
      <Textarea
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        className={cn(inputClass, "resize-none")}
        data-testid={`confirm-feedback-${activeCube}-description`}
        autoFocus
      />
    </div>
  );

  // Botón "+ Nuevo ..." que va al final de la lista de existentes en los cubos de error/poder.
  const renderNewOption = (label: string, selected: boolean, onSelect: () => void) => (
    <button type="button" onClick={onSelect} className={cn(optionClass(selected), "flex items-center gap-2")} data-testid={`confirm-feedback-${activeCube}-new`}>
      <Plus className="h-4 w-4 shrink-0" />
      <span className="text-sm font-medium">{label}</span>
    </button>
  );

  // allowNone: false en "Nodo nuevo" (un nodo siempre es de un área/quest), que además solo
  // ofrece las quests que el Skill Designer muestra (no las de experiencia).
  const renderScopePick = (allowNone = true) => {
    const option = (scope: FeedbackScope, label: string, hint?: string) => (
      <button
        key={scopeKey(scope)}
        type="button"
        onClick={() => pickScope(scope)}
        className={optionClass(scopeKey(pickedScope) === scopeKey(scope))}
        data-testid={`confirm-feedback-scope-${scopeKey(scope)}`}
      >
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>}
      </button>
    );
    return (
      <div className="space-y-2">
        <Label className={fieldLabel}>¿De qué área o quest?</Label>
        {areas.map((a) => option({ type: "area", id: a.id }, a.name))}
        {projects
          .filter((p) => allowNone || p.questType !== "experience")
          .map((p) => option({ type: "project", id: p.id }, p.name, "Quest"))}
        {allowNone && option(null, "Ninguna", activeCube === "power" ? "Queda en \"+ poderes\"" : "Queda en \"+ errores\"")}
      </div>
    );
  };

  const renderForm = () => {
    switch (currentKey) {
      case "scope":
        return renderScopePick();
      case "nodeScope":
        return renderScopePick(false);

      // ----- Aciertos -----
      case "aciertoPick":
        return (
          <div className="space-y-2">
            {aciertos.filter((a) => a.status !== "debugueado").map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => { setErrorTarget(a.id); setActionDelta(null); setActionValue(null); setActionNewValue(""); setStrategyLabel(null); }}
                className={optionClass(errorTarget === a.id)}
                data-testid={`confirm-feedback-acierto-${a.id}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium truncate">{a.nombre}</p>
                  <span className="text-[11px] text-muted-foreground shrink-0">{a.victoryCount} / 5</span>
                </div>
              </button>
            ))}
            {renderNewOption("Nuevo acierto", errorTarget === NEW, () => setErrorTarget(NEW))}
          </div>
        );
      case "aciertoDescription":
        return renderDescriptionInput("Descripción", "¿Qué hiciste bien y por qué?", sentence, setSentence);
      case "aciertoName":
        return renderTitleInput("Acierto", "ACIERTO");
      // Acierto nuevo: qué estrategia usé (de las del Journal, o una nueva) y su etiqueta.
      case "aciertoStrategy":
        return (
          <div className="space-y-2">
            <Label className={fieldLabel}>¿Qué estrategia usaste?</Label>
            {journalStrategies.length > 0 && (
              <div className="space-y-1.5 max-h-56 overflow-y-auto minimal-scrollbar pr-1">
                {journalStrategies.map((strategy) => {
                  const selected = actionValue === strategy.title && !actionNewValue.trim();
                  return (
                    <button
                      key={strategy.id}
                      type="button"
                      onClick={() => { setActionValue(selected ? null : strategy.title); setActionNewValue(""); setStrategyLabel(null); }}
                      className={cn(optionClass(selected), "rounded-md px-3 py-2 text-sm flex items-center justify-between gap-2")}
                      data-testid={`confirm-feedback-acierto-strategy-${strategy.id}`}
                    >
                      <span className="min-w-0 truncate">{strategy.title}</span>
                      <StrategyCountBadge label={strategy.label} count={strategy.useCount} />
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <Plus className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <Input
                placeholder="Estrategia nueva"
                value={actionNewValue}
                onChange={(e) => { setActionNewValue(e.target.value); setStrategyLabel(null); }}
                onKeyDown={submitOnEnter}
                className={cn("h-8 text-sm", inputClass)}
                data-testid="confirm-feedback-acierto-strategy-new"
              />
            </div>
            {chosenStrategy ? (
              <div className="pt-2">
                <StrategyLabelPicker value={usedStrategyLabel} onChange={setStrategyLabel} title="Etiqueta de la estrategia" testIdPrefix="confirm-feedback-acierto-strategy-label" />
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">Opcional: si no elegís ninguna, el acierto se guarda sin estrategia.</p>
            )}
          </div>
        );
      case "aciertoResult":
        return selectedAcierto ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium truncate">{selectedAcierto.nombre}</p>
              <p className="text-[11px] text-muted-foreground shrink-0">{selectedAcierto.victoryCount} / 5</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {([-10, 10] as const).map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => { setActionDelta(delta); setActionValue(null); setActionNewValue(""); setStrategyLabel(null); }}
                  className={cn(optionClass(actionDelta === delta), "text-center")}
                  data-testid={`confirm-feedback-acierto-${delta > 0 ? "victoria" : "derrota"}`}
                >
                  <p className="text-sm font-semibold">{delta > 0 ? "Victoria" : "Derrota"}</p>
                  <p className="text-[11px] text-muted-foreground">{delta > 0 ? "Usé una estrategia" : "Hubo un disparador"}</p>
                </button>
              ))}
            </div>
          </div>
        ) : null;
      case "aciertoOption":
        return (
          <div className="space-y-2">
            <Label className={fieldLabel}>{actionDelta === 10 ? "¿Qué estrategia usaste?" : "¿Qué lo disparó?"}</Label>
            {aciertoOptions.length > 0 && (
              <div className="space-y-1.5">
                {aciertoOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => { setActionValue(option); setActionNewValue(""); setStrategyLabel(null); }}
                    className={cn(optionClass(actionValue === option && !actionNewValue.trim()), "rounded-md px-3 py-2 text-sm")}
                  >
                    {option}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <Plus className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <Input
                placeholder={actionDelta === 10 ? "Estrategia nueva" : "Disparador nuevo"}
                value={actionNewValue}
                onChange={(e) => { setActionNewValue(e.target.value); setStrategyLabel(null); }}
                onKeyDown={submitOnEnter}
                className={cn("h-8 text-sm", inputClass)}
                data-testid="confirm-feedback-acierto-new-option"
              />
            </div>
            {actionDelta === 10 && chosenStrategy && (
              <div className="pt-2">
                <StrategyLabelPicker value={usedStrategyLabel} onChange={setStrategyLabel} title="Etiqueta de la estrategia" testIdPrefix="confirm-feedback-strategy-label" />
              </div>
            )}
          </div>
        );
      case "skillMap":
        return (
          <iframe src={radarSrc} title="Mapa de habilidades" className="w-full h-[65dvh] rounded-lg border-0" data-testid="confirm-feedback-skill-map" />
        );
      case "nodeDesigner":
        return pickedScope ? (
          <div className="space-y-2">
            <p className="text-[11px] text-muted-foreground">
              Agregá el nodo donde va (botón + de un nodo) y acomodalo; los cambios se guardan en el momento. Cuando termines, apretá Listo.
            </p>
            <SkillDesigner open embedded scope={pickedScope} onOpenChange={() => {}} />
          </div>
        ) : null;
      case "description":
        return renderDescriptionInput(
          "Descripción",
          activeCube === "thought" ? "Descripción, notas o reflexión..." : "Descripción",
          sentence,
          setSentence
        );
      case "title":
        return renderTitleInput("Título", "TÍTULO");
      case "strategyLabel":
        return (
          <div className="space-y-2">
            <p className="text-sm font-medium break-words">{title.trim()}</p>
            <StrategyLabelPicker value={createdStrategyLabel(title)} onChange={setStrategyLabel} testIdPrefix="confirm-feedback-strategy-label" />
          </div>
        );
      case "errorAccionLabel":
        return (
          <div className="space-y-2">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wide">Estrategia</p>
            <p className="text-sm font-medium break-words">{errorAccion.trim()}</p>
            <StrategyLabelPicker value={createdStrategyLabel(errorAccion)} onChange={setStrategyLabel} testIdPrefix="confirm-feedback-error-strategy-label" />
          </div>
        );

      // ----- Error -----
      case "errorPick":
        return (
          <div className="space-y-2">
            {errors.map((error) => {
              const state = effectiveError(error);
              return (
                <button
                  key={error.id}
                  type="button"
                  onClick={() => { setErrorTarget(error.id); setActionDelta(null); setActionValue(null); setActionNewValue(""); setStrategyLabel(null); }}
                  className={optionClass(errorTarget === error.id)}
                  data-testid={`confirm-feedback-error-${error.id}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium truncate">{error.nombre}</p>
                    <span className="text-[11px] text-muted-foreground shrink-0">
                      {state.confirmed ? `${Math.abs(state.points)} / 50` : "Sin confirmar"}
                    </span>
                  </div>
                </button>
              );
            })}
            {renderNewOption("Nuevo error", errorTarget === NEW, () => setErrorTarget(NEW))}
          </div>
        );
      // Error nuevo: los mismos pasos (y campos) que "Nuevo error" en el Journal.
      case "errorBug":
        return (
          <div className="space-y-3">
            <BugNombreAccionInputs
              idPrefix="confirm-feedback-error"
              nombre={title}
              accion={errorAccion}
              onNombreChange={setTitle}
              onAccionChange={setErrorAccion}
              estrategias={[]}
              autoFocus
            />
            <div>
              <Label htmlFor="confirm-feedback-error-desc" className="text-xs text-muted-foreground">Descripción</Label>
              <Textarea
                id="confirm-feedback-error-desc"
                placeholder="¿Cuál fue el error y por qué?"
                rows={3}
                value={sentence}
                onChange={(e) => setSentence(e.target.value)}
              />
            </div>
          </div>
        );
      case "errorComoSi":
        return renderDescriptionInput("¿Cómo sí?", "En vez del error, ¿cómo sería la situación que sí querés?", errorComoSi, setErrorComoSi);
      case "errorChips":
        return (
          <div className="space-y-3">
            {/* La estrategia se escribe solo en el primer paso (nombre -> estrategia). */}
            <ChipListInput
              label="Disparadores"
              placeholder="Nuevo disparador"
              items={errorDisparadores}
              draft={errorDisparadorDraft}
              onDraftChange={setErrorDisparadorDraft}
              onAdd={() => addChip(errorDisparadorDraft, errorDisparadores, setErrorDisparadores, setErrorDisparadorDraft)}
              onRemove={(i) => setErrorDisparadores((prev) => prev.filter((_, idx) => idx !== i))}
              testIdPrefix="confirm-feedback-error-disparador"
            />
          </div>
        );
      case "errorLinks":
        return (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className={cn(fieldLabel, "font-medium")}>Skills a linkear</Label>
              <SkillLinkPicker
                skills={scopedGlobalSkills.map((s) => ({ id: s.id, name: s.name }))}
                value={errorSkillIds}
                onChange={setErrorSkillIds}
                emptyLabel="No hay skills disponibles"
                areas={areas}
                currentAreaId={currentAreaId}
              />
            </div>
            <div className="space-y-1.5">
              <Label className={cn(fieldLabel, "font-medium")}>Componentes a linkear</Label>
              <BodyLinkPicker value={errorBodyLinks} onChange={setErrorBodyLinks} />
              <p className="text-[10px] text-muted-foreground/70">
                Flexibilidad mental crece siempre, no hace falta linkearla. Estos, y los skills de arriba, solo suman con +10p.
              </p>
            </div>
          </div>
        );
      case "errorCategoria":
        return <BugCategoriaPicker value={errorCategoria} onChange={setErrorCategoria} />;
      case "errorBarra":
        return <BugBarModePicker value={errorBarMode} onChange={setErrorBarMode} />;
      case "errorReflexion":
        return (
          <div>
            <Label htmlFor="confirm-feedback-error-reflexion" className="text-xs text-muted-foreground">Reflexión (opcional)</Label>
            <Textarea
              id="confirm-feedback-error-reflexion"
              rows={3}
              autoFocus
              placeholder="¿Qué ves en este error?"
              value={errorReflexion}
              onChange={(e) => setErrorReflexion(e.target.value)}
            />
          </div>
        );
      case "errorConfirm":
        return actionError ? (
          <div className="rounded-lg border border-border/60 bg-muted/30 p-3">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Error nuevo detectado</p>
            <p className="mt-1 text-sm font-medium">{actionError.nombre}</p>
            <p className="mt-1 text-xs text-muted-foreground">Al guardar se confirma este error.</p>
          </div>
        ) : null;
      case "errorDelta":
        if (!actionError || !actionErrorState) return null;
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium truncate">{actionError.nombre}</p>
              <p className="text-[11px] text-muted-foreground shrink-0">
                {Math.abs(actionErrorState.points)} / 50{actionErrorState.points < 0 ? " (en contra)" : ""}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {([-10, 10] as const).map((delta) => {
                const disabled = delta === 10 ? actionErrorState.points >= 50 : actionErrorState.points <= -50;
                return (
                  <button
                    key={delta}
                    type="button"
                    disabled={disabled}
                    onClick={() => { setActionDelta(delta); setActionValue(null); setActionNewValue(""); setStrategyLabel(null); }}
                    className={cn(optionClass(actionDelta === delta), "text-center disabled:opacity-50 disabled:cursor-not-allowed")}
                    data-testid={`confirm-feedback-error-${delta > 0 ? "plus" : "minus"}`}
                  >
                    <p className="text-sm font-semibold">{delta > 0 ? "+10p" : "-10p"}</p>
                    <p className="text-[11px] text-muted-foreground">{delta > 0 ? "Usé una estrategia" : "Hubo un disparador"}</p>
                  </button>
                );
              })}
            </div>
          </div>
        );
      case "errorOption":
        return (
          <div className="space-y-2">
            <Label className={fieldLabel}>{actionDelta === 10 ? "¿Qué estrategia usaste?" : "¿Qué lo disparó?"}</Label>
            {actionOptions.length > 0 && (
              <div className="space-y-1.5">
                {actionOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => { setActionValue(option); setActionNewValue(""); setStrategyLabel(null); }}
                    className={cn(optionClass(actionValue === option && !actionNewValue.trim()), "rounded-md px-3 py-2 text-sm")}
                  >
                    {option}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <Plus className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <Input
                placeholder={actionDelta === 10 ? "Estrategia nueva" : "Disparador nuevo"}
                value={actionNewValue}
                onChange={(e) => { setActionNewValue(e.target.value); setStrategyLabel(null); }}
                onKeyDown={submitOnEnter}
                className={cn("h-8 text-sm", inputClass)}
                data-testid="confirm-feedback-error-new-option"
              />
            </div>
            {actionDelta === 10 && chosenStrategy && (
              <div className="pt-2">
                <StrategyLabelPicker value={usedStrategyLabel} onChange={setStrategyLabel} title="Etiqueta de la estrategia" testIdPrefix="confirm-feedback-strategy-label" />
              </div>
            )}
          </div>
        );

      // ----- XP -----
      case "xpPick":
        return (
          <div className="space-y-2">
            <Label className={fieldLabel}>Elegí el/los skill(s)</Label>
            <div className="rounded-md bg-muted/30 p-1">
              <SkillPickerList
                selectedSkillIds={xpSkillIds}
                onToggle={(id) => setXpSkillIds((prev) => prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id])}
                legacySkills={legacySkills}
                scopedGlobalSkills={scopedGlobalSkills}
                areas={areas}
                projects={projects}
                currentAreaId={currentAreaId}
                currentProjectId={currentProjectId}
                getGlobalSkillsForArea={getGlobalSkillsForArea}
                getGlobalSkillsForProject={getGlobalSkillsForProject}
                testIdPrefix="confirm-feedback-xp"
              />
            </div>
          </div>
        );
      case "xpConfirm":
        return (
          <div className="space-y-2">
            <p className="text-center text-sm text-muted-foreground">
              Para: <span className="text-foreground">{xpSkillIds.map(skillDisplayName).join(", ")}</span>
            </p>
          </div>
        );

      // ----- Poder -----
      case "powerPick":
        return (
          <div className="space-y-2">
            {selectablePowers.map((power) => (
              <button
                key={power.id}
                type="button"
                onClick={() => setPowerTarget(power.id)}
                className={optionClass(powerTarget === power.id)}
                data-testid={`confirm-feedback-power-${power.id}`}
              >
                <p className="text-sm font-medium">{power.name}</p>
                {power.description && <p className="mt-1 text-xs text-muted-foreground break-words">{power.description}</p>}
              </button>
            ))}
            {renderNewOption("Nuevo poder", powerTarget === NEW, () => setPowerTarget(NEW))}
          </div>
        );
      case "powerConfirm":
        return selectedPower ? (
          <div className="rounded-lg border border-border/60 bg-muted/30 p-3">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Dominar
            </p>
            <p className="mt-1 text-sm font-medium">{selectedPower.name}</p>
            {selectedPower.description && <p className="mt-1 text-sm text-muted-foreground">{selectedPower.description}</p>}
          </div>
        ) : null;
      case "powerDescription":
        return renderDescriptionInput("Descripción", "¿Qué te permite hacer este poder?", sentence, setSentence);
      case "powerName":
        return renderTitleInput("Nombre", "NOMBRE");

      default:
        return null;
    }
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) finish(); }}>
      {/* Título y botones (Atrás-Siguiente) quedan fijos; solo el cuerpo scrollea, con barra
          minimalista. Sin botón "Listo": el modal se cierra (y entrega lo cargado) tocando afuera
          o con Escape. */}
      <DialogContent
        className={cn(
          "border-0 shadow-2xl max-h-[90dvh] flex flex-col gap-3 overflow-hidden",
          // El Skill Designer necesita más ancho que los formularios.
          cubeView === "form" && currentKey === "skillMap" ? "sm:max-w-5xl" :
          cubeView === "form" && currentKey === "nodeDesigner" ? "sm:max-w-2xl" : "sm:max-w-[400px]"
        )}
      >
        <DialogTitle className="text-lg font-medium shrink-0">{activeCubeMeta ? activeCubeMeta.label : "¿Qué te dejó este nodo?"}</DialogTitle>
        <DialogDescription className="sr-only">Registrá pensamientos, aprendizajes, descubrimientos, estrategias, preguntas, herramientas, errores, aciertos, XP, poderes o nodos nuevos del nodo confirmado</DialogDescription>

        {activeCube === null ? (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto minimal-scrollbar -mx-1 px-1">
              <div className="grid grid-cols-3 gap-2">
                {CUBES.map(({ id, label, icon: Icon }) => {
                  const count = cubeCount(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => openCube(id)}
                      className={cn(
                        "relative aspect-square rounded-xl border flex flex-col items-center justify-center gap-1 p-1.5 text-center transition-colors",
                        count > 0 ? "border-primary/50 bg-primary/10" : "border-border/60 bg-muted/40 hover:bg-muted/70"
                      )}
                      data-testid={`confirm-feedback-cube-${id}`}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      <span className="text-[10px] leading-tight font-medium">{label}</span>
                      {count > 0 && (
                        <span className="absolute top-1 right-1 flex items-center gap-0.5 rounded-full bg-primary px-1 text-[9px] font-semibold text-primary-foreground">
                          <Check className="h-2 w-2" />
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        ) : cubeView === "list" ? (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto minimal-scrollbar -mx-1 px-1 space-y-2">
              {listItems(activeCube).map((item) => (
                <div key={item.key} className="flex items-start gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3" data-testid={`confirm-feedback-loaded-${item.key}`}>
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium break-words">{item.label}</p>
                    {item.strategyLabel && <StrategyLabelTag label={item.strategyLabel} className="mt-1" />}
                    {item.detail && <p className="mt-0.5 text-xs text-muted-foreground break-words line-clamp-2">{item.detail}</p>}
                  </div>
                  {item.onRemove && (
                    <button
                      type="button"
                      onClick={item.onRemove}
                      className="shrink-0 text-muted-foreground hover:text-foreground"
                      aria-label="Quitar"
                      data-testid={`confirm-feedback-remove-${item.key}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() => startForm(activeCube)}
                className={cn(optionClass(false), "flex items-center gap-2")}
                data-testid="confirm-feedback-add-another"
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span className="text-sm font-medium">{formDrafts[activeCube] ? "Seguir cargando" : listItems(activeCube).length > 0 ? "Agregar otro" : "Agregar"}</span>
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 shrink-0">
              <Button variant="ghost" size="sm" onClick={backToCubes} className="bg-muted/50 hover:bg-muted" data-testid="confirm-feedback-back">
                <ChevronLeft className="h-4 w-4 mr-1" />
                Volver
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto minimal-scrollbar -mx-1 px-1 space-y-4">
              {currentKey !== "skillMap" && <p className="text-[11px] text-muted-foreground">Paso {step + 1} de {keys.length}</p>}
              {renderForm()}
            </div>
            <div className="flex items-center justify-between gap-2 shrink-0">
              <Button variant="ghost" size="sm" onClick={back} className="bg-muted/50 hover:bg-muted" data-testid="confirm-feedback-back">
                <ChevronLeft className="h-4 w-4 mr-1" />
                {step === 0 ? "Volver" : "Atrás"}
              </Button>
              <Button size="sm" onClick={next} disabled={!canAdvance()} data-testid="confirm-feedback-next">
                {currentKey === "nodeDesigner" || currentKey === "skillMap" ? "Listo" : isLastStep ? "Guardar" : "Siguiente"}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
