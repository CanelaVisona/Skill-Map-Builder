import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import {
  Plus,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Lock,
  Unlock,
  ArrowLeft,
  CalendarDays,
  CalendarRange,
  Check,
  X,
  Repeat,
  Sparkles,
  Upload,
  Loader2,
  Send,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import type {
  FinancialGoal,
  FinancialGoalHolding as Holding,
  FinancialGoalHistoryEntry as HistoryEntry,
  FinancialGoalFlow as Flow,
  FinancialGoalMonthlyEntry,
  BudgetQuarter,
  BudgetMonthEntry,
  BudgetCategory,
  BudgetCategoryMonthEntry,
  IncomeSource,
  IncomeSourceKind,
  DollarRate,
  SavingMission,
} from "@shared/schema";

const PALETTE = ["#158a63", "#2f9e8f", "#c8952b", "#d1654f", "#7c6cd1", "#3d8bd4", "#c65f9a", "#6aa33a"];
const EMOJIS = ["🎯", "🏠", "🚗", "✈️", "🎓", "💍", "🏖️", "🐷", "🛡️", "📈", "💻", "📱", "👶", "🏥", "💼", "⌚", "🚀", "🌱", "🎁", "⛵", "🏔️", "🎸", "🏦", "🐶"];
const INSTRUMENTS = ["Plazo fijo", "Caja de ahorro", "Cuenta remunerada", "Fondo común de inversión", "Acciones", "CEDEARs", "Bonos", "Obligaciones negociables", "Dólar MEP", "Dólar billete", "Criptomonedas", "Efectivo"];
const DEFAULT_FLOW: Flow = { amount: 0, unit: "mes", every: 1, rangeTo: 25, anchor: null };
const GOLD = "#b5822a";

const BUDGET_CATEGORIES: { key: "fixed" | "variable" | "savings"; label: string; color: string }[] = [
  { key: "fixed", label: "Gastos fijos", color: "#3d8bd4" },
  { key: "variable", label: "Gastos variables", color: "#c8952b" },
  { key: "savings", label: "Ahorro", color: "#158a63" },
];
const INCOME_KINDS: { key: IncomeSourceKind; label: string; short: string; color: string }[] = [
  { key: "activo", label: "Ingresos activos", short: "Activo", color: "#3d8bd4" },
  { key: "pasivo", label: "Ingresos pasivos", short: "Pasivo", color: "#158a63" },
];
function incomeKindColor(kind: string): string {
  return (INCOME_KINDS.find((k) => k.key === kind) || INCOME_KINDS[0]).color;
}
const MONTH_NAMES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

// ---------- helpers ----------

const moneyFormatter = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
// Cotizaciones con hasta 2 decimales (el promedio de varios precios casi nunca es redondo).
const rateFormatter = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
function money(n: number): string {
  return "$" + moneyFormatter.format(Math.round(n || 0));
}
function moneyUsd(n: number): string {
  return "US$" + moneyFormatter.format(Math.round(n || 0));
}
// Cotización de un mes = promedio exacto de los precios anotados ese mes en el calendario del
// dólar (el campo `rate` guarda ese promedio redondeado; si un mes viejo no tiene precios, se usa).
function monthAverageRate(r: DollarRate): number {
  const prices = (r.prices || []).filter((n) => n > 0);
  return prices.length ? prices.reduce((a, n) => a + n, 0) / prices.length : r.rate;
}
// Cotización a usar para un monto: la del mes puntual si se pasa año/mes y existe, si no la
// última cargada (mayor año/mes registrado) como aproximación del valor actual.
function dollarRateFor(rates: DollarRate[], year?: number, month?: number): number | null {
  if (year !== undefined && month !== undefined) {
    const exact = rates.find((r) => r.year === year && r.month === month);
    if (exact) return monthAverageRate(exact);
  }
  if (!rates.length) return null;
  const latest = rates.reduce((a, b) => (a.year * 12 + a.month > b.year * 12 + b.month ? a : b));
  return monthAverageRate(latest);
}
// Todos los montos se anotan en dólares; este texto plano (para atributos title, toasts, etc.
// donde no se puede usar JSX apilado) muestra el dólar primero y el peso entre paréntesis.
function moneyPairText(usd: number, rates: DollarRate[], year?: number, month?: number): string {
  const rate = dollarRateFor(rates, year, month);
  if (!rate) return moneyUsd(usd);
  return `${moneyUsd(usd)} (${money(usd * rate)})`;
}

const DollarRatesContext = createContext<DollarRate[]>([]);
function useDollarRates(): DollarRate[] {
  return useContext(DollarRatesContext);
}

// Muestra un monto en dólares (la unidad en la que se anota todo). Tocando el número aparece,
// chiquito debajo, su equivalente en pesos según la cotización del mes indicado (o la última
// cargada si no se pasa mes) — se oculta de nuevo al tocarlo otra vez. Si no hay ninguna
// cotización cargada, el número no reacciona al toque.
function Money({ usd, year, month, className }: { usd: number; year?: number; month?: number; className?: string }) {
  const rates = useDollarRates();
  const rate = dollarRateFor(rates, year, month);
  const [show, setShow] = useState(false);
  return (
    <span className={`inline-flex flex-col items-start leading-tight align-middle ${className || ""}`}>
      <span
        className={`tabular-nums ${rate !== null ? "cursor-pointer hover:opacity-70 transition-opacity" : ""}`}
        onPointerDown={rate !== null ? (e) => e.stopPropagation() : undefined}
        onPointerUp={rate !== null ? (e) => e.stopPropagation() : undefined}
        onPointerMove={rate !== null ? (e) => e.stopPropagation() : undefined}
        onClick={
          rate !== null
            ? (e) => {
                e.stopPropagation();
                setShow((v) => !v);
              }
            : undefined
        }
      >
        {moneyUsd(usd)}
      </span>
      {show && rate !== null && <span className="text-muted-foreground font-normal text-[0.72em] tabular-nums">{money(usd * rate)}</span>}
    </span>
  );
}

// ---------- entering amounts in ARS instead of USD ----------

type AmountCurrency = "usd" | "ars";

// Convierte lo tecleado a dólares (la unidad en la que se guarda todo). Si el usuario eligió
// cargar en pesos, usa la cotización del mes indicado (o la última cargada si no hay mes) para
// hacer la conversión; si no hay ninguna cotización cargada, no hay forma de convertir y se
// interpreta el número tal cual.
function parseAmountAs(text: string, currency: AmountCurrency, rates: DollarRate[], year?: number, month?: number): number {
  const n = parseMoney(text);
  if (currency === "usd") return n;
  const rate = dollarRateFor(rates, year, month);
  return rate ? n / rate : n;
}

function CurrencyToggle({ currency, onChange, className }: { currency: AmountCurrency; onChange: (c: AmountCurrency) => void; className?: string }) {
  return (
    <div className={`inline-flex bg-muted rounded-lg p-0.5 gap-0.5 ${className || ""}`}>
      {(["usd", "ars"] as AmountCurrency[]).map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${currency === c ? "bg-card shadow-sm text-foreground" : "text-muted-foreground"}`}
        >
          {c === "usd" ? "USD" : "ARS"}
        </button>
      ))}
    </div>
  );
}
// Cotización cargada exactamente para ese mes (sin caer en la de otro mes).
function exactDollarRate(rates: DollarRate[], year: number, month: number): number | null {
  const r = rates.find((x) => x.year === year && x.month === month);
  return r ? monthAverageRate(r) : null;
}

// Para los formularios que cargan varios meses a la vez: cada mes tiene su propia moneda y, si
// se carga en pesos, se pasa a dólares solo con el dólar de ese mes puntual.
function parseMonthAmount(text: string, currency: AmountCurrency, rates: DollarRate[], year: number, month: number): number {
  const n = parseMoney(text);
  if (currency === "usd") return n;
  const rate = exactDollarRate(rates, year, month);
  return rate ? n / rate : n;
}

// Al cambiar la moneda de un mes, el número que ya estaba escrito se convierte con el dólar de
// ese mes para que siga representando el mismo monto.
function convertAmountText(text: string, to: AmountCurrency, rate: number): string {
  if (!text.trim()) return text;
  const n = parseMoney(text);
  const out = to === "ars" ? n * rate : n / rate;
  return out ? moneyFormatter.format(out) : "";
}

function MonthCurrencyPicker({
  months,
  currencies,
  onChange,
}: {
  months: { year: number; month: number; label: string }[];
  currencies: AmountCurrency[];
  onChange: (idx: number, currency: AmountCurrency, rate: number) => void;
}) {
  const rates = useDollarRates();
  if (!months.some((m) => exactDollarRate(rates, m.year, m.month) !== null)) return null;
  if (months.length === 1) {
    const rate = exactDollarRate(rates, months[0].year, months[0].month)!;
    return (
      <div className="flex items-center justify-between gap-2 -mt-1">
        <span className="text-xs text-muted-foreground">Cargar los montos en (con el dólar de {months[0].label})</span>
        <CurrencyToggle currency={currencies[0] || "usd"} onChange={(c) => onChange(0, c, rate)} />
      </div>
    );
  }
  return (
    <div className="-mt-1">
      <span className="text-xs text-muted-foreground mb-1.5 block">Moneda de cada mes (los pesos se pasan con el dólar de ese mes)</span>
      <div className="grid grid-cols-3 gap-2">
        {months.map((m, idx) => {
          const rate = exactDollarRate(rates, m.year, m.month);
          return (
            <div key={idx}>
              <span className="text-[11px] text-muted-foreground mb-1 block capitalize truncate">{m.label}</span>
              {rate !== null ? (
                <CurrencyToggle currency={currencies[idx] || "usd"} onChange={(c) => onChange(idx, c, rate)} />
              ) : (
                <span className="text-[11px] text-muted-foreground italic block py-1">Sin dólar cargado</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function parseMoney(v: string): number {
  if (!v) return 0;
  const cleaned = v.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
  const n = parseFloat(cleaned);
  return isNaN(n) ? 0 : Math.max(0, n);
}
function genId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function goalSaved(g: FinancialGoal): number {
  return (g.holdings || []).reduce((a, h) => a + (Number(h.amount) || 0), 0);
}
function addDays(ts: number, n: number): number {
  return ts + n * 86400000;
}
function addMonths(ts: number, n: number): number {
  const d = new Date(ts);
  d.setMonth(d.getMonth() + n);
  return d.getTime();
}
function dmy(ts: number): string {
  return new Date(ts).toLocaleDateString("es-AR", { day: "numeric", month: "long" });
}
function fmtDateTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleDateString("es-AR", { day: "numeric", month: "short" }) + " · " + d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
}
function flowExpire(flow: Flow): number {
  const anchor = flow.anchor ?? Date.now();
  const every = flow.every || 1;
  if (flow.unit === "mes") return addMonths(anchor, 1);
  if (flow.unit === "semana") return addDays(anchor, every * 7);
  if (flow.unit === "dia") return addDays(anchor, every);
  return addDays(anchor, Math.max(flow.rangeTo || every, every));
}
function flowEnable(flow: Flow): number {
  return addDays(flowExpire(flow), -2);
}
function flowCycleLabel(flow: Flow): string {
  const every = flow.every || 1;
  if (flow.unit === "mes") return "/ mes";
  if (flow.unit === "semana") return every > 1 ? `/ ${every} sem` : "/ semana";
  if (flow.unit === "dia") return `/ ${every} d`;
  return `/ ${every}-${flow.rangeTo || every} d`;
}
function flowFreqPhrase(flow: Flow): string {
  const every = flow.every || 1;
  if (flow.unit === "mes") return "una vez al mes";
  if (flow.unit === "semana") return every > 1 ? `cada ${every} semanas` : "cada semana";
  if (flow.unit === "dia") return `cada ${every} días`;
  return `entre ${every} y ${flow.rangeTo || every} días`;
}
function tint(color: string, pct = 18): string {
  return `color-mix(in srgb, ${color} ${pct}%, hsl(var(--muted)))`;
}
// Los últimos 3 meses CERRADOS, sin contar el mes en curso (todavía está en proceso). Se
// recalcula solo con el paso del tiempo: en septiembre da Jun/Jul/Ago, en octubre pasa a
// Jul/Ago/Sep, etc.
function lastThreeMonths(): { year: number; month: number; label: string }[] {
  const now = new Date();
  const out: { year: number; month: number; label: string }[] = [];
  for (let i = 3; i >= 1; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({ year: d.getFullYear(), month: d.getMonth(), label: d.toLocaleDateString("es-AR", { month: "long" }) });
  }
  return out;
}
function monthLabel(year: number, month: number): string {
  return new Date(year, month, 1).toLocaleDateString("es-AR", { month: "long" });
}
// Los 3 meses que terminan en (year, month) inclusive — usado para cargar/editar un mes pasado
// puntual desde un calendario: ese mes elegido es el último del grupo de 3.
function threeMonthsEnding(year: number, month: number): { year: number; month: number; label: string }[] {
  const out: { year: number; month: number; label: string }[] = [];
  for (let i = 2; i >= 0; i--) {
    const d = new Date(year, month - i, 1);
    out.push({ year: d.getFullYear(), month: d.getMonth(), label: monthLabel(d.getFullYear(), d.getMonth()) });
  }
  return out;
}
function budgetEntryEmpty(m: BudgetMonthEntry): boolean {
  return !m.fixed && !m.variable && !m.savings;
}
// Lo guardado para cada mes puntual ("año-mes"), campo por campo: cada uno (fijos, variables,
// ahorro) sale de la carga más reciente que lo tiene completo. Así un campo que quedó en 0 en
// una carga (vieja o nueva) no tapa lo que se cargó para ese mes en otra.
function budgetMonthEntryMap(quarters: BudgetQuarter[]): Map<string, BudgetMonthEntry> {
  const out = new Map<string, BudgetMonthEntry>();
  [...quarters]
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .forEach((q) => q.months.forEach((m) => {
      const key = `${m.year}-${m.month}`;
      const prev = out.get(key) || { year: m.year, month: m.month, fixed: 0, variable: 0, savings: 0 };
      out.set(key, {
        ...prev,
        fixed: m.fixed || prev.fixed,
        variable: m.variable || prev.variable,
        savings: m.savings || prev.savings,
      });
    }));
  return out;
}
// Meses cargados (no vacíos) dentro de la ventana de 3 meses que termina en (year, month).
function budgetWindow(entries: Map<string, BudgetMonthEntry>, year: number, month: number): BudgetMonthEntry[] {
  return threeMonthsEnding(year, month)
    .map((w) => entries.get(`${w.year}-${w.month}`))
    .filter((m): m is BudgetMonthEntry => !!m && !budgetEntryEmpty(m));
}
function budgetWindowAvg(window: BudgetMonthEntry[], key: "fixed" | "variable" | "savings"): number {
  if (!window.length) return 0;
  return window.reduce((s, m) => s + (Number(m[key]) || 0), 0) / window.length;
}
function budgetWindowTotal(window: BudgetMonthEntry[]): number {
  return budgetWindowAvg(window, "fixed") + budgetWindowAvg(window, "variable") + budgetWindowAvg(window, "savings");
}
function latestBudgetMonth(entries: Map<string, BudgetMonthEntry>): BudgetMonthEntry | null {
  let latest: BudgetMonthEntry | null = null;
  entries.forEach((m) => {
    if (budgetEntryEmpty(m)) return;
    if (!latest || m.year * 12 + m.month > latest.year * 12 + latest.month) latest = m;
  });
  return latest;
}

// ---------- horizonte de metas (corto / mediano / largo plazo) ----------

type GoalHorizon = "corto" | "mediano" | "largo" | "sinFecha";

const GOAL_HORIZONS: { key: GoalHorizon; title: string; sub: string }[] = [
  { key: "corto", title: "Objetivos a corto plazo", sub: "0–2 años" },
  { key: "mediano", title: "Objetivos a mediano plazo", sub: "2–5 años" },
  { key: "largo", title: "Objetivos a largo plazo", sub: "Más de 5 años" },
  { key: "sinFecha", title: "Sin fecha asignada", sub: "" },
];

// Fecha sugerida al crear una meta desde una sección vacía (cae dentro del plazo).
const HORIZON_DEFAULT_YEARS: Partial<Record<GoalHorizon, number>> = { corto: 1, mediano: 3, largo: 10 };

function horizonDefaultDate(h: GoalHorizon): string {
  const years = HORIZON_DEFAULT_YEARS[h];
  if (!years) return "";
  const d = new Date();
  d.setFullYear(d.getFullYear() + years);
  return toDateInputValue(d.getTime());
}

function goalHorizon(targetDate: string | null | undefined): GoalHorizon {
  if (!targetDate) return "sinFecha";
  const target = new Date(targetDate + "T00:00:00");
  if (isNaN(target.getTime())) return "sinFecha";
  const years = (target.getTime() - Date.now()) / (365.25 * 86400000);
  if (years <= 2) return "corto";
  if (years <= 5) return "mediano";
  return "largo";
}

function formatGoalDate(targetDate: string): string {
  const d = new Date(targetDate + "T00:00:00");
  return d.toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" });
}

// Lista de meses (año, mes) desde el mes de `start` hasta el mes de `end`, inclusive.
function monthsBetween(start: Date, end: Date): { year: number; month: number }[] {
  const out: { year: number; month: number }[] = [];
  let y = start.getFullYear();
  let m = start.getMonth();
  const endKey = end.getFullYear() * 12 + end.getMonth();
  let guard = 0;
  while (y * 12 + m <= endKey && guard < 1200) {
    out.push({ year: y, month: m });
    m++;
    if (m > 11) {
      m = 0;
      y++;
    }
    guard++;
  }
  return out.length ? out : [{ year: start.getFullYear(), month: start.getMonth() }];
}

const GOAL_TIMELINE_COLOR = "#f97316";

// Línea de tiempo mensual entre la creación de la meta y su fecha objetivo, con un bloque por
// mes (etiquetado) resaltando hasta el mes actual, y la fecha objetivo marcada al final.
function GoalTimelineBar({ createdAt, targetDate, onOpenDetail }: { createdAt: string; targetDate: string; onOpenDetail?: () => void }) {
  const start = new Date(createdAt);
  const target = new Date(targetDate + "T00:00:00");
  const now = new Date();
  const months = monthsBetween(start, target);
  const nowKey = now.getFullYear() * 12 + now.getMonth();
  const targetKey = target.getFullYear() * 12 + target.getMonth();

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div
      className={`mt-3 -mx-1 px-1 overflow-x-auto minimal-scrollbar ${onOpenDetail ? "cursor-pointer" : ""}`}
      onPointerDown={onOpenDetail ? stop : undefined}
      onPointerUp={onOpenDetail ? stop : undefined}
      onPointerMove={onOpenDetail ? stop : undefined}
      onClick={onOpenDetail ? (e) => { stop(e); onOpenDetail(); } : undefined}
    >
      <div style={{ width: "max-content", minWidth: "100%" }}>
        {/* fila de bloques + círculo, todos a la misma altura */}
        <div className="flex items-center gap-1">
          {months.map((m, i) => {
            const key = m.year * 12 + m.month;
            const isPast = key < nowKey || (nowKey > targetKey && key <= targetKey);
            const isCurrent = key === nowKey;
            return (
              <div
                key={i}
                className="h-1.5 rounded-full"
                style={{
                  width: 30,
                  flex: "0 0 auto",
                  background: isPast || isCurrent ? GOAL_TIMELINE_COLOR : "hsl(var(--muted))",
                  opacity: isCurrent ? 0.6 : 1,
                  outline: isCurrent ? `1.5px solid ${GOAL_TIMELINE_COLOR}` : undefined,
                  outlineOffset: isCurrent ? "1px" : undefined,
                }}
              />
            );
          })}
          <div className="h-1.5 w-1.5 rounded-full shrink-0 ml-0.5" style={{ background: GOAL_TIMELINE_COLOR }} />
          <span className="text-[10px] font-semibold leading-none whitespace-nowrap shrink-0 ml-1" style={{ color: GOAL_TIMELINE_COLOR }}>
            {formatGoalDate(targetDate)}
          </span>
        </div>
        {/* fila de etiquetas, debajo, alineada columna por columna con la de arriba */}
        <div className="flex items-start gap-1 mt-1">
          {months.map((m, i) => (
            <span key={i} className="text-[9px] text-muted-foreground capitalize leading-none truncate text-center" style={{ width: 30, flex: "0 0 auto" }}>
              {monthLabel(m.year, m.month).slice(0, 3)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------- long press (tap vs. hold) ----------

function useLongPress(onLongPress: () => void, onTap?: () => void, duration = 480) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startRef = useRef({ x: 0, y: 0 });
  const firedRef = useRef(false);
  const movedRef = useRef(false);

  const clear = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  return {
    onPointerDown: (e: React.PointerEvent) => {
      firedRef.current = false;
      movedRef.current = false;
      startRef.current = { x: e.clientX, y: e.clientY };
      clear();
      timerRef.current = setTimeout(() => {
        firedRef.current = true;
        try {
          navigator.vibrate?.(12);
        } catch {
          // ignore
        }
        onLongPress();
      }, duration);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (Math.abs(e.clientX - startRef.current.x) > 10 || Math.abs(e.clientY - startRef.current.y) > 10) {
        movedRef.current = true;
        clear();
      }
    },
    onPointerUp: () => {
      clear();
      if (!firedRef.current && !movedRef.current) onTap?.();
    },
    onPointerLeave: () => clear(),
    onPointerCancel: () => clear(),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
}

// ---------- detalle de la línea de tiempo mensual (ahorro por mes) ----------

// Instrumentos que se pueden elegir al cargar un mes. Si la meta todavía no tiene ninguno, se
// ofrece uno nuevo ("Aportes mensuales") que se crea al guardar.
const NEW_MONTHLY_HOLDING_ID = "__new__";
function monthHoldingOptions(holdings: Holding[]): { id: string; label: string }[] {
  if (!holdings.length) return [{ id: NEW_MONTHLY_HOLDING_ID, label: "Aportes mensuales" }];
  return holdings.map((h) => ({ id: h.id, label: h.broker ? `${h.instrument} · ${h.broker}` : h.instrument }));
}

function GoalMonthCell({
  m,
  amount,
  holdingId,
  holdings,
  isPast,
  isCurrent,
  flowAmount,
  shortfall,
  repaid,
  onSave,
}: {
  m: { year: number; month: number };
  amount: number;
  holdingId?: string;
  holdings: Holding[];
  isPast: boolean;
  isCurrent: boolean;
  flowAmount: number;
  shortfall: number;
  repaid: boolean;
  onSave: (amount: number, holdingId: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const options = monthHoldingOptions(holdings);
  // Sin instrumento guardado (cargas viejas o mes vacío) se usa el primero.
  const currentHoldingId = options.some((o) => o.id === holdingId) ? holdingId! : options[0].id;
  const [selHolding, setSelHolding] = useState(currentHoldingId);
  const longPress = useLongPress(
    () => {
      setText(amount ? moneyFormatter.format(amount) : "");
      setSelHolding(currentHoldingId);
      setEditing(true);
    },
    () => {}
  );
  const hitFlow = (flowAmount > 0 && amount >= flowAmount) || repaid;
  const holdingName = holdings.find((h) => h.id === currentHoldingId)?.instrument;

  return (
    <div className="flex flex-col items-center gap-1 shrink-0 transition-[width] duration-200" style={{ width: editing ? 116 : 76 }}>
      <div
        className="h-1.5 w-full rounded-full"
        style={{
          background: isPast || isCurrent ? GOAL_TIMELINE_COLOR : "hsl(var(--muted))",
          opacity: isCurrent ? 0.6 : 1,
          outline: isCurrent ? `1.5px solid ${GOAL_TIMELINE_COLOR}` : undefined,
          outlineOffset: isCurrent ? "1px" : undefined,
        }}
      />
      <span className="text-[10px] text-muted-foreground capitalize leading-none">{monthLabel(m.year, m.month).slice(0, 3)}</span>
      {editing ? (
        <div
          key="editing"
          className="w-full rounded-lg border border-border/60 bg-muted/30 px-1 py-1.5 flex flex-col gap-1 min-h-[52px] justify-center"
        >
          <Input value={text} onChange={(e) => setText(e.target.value)} className="h-7 text-[10px] px-1.5" inputMode="decimal" placeholder="0" autoFocus />
          <select
            value={selHolding}
            onChange={(e) => setSelHolding(e.target.value)}
            title="Instrumento al que se suma este mes"
            className="h-7 w-full rounded-md border border-input bg-card px-1 text-[10px] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              onSave(parseMoney(text), selHolding);
            }}
            className="h-6 text-[10px] px-1 rounded-md bg-primary text-primary-foreground font-medium"
          >
            Guardar
          </button>
        </div>
      ) : (
        <div
          key="display"
          {...longPress}
          className="w-full rounded-lg border border-border/60 bg-muted/30 px-1 py-1.5 flex flex-col items-center gap-0.5 min-h-[52px] justify-center cursor-pointer select-none"
        >
          <span className="text-xs font-semibold text-center leading-tight">{amount > 0 ? <Money usd={amount} /> : <span className="text-muted-foreground">—</span>}</span>
          {amount > 0 && holdingName && holdings.length > 1 && (
            <span className="text-[9px] text-muted-foreground leading-none truncate max-w-full">{holdingName}</span>
          )}
          {hitFlow && <span className="text-sm leading-none">🔥</span>}
        </div>
      )}
      <div className="min-h-[22px] flex items-center justify-center w-full px-0.5">
        {shortfall > 0 && !editing && (
          <span className="text-[9px] font-medium leading-tight text-center" style={{ color: GOAL_TIMELINE_COLOR }}>
            Para reponer: {moneyUsd(shortfall)}
          </span>
        )}
      </div>
    </div>
  );
}

function GoalTimelineDetailDialog({
  goal,
  open,
  onOpenChange,
  onSaveMonth,
}: {
  goal: FinancialGoal | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaveMonth: (year: number, month: number, amount: number, holdingId: string) => void;
}) {
  if (!goal || !goal.targetDate) return null;

  const start = new Date(goal.createdAt as unknown as string);
  const target = new Date(goal.targetDate + "T00:00:00");
  const now = new Date();
  const months = monthsBetween(start, target);
  const nowKey = now.getFullYear() * 12 + now.getMonth();
  const targetKey = target.getFullYear() * 12 + target.getMonth();

  const monthlyMap = new Map<string, number>();
  (goal.monthlyProgress || []).forEach((e) => monthlyMap.set(`${e.year}-${e.month}`, e.amount));

  // Deuda de flujo acumulada: si un mes no llega al flujo, lo que falta se
  // arrastra como pendiente hasta que un mes posterior lo compensa con un
  // excedente (orden cronológico, se paga primero lo más viejo).
  const flowAmount = goal.flow.amount || 0;
  const shortfallByKey = new Map<number, number>();
  const repaidKeys = new Set<number>();
  if (flowAmount > 0) {
    const pending: { key: number; remaining: number }[] = [];
    for (const m of months) {
      const key = m.year * 12 + m.month;
      const isPast = key < nowKey || (nowKey > targetKey && key <= targetKey);
      const isCurrent = key === nowKey;
      if (!isPast && !isCurrent) continue;
      const amount = monthlyMap.get(`${m.year}-${m.month}`) || 0;
      const diff = amount - flowAmount;
      if (diff < 0) {
        pending.push({ key, remaining: -diff });
      } else if (diff > 0) {
        let surplus = diff;
        while (surplus > 0 && pending.length > 0) {
          const front = pending[0];
          const consume = Math.min(front.remaining, surplus);
          front.remaining -= consume;
          surplus -= consume;
          if (front.remaining <= 0) {
            repaidKeys.add(front.key);
            pending.shift();
          }
        }
      }
    }
    for (const p of pending) shortfallByKey.set(p.key, (shortfallByKey.get(p.key) || 0) + p.remaining);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto minimal-scrollbar">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="text-xl">{goal.emoji}</span>
            <span className="truncate">{goal.name}</span>
          </DialogTitle>
          <DialogDescription>
            Mantené presionado un mes para cargar cuánto ahorraste. {goal.flow.amount > 0 && <>Aparece 🔥 cuando llegás o superás <Money usd={goal.flow.amount} />.</>}
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-x-auto minimal-scrollbar -mx-1 px-1">
          <div className="flex gap-2 items-end" style={{ width: "max-content", minWidth: "100%" }}>
            {months.map((m, i) => {
              const key = m.year * 12 + m.month;
              const isPast = key < nowKey || (nowKey > targetKey && key <= targetKey);
              const isCurrent = key === nowKey;
              const amount = monthlyMap.get(`${m.year}-${m.month}`) || 0;
              const entry = (goal.monthlyProgress || []).find((e) => e.year === m.year && e.month === m.month);
              return (
                <GoalMonthCell
                  key={i}
                  m={m}
                  amount={amount}
                  isPast={isPast}
                  isCurrent={isCurrent}
                  flowAmount={flowAmount}
                  shortfall={shortfallByKey.get(key) || 0}
                  repaid={repaidKeys.has(key)}
                  holdingId={entry?.holdingId}
                  holdings={goal.holdings}
                  onSave={(amt, hid) => onSaveMonth(m.year, m.month, amt, hid)}
                />
              );
            })}
            <div className="flex flex-col items-center gap-1 shrink-0 ml-3 pl-3 border-l border-border/60" style={{ width: 90 }}>
              <div className="h-1.5 w-full" />
              <span className="text-[10px] leading-none">&nbsp;</span>
              <div className="w-full min-h-[52px] flex items-center justify-center gap-1.5">
                <div className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: GOAL_TIMELINE_COLOR }} />
                <span className="text-[10px] font-semibold leading-none whitespace-nowrap" style={{ color: GOAL_TIMELINE_COLOR }}>
                  {formatGoalDate(goal.targetDate)}
                </span>
              </div>
              <div className="min-h-[22px]" />
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- small shared bits ----------

function PieSliceTooltip({ active, payload }: { active?: boolean; payload?: any[] }) {
  if (!active || !payload || !payload.length) return null;
  const p = payload[0];
  return (
    <div className="rounded-lg border border-border bg-card px-2.5 py-1.5 shadow-md text-xs max-w-[180px]">
      <div className="font-medium text-foreground truncate">{p.name}</div>
      <div className="text-muted-foreground"><Money usd={p.value} /></div>
    </div>
  );
}

// ---------- hitos (checkpoints sobre la barra de progreso) ----------

interface Milestone {
  id: string;
  name: string;
  amount: number;
  emoji: string;
}

// Hitos fijos de toda meta con objetivo: 10/25/50/75% (el 100% lo marca el trofeo al final
// de la barra). No son editables.
const MILESTONE_STEPS: { pct: number; name: string; emoji: string }[] = [
  { pct: 10, name: "Primer paso", emoji: "🚩" },
  { pct: 25, name: "Un cuarto", emoji: "⭐" },
  { pct: 50, name: "Mitad del camino", emoji: "🔥" },
  { pct: 75, name: "Recta final", emoji: "💎" },
];

function goalMilestones(goal: FinancialGoal): Milestone[] {
  const target = goal.target || 0;
  if (target <= 0) return [];
  return MILESTONE_STEPS.map((s) => ({ id: `m${s.pct}`, name: `${s.name} · ${s.pct}%`, amount: (target * s.pct) / 100, emoji: s.emoji }));
}

function nextMilestone(goal: FinancialGoal): Milestone | null {
  const saved = goalSaved(goal);
  return goalMilestones(goal).find((m) => m.amount > saved) || null;
}

// `animSaved`: saldo intermedio mientras la barra crece animada; sin transición CSS para que el
// relleno siga cuadro a cuadro al número y los hitos se enciendan justo cuando la línea los alcanza.
function GoalMilestoneBar({ goal, size = "sm", className = "", animSaved }: { goal: FinancialGoal; size?: "sm" | "lg"; className?: string; animSaved?: number | null }) {
  const animating = animSaved !== undefined && animSaved !== null;
  const saved = animating ? animSaved : goalSaved(goal);
  const target = goal.target || 0;
  if (target <= 0) return null;
  const fill = Math.min(100, (saved / target) * 100);
  const milestones = goalMilestones(goal);
  const done = saved >= target;
  const lg = size === "lg";
  const marker = lg ? "h-6 w-6 text-[12px]" : "h-3.5 w-3.5 text-[0px]";

  return (
    <div className={`relative ${lg ? "h-6" : "h-3.5"} ${className}`}>
      <div className={`absolute inset-x-0 top-1/2 -translate-y-1/2 ${lg ? "h-2.5" : "h-2"} rounded-full bg-muted overflow-hidden`}>
        <div
          className={`h-full rounded-full ${animating ? "" : "transition-all duration-700"}`}
          style={{ width: `${fill}%`, background: goal.color, boxShadow: animating ? `0 0 10px ${goal.color}` : undefined }}
        />
      </div>
      {milestones.map((m) => {
        const reached = saved >= m.amount;
        const pos = (m.amount / target) * 100;
        return (
          <div
            key={m.id}
            title={`${m.emoji || "⭐"} ${m.name || "Hito"} · ${moneyUsd(m.amount)}${reached ? " · ¡alcanzado!" : ""}`}
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 ${marker} rounded-full flex items-center justify-center border-2 transition-all duration-500`}
            style={{
              left: `${pos}%`,
              background: reached ? goal.color : "hsl(var(--card))",
              borderColor: reached ? "hsl(var(--card))" : "hsl(var(--muted-foreground) / 0.45)",
              boxShadow: reached ? `0 0 0 1.5px ${goal.color}, 0 0 8px ${goal.color}aa` : undefined,
            }}
          >
            {lg && <span className={reached ? "" : "grayscale opacity-60"}>{m.emoji || "⭐"}</span>}
          </div>
        );
      })}
      <div
        title={`🏆 Objetivo · ${moneyUsd(target)}`}
        className={`absolute right-0 top-1/2 translate-x-1/3 -translate-y-1/2 ${lg ? "h-7 w-7 text-sm" : "h-4 w-4 text-[9px]"} rounded-full flex items-center justify-center border-2`}
        style={{
          background: done ? goal.color : "hsl(var(--card))",
          borderColor: done ? "hsl(var(--card))" : "hsl(var(--muted-foreground) / 0.45)",
          boxShadow: done ? `0 0 0 1.5px ${goal.color}, 0 0 10px ${goal.color}` : undefined,
        }}
      >
        <span className={done ? "" : "grayscale opacity-60"}>🏆</span>
      </div>
    </div>
  );
}

function GoalMilestoneList({ goal }: { goal: FinancialGoal }) {
  const saved = goalSaved(goal);
  const target = goal.target || 0;
  const items = [...goalMilestones(goal), { id: "__final", name: "Objetivo · 100%", amount: target, emoji: "🏆" }];
  const nextId = items.find((m) => m.amount > saved)?.id;
  return (
    <div className="flex flex-col gap-1.5 mt-3">
      {items.map((m) => {
        const reached = saved >= m.amount;
        const isNext = m.id === nextId;
        return (
          <div
            key={m.id}
            className={`flex items-center gap-2 text-sm rounded-lg px-2 py-1.5 border ${isNext ? "" : "border-transparent"}`}
            style={isNext ? { borderColor: `${goal.color}66`, background: tint(goal.color, 10) } : undefined}
          >
            <span className={`text-base w-6 text-center ${reached ? "" : "grayscale opacity-50"}`}>{m.emoji || "⭐"}</span>
            <span className={`flex-1 min-w-0 truncate ${reached ? "font-medium" : "text-muted-foreground"}`}>{m.name || "Hito"}</span>
            <span className="text-xs tabular-nums"><Money usd={m.amount} /></span>
            <span className="text-xs w-20 text-right" style={reached ? { color: goal.color } : undefined}>
              {reached ? "✓ Logrado" : isNext ? <span className="text-muted-foreground">faltan <Money usd={m.amount - saved} /></span> : <span className="text-muted-foreground">🔒</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ---------- encabezado de horizonte (tocar: plegar · mantener: crear meta) ----------

function HorizonHeader({
  horizon,
  count,
  isOpen,
  onToggle,
  onLongPress,
}: {
  horizon: { key: GoalHorizon; title: string; sub: string };
  count: number;
  isOpen: boolean;
  onToggle: () => void;
  onLongPress?: () => void;
}) {
  const press = useLongPress(onLongPress ?? onToggle, onToggle);
  return (
    <div
      {...press}
      onContextMenu={(e) => e.preventDefault()}
      style={{ WebkitTouchCallout: "none" }}
      className="flex items-center gap-2 mb-2.5 px-0.5 w-full text-left cursor-pointer select-none"
    >
      <ChevronDown className={`h-3.5 w-3.5 text-muted-foreground shrink-0 transition-transform ${isOpen ? "" : "-rotate-90"}`} />
      <h3 className="font-display font-semibold text-sm uppercase tracking-wide">{horizon.title}</h3>
      {horizon.sub && <span className="text-xs text-muted-foreground">{horizon.sub}</span>}
      <span className="text-xs text-muted-foreground ml-auto">{count}</span>
    </div>
  );
}

// ---------- preview card (grid view) ----------

// Crecimiento animado del saldo de una meta (después de cargar un mes en la línea de tiempo).
interface GoalGrow {
  goalId: string;
  from: number;
  to: number;
  key: number;
}
const GOAL_GROW_MS = 1400;

// Valor que va de `from` a `to` con ease-out mientras dura la animación; null cuando no anima.
function useGrowValue(grow: GoalGrow | null | undefined): number | null {
  const [value, setValue] = useState<number | null>(null);
  useEffect(() => {
    if (!grow) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / GOAL_GROW_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(grow.from + (grow.to - grow.from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
      else setValue(null);
    };
    setValue(grow.from);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setValue(null);
    };
  }, [grow?.key]);
  return value;
}

function GoalPreviewCard({
  goal,
  grow,
  onTap,
  onLongPress,
  onOpenTimeline,
}: {
  goal: FinancialGoal;
  grow?: GoalGrow | null;
  onTap: () => void;
  onLongPress: () => void;
  onOpenTimeline: () => void;
}) {
  const longPress = useLongPress(onLongPress, onTap);
  const animSaved = useGrowValue(grow);
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (grow) cardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [grow?.key]);
  const saved = animSaved ?? goalSaved(goal);
  const has = (goal.target || 0) > 0;
  const pct = has ? Math.round((saved / goal.target) * 100) : 0;
  const ringPct = Math.min(100, pct);
  const done = has && saved >= goal.target;
  const next = has ? goalMilestones(goal).find((m) => m.amount > saved) || null : null;
  const ringBg = has ? `conic-gradient(${goal.color} ${ringPct}%, hsl(var(--muted)) 0)` : "hsl(var(--muted))";

  return (
    <motion.div
      ref={cardRef}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-2xl border border-border bg-card p-4 cursor-pointer select-none hover:border-foreground/20 transition-colors"
      {...longPress}
    >
      <div className="flex items-center gap-3 mb-3">
        <div className="h-[58px] w-[58px] rounded-full flex items-center justify-center shrink-0" style={{ background: ringBg }}>
          <div className="h-11 w-11 rounded-full bg-card flex items-center justify-center text-xl">{goal.emoji}</div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-display font-semibold text-base truncate">{goal.name}</div>
          <div className="text-xs font-semibold mt-0.5" style={{ color: has ? goal.color : "hsl(var(--muted-foreground))" }}>
            {has ? `${pct}%${done ? " · completada" : ""}` : "Sin meta fija"}
          </div>
        </div>
      </div>
      <div className="flex items-start gap-2 mb-2">
        <span className="font-display text-xl font-medium"><Money usd={saved} /></span>
        {has && <span className="text-sm text-muted-foreground">/ <Money usd={goal.target} /></span>}
      </div>
      {has ? (
        <div className="mb-3">
          <GoalMilestoneBar goal={goal} animSaved={animSaved} />
          {next && (
            <div className="text-[11px] text-muted-foreground mt-1.5 truncate">
              Próximo hito: {next.emoji || "⭐"} {next.name || "Hito"} · faltan <Money usd={next.amount - saved} />
            </div>
          )}
        </div>
      ) : (
        <div className="mb-3" />
      )}
      {goal.targetDate && <GoalTimelineBar createdAt={goal.createdAt as unknown as string} targetDate={goal.targetDate} onOpenDetail={onOpenTimeline} />}
      {goal.flow.amount > 0 && (
        <div className="mt-3 text-xs font-medium" style={{ color: GOLD }}>
          💵 <Money usd={goal.flow.amount} /> {flowCycleLabel(goal.flow)}
        </div>
      )}
    </motion.div>
  );
}

// ---------- dashboard side: distribution ----------

function DistributionCard({ goals }: { goals: FinancialGoal[] }) {
  // Se agrupa por instrumento + broker: el mismo instrumento en dos brokers son porciones distintas.
  const byInst = new Map<string, { instrument: string; broker: string; value: number }>();
  goals.forEach((g) => g.holdings.forEach((h) => {
    if (!(h.amount > 0)) return;
    const instrument = h.instrument.trim();
    const broker = (h.broker || "").trim();
    const key = `${instrument.toLowerCase()}|${broker.toLowerCase()}`;
    const prev = byInst.get(key);
    if (prev) prev.value += h.amount;
    else byInst.set(key, { instrument, broker, value: h.amount });
  }));
  const data = Array.from(byInst.values()).map((d, i) => ({
    name: d.broker ? `${d.instrument} · ${d.broker}` : d.instrument,
    instrument: d.instrument,
    broker: d.broker,
    value: d.value,
    color: PALETTE[i % PALETTE.length],
  }));
  const total = data.reduce((a, d) => a + d.value, 0);

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="font-display font-semibold text-sm">Distribución por instrumento</div>
      <div className="text-xs text-muted-foreground mt-0.5 mb-3">Adónde está puesto tu dinero ahorrado</div>
      {data.length === 0 ? (
        <div className="text-sm text-muted-foreground py-6 text-center">Cuando cargues ahorros vas a ver acá cómo se reparten.</div>
      ) : (
        <>
          <div className="relative h-[190px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="value" nameKey="name" innerRadius="66%" outerRadius="100%" paddingAngle={2} stroke="hsl(var(--card))" strokeWidth={3}>
                  {data.map((d, i) => (
                    <Cell key={i} fill={d.color} />
                  ))}
                </Pie>
                <Tooltip content={<PieSliceTooltip />} position={{ x: 0, y: 0 }} wrapperStyle={{ zIndex: 20 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <div className="font-display text-base font-medium"><Money usd={total} /></div>
              <div className="text-[11px] text-muted-foreground">invertido</div>
            </div>
          </div>
          <div className="flex flex-col gap-2 mt-3">
            {data.map((d, i) => (
              <div key={i} className="flex items-center gap-2 text-sm flex-wrap">
                <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: d.color }} />
                <span className="flex-1 min-w-0 truncate text-muted-foreground">
                  {d.instrument}
                  {d.broker && <span className="text-xs text-muted-foreground/70"> · {d.broker}</span>}
                </span>
                <span className="font-semibold"><Money usd={d.value} /></span>
                <span className="text-xs text-muted-foreground w-9 text-right">{Math.round((d.value / (total || 1)) * 100)}%</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ---------- dashboard side: recent movements ----------

function MovementsCard({ goals }: { goals: FinancialGoal[] }) {
  const all = goals
    .flatMap((g) => (g.history || []).map((h) => ({ ...h, goalName: g.name, emoji: g.emoji, color: g.color })))
    .sort((a, b) => b.date - a.date)
    .slice(0, 40);

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="font-display font-semibold text-sm">Aportes recientes</div>
      <div className="text-xs text-muted-foreground mt-0.5 mb-3">Últimos aportes a tus metas</div>
      {all.length === 0 ? (
        <div className="text-sm text-muted-foreground py-4">Sin aportes todavía.</div>
      ) : (
        <div className="flex flex-col gap-1 max-h-[280px] overflow-y-auto minimal-scrollbar -mx-1 px-1">
          {all.map((m) => {
            const sub = [m.inst, m.note].filter(Boolean).join(" · ");
            return (
              <div key={m.id} className="flex items-center gap-2.5 py-2 px-1 rounded-lg hover:bg-muted/50">
                <div className="h-8 w-8 rounded-lg flex items-center justify-center text-sm shrink-0" style={{ background: tint(m.color) }}>
                  {m.emoji}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{m.goalName}</div>
                  <div className="text-xs text-muted-foreground truncate">
                    {sub ? sub + " · " : ""}
                    {fmtDateTime(m.date)}
                  </div>
                </div>
                <div className="text-sm font-semibold text-right shrink-0" style={{ color: m.color }}>
                  +<Money usd={m.amount} year={new Date(m.date).getFullYear()} month={new Date(m.date).getMonth()} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------- misiones de ahorro ----------

const MISSION_EMOJIS = ["🎯", "🍱", "☕", "🚲", "🛒", "📵", "💡", "🧾", "🏷️", "🍳", "🚶", "💳"];

function missionSeriesKey(m: SavingMission): string {
  return m.seriesId || m.id;
}

// Racha de una misión repetible: cuántas veces se cumplió la serie y cuánto se ahorró con ella.
interface MissionStreak {
  count: number;
  saved: number;
}

function missionStreaks(missions: SavingMission[]): Map<string, MissionStreak> {
  const map = new Map<string, MissionStreak>();
  missions.forEach((m) => {
    if (!m.done) return;
    const key = missionSeriesKey(m);
    const s = map.get(key) || { count: 0, saved: 0 };
    s.count += 1;
    s.saved += Number(m.amount) || 0;
    map.set(key, s);
  });
  return map;
}

// Cuanto más larga la racha, más encendido el fueguito.
function streakColor(count: number): string {
  if (count >= 10) return "#e11d48";
  if (count >= 5) return "#f97316";
  return GOLD;
}

function SavingMissionRow({ mission, streak, onToggle, onEdit }: { mission: SavingMission; streak?: MissionStreak; onToggle: () => void; onEdit: () => void }) {
  const press = useLongPress(onEdit, onToggle);
  const showStreak = mission.repeatable && !mission.done && !!streak && streak.count > 0;
  return (
    <div
      {...press}
      className={`flex items-center gap-2.5 py-2 px-2 rounded-xl border cursor-pointer select-none transition-colors ${mission.done ? "bg-muted/40 border-transparent" : "border-border hover:border-foreground/20"}`}
    >
      <span
        role="checkbox"
        aria-checked={mission.done}
        className="h-5 w-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors"
        style={mission.done ? { background: GOLD, borderColor: GOLD } : { borderColor: "hsl(var(--muted-foreground) / 0.5)" }}
      >
        {mission.done && <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} />}
      </span>
      <span className={`text-base shrink-0 ${mission.done ? "grayscale opacity-60" : ""}`}>{mission.emoji}</span>
      <span className="flex-1 min-w-0">
        <span className={`block text-sm leading-snug break-words ${mission.done ? "line-through text-muted-foreground" : "font-medium"}`}>
          {mission.title}
          {mission.repeatable && <Repeat className="inline h-3 w-3 ml-1.5 -mt-0.5 text-muted-foreground" aria-label="Repetible" />}
        </span>
        {showStreak && (
          <span className="block text-[11px] text-muted-foreground mt-0.5">
            Cumplida {streak!.count} {streak!.count === 1 ? "vez" : "veces"}
            {streak!.saved > 0 && (
              <>
                {" "}· llevás <Money usd={streak!.saved} /> ahorrados
              </>
            )}
          </span>
        )}
      </span>
      {showStreak && (
        <span
          title={`Racha: ${streak!.count} ${streak!.count === 1 ? "vez" : "veces"}`}
          className="text-[11px] font-bold tabular-nums shrink-0 rounded-full px-1.5 py-0.5"
          style={{ color: streakColor(streak!.count), background: `${streakColor(streak!.count)}1f` }}
        >
          🔥 {streak!.count}
        </span>
      )}
      {mission.amount > 0 && (
        <span className={`text-xs font-semibold shrink-0 ${mission.done ? "" : "text-muted-foreground"}`} style={mission.done ? { color: GOLD } : undefined}>
          +<Money usd={mission.amount} />
        </span>
      )}
      {mission.done && !(mission.amount > 0) && (
        <span className="text-[11px] font-semibold shrink-0" style={{ color: GOLD }}>
          Cumplida
        </span>
      )}
    </div>
  );
}

function currentMonthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth()}`;
}

// Mes en el que cuenta una misión: el de cumplimiento si está tildada. Las pendientes siempre
// cuentan en el mes en curso, así pasan al mes siguiente hasta que se cumplan.
function missionMonthKey(m: SavingMission): string {
  if (!m.done) return currentMonthKey();
  const d = new Date((m.completedAt || m.updatedAt) as unknown as string);
  return `${d.getFullYear()}-${d.getMonth()}`;
}

const MISSIONS_VISIBLE = 3;

function SavingMissionsCard({
  missions: allMissions,
  onAdd,
  onToggle,
  onEdit,
  onOpenCalendar,
}: {
  missions: SavingMission[];
  onAdd: () => void;
  onToggle: (mission: SavingMission) => void;
  onEdit: (mission: SavingMission) => void;
  onOpenCalendar: () => void;
}) {
  const titlePress = useLongPress(onAdd);
  // La lista se limpia cada mes: quedan las cumplidas de este mes y todas las pendientes.
  const monthKey = currentMonthKey();
  const missions = allMissions.filter((m) => missionMonthKey(m) === monthKey);
  const done = missions.filter((m) => m.done).length;
  // Total ahorrado = suma de lo que ahorra cada misión ya cumplida (en dólares).
  const saved = missions.reduce((a, m) => a + (m.done ? Number(m.amount) || 0 : 0), 0);
  const potential = missions.reduce((a, m) => a + (Number(m.amount) || 0), 0);
  // Pendientes primero, cumplidas al final.
  const sorted = [...missions].sort((a, b) => Number(a.done) - Number(b.done));
  const streaks = missionStreaks(allMissions);

  // Se ven 3 misiones; el resto queda accesible con scroll.
  const listRef = useRef<HTMLDivElement>(null);
  const [listMaxHeight, setListMaxHeight] = useState<number | undefined>(undefined);
  const listSignature = sorted.map((m) => `${m.id}:${m.done}:${m.title}`).join("|");
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el || el.children.length <= MISSIONS_VISIBLE) {
      setListMaxHeight(undefined);
      return;
    }
    const third = el.children[MISSIONS_VISIBLE - 1] as HTMLElement;
    setListMaxHeight(third.offsetTop - el.offsetTop + third.offsetHeight);
  }, [listSignature]);

  return (
    <div className="rounded-2xl border border-border bg-card p-4 h-full">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-display font-semibold text-sm cursor-pointer select-none inline-block" {...titlePress}>
            ⚔️ Misiones de ahorro
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">Mantené presionado el título para agregar una misión</div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {missions.length > 0 && (
            <span className="text-xs font-semibold tabular-nums" style={{ color: GOLD }}>
              {done}/{missions.length}
            </span>
          )}
          <button
            onClick={onOpenCalendar}
            title="Misiones cumplidas por mes"
            className="h-7 w-7 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center"
          >
            <CalendarRange className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {missions.length > 0 && (
        <div className="h-1.5 rounded-full bg-muted overflow-hidden mt-2.5">
          <div className="h-full rounded-full transition-all duration-500" style={{ width: `${(done / missions.length) * 100}%`, background: GOLD }} />
        </div>
      )}
      {missions.length === 0 ? (
        <div className="text-sm text-muted-foreground py-4">Sin misiones este mes. Ej: "Llevar tu comida".</div>
      ) : (
        <div className="mt-3">
          <div ref={listRef} className="flex flex-col gap-1.5 overflow-y-auto minimal-scrollbar pr-0.5" style={{ maxHeight: listMaxHeight }}>
            {sorted.map((m) => (
              <SavingMissionRow key={m.id} mission={m} streak={streaks.get(missionSeriesKey(m))} onToggle={() => onToggle(m)} onEdit={() => onEdit(m)} />
            ))}
          </div>
          {potential > 0 && (
            <div className="flex items-baseline justify-between gap-2 mt-3 pt-3 border-t border-border/60">
              <span className="text-xs text-muted-foreground">Ahorrado este mes</span>
              <span className="flex items-baseline gap-1.5">
                <Money usd={saved} className="font-display font-semibold text-lg" />
                {saved < potential && (
                  <span className="text-[11px] text-muted-foreground">
                    de <Money usd={potential} />
                  </span>
                )}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SavingMissionsCalendarDialog({
  missions,
  open,
  onOpenChange,
}: {
  missions: SavingMission[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [selMonth, setSelMonth] = useState<number | null>(null);

  useEffect(() => {
    if (open) {
      setYear(new Date().getFullYear());
      setSelMonth(null);
    }
  }, [open]);

  // Solo meses ya cerrados: el mes en curso vive en la tarjeta.
  const monthKey = currentMonthKey();
  const byMonth = new Map<string, SavingMission[]>();
  missions.forEach((m) => {
    if (!m.done) return;
    const key = missionMonthKey(m);
    if (key === monthKey) return;
    const arr = byMonth.get(key) || [];
    arr.push(m);
    byMonth.set(key, arr);
  });
  const monthTotal = (items: SavingMission[]) => items.reduce((a, m) => a + (Number(m.amount) || 0), 0);

  const now = new Date();
  const isCurrentOrFuture = (m: number) => year > now.getFullYear() || (year === now.getFullYear() && m >= now.getMonth());
  const selItems = selMonth !== null ? byMonth.get(`${year}-${selMonth}`) || [] : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>⚔️ Misiones cumplidas</DialogTitle>
          <DialogDescription>Lo que ahorraste con misiones en cada mes que ya pasó</DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between mb-1">
          <button
            onClick={() => {
              setYear((y) => y - 1);
              setSelMonth(null);
            }}
            className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-display font-medium text-sm">{year}</span>
          <button
            onClick={() => {
              setYear((y) => y + 1);
              setSelMonth(null);
            }}
            className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {MONTH_NAMES.map((name, m) => {
            const items = byMonth.get(`${year}-${m}`) || [];
            const has = items.length > 0;
            const total = monthTotal(items);
            const isCurrent = year === now.getFullYear() && m === now.getMonth();
            return (
              <button
                key={m}
                disabled={isCurrentOrFuture(m)}
                onClick={() => setSelMonth(m)}
                className="rounded-xl border-[1.5px] py-2.5 text-sm font-medium flex flex-col items-center gap-0.5 disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  background: has ? `${GOLD}22` : "hsl(var(--muted) / 0.4)",
                  borderColor: has ? GOLD : "transparent",
                  outline: selMonth === m ? "2px solid hsl(var(--foreground))" : undefined,
                  outlineOffset: selMonth === m ? "-2px" : undefined,
                }}
              >
                {name}
                {has ? (
                  <span className="text-[11px] font-semibold" style={{ color: GOLD }}>
                    {total > 0 ? <Money usd={total} year={year} month={m} /> : `${items.length} ✓`}
                  </span>
                ) : (
                  <span className="text-[11px] text-muted-foreground">{isCurrent ? "en curso" : "—"}</span>
                )}
              </button>
            );
          })}
        </div>

        {selMonth !== null && (
          <div className="mt-3">
            {selItems.length === 0 ? (
              <div className="text-sm text-muted-foreground text-center py-2">Sin misiones cumplidas en {MONTH_NAMES[selMonth]}.</div>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  {selItems.map((m) => (
                    <div key={m.id} className="flex items-center gap-2.5 py-2 px-2 rounded-xl bg-muted/40">
                      <span className="text-base shrink-0">{m.emoji}</span>
                      <span className="flex-1 min-w-0 text-sm leading-snug break-words">{m.title}</span>
                      {m.amount > 0 && (
                        <span className="text-xs font-semibold shrink-0" style={{ color: GOLD }}>
                          +<Money usd={m.amount} year={year} month={selMonth} />
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between text-sm mt-3 pt-3 border-t border-border/60 px-1">
                  <span className="text-muted-foreground">Total ahorrado en {MONTH_NAMES[selMonth]}</span>
                  <span className="font-display font-semibold"><Money usd={monthTotal(selItems)} year={year} month={selMonth} /></span>
                </div>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SavingMissionFormDialog({
  open,
  onOpenChange,
  mission,
  onSubmit,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mission: SavingMission | null;
  onSubmit: (data: { title: string; emoji: string; amount: number; repeatable: boolean }) => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState("");
  const [repeatable, setRepeatable] = useState(false);
  const [emoji, setEmoji] = useState(MISSION_EMOJIS[0]);
  const [amount, setAmount] = useState("");
  const [amountCurrency, setAmountCurrency] = useState<AmountCurrency>("usd");
  const [err, setErr] = useState(false);
  const rates = useDollarRates();

  useEffect(() => {
    if (!open) return;
    setTitle(mission?.title || "");
    setEmoji(mission?.emoji || MISSION_EMOJIS[0]);
    setAmount(mission?.amount ? moneyFormatter.format(mission.amount) : "");
    setRepeatable(!!mission?.repeatable);
    setAmountCurrency("usd");
    setErr(false);
  }, [open, mission]);

  const handleSave = () => {
    const t = title.trim();
    if (!t) {
      setErr(true);
      return;
    }
    onSubmit({ title: t, emoji, amount: parseAmountAs(amount, amountCurrency, rates), repeatable });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{mission ? "Editar misión" : "Nueva misión"}</DialogTitle>
          <DialogDescription>Una estrategia concreta para ahorrar, que tildás cuando la cumplís.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1">
            {MISSION_EMOJIS.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => setEmoji(e)}
                className={`h-8 w-8 rounded-lg text-base flex items-center justify-center transition-colors ${emoji === e ? "bg-primary/15 scale-105" : "hover:bg-muted"}`}
              >
                {e}
              </button>
            ))}
          </div>
          <div>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSave();
              }}
              placeholder="Ej: Llevar tu comida"
              maxLength={80}
              autoFocus
            />
            {err && <p className="text-xs text-destructive mt-1">Poné un título para la misión.</p>}
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-sm font-medium">¿Cuánto ahorrás al cumplirla?</label>
              {dollarRateFor(rates) !== null && <CurrencyToggle currency={amountCurrency} onChange={setAmountCurrency} />}
            </div>
            <div className="relative">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">{amountCurrency === "usd" ? "US$" : "$"}</span>
              <Input
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSave();
                }}
                placeholder="0"
                inputMode="decimal"
                className="pl-10"
              />
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={repeatable}
            onClick={() => setRepeatable((v) => !v)}
            className="w-full flex items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-left hover:border-foreground/20 transition-colors"
          >
            <Repeat className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-medium">Repetible</span>
              <span className="block text-[11px] text-muted-foreground">Al cumplirla vuelve a aparecer y suma a su racha 🔥</span>
            </span>
            <span className={`h-5 w-9 rounded-full p-0.5 transition-colors shrink-0 ${repeatable ? "" : "bg-muted"}`} style={repeatable ? { background: GOLD } : undefined}>
              <span className={`block h-4 w-4 rounded-full bg-white shadow transition-transform ${repeatable ? "translate-x-4" : ""}`} />
            </span>
          </button>
        </div>
        <div className="flex items-center gap-2 pt-2">
          {mission && (
            <Button type="button" variant="destructive" onClick={onDelete} className="mr-auto">
              <Trash2 className="h-4 w-4" /> Borrar
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={handleSave}>
            {mission ? "Guardar" : "Agregar misión"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- dashboard side: budget ----------

// Lo mínimo que comparten una categoría de presupuesto y una fuente de ingreso: nombre + meses.
// Las dos guardan el historial completo mes a mes: lo cargado en un mes queda fijo y se
// reutiliza en el promedio de cualquier otro mes cuya ventana de 3 meses lo incluya.
type MonthlyItem = Pick<BudgetCategory, "id" | "name" | "months">;

function findMonthEntry(c: MonthlyItem, year: number, month: number): BudgetCategoryMonthEntry | undefined {
  return c.months.find((m) => m.year === year && m.month === month);
}
// Los 3 meses que terminan en (year, month); los que no están cargados vienen en 0.
function windowEntries(c: MonthlyItem, year: number, month: number): BudgetCategoryMonthEntry[] {
  return threeMonthsEnding(year, month).map((w) => findMonthEntry(c, w.year, w.month) || { year: w.year, month: w.month, amount: 0 });
}
// Promedio de los meses cargados dentro de la ventana de 3 meses que termina en (year, month).
function windowAvg(c: MonthlyItem, year: number, month: number): number {
  const recorded = threeMonthsEnding(year, month)
    .map((w) => findMonthEntry(c, w.year, w.month))
    .filter((m): m is BudgetCategoryMonthEntry => !!m);
  if (!recorded.length) return 0;
  return recorded.reduce((s, m) => s + (Number(m.amount) || 0), 0) / recorded.length;
}
function latestMonthOf(c: MonthlyItem): { year: number; month: number } | null {
  if (!c.months.length) return null;
  return c.months.reduce((a, b) => (a.year * 12 + a.month >= b.year * 12 + b.month ? a : b));
}
// Promedio "actual" de un ítem: la ventana de 3 meses que termina en su último mes cargado.
function categoryAvg(c: MonthlyItem): number {
  const last = latestMonthOf(c);
  return last ? windowAvg(c, last.year, last.month) : 0;
}
function latestWindow(c: MonthlyItem): BudgetCategoryMonthEntry[] {
  const last = latestMonthOf(c);
  return last ? windowEntries(c, last.year, last.month) : [];
}
// Suma los meses nuevos al historial: pisa los meses que ya existían y conserva todos los demás.
function mergeMonths(history: BudgetCategoryMonthEntry[], updates: BudgetCategoryMonthEntry[]): BudgetCategoryMonthEntry[] {
  const map = new Map(history.map((m) => [`${m.year}-${m.month}`, m]));
  updates.forEach((m) => map.set(`${m.year}-${m.month}`, m));
  return Array.from(map.values()).sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));
}
// Suma al historial lo cargado en el formulario: los meses vacíos que nunca se habían cargado no
// se guardan (para no meter ceros en el promedio de otros meses).
function mergeIntoHistory(item: MonthlyItem, months: BudgetCategoryMonthEntry[]): BudgetCategoryMonthEntry[] {
  return mergeMonths(item.months, months.filter((m) => m.amount || findMonthEntry(item, m.year, m.month)));
}
// Para crear un ítem nuevo: solo los meses con monto (si están todos vacíos, se guardan igual).
function filledMonths(months: BudgetCategoryMonthEntry[]): BudgetCategoryMonthEntry[] {
  const filled = months.filter((m) => m.amount);
  return filled.length ? filled : months;
}
// Los 3 meses que terminan en (year, month), o los del último mes cargado del ítem si no se elige.
function editWindowFor(item: MonthlyItem, year?: number, month?: number) {
  const end = year !== undefined && month !== undefined ? { year, month } : latestMonthOf(item);
  return end ? threeMonthsEnding(end.year, end.month) : lastThreeMonths();
}
// Montos ya guardados del ítem para los meses de la ventana, listos para un input.
function storedWindowValues(item: MonthlyItem, months: { year: number; month: number }[]): string[] {
  return months.map((m) => {
    const amount = findMonthEntry(item, m.year, m.month)?.amount;
    return amount ? moneyFormatter.format(amount) : "";
  });
}

function BudgetPieSlide({
  title,
  hint,
  data,
  total,
  totalLabel,
  emptyText,
  chartLongPress,
}: {
  title: string;
  hint: string;
  data: { name: string; value: number; color: string }[];
  total: number;
  totalLabel: string;
  emptyText: string;
  chartLongPress: ReturnType<typeof useLongPress>;
}) {
  return (
    <div className="w-full shrink-0">
      <div className="pr-9">
        <div className="font-display font-semibold text-sm">{title}</div>
        <div className="text-xs text-muted-foreground mt-0.5">{hint}</div>
      </div>

      {data.length === 0 ? (
        <div {...chartLongPress} className="text-sm text-muted-foreground py-8 px-3 text-center mt-3 rounded-xl border border-dashed border-border cursor-pointer select-none">
          {emptyText}
        </div>
      ) : (
        <>
          <div className="relative h-[190px] mt-1 cursor-pointer select-none" {...chartLongPress}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="value" innerRadius="66%" outerRadius="100%" paddingAngle={2} stroke="hsl(var(--card))" strokeWidth={3}>
                  {data.map((d, i) => (
                    <Cell key={i} fill={d.color} />
                  ))}
                </Pie>
                <Tooltip content={<PieSliceTooltip />} position={{ x: 0, y: 0 }} wrapperStyle={{ zIndex: 20 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <div className="font-display text-base font-medium"><Money usd={total} /></div>
              <div className="text-[11px] text-muted-foreground">{totalLabel}</div>
            </div>
          </div>
          <div className="flex flex-col gap-2 mt-3">
            {data.map((d, i) => (
              <div key={i} className="flex items-center gap-2 text-sm">
                <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: d.color }} />
                <span className="flex-1 min-w-0 truncate text-muted-foreground">{d.name}</span>
                <span className="font-semibold"><Money usd={d.value} /></span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function BudgetCard({
  quarters,
  categories,
  onLongPressQuarter,
  onOpenCategoriesDetail,
  onOpenQuarterCalendar,
  onOpenCategoriesCalendar,
}: {
  quarters: BudgetQuarter[];
  categories: BudgetCategory[];
  onLongPressQuarter: () => void;
  onOpenCategoriesDetail: () => void;
  onOpenQuarterCalendar: () => void;
  onOpenCategoriesCalendar: () => void;
}) {
  const [slide, setSlide] = useState<0 | 1>(0);
  const quarterChartPress = useLongPress(onLongPressQuarter, () => {});
  const categoryChartPress = useLongPress(onOpenCategoriesDetail, () => {});

  const budgetEntries = budgetMonthEntryMap(quarters);
  const latest = latestBudgetMonth(budgetEntries);
  const latestWindowEntries = latest ? budgetWindow(budgetEntries, latest.year, latest.month) : [];
  const quarterData = BUDGET_CATEGORIES.map((cat) => ({ name: cat.label, value: budgetWindowAvg(latestWindowEntries, cat.key), color: cat.color })).filter((d) => d.value > 0);
  const quarterTotal = budgetWindowTotal(latestWindowEntries);

  const categoryData = categories
    .map((c, i) => ({ name: c.name, value: categoryAvg(c), color: PALETTE[i % PALETTE.length] }))
    .filter((d) => d.value > 0);
  const categoryTotal = categoryData.reduce((a, d) => a + d.value, 0);

  const showCalendarBtn = slide === 0 ? !!latest : categories.length > 0;

  return (
    <div className="rounded-2xl border border-border bg-card p-4 relative">
      {showCalendarBtn && (
        <button
          onClick={() => (slide === 0 ? onOpenQuarterCalendar() : onOpenCategoriesCalendar())}
          title="Calendario anual"
          className="absolute top-4 right-4 h-7 w-7 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center z-10"
        >
          <CalendarRange className="h-3.5 w-3.5" />
        </button>
      )}

      <div className="overflow-hidden">
        <motion.div className="flex" animate={{ x: `-${slide * 100}%` }} transition={{ type: "tween", duration: 0.25 }}>
          <BudgetPieSlide
            title="Presupuesto"
            hint="Mantené presionado el gráfico para cargarlo"
            data={quarterData}
            total={quarterTotal}
            totalLabel="presupuesto total / mes"
            emptyText="Todavía no cargaste tu presupuesto. Mantené presionado acá para empezar."
            chartLongPress={quarterChartPress}
          />
          <BudgetPieSlide
            title="Presupuesto por categorías"
            hint="Mantené presionado el gráfico para ver el detalle"
            data={categoryData}
            total={categoryTotal}
            totalLabel="promedio / mes"
            emptyText="Todavía no agregaste categorías. Mantené presionado acá para ver el detalle."
            chartLongPress={categoryChartPress}
          />
        </motion.div>
      </div>

      <div className="flex justify-center gap-1.5 mt-3">
        {[0, 1].map((i) => (
          <button
            key={i}
            onClick={() => setSlide(i as 0 | 1)}
            aria-label={`Ver gráfico ${i + 1}`}
            className="h-1.5 rounded-full transition-all"
            style={{ width: slide === i ? "18px" : "6px", background: slide === i ? "hsl(var(--foreground))" : "hsl(var(--muted-foreground) / 0.35)" }}
          />
        ))}
      </div>
    </div>
  );
}

function BudgetCategoryRow({
  category,
  color,
  renameLabel = "Nombre",
  avg: avgOverride,
  onRename,
  onDelete,
  onUpdateMonths,
}: {
  category: MonthlyItem;
  color: string;
  renameLabel?: string;
  avg?: number;
  onRename: () => void;
  onDelete: () => void;
  onUpdateMonths: (months: BudgetCategoryMonthEntry[]) => void;
}) {
  const [showActions, setShowActions] = useState(false);
  const rowLongPress = useLongPress(() => setShowActions((v) => !v), () => {});
  const avg = avgOverride ?? categoryAvg(category);
  const [values, setValues] = useState<string[]>(() => category.months.map((m) => (m.amount ? moneyFormatter.format(m.amount) : "")));

  // Firma por contenido: el detalle de ingresos le pasa una ventana de meses recalculada en cada render.
  const monthsSig = category.months.map((m) => `${m.year}-${m.month}-${m.amount}`).join("|");
  useEffect(() => {
    setValues(category.months.map((m) => (m.amount ? moneyFormatter.format(m.amount) : "")));
  }, [category.id, monthsSig]);

  const handleBlurSave = () => {
    const changed = category.months.some((m, idx) => parseMoney(values[idx] || "") !== (m.amount || 0));
    if (!changed) return;
    const monthEntries: BudgetCategoryMonthEntry[] = category.months.map((m, idx) => ({ year: m.year, month: m.month, amount: parseMoney(values[idx] || "") }));
    onUpdateMonths(monthEntries);
  };

  return (
    <div className="rounded-xl border border-border/60 bg-muted/30 px-3 py-2.5 select-none">
      <div className="flex items-center gap-2 text-sm cursor-pointer" {...rowLongPress}>
        <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: color }} />
        <span className="flex-1 min-w-0 truncate text-muted-foreground">{category.name}</span>
        <span className="font-semibold"><Money usd={avg} /></span>
      </div>

      <div className="grid grid-cols-3 gap-2 mt-2 pl-[18px]">
        {category.months.map((m, idx) => (
          <div key={idx}>
            <span className="text-[10px] text-muted-foreground mb-0.5 block capitalize truncate">{monthLabel(m.year, m.month).slice(0, 3)}</span>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground text-[10px]">US$</span>
              <Input
                value={values[idx]}
                onChange={(e) => setValues((v) => v.map((x, i) => (i === idx ? e.target.value : x)))}
                onBlur={handleBlurSave}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
                placeholder="0"
                inputMode="decimal"
                className="h-8 text-xs pl-7"
              />
            </div>
          </div>
        ))}
      </div>

      {showActions && (
        <div className="flex gap-2 mt-2 pt-2 border-t border-border/60">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="flex-1"
            onClick={() => {
              setShowActions(false);
              onRename();
            }}
          >
            <Pencil className="h-3.5 w-3.5" /> {renameLabel}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            className="flex-1"
            onClick={() => {
              setShowActions(false);
              onDelete();
            }}
          >
            <Trash2 className="h-3.5 w-3.5" /> Eliminar
          </Button>
        </div>
      )}
    </div>
  );
}

function BudgetCategoryRenameDialog({
  category,
  open,
  onOpenChange,
  onSubmit,
}: {
  category: BudgetCategory | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState("");
  const [err, setErr] = useState(false);

  useEffect(() => {
    if (open) {
      setName(category?.name || "");
      setErr(false);
    }
  }, [open, category]);

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setErr(true);
      return;
    }
    onSubmit(trimmed);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Editar nombre</DialogTitle>
          <DialogDescription>Los montos cargados para esta categoría no se modifican.</DialogDescription>
        </DialogHeader>
        <div>
          <label className="text-sm font-medium mb-1.5 block" htmlFor="bcat-rename">
            Nombre de la categoría
          </label>
          <Input id="bcat-rename" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Comida, Transporte" maxLength={40} autoFocus />
          {err && <p className="text-xs text-destructive mt-1">Poné un nombre para la categoría.</p>}
        </div>
        <div className="flex items-center gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={handleSave}>
            Guardar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function BudgetCategoriesDetailDialog({
  categories,
  open,
  onOpenChange,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onUpdateCategoryMonths,
}: {
  categories: BudgetCategory[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddCategory: () => void;
  onRenameCategory: (category: BudgetCategory) => void;
  onDeleteCategory: (category: BudgetCategory) => void;
  onUpdateCategoryMonths: (category: BudgetCategory, months: BudgetCategoryMonthEntry[]) => void;
}) {
  const titleLongPress = useLongPress(onAddCategory, () => {});
  const total = categories.reduce((a, c) => a + categoryAvg(c), 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="cursor-pointer select-none inline-block" {...titleLongPress}>
            Presupuesto por categorías
          </DialogTitle>
          <DialogDescription>Mantené presionado el título para agregar una categoría nueva · mantené presionada una categoría para editar el nombre o eliminarla</DialogDescription>
        </DialogHeader>

        {categories.length === 0 ? (
          <div className="text-sm text-muted-foreground text-center py-8">Todavía no agregaste categorías.</div>
        ) : (
          <>
            <div className="flex items-center justify-between text-sm pb-2 border-b border-border">
              <span className="text-muted-foreground">Promedio total</span>
              <span className="font-semibold"><Money usd={total} /></span>
            </div>
            <div className="flex flex-col gap-2">
              {categories.map((c, i) => (
                <BudgetCategoryRow
                  key={c.id}
                  category={{ ...c, months: latestWindow(c) }}
                  avg={categoryAvg(c)}
                  color={PALETTE[i % PALETTE.length]}
                  onRename={() => onRenameCategory(c)}
                  onDelete={() => onDeleteCategory(c)}
                  onUpdateMonths={(months) => onUpdateCategoryMonths(c, months)}
                />
              ))}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function BudgetFormDialog({
  open,
  onOpenChange,
  quarters,
  months,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  quarters: BudgetQuarter[];
  months: { year: number; month: number; label: string }[];
  onSubmit: (data: { months: BudgetMonthEntry[] }) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [currencies, setCurrencies] = useState<AmountCurrency[]>(() => months.map(() => "usd"));
  const rates = useDollarRates();

  useEffect(() => {
    if (!open) return;
    setCurrencies(months.map(() => "usd"));
    const fmt = (n: number) => (n ? moneyFormatter.format(n) : "");
    const stored = budgetMonthEntryMap(quarters);
    // Cada mes ya cargado trae lo que se guardó para ese mes. Los meses sin carga previa parten
    // del último mes cargado como punto editable.
    const last = latestBudgetMonth(stored);
    const v: Record<string, string> = {};
    months.forEach((m, idx) => {
      const own = stored.get(`${m.year}-${m.month}`);
      const src = own && !budgetEntryEmpty(own) ? own : last;
      if (!src) return;
      v[`fixed-${idx}`] = fmt(src.fixed);
      v[`variable-${idx}`] = fmt(src.variable);
      v[`savings-${idx}`] = fmt(src.savings);
    });
    setValues(v);
  }, [open, months]);

  const getVal = (cat: string, idx: number) => values[`${cat}-${idx}`] || "";
  const setVal = (cat: string, idx: number, v: string) => setValues((s) => ({ ...s, [`${cat}-${idx}`]: v }));
  const changeCurrency = (idx: number, c: AmountCurrency, rate: number) => {
    if ((currencies[idx] || "usd") === c) return;
    setCurrencies((cs) => cs.map((x, i) => (i === idx ? c : x)));
    setValues((s) => {
      const next = { ...s };
      BUDGET_CATEGORIES.forEach((cat) => {
        const key = `${cat.key}-${idx}`;
        if (next[key]) next[key] = convertAmountText(next[key], c, rate);
      });
      return next;
    });
  };

  const handleSave = () => {
    const monthEntries: BudgetMonthEntry[] = months.map((m, idx) => ({
      year: m.year,
      month: m.month,
      fixed: parseMonthAmount(getVal("fixed", idx), currencies[idx] || "usd", rates, m.year, m.month),
      variable: parseMonthAmount(getVal("variable", idx), currencies[idx] || "usd", rates, m.year, m.month),
      savings: parseMonthAmount(getVal("savings", idx), currencies[idx] || "usd", rates, m.year, m.month),
    }));
    onSubmit({ months: monthEntries });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{months.length === 1 ? `Presupuesto de ${months[0].label}` : "Presupuesto"}</DialogTitle>
          <DialogDescription>
            {months.length === 1
              ? "Cargá cuánto gastaste en cada categoría este mes. El promedio se calcula con este mes y los 2 anteriores."
              : "Cargá cuánto gastaste en cada categoría en esos 3 meses. El presupuesto total se calcula solo, como el promedio de fijos + variables + ahorro."}
          </DialogDescription>
        </DialogHeader>

        <MonthCurrencyPicker months={months} currencies={currencies} onChange={changeCurrency} />

        <div className="space-y-4">
          {BUDGET_CATEGORIES.map((cat) => (
            <div key={cat.key}>
              <label className="text-sm font-medium mb-1.5 flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: cat.color }} />
                {cat.label}
              </label>
              <div className={`grid gap-2 ${months.length === 1 ? "grid-cols-1" : "grid-cols-3"}`}>
                {months.map((m, idx) => (
                  <div key={idx}>
                    {months.length > 1 && <span className="text-[11px] text-muted-foreground mb-1 block capitalize truncate">{m.label}</span>}
                    <div className="relative">
                      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">{(currencies[idx] || "usd") === "usd" ? "US$" : "$"}</span>
                      <Input value={getVal(cat.key, idx)} onChange={(e) => setVal(cat.key, idx, e.target.value)} placeholder="0" inputMode="decimal" className="h-9 text-xs pl-8" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={handleSave}>
            Guardar presupuesto
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function BudgetCategoryFormDialog({
  open,
  onOpenChange,
  category,
  categories,
  months: windowMonths,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: BudgetCategory | null;
  categories: BudgetCategory[];
  months: { year: number; month: number; label: string }[];
  onSubmit: (data: { name: string; months: BudgetCategoryMonthEntry[] }) => void;
}) {
  const months = windowMonths;
  const [name, setName] = useState("");
  const [values, setValues] = useState<string[]>(() => months.map(() => ""));
  const [nameErr, setNameErr] = useState(false);
  const [currencies, setCurrencies] = useState<AmountCurrency[]>(() => months.map(() => "usd"));
  const rates = useDollarRates();
  const changeCurrency = (idx: number, c: AmountCurrency, rate: number) => {
    if ((currencies[idx] || "usd") === c) return;
    setCurrencies((cs) => cs.map((x, i) => (i === idx ? c : x)));
    setValues((v) => v.map((x, i) => (i === idx ? convertAmountText(x || "", c, rate) : x)));
  };

  useEffect(() => {
    if (!open) return;
    setCurrencies(months.map(() => "usd"));
    if (category) {
      setName(category.name);
      setValues(storedWindowValues(category, months));
    } else {
      setName("");
      setValues(months.map(() => ""));
    }
    setNameErr(false);
  }, [open, category, windowMonths]);

  // Al crear desde otro mes con el nombre de una categoría existente, se precargan los meses que
  // ya estaban guardados para que el promedio use esos mismos números.
  const nameMatch = !category && name.trim() ? categories.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase()) : undefined;
  useEffect(() => {
    if (!open || !nameMatch) return;
    const stored = storedWindowValues(nameMatch, months);
    setValues((v) => v.map((x, i) => x || stored[i]));
  }, [open, nameMatch?.id]);

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameErr(true);
      return;
    }
    const monthEntries: BudgetCategoryMonthEntry[] = months.map((m, idx) => ({ year: m.year, month: m.month, amount: parseMonthAmount(values[idx] || "", currencies[idx] || "usd", rates, m.year, m.month) }));
    onSubmit({ name: trimmed, months: monthEntries });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{category ? (months.length === 1 ? `${category.name} · ${months[0].label}` : "Editar categoría") : nameMatch ? `Cargar ${months.length === 1 ? months[0].label : "meses"} en ${nameMatch.name}` : "Nueva categoría"}</DialogTitle>
          <DialogDescription>
            {months.length === 1
              ? `Cargá cuánto gastaste en esta categoría en ${months[0].label}. El promedio se calcula con este mes y los 2 anteriores.`
              : "Cargá cuánto gastaste en esta categoría en esos 3 meses. El gráfico va a mostrar el promedio."}
          </DialogDescription>
        </DialogHeader>

        <MonthCurrencyPicker months={months} currencies={currencies} onChange={changeCurrency} />

        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-1.5 block" htmlFor="bcat-name">
              Nombre de la categoría
            </label>
            <Input id="bcat-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Comida, Transporte" maxLength={40} />
            {nameErr && <p className="text-xs text-destructive mt-1">Poné un nombre para la categoría.</p>}
            {/* Categorías ya creadas: elegir una carga sus montos de estos meses en ella (con lo que ya tenía guardado). */}
            {!category && categories.length > 0 && (
              <div className="mt-2">
                <span className="text-[11px] text-muted-foreground mb-1 block">O elegí una categoría existente</span>
                <div className="flex flex-wrap gap-1.5">
                  {categories.map((c, i) => {
                    const selected = nameMatch?.id === c.id;
                    const color = PALETTE[i % PALETTE.length];
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setName(c.name);
                          setNameErr(false);
                          setValues(storedWindowValues(c, months));
                        }}
                        className="rounded-full border-[1.5px] px-2.5 py-1 text-xs font-medium flex items-center gap-1.5 transition-colors"
                        style={{
                          borderColor: selected ? color : "hsl(var(--border))",
                          background: selected ? tint(color, 20) : undefined,
                        }}
                      >
                        <span className="h-2 w-2 rounded-sm shrink-0" style={{ background: color }} />
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <div>
            <span className="text-sm font-medium mb-1.5 block">{months.length === 1 ? "Monto del mes" : "Gasto por mes"}</span>
            <div className={`grid gap-2 ${months.length === 1 ? "grid-cols-1" : "grid-cols-3"}`}>
              {months.map((m, idx) => (
                <div key={idx}>
                  {months.length > 1 && <span className="text-[11px] text-muted-foreground mb-1 block capitalize truncate">{m.label}</span>}
                  <div className="relative">
                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">{(currencies[idx] || "usd") === "usd" ? "US$" : "$"}</span>
                    <Input
                      value={values[idx]}
                      onChange={(e) => setValues((v) => v.map((x, i) => (i === idx ? e.target.value : x)))}
                      placeholder="0"
                      inputMode="decimal"
                      className="h-9 text-xs pl-8"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={handleSave}>
            Guardar categoría
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function BudgetCalendarDialog({
  quarters,
  open,
  onOpenChange,
  onEditMonth,
}: {
  quarters: BudgetQuarter[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEditMonth: (year: number, month: number) => void;
}) {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [selMonth, setSelMonth] = useState<number | null>(null);

  useEffect(() => {
    if (open) {
      setYear(new Date().getFullYear());
      setSelMonth(null);
    }
  }, [open]);

  const entries = budgetMonthEntryMap(quarters);
  const entryFor = (m: number) => {
    const e = entries.get(`${year}-${m}`);
    return e && !budgetEntryEmpty(e) ? e : undefined;
  };
  const selMonthEntry = selMonth !== null ? entryFor(selMonth) : undefined;
  // Promedio del mes elegido: ese mes y los 2 anteriores (solo los que están cargados).
  const selWindow = selMonth !== null ? budgetWindow(entries, year, selMonth) : [];
  const selWindowKeys = new Set(selWindow.map((m) => `${m.year}-${m.month}`));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Calendario de presupuesto</DialogTitle>
          <DialogDescription>Tocá un mes para ver lo cargado y su promedio con los 2 meses anteriores, o para cargarlo y editarlo</DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between mb-1">
          <button
            onClick={() => {
              setYear((y) => y - 1);
              setSelMonth(null);
            }}
            className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-display font-medium text-sm">{year}</span>
          <button
            onClick={() => {
              setYear((y) => y + 1);
              setSelMonth(null);
            }}
            className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {MONTH_NAMES.map((name, m) => {
            const entry = entryFor(m);
            const color = PALETTE[0];
            const isSel = selMonth === m;
            const inWindow = selWindowKeys.has(`${year}-${m}`);
            return (
              <button
                key={m}
                onClick={() => setSelMonth(m)}
                className="rounded-xl border-[1.5px] py-3 text-sm font-medium flex flex-col items-center gap-1"
                style={{
                  background: entry ? tint(color, isSel ? 34 : inWindow ? 28 : 18) : "hsl(var(--muted) / 0.4)",
                  borderColor: entry ? color : "transparent",
                  outline: isSel ? "2px solid hsl(var(--foreground))" : inWindow ? `2px solid ${color}` : undefined,
                  outlineOffset: isSel || inWindow ? "-2px" : undefined,
                }}
              >
                {name}
                {entry ? (
                  <span className="flex items-center gap-0.5">
                    {BUDGET_CATEGORIES.filter((cat) => entry[cat.key]).map((cat) => (
                      <span key={cat.key} className="h-1.5 w-1.5 rounded-full" style={{ background: cat.color }} />
                    ))}
                  </span>
                ) : (
                  <span className="text-[11px] text-muted-foreground">—</span>
                )}
              </button>
            );
          })}
        </div>

        {selMonth !== null && (
          <div className="mt-3 space-y-2">
            {selMonthEntry ? (
              <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-2">
                <div className="text-sm font-semibold">Cargado en {MONTH_NAMES[selMonth]}</div>
                {BUDGET_CATEGORIES.map((cat) => (
                  <div key={cat.key} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span className="h-2 w-2 rounded-sm shrink-0" style={{ background: cat.color }} />
                      {cat.label}
                    </span>
                    <span className="font-semibold"><Money usd={selMonthEntry[cat.key]} year={year} month={selMonth} /></span>
                  </div>
                ))}
                <Button type="button" size="sm" variant="outline" className="w-full mt-1" onClick={() => onEditMonth(year, selMonth)}>
                  <Pencil className="h-3.5 w-3.5" /> Editar {MONTH_NAMES[selMonth]}
                </Button>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border p-3 text-center space-y-2">
                <div className="text-sm text-muted-foreground">Sin presupuesto cargado para {MONTH_NAMES[selMonth]}.</div>
                <Button type="button" size="sm" onClick={() => onEditMonth(year, selMonth)}>
                  <Plus className="h-3.5 w-3.5" /> Cargar presupuesto
                </Button>
              </div>
            )}
            {selWindow.length > 0 && (
              <div className="rounded-xl border border-border p-3 space-y-2">
                <div className="text-sm font-semibold">Promedio de 3 meses</div>
                <div className="text-xs text-muted-foreground">Con lo cargado en: {selWindow.map((m) => MONTH_NAMES[m.month]).join(", ")}</div>
                {BUDGET_CATEGORIES.map((cat) => (
                  <div key={cat.key} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span className="h-2 w-2 rounded-sm shrink-0" style={{ background: cat.color }} />
                      {cat.label}
                    </span>
                    <span className="font-semibold"><Money usd={budgetWindowAvg(selWindow, cat.key)} /></span>
                  </div>
                ))}
                <div className="flex items-center justify-between text-sm pt-2 border-t border-border">
                  <span className="text-muted-foreground">Presupuesto total</span>
                  <span className="font-semibold"><Money usd={budgetWindowTotal(selWindow)} /></span>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface BudgetCategoryMonthHit<T extends MonthlyItem> {
  category: T;
  color: string;
  amount: number;
}

const CATEGORIES_CALENDAR_TEXT = {
  title: "Calendario de categorías",
  description: "Meses con gasto cargado por categoría · tocá cualquier mes para agregar o editar",
  empty: "Sin categorías cargadas para",
  add: "Agregar categoría",
};

// Detalle de un mes en el calendario de categorías: aparecen todas las categorías ya creadas y
// solo hay que anotar lo gastado ese mes en cada una (se guarda al salir del campo o con Enter).
function CategoryMonthEditor<T extends MonthlyItem>({
  categories,
  year,
  month,
  colorFor,
  windowFor,
  avgFor,
  onSave,
}: {
  categories: T[];
  year: number;
  month: number;
  colorFor: (category: T, index: number) => string;
  windowFor: (category: T, year: number, month: number) => BudgetCategoryMonthEntry[];
  avgFor: (category: T, year: number, month: number) => number;
  onSave: (category: T, entry: BudgetCategoryMonthEntry) => void;
}) {
  const rates = useDollarRates();
  const rate = exactDollarRate(rates, year, month);
  const [currency, setCurrency] = useState<AmountCurrency>("usd");
  const stored = (c: T) => {
    const amount = findMonthEntry(c, year, month)?.amount;
    return amount ? moneyFormatter.format(amount) : "";
  };
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(categories.map((c) => [c.id, stored(c)])));

  // Cuando llega lo guardado desde el servidor, se refrescan los campos que estaban en dólares.
  const sig = categories.map((c) => `${c.id}:${findMonthEntry(c, year, month)?.amount || 0}`).join("|");
  useEffect(() => {
    if (currency === "usd") setValues(Object.fromEntries(categories.map((c) => [c.id, stored(c)])));
  }, [sig]);

  const changeCurrency = (c: AmountCurrency) => {
    if (c === currency || rate === null) return;
    setCurrency(c);
    setValues((v) => Object.fromEntries(Object.entries(v).map(([id, text]) => [id, convertAmountText(text, c, rate)])));
  };

  const save = (c: T) => {
    const amount = parseMonthAmount(values[c.id] || "", currency, rates, year, month);
    const prev = findMonthEntry(c, year, month)?.amount || 0;
    if (Math.round(amount * 100) === Math.round(prev * 100)) return;
    onSave(c, { year, month, amount });
  };

  const total = categories.reduce((a, c) => a + avgFor(c, year, month), 0);

  return (
    <div className="space-y-2">
      {rate !== null && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">Cargar en (con el dólar de {MONTH_NAMES[month]})</span>
          <CurrencyToggle currency={currency} onChange={changeCurrency} />
        </div>
      )}
      {categories.map((c, i) => {
        const color = colorFor(c, i);
        const win = windowFor(c, year, month);
        return (
          <div key={c.id} className="rounded-xl border border-border bg-muted/40 p-3 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: color }} />
              <span className="flex-1 min-w-0 truncate text-sm font-semibold">{c.name}</span>
              <div className="relative w-28 shrink-0">
                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">{currency === "usd" ? "US$" : "$"}</span>
                <Input
                  value={values[c.id] ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, [c.id]: e.target.value }))}
                  onBlur={() => save(c)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  }}
                  placeholder="0"
                  inputMode="decimal"
                  className="h-8 text-xs pl-8 text-right"
                />
              </div>
            </div>
            {win.length > 0 && (
              <div className="flex items-center justify-between text-xs pl-[18px]">
                <span className="text-muted-foreground">Promedio de 3 meses ({win.map((m) => MONTH_NAMES[m.month]).join(", ")})</span>
                <span className="font-semibold"><Money usd={avgFor(c, year, month)} /></span>
              </div>
            )}
          </div>
        );
      })}
      {total > 0 && (
        <div className="flex items-center justify-between text-sm px-1">
          <span className="text-muted-foreground">Total promedio</span>
          <span className="font-semibold"><Money usd={total} /></span>
        </div>
      )}
    </div>
  );
}

// Calendario anual de ítems con 3 meses cargados (categorías de presupuesto o fuentes de
// ingreso). Los textos y el color de cada ítem son configurables para reusarlo en los dos gráficos.
function BudgetCategoriesCalendarDialog<T extends MonthlyItem>({
  categories,
  open,
  onOpenChange,
  onEditCategory,
  onCreateForMonth,
  colorFor = (_c, i) => PALETTE[i % PALETTE.length],
  text = CATEGORIES_CALENDAR_TEXT,
  windowFor = (c, y, m) => windowEntries(c, y, m).filter((e) => findMonthEntry(c, e.year, e.month)),
  avgFor = windowAvg,
  onSaveMonthAmount,
}: {
  categories: T[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEditCategory: (category: T, year: number, month: number) => void;
  onCreateForMonth: (year: number, month: number) => void;
  // Si se pasa, el detalle del mes lista todos los ítems con un campo para anotar el monto de ese mes.
  onSaveMonthAmount?: (category: T, entry: BudgetCategoryMonthEntry) => void;
  colorFor?: (category: T, index: number) => string;
  text?: typeof CATEGORIES_CALENDAR_TEXT;
  // Meses y promedio a mostrar para un ítem al elegir un mes (por defecto, la ventana de 3 meses que termina en el mes elegido).
  windowFor?: (category: T, year: number, month: number) => BudgetCategoryMonthEntry[];
  avgFor?: (category: T, year: number, month: number) => number;
}) {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [selMonth, setSelMonth] = useState<number | null>(null);

  useEffect(() => {
    if (open) {
      setYear(new Date().getFullYear());
      setSelMonth(null);
    }
  }, [open]);

  const monthMap = new Map<string, BudgetCategoryMonthHit<T>[]>();
  categories.forEach((c, i) => {
    const color = colorFor(c, i);
    c.months.forEach((m) => {
      if (!m.amount) return;
      const key = `${m.year}-${m.month}`;
      const arr = monthMap.get(key) || [];
      arr.push({ category: c, color, amount: m.amount });
      monthMap.set(key, arr);
    });
  });

  const selEntries = selMonth !== null ? monthMap.get(`${year}-${selMonth}`) || [] : [];
  const selTotal = selMonth !== null ? selEntries.reduce((a, e) => a + avgFor(e.category, year, selMonth), 0) : 0;
  const selCategoryIds = new Set(selEntries.map((e) => e.category.id));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{text.title}</DialogTitle>
          <DialogDescription>{text.description}</DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between mb-1">
          <button
            onClick={() => {
              setYear((y) => y - 1);
              setSelMonth(null);
            }}
            className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-display font-medium text-sm">{year}</span>
          <button
            onClick={() => {
              setYear((y) => y + 1);
              setSelMonth(null);
            }}
            className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {MONTH_NAMES.map((name, m) => {
            const entries = monthMap.get(`${year}-${m}`) || [];
            const has = entries.length > 0;
            const singleColor = entries.length === 1 ? entries[0].color : undefined;
            const matching = entries.filter((e) => selCategoryIds.has(e.category.id));
            const inSelectedGroup = matching.length > 0;
            const highlightColor = matching.length === 1 ? matching[0].color : undefined;
            return (
              <button
                key={m}
                onClick={() => setSelMonth(m)}
                className="rounded-xl border-[1.5px] py-3 text-sm font-medium flex flex-col items-center gap-1.5"
                style={{
                  background: singleColor ? tint(singleColor, inSelectedGroup ? 34 : 22) : has ? "hsl(var(--muted) / 0.6)" : "hsl(var(--muted) / 0.4)",
                  borderColor: singleColor || "transparent",
                  outline: inSelectedGroup ? `2px solid ${highlightColor || "hsl(var(--foreground))"}` : !has && selMonth === m ? "2px solid hsl(var(--foreground))" : undefined,
                  outlineOffset: inSelectedGroup || (!has && selMonth === m) ? "-2px" : undefined,
                }}
              >
                {name}
                {has ? (
                  <span className="flex items-center gap-0.5">
                    {entries.slice(0, 4).map((e, i) => (
                      <span key={i} className="h-1.5 w-1.5 rounded-full" style={{ background: e.color }} />
                    ))}
                  </span>
                ) : (
                  <span className="text-[11px] text-muted-foreground">—</span>
                )}
              </button>
            );
          })}
        </div>

        {selMonth !== null && onSaveMonthAmount && (
          <div className="mt-3 space-y-2">
            <CategoryMonthEditor
              key={`${year}-${selMonth}`}
              categories={categories}
              year={year}
              month={selMonth}
              colorFor={colorFor}
              windowFor={windowFor}
              avgFor={avgFor}
              onSave={onSaveMonthAmount}
            />
            <Button type="button" size="sm" variant="ghost" className="w-full" onClick={() => onCreateForMonth(year, selMonth)}>
              <Plus className="h-3.5 w-3.5" /> {text.add}
            </Button>
          </div>
        )}
        {selMonth !== null && !onSaveMonthAmount && (
          <div className="mt-3 space-y-2">
            {selEntries.map((e, i) => (
              <div key={i} className="rounded-xl border border-border bg-muted/40 p-3 space-y-1.5">
                <div className="flex items-center gap-1.5 text-sm font-semibold">
                  <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: e.color }} />
                  {e.category.name}
                </div>
                <div className="flex items-center justify-between text-sm pt-1 border-t border-border/60">
                  <span className="text-muted-foreground">Registrado en {MONTH_NAMES[selMonth]}</span>
                  <span className="font-semibold"><Money usd={e.amount} year={year} month={selMonth} /></span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">
                    Promedio de 3 meses
                    <span className="block text-[11px]">({windowFor(e.category, year, selMonth).map((m) => MONTH_NAMES[m.month]).join(", ")})</span>
                  </span>
                  <span className="font-semibold"><Money usd={avgFor(e.category, year, selMonth)} /></span>
                </div>
                <Button type="button" size="sm" variant="outline" className="w-full mt-1" onClick={() => onEditCategory(e.category, year, selMonth)}>
                  <Pencil className="h-3.5 w-3.5" /> Editar {MONTH_NAMES[selMonth]}
                </Button>
              </div>
            ))}
            {selEntries.length > 1 && (
              <div className="flex items-center justify-between text-sm px-1">
                <span className="text-muted-foreground">Total promedio</span>
                <span className="font-semibold"><Money usd={selTotal} /></span>
              </div>
            )}
            {selEntries.length === 0 && (
              <div className="text-sm text-muted-foreground text-center py-2">{text.empty} {MONTH_NAMES[selMonth]}.</div>
            )}
            <Button type="button" size="sm" variant="ghost" className="w-full" onClick={() => onCreateForMonth(year, selMonth)}>
              <Plus className="h-3.5 w-3.5" /> {text.add}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------- dashboard side: income ----------

const INCOME_CALENDAR_TEXT: typeof CATEGORIES_CALENDAR_TEXT = {
  title: "Calendario de ingresos",
  description: "Meses con ingresos cargados · azul = activo, verde = pasivo · tocá cualquier mes para agregar o editar",
  empty: "Sin ingresos cargados para",
  add: "Agregar ingreso",
};

function IncomeCard({
  sources,
  onOpenDetail,
  onOpenCalendar,
}: {
  sources: IncomeSource[];
  onOpenDetail: () => void;
  onOpenCalendar: () => void;
}) {
  const chartPress = useLongPress(onOpenDetail, () => {});
  const groups = INCOME_KINDS.map((k) => {
    const items = sources.filter((s) => s.kind === k.key).map((s) => ({ source: s, avg: categoryAvg(s) }));
    return { ...k, items, total: items.reduce((a, i) => a + i.avg, 0) };
  });
  const data = groups.filter((g) => g.total > 0).map((g) => ({ name: g.label, value: g.total, color: g.color }));
  const total = groups.reduce((a, g) => a + g.total, 0);

  return (
    <div className="rounded-2xl border border-border bg-card p-4 relative">
      {sources.length > 0 && (
        <button
          onClick={onOpenCalendar}
          title="Calendario anual"
          className="absolute top-4 right-4 h-7 w-7 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center z-10"
        >
          <CalendarRange className="h-3.5 w-3.5" />
        </button>
      )}

      <BudgetPieSlide
        title="Ingresos"
        hint="Mantené presionado el gráfico para ver el detalle"
        data={data}
        total={total}
        totalLabel="promedio / mes"
        emptyText="Todavía no cargaste ingresos. Mantené presionado acá para empezar."
        chartLongPress={chartPress}
      />

      {total > 0 && (
        <div className="flex flex-col gap-2 mt-3 pt-3 border-t border-border/60">
          {groups
            .filter((g) => g.items.length > 0)
            .map((g) => (
              <div key={g.key}>
                <div className="flex items-center justify-between text-xs uppercase tracking-wide text-muted-foreground mb-1">
                  <span>{g.short}s</span>
                  <span>{Math.round((g.total / total) * 100)}% del total</span>
                </div>
                {g.items.map(({ source, avg }) => (
                  <div key={source.id} className="flex items-center gap-2 text-sm pl-1">
                    <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: g.color }} />
                    <span className="flex-1 min-w-0 truncate text-muted-foreground">{source.name}</span>
                    <span className="font-medium"><Money usd={avg} /></span>
                  </div>
                ))}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

function IncomeDetailDialog({
  sources,
  open,
  onOpenChange,
  onAdd,
  onEdit,
  onDelete,
  onUpdateMonths,
}: {
  sources: IncomeSource[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: () => void;
  onEdit: (source: IncomeSource) => void;
  onDelete: (source: IncomeSource) => void;
  onUpdateMonths: (source: IncomeSource, months: BudgetCategoryMonthEntry[]) => void;
}) {
  const titleLongPress = useLongPress(onAdd, () => {});
  const total = sources.reduce((a, s) => a + categoryAvg(s), 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="cursor-pointer select-none inline-block" {...titleLongPress}>
            Ingresos
          </DialogTitle>
          <DialogDescription>Mantené presionado el título para agregar un ingreso nuevo · mantené presionado un ingreso para editarlo o eliminarlo</DialogDescription>
        </DialogHeader>

        {sources.length === 0 ? (
          <div className="text-sm text-muted-foreground text-center py-8">Todavía no cargaste ingresos.</div>
        ) : (
          <>
            <div className="flex items-center justify-between text-sm pb-2 border-b border-border">
              <span className="text-muted-foreground">Promedio total</span>
              <span className="font-semibold"><Money usd={total} /></span>
            </div>
            {INCOME_KINDS.map((k) => {
              const items = sources.filter((s) => s.kind === k.key);
              if (!items.length) return null;
              const kindTotal = items.reduce((a, s) => a + categoryAvg(s), 0);
              return (
                <div key={k.key} className="space-y-2">
                  <div className="flex items-center justify-between text-xs uppercase tracking-wide text-muted-foreground px-0.5">
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-sm shrink-0" style={{ background: k.color }} />
                      {k.label}
                    </span>
                    <Money usd={kindTotal} />
                  </div>
                  {items.map((s) => (
                    <BudgetCategoryRow
                      key={s.id}
                      category={{ ...s, months: latestWindow(s) }}
                      avg={categoryAvg(s)}
                      color={k.color}
                      renameLabel="Editar"
                      onRename={() => onEdit(s)}
                      onDelete={() => onDelete(s)}
                      onUpdateMonths={(months) => onUpdateMonths(s, months)}
                    />
                  ))}
                </div>
              );
            })}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function IncomeFormDialog({
  open,
  onOpenChange,
  source,
  sources,
  months: windowMonths,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source: IncomeSource | null;
  sources: IncomeSource[];
  months: { year: number; month: number; label: string }[];
  onSubmit: (data: { name: string; kind: IncomeSourceKind; months: BudgetCategoryMonthEntry[] }) => void;
}) {
  const months = windowMonths;
  const [name, setName] = useState("");
  const [kind, setKind] = useState<IncomeSourceKind>("activo");
  const [values, setValues] = useState<string[]>(() => months.map(() => ""));
  const [nameErr, setNameErr] = useState(false);
  const [currencies, setCurrencies] = useState<AmountCurrency[]>(() => months.map(() => "usd"));
  const rates = useDollarRates();
  const changeCurrency = (idx: number, c: AmountCurrency, rate: number) => {
    if ((currencies[idx] || "usd") === c) return;
    setCurrencies((cs) => cs.map((x, i) => (i === idx ? c : x)));
    setValues((v) => v.map((x, i) => (i === idx ? convertAmountText(x || "", c, rate) : x)));
  };
  const storedValues = (s: IncomeSource) =>
    months.map((m) => {
      const amount = findMonthEntry(s, m.year, m.month)?.amount;
      return amount ? moneyFormatter.format(amount) : "";
    });

  useEffect(() => {
    if (!open) return;
    setCurrencies(months.map(() => "usd"));
    if (source) {
      setName(source.name);
      setKind(source.kind === "pasivo" ? "pasivo" : "activo");
      setValues(storedValues(source));
    } else {
      setName("");
      setKind("activo");
      setValues(months.map(() => ""));
    }
    setNameErr(false);
  }, [open, source, windowMonths]);

  // Al crear desde otro mes con el nombre de un ingreso existente, se precargan los meses que ya
  // estaban guardados para que el promedio use esos mismos números.
  const nameMatch = !source ? sources.find((s) => s.name.trim().toLowerCase() === name.trim().toLowerCase() && name.trim()) : undefined;
  useEffect(() => {
    if (!open || !nameMatch) return;
    const stored = storedValues(nameMatch);
    setValues((v) => v.map((x, i) => x || stored[i]));
    setKind(nameMatch.kind === "pasivo" ? "pasivo" : "activo");
  }, [open, nameMatch?.id]);

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameErr(true);
      return;
    }
    const monthEntries: BudgetCategoryMonthEntry[] = months.map((m, idx) => ({ year: m.year, month: m.month, amount: parseMonthAmount(values[idx] || "", currencies[idx] || "usd", rates, m.year, m.month) }));
    onSubmit({ name: trimmed, kind, months: monthEntries });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{source ? (months.length === 1 ? `${source.name} · ${months[0].label}` : "Editar ingreso") : "Nuevo ingreso"}</DialogTitle>
          <DialogDescription>
            {months.length === 1
              ? `Cargá cuánto cobraste por este ingreso en ${months[0].label}. El promedio se calcula con este mes y los 2 anteriores.`
              : "Cargá cuánto cobraste por este ingreso en esos 3 meses. El gráfico va a mostrar el promedio."}
          </DialogDescription>
        </DialogHeader>

        <MonthCurrencyPicker months={months} currencies={currencies} onChange={changeCurrency} />

        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-1.5 block" htmlFor="income-name">
              Nombre del ingreso
            </label>
            <Input id="income-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Sueldo, Alquiler, Dividendos" maxLength={40} />
            {nameErr && <p className="text-xs text-destructive mt-1">Poné un nombre para el ingreso.</p>}
          </div>
          <div>
            <span className="text-sm font-medium mb-1.5 block">Tipo</span>
            <div className="grid grid-cols-2 gap-2">
              {INCOME_KINDS.map((k) => (
                <button
                  key={k.key}
                  type="button"
                  onClick={() => setKind(k.key)}
                  className="rounded-lg border-[1.5px] py-2 text-sm font-medium flex items-center justify-center gap-1.5 transition-colors"
                  style={{
                    borderColor: kind === k.key ? k.color : "hsl(var(--border))",
                    background: kind === k.key ? tint(k.color, 20) : undefined,
                  }}
                >
                  <span className="h-2 w-2 rounded-sm shrink-0" style={{ background: k.color }} />
                  {k.short}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="text-sm font-medium mb-1.5 block">{months.length === 1 ? "Monto del mes" : "Ingreso por mes"}</span>
            <div className={`grid gap-2 ${months.length === 1 ? "grid-cols-1" : "grid-cols-3"}`}>
              {months.map((m, idx) => (
                <div key={idx}>
                  {months.length > 1 && <span className="text-[11px] text-muted-foreground mb-1 block capitalize truncate">{m.label}</span>}
                  <div className="relative">
                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">{(currencies[idx] || "usd") === "usd" ? "US$" : "$"}</span>
                    <Input
                      value={values[idx]}
                      onChange={(e) => setValues((v) => v.map((x, i) => (i === idx ? e.target.value : x)))}
                      placeholder="0"
                      inputMode="decimal"
                      className="h-9 text-xs pl-8"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={handleSave}>
            Guardar ingreso
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- importar con IA ----------

// Lo que devuelve /api/finance/ai-import: los movimientos del archivo ya sumados por mes, en la
// moneda del archivo (sin convertir).
interface AiImportMonth {
  year: number;
  month: number; // 0-11
  fixed: number;
  variable: number;
  savings: number;
  savingsItems: { name: string; amount: number }[];
  categories: { name: string; amount: number }[];
  incomes: { name: string; kind: IncomeSourceKind; amount: number }[];
  transactionCount: number;
}
interface AiImportResult {
  currency: "ARS" | "USD";
  months: AiImportMonth[];
  notes: string;
}
// Lo que se guarda: montos ya en dólares, más la cotización usada si el mes no tenía una.
interface AiImportApply {
  months: AiImportMonth[];
  newRates: { year: number; month: number; rate: number }[];
  // Ahorros del archivo que el usuario eligió sumar a una meta (en dólares), como aporte de ese mes.
  // holdingId = instrumento de la meta elegido ("" = el que ya tenía ese mes, o el primero).
  goalSavings: { goalId: string; holdingId: string; year: number; month: number; amount: number }[];
}

// Nombres comparados sin mayúsculas, tildes ni espacios de más.
function normName(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

// Carga el aporte de un mes en una meta, igual que la línea de tiempo mensual: guarda el monto del
// mes en monthlyProgress y mueve el saldo del instrumento por la diferencia con lo que ya había ese
// mes (así importar dos veces el mismo mes no duplica la plata).
// Si se elige otro instrumento que el que tenía ese mes, se saca de aquel y se pone en el nuevo.
function applyMonthlyToGoal(
  goal: FinancialGoal,
  year: number,
  month: number,
  amount: number,
  holdingId = "",
): Pick<FinancialGoal, "monthlyProgress" | "holdings" | "history"> {
  const existing = Array.isArray(goal.monthlyProgress) ? goal.monthlyProgress : [];
  const idx = existing.findIndex((e) => e.year === year && e.month === month);
  const prev = idx >= 0 ? existing[idx] : null;
  let holdings = [...(goal.holdings || [])];
  // Cargas viejas sin instrumento guardado se habían sumado al primero.
  const prevHolding = prev?.amount ? holdings.find((h) => h.id === prev.holdingId) || holdings[0] : undefined;
  let target = holdings.find((h) => h.id === holdingId) || prevHolding || holdings[0];
  if (!target) {
    target = { id: genId(), instrument: "Aportes mensuales", broker: "", amount: 0 };
    holdings = [target];
  }
  const to = target;
  const monthlyProgress = [...existing];
  const entry: FinancialGoalMonthlyEntry = { year, month, amount, holdingId: to.id };
  if (idx >= 0) monthlyProgress[idx] = entry;
  else monthlyProgress.push(entry);
  const history = [...(goal.history || [])];
  const note = `Mes ${monthLabel(year, month)} (importado)`;
  const adjust = (h: Holding, by: number) => {
    if (!by) return;
    holdings = holdings.map((x) => (x.id === h.id ? { ...x, amount: Math.max(0, (x.amount || 0) + by) } : x));
    history.push({ id: genId(), amount: by, date: Date.now(), note, inst: h.instrument, holdingId: h.id });
  };
  if (prevHolding && prevHolding.id !== to.id) {
    adjust(prevHolding, -(prev?.amount || 0));
    adjust(to, amount);
  } else {
    adjust(to, amount - (prev?.amount || 0));
  }
  return { monthlyProgress, holdings, history };
}

function AiImportDialog({
  open,
  onOpenChange,
  goals,
  incomeSources,
  onApply,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goals: FinancialGoal[];
  incomeSources: IncomeSource[];
  onApply: (data: AiImportApply) => void;
}) {
  const rates = useDollarRates();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AiImportResult | null>(null);
  const [included, setIncluded] = useState<boolean[]>([]);
  // Cotización escrita a mano para cada mes (null = usar la del calendario del dólar, que se lee en
  // vivo: si la anotás o la cambiás en el calendario con esta vista abierta, se actualiza sola).
  const [rateOverrides, setRateOverrides] = useState<(string | null)[]>([]);
  // Meta elegida para cada ahorro del archivo ("mes-nombre" -> id de meta, "" = no sumar a ninguna).
  const [savingGoal, setSavingGoal] = useState<Record<string, string>>({});
  const savingKey = (m: { year: number; month: number }, name: string) => `${m.year}-${m.month}-${name}`;
  // Instrumento de la meta elegido para cada ahorro ("" = automático).
  const [savingHolding, setSavingHolding] = useState<Record<string, string>>({});
  // Fuente de ingreso a la que se suma cada ingreso del archivo (id de una existente, o "new" = crear
  // una nueva con el nombre del archivo).
  const [incomeTarget, setIncomeTarget] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setFileName("");
    setLoading(false);
    setError("");
    setResult(null);
  }, [open]);

  const handleFile = async (file: File) => {
    setFileName(file.name);
    setError("");
    setResult(null);
    setLoading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/finance/ai-import", { method: "POST", body: form });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.message || "No se pudo procesar el archivo.");
      const data = body as AiImportResult;
      setResult(data);
      setIncluded(data.months.map(() => true));
      const choices: Record<string, string> = {};
      data.months.forEach((m) =>
        (m.savingsItems || []).forEach((it) => {
          choices[savingKey(m, it.name)] = goals.find((g) => normName(g.name) === normName(it.name))?.id || "";
        }),
      );
      setSavingGoal(choices);
      setSavingHolding({});
      const incomeChoices: Record<string, string> = {};
      data.months.forEach((m) =>
        m.incomes.forEach((s) => {
          incomeChoices[savingKey(m, s.name)] = incomeSources.find((x) => normName(x.name) === normName(s.name))?.id || "new";
        }),
      );
      setIncomeTarget(incomeChoices);
      setRateOverrides(data.months.map(() => null));
    } catch (e: any) {
      setError(e?.message || "No se pudo procesar el archivo.");
    } finally {
      setLoading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const isArs = result?.currency === "ARS";
  // Promedio de los precios anotados en el calendario para el mes del archivo (null si no hay).
  const calendarRate = (idx: number) => (result ? exactDollarRate(rates, result.months[idx].year, result.months[idx].month) : null);
  const rateFor = (idx: number) => {
    const typed = rateOverrides[idx];
    return typed !== null && typed !== undefined ? parseMoney(typed) : calendarRate(idx) || 0;
  };
  const rateText = (idx: number) => {
    const typed = rateOverrides[idx];
    if (typed !== null && typed !== undefined) return typed;
    const cal = calendarRate(idx);
    return cal ? rateFormatter.format(cal) : "";
  };
  const monthsMissingRate = result && isArs ? result.months.filter((_, i) => included[i] && !rateFor(i)) : [];
  const missingRate = monthsMissingRate.length > 0;
  const anyIncluded = included.some(Boolean);

  const handleApply = () => {
    if (!result || missingRate || !anyIncluded) return;
    const months: AiImportMonth[] = [];
    const newRates: AiImportApply["newRates"] = [];
    const goalSavings: AiImportApply["goalSavings"] = [];
    result.months.forEach((m, i) => {
      if (!included[i]) return;
      const rate = isArs ? rateFor(i) : 1;
      const usd = (n: number) => Math.round((n / rate) * 100) / 100;
      (m.savingsItems || []).forEach((it) => {
        const goalId = savingGoal[savingKey(m, it.name)];
        if (!goalId) return;
        const holdingId = savingHolding[savingKey(m, it.name)] || "";
        // La meta guarda un aporte por mes: varios ahorros del mismo mes a la misma meta se suman.
        const same = goalSavings.find((g) => g.goalId === goalId && g.year === m.year && g.month === m.month);
        if (same) same.amount = Math.round((same.amount + usd(it.amount)) * 100) / 100;
        else goalSavings.push({ goalId, holdingId, year: m.year, month: m.month, amount: usd(it.amount) });
      });
      months.push({
        ...m,
        fixed: usd(m.fixed),
        variable: usd(m.variable),
        savings: usd(m.savings),
        savingsItems: m.savingsItems.map((it) => ({ ...it, amount: usd(it.amount) })),
        categories: m.categories.map((c) => ({ ...c, amount: usd(c.amount) })),
        // Ingresos asignados a una fuente existente toman su nombre y tipo, así se suman a esa fuente.
        incomes: m.incomes.map((s) => {
          const target = incomeSources.find((x) => x.id === incomeTarget[savingKey(m, s.name)]);
          return { name: target ? target.name : s.name, kind: target ? (target.kind as IncomeSourceKind) : s.kind, amount: usd(s.amount) };
        }),
      });
      if (isArs && exactDollarRate(rates, m.year, m.month) === null) newRates.push({ year: m.year, month: m.month, rate });
    });
    onApply({ months, newRates, goalSavings });
  };

  const fmt = (n: number) => (isArs ? money(n) : moneyUsd(n));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" /> Importar con IA
          </DialogTitle>
          <DialogDescription>
            Subí el reporte de tus cuentas (PDF, Excel o CSV). La IA lee cada movimiento y completa gastos fijos, variables, ahorro, categorías e
            ingresos de cada mes. Antes de guardar vas a ver lo que encontró.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.xlsx,.csv,.tsv,.txt,application/pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
        />
        <button
          type="button"
          disabled={loading}
          onClick={() => fileRef.current?.click()}
          className="w-full rounded-xl border-[1.5px] border-dashed border-border py-5 text-sm text-muted-foreground hover:bg-muted/50 transition-colors disabled:opacity-60 flex flex-col items-center gap-1.5"
        >
          {loading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Leyendo {fileName}… puede tardar un minuto</span>
            </>
          ) : (
            <>
              <Upload className="h-5 w-5" />
              <span>{fileName ? `Elegir otro archivo (${fileName})` : "Elegir archivo"}</span>
            </>
          )}
        </button>

        {error && <p className="text-sm text-destructive">{error}</p>}

        {result && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Montos del archivo en {isArs ? "pesos" : "dólares"}.
              {isArs && " Se pasan a dólares con la cotización de cada mes: el promedio de los precios anotados en el calendario del dólar. Si un mes no tiene, escribila y se guarda en el calendario."}
            </p>
            {result.notes && <p className="text-xs rounded-lg bg-muted px-3 py-2">{result.notes}</p>}

            {result.months.map((m, i) => (
              <div key={`${m.year}-${m.month}`} className={`rounded-xl border border-border p-3 space-y-2 ${included[i] ? "" : "opacity-50"}`}>
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 font-medium text-sm capitalize cursor-pointer">
                    <input type="checkbox" checked={!!included[i]} onChange={(e) => setIncluded((v) => v.map((x, j) => (j === i ? e.target.checked : x)))} />
                    {monthLabel(m.year, m.month)} {m.year}
                    <span className="text-xs text-muted-foreground font-normal normal-case">· {m.transactionCount} movimientos</span>
                  </label>
                  {isArs && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-muted-foreground">Dólar</span>
                      <Input
                        value={rateText(i)}
                        onChange={(e) => setRateOverrides((v) => v.map((x, j) => (j === i ? e.target.value : x)))}
                        placeholder="Cotización"
                        inputMode="decimal"
                        className="h-7 w-24 text-xs"
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  {BUDGET_CATEGORIES.map((c) => (
                    <div key={c.key} className="rounded-lg bg-muted/60 px-2 py-1.5">
                      <div className="text-muted-foreground flex items-center gap-1">
                        <span className="h-2 w-2 rounded-sm" style={{ background: c.color }} />
                        {c.label}
                      </div>
                      <div className="font-medium mt-0.5">{fmt(m[c.key])}</div>
                    </div>
                  ))}
                </div>

                {isArs && exactDollarRate(rates, m.year, m.month) === null && (
                  <p className="text-[11px] text-muted-foreground">Este mes no tiene cotización en el calendario del dólar: anotala arriba.</p>
                )}

                {(m.savingsItems || []).length > 0 && (
                  <div className="text-xs space-y-1">
                    {m.savingsItems.map((it) => {
                      const key = savingKey(m, it.name);
                      const goal = goals.find((g) => g.id === savingGoal[key]);
                      return (
                        <div key={it.name} className="rounded-lg bg-muted/40 px-2 py-1.5 space-y-1">
                          <div className="flex justify-between gap-2">
                            <span className="truncate">Ahorro · {it.name}</span>
                            <span className="tabular-nums">{fmt(it.amount)}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-muted-foreground">Asignar a</span>
                            <select
                              value={savingGoal[key] || ""}
                              onChange={(e) => {
                                setSavingGoal((v) => ({ ...v, [key]: e.target.value }));
                                setSavingHolding((v) => ({ ...v, [key]: "" }));
                              }}
                              className="h-7 rounded-md border border-border bg-background px-1.5 text-xs"
                            >
                              <option value="">Ninguna meta (solo presupuesto)</option>
                              {goals.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {g.emoji} {g.name}
                                </option>
                              ))}
                            </select>
                            {goal && goal.holdings.length > 0 && (
                              <select
                                value={savingHolding[key] || ""}
                                onChange={(e) => setSavingHolding((v) => ({ ...v, [key]: e.target.value }))}
                                className="h-7 rounded-md border border-border bg-background px-1.5 text-xs"
                              >
                                <option value="">Instrumento: automático</option>
                                {goal.holdings.map((h) => (
                                  <option key={h.id} value={h.id}>
                                    {h.instrument}
                                    {h.broker ? ` (${h.broker})` : ""}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {m.categories.length > 0 && (
                  <details className="text-xs">
                    <summary className="cursor-pointer text-muted-foreground">{m.categories.length} categorías de gasto</summary>
                    <div className="mt-1.5 space-y-0.5">
                      {m.categories.map((c) => (
                        <div key={c.name} className="flex justify-between gap-2">
                          <span className="truncate">{c.name}</span>
                          <span className="tabular-nums">{fmt(c.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </details>
                )}

                {m.incomes.length > 0 && (
                  <div className="text-xs space-y-0.5">
                    {m.incomes.map((s) => {
                      const key = savingKey(m, s.name);
                      return (
                        <div key={s.name} className="rounded-lg bg-muted/40 px-2 py-1.5 space-y-1">
                          <div className="flex justify-between gap-2">
                            <span className="truncate">
                              <span className="h-2 w-2 rounded-sm inline-block mr-1.5" style={{ background: incomeKindColor(s.kind) }} />
                              Ingreso · {s.name}
                            </span>
                            <span className="tabular-nums">{fmt(s.amount)}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-muted-foreground">Sumar en</span>
                            <select
                              value={incomeTarget[key] || "new"}
                              onChange={(e) => setIncomeTarget((v) => ({ ...v, [key]: e.target.value }))}
                              className="h-7 rounded-md border border-border bg-background px-1.5 text-xs"
                            >
                              {incomeSources.map((x) => (
                                <option key={x.id} value={x.id}>
                                  {x.name} ({x.kind})
                                </option>
                              ))}
                              <option value="new">
                                Nuevo ingreso: {s.name} ({s.kind})
                              </option>
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}

            {missingRate && (
              <p className="text-xs text-destructive">
                Falta la cotización de {monthsMissingRate.map((m) => `${monthLabel(m.year, m.month)} ${m.year}`).join(", ")}: anotala en el calendario del
                dólar o escribila en el campo de ese mes.
              </p>
            )}
          </div>
        )}

        <div className="flex items-center gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          {result && (
            <Button type="button" onClick={handleApply} disabled={missingRate || !anyIncluded}>
              Guardar todo
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- chat de finanzas con IA ----------

// Cambio que la IA propone registrar. Nada se guarda hasta que el usuario toca "Confirmar".
interface ChatAction {
  type: "crear_meta" | "registrar_inversion" | "editar_meta";
  goal_name: string;
  emoji: string;
  target: number;
  target_date: string;
  instrument: string;
  broker: string;
  amount: number;
  currency: "USD" | "ARS";
  note: string;
}
type ChatActionItem = { action: ChatAction; status: "pending" | "done" | "dismissed"; error?: string };
type ChatMessage = { role: "user" | "model"; text: string; actions?: ChatActionItem[] };

const CHAT_SUGGESTIONS = [
  "¿En qué gasté más en los últimos meses?",
  "¿Cómo puedo ahorrar más?",
  "¿Voy bien con mis metas?",
  "Creá una meta para un viaje de US$3.000 para diciembre",
  "Invertí $200.000 en un plazo fijo para mi fondo de emergencia",
];

// Texto que describe una acción propuesta, con el equivalente en dólares si vino en pesos.
// Los montos en pesos del chat se convierten con el promedio anotado para el mes actual.
function currentMonthRate(rates: DollarRate[]): number | null {
  const now = new Date();
  return exactDollarRate(rates, now.getFullYear(), now.getMonth());
}

function describeChatAction(a: ChatAction, rates: DollarRate[]): string {
  const rate = currentMonthRate(rates);
  const amt = (n: number) => (a.currency === "ARS" ? `${money(n)}${rate ? ` (≈ ${moneyUsd(n / rate)})` : ""}` : moneyUsd(n));
  const where = [a.instrument, a.broker && `(${a.broker})`].filter(Boolean).join(" ");
  const date = a.target_date ? dmy(new Date(`${a.target_date}T12:00:00`).getTime()) : "";
  if (a.type === "crear_meta") {
    const parts = [`Crear meta ${a.emoji || "🎯"} ${a.goal_name}`];
    if (a.target > 0) parts.push(`objetivo ${amt(a.target)}`);
    if (date) parts.push(`para el ${date}`);
    if (a.amount > 0) parts.push(`saldo inicial ${amt(a.amount)}${where ? ` en ${where}` : ""}`);
    return parts.join(" · ");
  }
  if (a.type === "registrar_inversion") return `Registrar ${amt(a.amount)}${where ? ` en ${where}` : ""} · meta ${a.goal_name}`;
  const changes = [a.target > 0 && `objetivo → ${amt(a.target)}`, date && `fecha → ${date}`].filter(Boolean);
  return `Editar meta ${a.goal_name}: ${changes.join(", ")}`;
}

// Preguntas sobre el historial de finanzas, recomendaciones y registro de metas/inversiones. La
// conversación vive solo en esta pantalla (no se guarda); el servidor le agrega a la IA los datos de
// Metas financieras. Las acciones que propone la IA se guardan solo al confirmarlas.
function FinanceChatCard({ onConfirmAction }: { onConfirmAction: (action: ChatAction) => string | null }) {
  const rates = useDollarRates();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || loading) return;
    const next: ChatMessage[] = [...messages, { role: "user", text: question }];
    setMessages(next);
    setInput("");
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/finance/ai-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Solo los últimos 20 mensajes, para no mandar conversaciones enormes. A las respuestas se
        // les agrega qué acciones se confirmaron o descartaron, para que la IA lo sepa.
        body: JSON.stringify({
          messages: next.slice(-20).map((m) => ({
            role: m.role,
            text: m.actions?.length
              ? `${m.text}\n[Acciones propuestas: ${m.actions.map((it) => `${describeChatAction(it.action, rates)} (${it.status === "done" ? "confirmada" : it.status === "dismissed" ? "descartada" : "sin confirmar"})`).join("; ")}]`
              : m.text,
          })),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.message || "No se pudo responder.");
      const actions: ChatActionItem[] = (body.actions || []).map((action: ChatAction) => ({ action, status: "pending" }));
      setMessages((m) => [...m, { role: "model", text: body.reply, actions }]);
    } catch (e: any) {
      setError(e?.message || "No se pudo responder.");
      // Se saca la pregunta que falló y se devuelve al input para reintentar.
      setMessages((m) => m.slice(0, -1));
      setInput(question);
    } finally {
      setLoading(false);
    }
  };

  const resolveAction = (msgIdx: number, actionIdx: number, confirm: boolean) => {
    const item = messages[msgIdx]?.actions?.[actionIdx];
    if (!item || item.status !== "pending") return;
    const error = confirm ? onConfirmAction(item.action) : null;
    setMessages((ms) =>
      ms.map((m, i) =>
        i !== msgIdx
          ? m
          : {
              ...m,
              actions: m.actions?.map((it, j) =>
                j !== actionIdx ? it : error ? { ...it, error } : { ...it, error: undefined, status: confirm ? "done" : "dismissed" },
              ),
            },
      ),
    );
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <h3 className="font-display font-semibold">Preguntale a la IA</h3>
        </div>
        {messages.length > 0 && (
          <button type="button" onClick={() => setMessages([])} className="text-xs text-muted-foreground hover:text-foreground">
            Nueva conversación
          </button>
        )}
      </div>
      <p className="text-xs text-muted-foreground mt-0.5">Consultá tu historial, pedí recomendaciones o registrá metas e inversiones (vas a confirmar cada cambio).</p>

      {messages.length === 0 ? (
        <div className="flex flex-wrap gap-2 mt-3">
          {CHAT_SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={loading}
              onClick={() => send(s)}
              className="rounded-full border border-border px-3 py-1.5 text-xs hover:bg-muted transition-colors text-left"
            >
              {s}
            </button>
          ))}
        </div>
      ) : (
        <div ref={listRef} className="mt-3 max-h-96 overflow-y-auto minimal-scrollbar space-y-2 pr-1">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap ${
                  m.role === "user" ? "bg-primary text-primary-foreground rounded-br-sm" : "bg-muted rounded-bl-sm"
                }`}
              >
                {m.text}
                {m.actions?.map((it, j) => (
                  <div key={j} className="mt-2 rounded-xl border border-border bg-card text-foreground px-3 py-2 text-xs whitespace-normal">
                    <div className="font-medium">{describeChatAction(it.action, rates)}</div>
                    {it.error && <div className="text-destructive mt-1">{it.error}</div>}
                    {it.status === "pending" ? (
                      <div className="flex gap-2 mt-2">
                        <Button type="button" size="sm" className="h-7 text-xs" onClick={() => resolveAction(i, j, true)}>
                          <Check className="h-3.5 w-3.5 mr-1" /> Confirmar
                        </Button>
                        <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={() => resolveAction(i, j, false)}>
                          Descartar
                        </Button>
                      </div>
                    ) : (
                      <div className="text-muted-foreground mt-1">{it.status === "done" ? "✓ Registrado" : "Descartado"}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-bl-sm bg-muted px-3 py-2 text-sm text-muted-foreground flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Pensando…
              </div>
            </div>
          )}
        </div>
      )}

      {error && <p className="text-xs text-destructive mt-2">{error}</p>}

      <form
        className="flex items-center gap-2 mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Escribí tu pregunta…" maxLength={6000} disabled={loading} />
        <Button type="submit" size="icon" disabled={loading || !input.trim()} aria-label="Enviar">
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}

// ---------- dollar rate ----------

function latestDollarRate(rates: DollarRate[]): DollarRate | null {
  if (!rates.length) return null;
  return rates.reduce((a, b) => (a.year * 12 + a.month > b.year * 12 + b.month ? a : b));
}

function DollarSubtitle({ rates, onLongPress }: { rates: DollarRate[]; onLongPress: () => void }) {
  const longPress = useLongPress(onLongPress, () => {});
  const latest = latestDollarRate(rates);

  return (
    <p className="text-xs text-muted-foreground mt-0.5 cursor-pointer select-none inline-block" {...longPress}>
      {latest ? (
        <>
          Dólar: <span className="font-medium text-foreground">{money(latest.rate)}</span> · {monthLabel(latest.year, latest.month)} {latest.year}
        </>
      ) : (
        "Mantené presionado para cargar la cotización del dólar"
      )}
    </p>
  );
}

function DollarActionSheet({
  open,
  onOpenChange,
  onEdit,
  onOpenCalendar,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
  onOpenCalendar: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[280px] p-2">
        <DialogTitle className="sr-only">Cotización del dólar</DialogTitle>
        <DialogDescription className="sr-only">Editar la cotización del dólar o abrir su calendario</DialogDescription>
        <div className="flex flex-col gap-1">
          <button
            onClick={() => {
              onOpenChange(false);
              onEdit();
            }}
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-muted text-left"
          >
            <Pencil className="h-4 w-4" /> Editar cotización
          </button>
          <button
            onClick={() => {
              onOpenChange(false);
              onOpenCalendar();
            }}
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-muted text-left"
          >
            <CalendarRange className="h-4 w-4" /> Abrir calendario
          </button>
          <button onClick={() => onOpenChange(false)} className="px-3 py-2.5 rounded-lg text-sm text-muted-foreground text-center hover:bg-muted">
            Cancelar
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DollarRateFormDialog({
  open,
  onOpenChange,
  target,
  rates,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: { year: number; month: number };
  rates: DollarRate[];
  onSubmit: (data: { year: number; month: number; rate: number; prices: number[] }) => void;
}) {
  const [texts, setTexts] = useState<string[]>([""]);
  const [err, setErr] = useState(false);

  useEffect(() => {
    if (!open) return;
    const existing = rates.find((r) => r.year === target.year && r.month === target.month);
    const prices = existing ? (existing.prices?.length ? existing.prices : [existing.rate]) : [];
    setTexts(prices.length ? prices.map((p) => moneyFormatter.format(p)) : [""]);
    setErr(false);
  }, [open, target.year, target.month]);

  const prices = texts.map(parseMoney).filter((n) => n > 0);
  const avg = prices.length ? prices.reduce((a, n) => a + n, 0) / prices.length : 0;

  const handleSave = () => {
    if (!prices.length) {
      setErr(true);
      return;
    }
    onSubmit({ year: target.year, month: target.month, rate: Math.round(avg), prices });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xs">
        <DialogHeader>
          <DialogTitle className="capitalize">
            Dólar de {monthLabel(target.year, target.month)} {target.year}
          </DialogTitle>
          <DialogDescription>Se usa para mostrar el equivalente en pesos de los montos en dólares de ese mes.</DialogDescription>
        </DialogHeader>
        <div>
          <label className="text-sm font-medium mb-1.5 block" htmlFor="dr-rate-0">
            Precios del dólar (ARS)
          </label>
          <div className="flex flex-col gap-1.5">
            {texts.map((t, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                  <Input
                    id={`dr-rate-${i}`}
                    className="pl-6"
                    inputMode="decimal"
                    value={t}
                    onChange={(e) => setTexts((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        setTexts((prev) => [...prev, ""]);
                      }
                    }}
                    placeholder="0"
                    autoFocus={i === texts.length - 1}
                  />
                </div>
                {texts.length > 1 && (
                  <button
                    type="button"
                    aria-label="Quitar precio"
                    onClick={() => setTexts((prev) => prev.filter((_, j) => j !== i))}
                    className="h-9 w-9 rounded-md text-muted-foreground hover:text-destructive flex items-center justify-center shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <button type="button" onClick={() => setTexts((prev) => [...prev, ""])} className="mt-2 text-xs font-medium text-muted-foreground hover:text-foreground flex items-center gap-1">
            <Plus className="h-3.5 w-3.5" /> Agregar otro precio
          </button>
          {err && <p className="text-xs text-destructive mt-1">Ingresá al menos un valor mayor a 0.</p>}
          {prices.length > 1 && (
            <div className="flex items-center justify-between text-sm mt-3 pt-3 border-t border-border/60">
              <span className="text-muted-foreground">Promedio de {prices.length} precios</span>
              <span className="font-display font-semibold tabular-nums">{money(avg)}</span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={handleSave}>
            Guardar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DollarCalendarDialog({
  rates,
  open,
  onOpenChange,
  onEditMonth,
}: {
  rates: DollarRate[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEditMonth: (year: number, month: number) => void;
}) {
  const [year, setYear] = useState(() => new Date().getFullYear());

  useEffect(() => {
    if (open) setYear(new Date().getFullYear());
  }, [open]);

  const map = new Map<string, number>();
  rates.forEach((r) => map.set(`${r.year}-${r.month}`, r.rate));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Calendario del dólar</DialogTitle>
          <DialogDescription>Tocá un mes para cargar o editar su cotización</DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between mb-1">
          <button onClick={() => setYear((y) => y - 1)} className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-display font-medium text-sm">{year}</span>
          <button onClick={() => setYear((y) => y + 1)} className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {MONTH_NAMES.map((name, m) => {
            const rate = map.get(`${year}-${m}`);
            return (
              <button
                key={m}
                onClick={() => onEditMonth(year, m)}
                className="rounded-xl border-[1.5px] py-3 text-sm font-medium flex flex-col items-center gap-1"
                style={{
                  background: rate ? tint(PALETTE[0], 22) : "hsl(var(--muted) / 0.4)",
                  borderColor: rate ? PALETTE[0] : "transparent",
                }}
              >
                {name}
                {rate ? <span className="text-[11px] font-semibold tabular-nums">{money(rate)}</span> : <span className="text-[11px] text-muted-foreground">—</span>}
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- create / edit dialog ----------

interface HoldingDraft {
  id: string;
  instrument: string;
  broker: string;
  amountText: string;
  custom: boolean;
}

function newHoldingDraft(): HoldingDraft {
  return { id: genId(), instrument: INSTRUMENTS[0], broker: "", amountText: "", custom: false };
}

function GoalFormDialog({
  open,
  onOpenChange,
  goal,
  initialTargetDate = "",
  onSubmit,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goal: FinancialGoal | null;
  initialTargetDate?: string;
  onSubmit: (data: { name: string; emoji: string; color: string; target: number; targetDate: string | null; holdings: Holding[]; flow: Flow }) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState("");
  const [targetText, setTargetText] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [emoji, setEmoji] = useState(EMOJIS[0]);
  const [color, setColor] = useState(PALETTE[0]);
  const [holdings, setHoldings] = useState<HoldingDraft[]>([]);
  const [flow, setFlow] = useState<Flow>(DEFAULT_FLOW);
  const [flowAmountText, setFlowAmountText] = useState("");
  const [nameErr, setNameErr] = useState(false);
  const [instErr, setInstErr] = useState(false);
  const [amountCurrency, setAmountCurrency] = useState<AmountCurrency>("usd");
  const rates = useDollarRates();

  useEffect(() => {
    if (!open) return;
    setAmountCurrency("usd");
    if (goal) {
      setName(goal.name);
      setTargetText(goal.target ? moneyFormatter.format(goal.target) : "");
      setTargetDate(goal.targetDate || "");
      setEmoji(goal.emoji);
      setColor(goal.color);
      setHoldings(
        goal.holdings.length
          ? goal.holdings.map((h) => ({
              id: h.id,
              instrument: h.instrument,
              broker: h.broker,
              amountText: h.amount ? moneyFormatter.format(h.amount) : "",
              custom: !INSTRUMENTS.includes(h.instrument),
            }))
          : [newHoldingDraft()]
      );
      setFlow(goal.flow);
      setFlowAmountText(goal.flow.amount ? moneyFormatter.format(goal.flow.amount) : "");
    } else {
      setName("");
      setTargetText("");
      setTargetDate(initialTargetDate);
      setEmoji(EMOJIS[Math.floor(Math.random() * 8)]);
      setColor(PALETTE[Math.floor(Math.random() * PALETTE.length)]);
      setHoldings([newHoldingDraft()]);
      setFlow(DEFAULT_FLOW);
      setFlowAmountText("");
    }
    setNameErr(false);
    setInstErr(false);
  }, [open, goal, initialTargetDate]);

  const addHoldingRow = () => setHoldings((h) => [...h, newHoldingDraft()]);
  const removeHoldingRow = (id: string) =>
    setHoldings((h) => {
      const next = h.filter((x) => x.id !== id);
      return next.length ? next : [newHoldingDraft()];
    });
  const updateHoldingRow = (id: string, patch: Partial<HoldingDraft>) =>
    setHoldings((h) => h.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const handleSave = () => {
    const trimmedName = name.trim();
    const finalHoldings: Holding[] = holdings
      .map((h) => ({ id: h.id, instrument: h.instrument.trim(), broker: h.broker.trim(), amount: parseAmountAs(h.amountText, amountCurrency, rates) }))
      .filter((h) => h.instrument);

    let ok = true;
    if (!trimmedName) {
      setNameErr(true);
      ok = false;
    } else setNameErr(false);
    if (!finalHoldings.length) {
      setInstErr(true);
      ok = false;
    } else setInstErr(false);
    if (!ok) return;

    const flowAmount = parseAmountAs(flowAmountText, amountCurrency, rates);
    const hadFlow = (goal?.flow.amount ?? 0) > 0 && !!goal?.flow.anchor;
    const finalFlow: Flow = {
      amount: flowAmount,
      unit: flow.unit,
      every: flow.every || 1,
      rangeTo: flow.rangeTo || 25,
      anchor: flowAmount > 0 ? (hadFlow ? goal!.flow.anchor : Date.now()) : null,
    };

    onSubmit({ name: trimmedName, emoji, color, target: parseAmountAs(targetText, amountCurrency, rates), targetDate: targetDate || null, holdings: finalHoldings, flow: finalFlow });
  };

  const selectClass = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{goal ? "Editar meta" : "Nueva meta"}</DialogTitle>
          <DialogDescription>Definí con qué la estás juntando. El monto objetivo es opcional.</DialogDescription>
        </DialogHeader>

        {dollarRateFor(rates) !== null && (
          <div className="flex items-center justify-between gap-2 -mt-1">
            <span className="text-xs text-muted-foreground">Cargar los montos en</span>
            <CurrencyToggle currency={amountCurrency} onChange={setAmountCurrency} />
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-1.5 block">Ícono de la meta</label>
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-xl bg-muted border border-border flex items-center justify-center text-2xl shrink-0">{emoji}</div>
              <div className="flex flex-wrap gap-1 flex-1 max-h-24 overflow-y-auto minimal-scrollbar">
                {EMOJIS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    onClick={() => setEmoji(e)}
                    className={`h-8 w-8 rounded-lg text-base flex items-center justify-center transition-colors ${emoji === e ? "bg-primary/15 scale-105" : "hover:bg-muted"}`}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="text-sm font-medium mb-1.5 block" htmlFor="fg-name">
              Nombre del objetivo
            </label>
            <Input id="fg-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Fondo de emergencia, Viaje a Japón" maxLength={60} />
            {nameErr && <p className="text-xs text-destructive mt-1">Poné un nombre para la meta.</p>}
          </div>

          <div>
            <label className="text-sm font-medium mb-1.5 block" htmlFor="fg-target">
              Monto necesario <span className="text-muted-foreground font-normal">(opcional)</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">{amountCurrency === "usd" ? "US$" : "$"}</span>
              <Input id="fg-target" className="pl-10" inputMode="decimal" value={targetText} onChange={(e) => setTargetText(e.target.value)} placeholder="Sin objetivo fijo" />
            </div>
          </div>

          <div>
            <label className="text-sm font-medium mb-1.5 block" htmlFor="fg-date">
              Fecha objetivo <span className="text-muted-foreground font-normal">(opcional) — define si es de corto, mediano o largo plazo</span>
            </label>
            <Input id="fg-date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
            {targetDate && !isNaN(new Date(targetDate + "T00:00:00").getTime()) && (
              <p className="text-xs text-muted-foreground mt-1">
                {GOAL_HORIZONS.find((h) => h.key === goalHorizon(targetDate))?.title} · {GOAL_HORIZONS.find((h) => h.key === goalHorizon(targetDate))?.sub}
              </p>
            )}
          </div>

          <div>
            <label className="text-sm font-medium mb-1.5 block">
              Instrumentos <span className="text-muted-foreground font-normal">— podés cargar varios, con su broker y lo que ya tenés en cada uno</span>
            </label>
            <div className="space-y-2">
              {holdings.map((h) => (
                <div key={h.id} className="grid grid-cols-[1.1fr_1fr_84px_32px] gap-1.5 items-center">
                  {h.custom ? (
                    <Input value={h.instrument} onChange={(e) => updateHoldingRow(h.id, { instrument: e.target.value })} placeholder="Instrumento" maxLength={40} className="h-9 text-xs" />
                  ) : (
                    <select
                      value={h.instrument}
                      onChange={(e) => {
                        if (e.target.value === "__custom") updateHoldingRow(h.id, { custom: true, instrument: "" });
                        else updateHoldingRow(h.id, { instrument: e.target.value });
                      }}
                      className={selectClass}
                    >
                      {INSTRUMENTS.map((i) => (
                        <option key={i} value={i}>
                          {i}
                        </option>
                      ))}
                      <option value="__custom">Otro…</option>
                    </select>
                  )}
                  <Input value={h.broker} onChange={(e) => updateHoldingRow(h.id, { broker: e.target.value })} placeholder="Broker (ej: IOL)" maxLength={40} className="h-9 text-xs" />
                  <div className="relative">
                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">{amountCurrency === "usd" ? "US$" : "$"}</span>
                    <Input
                      value={h.amountText}
                      onChange={(e) => updateHoldingRow(h.id, { amountText: e.target.value })}
                      placeholder="0"
                      inputMode="decimal"
                      className="h-9 text-xs pl-8"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeHoldingRow(h.id)}
                    aria-label="Quitar instrumento"
                    className="h-8 w-8 rounded-md border border-border text-muted-foreground hover:text-destructive hover:border-destructive flex items-center justify-center text-lg leading-none"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button type="button" onClick={addHoldingRow} className="mt-2 text-sm font-medium text-primary flex items-center gap-1.5 hover:underline">
              <Plus className="h-3.5 w-3.5" /> Agregar instrumento
            </button>
            {instErr && <p className="text-xs text-destructive mt-1">Cargá al menos un instrumento con nombre.</p>}
          </div>

          <div>
            <label className="text-sm font-medium mb-1.5 block">
              Flujo <span className="text-muted-foreground font-normal">— aporte periódico y cuándo se habilita (opcional)</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-xs text-muted-foreground mb-1 block">Monto</span>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">{amountCurrency === "usd" ? "US$" : "$"}</span>
                  <Input className="pl-10" inputMode="decimal" value={flowAmountText} onChange={(e) => setFlowAmountText(e.target.value)} placeholder="0" />
                </div>
              </div>
              <div>
                <span className="text-xs text-muted-foreground mb-1 block">Frecuencia</span>
                <select
                  value={flow.unit}
                  onChange={(e) => {
                    const unit = e.target.value as Flow["unit"];
                    setFlow((f) => ({
                      ...f,
                      unit,
                      every: unit === "rango" ? f.every || 20 : f.every || 1,
                      rangeTo: unit === "rango" ? Math.max(f.rangeTo || 25, f.every || 20) : f.rangeTo,
                    }));
                  }}
                  className={selectClass + " text-sm h-9"}
                >
                  <option value="mes">Mensual</option>
                  <option value="semana">Semanal</option>
                  <option value="dia">Cada X días</option>
                  <option value="rango">Entre X y Y días</option>
                </select>
              </div>
            </div>
            <div className="mt-2">
              {flow.unit === "mes" && <p className="text-xs text-muted-foreground">Se habilita una vez al mes desde el último aporte.</p>}
              {flow.unit === "semana" && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  Cada
                  <Input
                    type="number"
                    min={1}
                    value={flow.every || 1}
                    onChange={(e) => setFlow((f) => ({ ...f, every: Math.max(1, parseInt(e.target.value) || 1) }))}
                    className="w-16 h-8 text-center"
                  />
                  semana(s)
                </div>
              )}
              {flow.unit === "dia" && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  Cada
                  <Input
                    type="number"
                    min={1}
                    value={flow.every || 1}
                    onChange={(e) => setFlow((f) => ({ ...f, every: Math.max(1, parseInt(e.target.value) || 1) }))}
                    className="w-16 h-8 text-center"
                  />
                  día(s)
                </div>
              )}
              {flow.unit === "rango" && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
                  Desbloquear entre
                  <Input
                    type="number"
                    min={1}
                    value={flow.every || 20}
                    onChange={(e) =>
                      setFlow((f) => {
                        const every = Math.max(1, parseInt(e.target.value) || 1);
                        return { ...f, every, rangeTo: Math.max(f.rangeTo || every, every) };
                      })
                    }
                    className="w-16 h-8 text-center"
                  />
                  y
                  <Input
                    type="number"
                    min={1}
                    value={flow.rangeTo || 25}
                    onChange={(e) => setFlow((f) => ({ ...f, rangeTo: Math.max(f.every || 1, parseInt(e.target.value) || 1) }))}
                    className="w-16 h-8 text-center"
                  />
                  días
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="text-sm font-medium mb-1.5 block">Color de la meta</label>
            <div className="flex gap-2 flex-wrap">
              {PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Color ${c}`}
                  className="h-6 w-6 rounded-lg border-2 transition-transform"
                  style={{ background: c, borderColor: c === color ? "hsl(var(--foreground))" : "transparent", transform: c === color ? "scale(1.1)" : undefined }}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-2">
          {goal && (
            <Button type="button" variant="destructive" onClick={onDelete} className="mr-auto">
              <Trash2 className="h-4 w-4" /> Borrar
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={handleSave}>
            Guardar meta
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- detail dialog ----------

function toDateInputValue(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function GoalDetailDialog({
  goal,
  open,
  onOpenChange,
  onEdit,
  onAddFlow,
  onSetFlowAnchor,
  onOpenCalendar,
}: {
  goal: FinancialGoal | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
  onAddFlow: (holdingId: string) => void;
  onSetFlowAnchor: (timestamp: number) => void;
  onOpenCalendar: () => void;
}) {
  const [flowHoldingId, setFlowHoldingId] = useState<string>("");
  const [editingAnchor, setEditingAnchor] = useState(false);
  const [anchorText, setAnchorText] = useState("");
  const titlePress = useLongPress(onEdit);

  useEffect(() => {
    if (goal && goal.holdings.length) setFlowHoldingId(goal.holdings[0].id);
    setEditingAnchor(false);
  }, [goal?.id]);

  if (!goal) return null;

  const saved = goalSaved(goal);
  const has = (goal.target || 0) > 0;
  const target = goal.target || 0;
  const miss = Math.max(0, target - saved);
  const pct = has ? Math.round((saved / target) * 100) : 0;

  const slices = goal.holdings
    .filter((h) => h.amount > 0)
    .map((h, i) => ({ name: h.instrument + (h.broker ? ` · ${h.broker}` : ""), value: h.amount, color: PALETTE[i % PALETTE.length] }));
  if (has && miss > 0) slices.push({ name: "Falta", value: miss, color: "hsl(var(--muted-foreground) / 0.35)" });
  const sliceTotal = slices.reduce((a, s) => a + s.value, 0) || 1;

  const now = Date.now();
  const mf = goal.flow.amount || 0;
  const enable = mf > 0 ? flowEnable(goal.flow) : 0;
  const flowReady = mf > 0 && now >= enable;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-start justify-between gap-3">
            <button onClick={() => onOpenChange(false)} title="Volver" className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0">
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0 flex-1">
              <DialogTitle
                {...titlePress}
                title="Mantené apretado para editar"
                className="flex items-center gap-2 select-none cursor-pointer"
                style={{ WebkitTouchCallout: "none" }}
                onContextMenu={(e) => e.preventDefault()}
              >
                <span className="text-xl">{goal.emoji}</span>
                <span className="truncate">{goal.name}</span>
              </DialogTitle>
              <DialogDescription>
                {has ? (
                  <>
                    <Money usd={saved} /> de <Money usd={target} /> · {pct}% alcanzado
                  </>
                ) : (
                  <>
                    <Money usd={saved} /> · sin objetivo definido
                  </>
                )}
              </DialogDescription>
              {goal.targetDate && (
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-1">
                  <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                  {formatGoalDate(goal.targetDate)}
                  <span className="bg-muted border border-border rounded-full px-2 py-0.5 text-[11px]">
                    {GOAL_HORIZONS.find((h) => h.key === goalHorizon(goal.targetDate))?.title}
                  </span>
                </div>
              )}
            </div>
            <button onClick={onOpenCalendar} title="Ver calendario de aportes" className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0">
              <CalendarDays className="h-4 w-4" />
            </button>
          </div>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-muted/50 border border-border p-3">
            <div className="text-xs text-muted-foreground flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm" style={{ background: goal.color }} />
              Tenés
            </div>
            <div className="font-display text-xl font-medium mt-1"><Money usd={saved} /></div>
            <div className="text-xs text-muted-foreground mt-0.5">{has ? `${Math.min(100, pct)}% del objetivo` : "ahorro acumulado"}</div>
          </div>
          <div className="rounded-xl bg-muted/50 border border-border p-3">
            <div className="text-xs text-muted-foreground flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm bg-muted-foreground/30" />
              Falta
            </div>
            <div className="font-display text-xl font-medium mt-1">{has ? <Money usd={miss} /> : "—"}</div>
            <div className="text-xs text-muted-foreground mt-0.5">{has ? `${Math.max(0, 100 - Math.min(100, pct))}% del objetivo` : "sin meta fija"}</div>
          </div>
        </div>

        {has && (
          <div className="rounded-xl border border-border p-3 pr-4">
            <div className="font-display font-semibold text-sm mb-2.5">🏁 Hitos</div>
            <GoalMilestoneBar goal={goal} size="lg" />
            <GoalMilestoneList goal={goal} />
          </div>
        )}

        {slices.length > 0 ? (
          <>
            <div className="relative h-[170px] mt-1">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={slices} dataKey="value" innerRadius="64%" outerRadius="100%" paddingAngle={2} stroke="hsl(var(--card))" strokeWidth={3}>
                    {slices.map((s, i) => (
                      <Cell key={i} fill={s.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<PieSliceTooltip />} position={{ x: 0, y: 0 }} wrapperStyle={{ zIndex: 20 }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <div className="font-display text-lg font-medium">{has ? `${pct}%` : "—"}</div>
                <div className="text-[11px] text-muted-foreground">{has ? "alcanzado" : "sin meta"}</div>
              </div>
            </div>
            <div className="flex flex-col gap-1.5 mt-2">
              {slices.map((s, i) => (
                <div key={i} className="flex items-center gap-2 text-sm">
                  <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: s.color }} />
                  <span className="flex-1 min-w-0 truncate text-muted-foreground">{s.name}</span>
                  <span className="font-semibold"><Money usd={s.value} /></span>
                  <span className="text-xs text-muted-foreground w-9 text-right">{Math.round((s.value / sliceTotal) * 100)}%</span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="text-sm text-muted-foreground text-center py-6">Todavía no cargaste dinero en esta meta.</div>
        )}

        <div className="border-t border-border pt-3 mt-1">
          <div className="font-display font-semibold text-sm">💵 Flujo</div>
          {mf <= 0 ? (
            <p className="text-sm text-muted-foreground mt-1.5">Sin flujo configurado · editá la meta para agregarlo.</p>
          ) : (
            <>
              <div className="text-sm mt-1.5 flex items-center gap-2 flex-wrap">
                <span className="font-display text-base font-medium"><Money usd={mf} /></span>
                <span className="text-xs bg-muted border border-border rounded-full px-2 py-0.5 text-muted-foreground">{flowFreqPhrase(goal.flow)}</span>
              </div>
              {goal.holdings.length > 1 && (
                <select
                  value={flowHoldingId}
                  onChange={(e) => setFlowHoldingId(e.target.value)}
                  className="mt-2 flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  {goal.holdings.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.instrument}
                      {h.broker ? ` · ${h.broker}` : ""}
                    </option>
                  ))}
                </select>
              )}
              <div className={`mt-2.5 rounded-xl border overflow-hidden ${flowReady ? "" : "border-border"}`} style={flowReady ? { borderColor: `${GOLD}99` } : undefined}>
                <div className="flex items-center gap-1.5 text-xs px-3 py-2" style={flowReady ? { color: GOLD, background: `${GOLD}1a` } : { color: "hsl(var(--muted-foreground))", background: "hsl(var(--muted) / 0.5)" }}>
                  {flowReady ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                  <span className="flex-1">{flowReady ? "Habilitado" : `Se habilita el ${dmy(enable)}`}</span>
                  <button
                    type="button"
                    title="Editar fecha de referencia del flujo"
                    onClick={() => {
                      setAnchorText(toDateInputValue(goal.flow.anchor || Date.now()));
                      setEditingAnchor((v) => !v);
                    }}
                    className="shrink-0 opacity-70 hover:opacity-100"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                </div>
                {editingAnchor && (
                  <div className="flex items-center gap-2 px-3 py-2 border-t border-border/60 bg-muted/30">
                    <Input type="date" value={anchorText} onChange={(e) => setAnchorText(e.target.value)} className="h-8 text-xs flex-1" />
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        const ts = new Date(anchorText + "T00:00:00").getTime();
                        if (!isNaN(ts)) {
                          onSetFlowAnchor(ts);
                          setEditingAnchor(false);
                        }
                      }}
                    >
                      Guardar
                    </Button>
                  </div>
                )}
                <button
                  onClick={() => onAddFlow(flowHoldingId || goal.holdings[0]?.id)}
                  disabled={!flowReady}
                  className="w-full py-2.5 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  style={{ background: flowReady ? GOLD : "transparent", color: flowReady ? "#fff" : "hsl(var(--muted-foreground))" }}
                >
                  Agregar <Money usd={mf} />
                </button>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- calendar dialog ----------

function GoalCalendarDialog({
  goal,
  open,
  onOpenChange,
  onBack,
}: {
  goal: FinancialGoal | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBack: () => void;
}) {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth());
  const [selDay, setSelDay] = useState<number | null>(null);
  const rates = useDollarRates();

  useEffect(() => {
    if (open) {
      const d = new Date();
      setYear(d.getFullYear());
      setMonth(d.getMonth());
      setSelDay(null);
    }
  }, [open, goal?.id]);

  if (!goal) return null;

  const byDay = new Map<string, number>();
  (goal.history || []).forEach((h) => {
    const d = new Date(h.date);
    const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    byDay.set(k, (byDay.get(k) || 0) + h.amount);
  });

  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const dim = new Date(year, month + 1, 0).getDate();
  const dows = ["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"];
  const today = new Date();
  const isThisMonth = today.getFullYear() === year && today.getMonth() === month;

  let monthTotal = 0;
  let daysWith = 0;
  const cells: React.ReactNode[] = [];
  for (let i = 0; i < offset; i++) cells.push(<div key={`b${i}`} />);
  for (let d = 1; d <= dim; d++) {
    const k = `${year}-${month}-${d}`;
    const amt = byDay.get(k) || 0;
    const has = amt > 0;
    if (has) {
      monthTotal += amt;
      daysWith++;
    }
    const isToday = isThisMonth && today.getDate() === d;
    cells.push(
      <button
        key={d}
        onClick={() => setSelDay(d)}
        className="aspect-square rounded-lg flex items-center justify-center text-sm relative border-[1.5px]"
        style={{
          background: has ? tint(goal.color, 22) : "hsl(var(--muted) / 0.5)",
          borderColor: has ? goal.color : "transparent",
          fontWeight: has ? 700 : 400,
          outline: isToday ? `2px solid ${goal.color}` : selDay === d ? "2px solid hsl(var(--foreground))" : undefined,
          outlineOffset: isToday || selDay === d ? "-2px" : undefined,
        }}
        title={has ? moneyPairText(amt, rates, year, month) : undefined}
      >
        {d}
        {has && <span className="absolute bottom-1 h-1 w-1 rounded-full" style={{ background: goal.color }} />}
      </button>
    );
  }

  const dayItems = selDay
    ? (goal.history || [])
        .filter((h) => {
          const d = new Date(h.date);
          return d.getFullYear() === year && d.getMonth() === month && d.getDate() === selDay;
        })
        .sort((a, b) => b.date - a.date)
    : [];

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onBack();
      }}
    >
      <DialogContent className="max-w-sm max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <DialogTitle className="flex items-center gap-2">
                <span className="text-xl">{goal.emoji}</span>
                <span className="truncate">{goal.name}</span>
              </DialogTitle>
              <DialogDescription>Días en que agregaste dinero</DialogDescription>
            </div>
            <button onClick={onBack} title="Volver" className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0">
              <ArrowLeft className="h-4 w-4" />
            </button>
          </div>
        </DialogHeader>

        <div className="flex items-center justify-between mb-1">
          <button
            onClick={() => {
              if (month === 0) {
                setMonth(11);
                setYear((y) => y - 1);
              } else setMonth((m) => m - 1);
              setSelDay(null);
            }}
            className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-display font-medium text-sm capitalize">{new Date(year, month, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" })}</span>
          <button
            onClick={() => {
              if (month === 11) {
                setMonth(0);
                setYear((y) => y + 1);
              } else setMonth((m) => m + 1);
              setSelDay(null);
            }}
            className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:text-foreground flex items-center justify-center"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {dows.map((d) => (
            <div key={d} className="text-center text-[11px] text-muted-foreground font-semibold pb-1">
              {d}
            </div>
          ))}
          {cells}
        </div>

        <div className="text-sm text-muted-foreground text-center bg-muted/50 border border-border rounded-lg p-2.5 mt-3">
          {daysWith ? (
            <>
              Aportaste <b className="text-foreground font-semibold"><Money usd={monthTotal} year={year} month={month} /></b> en {daysWith} {daysWith === 1 ? "día" : "días"} este mes.
            </>
          ) : (
            "Sin aportes en este mes."
          )}
        </div>

        {selDay && (
          <div className="mt-3">
            <div className="text-sm font-semibold mb-1.5 capitalize">
              {selDay} de {new Date(year, month, 1).toLocaleDateString("es-AR", { month: "long" })}
            </div>
            {dayItems.length === 0 ? (
              <div className="text-sm text-muted-foreground">Sin movimientos ese día.</div>
            ) : (
              <div className="flex flex-col gap-1">
                {dayItems.map((h) => (
                  <div key={h.id} className="flex items-center gap-2.5 py-1.5">
                    <div className="h-7 w-7 rounded-lg flex items-center justify-center text-sm shrink-0" style={{ background: tint(goal.color) }}>
                      {goal.emoji}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm truncate">{[h.inst, h.note].filter(Boolean).join(" · ") || "Aporte"}</div>
                      <div className="text-xs text-muted-foreground">{new Date(h.date).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}</div>
                    </div>
                    <div className="text-sm font-semibold text-right shrink-0" style={{ color: goal.color }}>
                      +<Money usd={h.amount} year={new Date(h.date).getFullYear()} month={new Date(h.date).getMonth()} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------- main ----------

export default function FinancialGoals() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [view, setView] = useState<"preview" | "dashboard">("preview");
  const [collapsedHorizons, setCollapsedHorizons] = useState<Set<GoalHorizon>>(new Set());
  const toggleHorizon = (key: GoalHorizon) =>
    setCollapsedHorizons((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const [formOpen, setFormOpen] = useState(false);
  const [formGoal, setFormGoal] = useState<FinancialGoal | null>(null);
  const [formInitialDate, setFormInitialDate] = useState("");
  const [detailGoalId, setDetailGoalId] = useState<string | null>(null);
  const [timelineGoalId, setTimelineGoalId] = useState<string | null>(null);
  const [goalGrow, setGoalGrow] = useState<GoalGrow | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [budgetFormOpen, setBudgetFormOpen] = useState(false);
  const [budgetFormMonths, setBudgetFormMonths] = useState(() => lastThreeMonths());
  const [budgetCategoriesDetailOpen, setBudgetCategoriesDetailOpen] = useState(false);
  const [budgetCategoryFormOpen, setBudgetCategoryFormOpen] = useState(false);
  const [budgetCategoryFormTarget, setBudgetCategoryFormTarget] = useState<BudgetCategory | null>(null);
  const [budgetCategoryFormMonths, setBudgetCategoryFormMonths] = useState(() => lastThreeMonths());
  const [budgetRenameOpen, setBudgetRenameOpen] = useState(false);
  const [renamingBudgetCategory, setRenamingBudgetCategory] = useState<BudgetCategory | null>(null);
  const [budgetCalendarOpen, setBudgetCalendarOpen] = useState(false);
  const [missionFormOpen, setMissionFormOpen] = useState(false);
  const [missionFormTarget, setMissionFormTarget] = useState<SavingMission | null>(null);
  const [missionCalendarOpen, setMissionCalendarOpen] = useState(false);
  const [budgetCategoriesCalendarOpen, setBudgetCategoriesCalendarOpen] = useState(false);
  const [incomeDetailOpen, setIncomeDetailOpen] = useState(false);
  const [incomeFormOpen, setIncomeFormOpen] = useState(false);
  const [incomeFormTarget, setIncomeFormTarget] = useState<IncomeSource | null>(null);
  const [incomeFormMonths, setIncomeFormMonths] = useState(() => lastThreeMonths());
  const [incomeCalendarOpen, setIncomeCalendarOpen] = useState(false);
  const [aiImportOpen, setAiImportOpen] = useState(false);
  const [dollarActionSheetOpen, setDollarActionSheetOpen] = useState(false);
  const [dollarFormOpen, setDollarFormOpen] = useState(false);
  const [dollarCalendarOpen, setDollarCalendarOpen] = useState(false);
  const [dollarTarget, setDollarTarget] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  const { data: dollarRates = [] } = useQuery<DollarRate[]>({
    queryKey: ["/api/dollar-rates"],
    queryFn: async () => {
      const res = await fetch("/api/dollar-rates");
      if (!res.ok) throw new Error("Failed to fetch dollar rates");
      return res.json();
    },
  });

  const { data: savingMissions = [] } = useQuery<SavingMission[]>({
    queryKey: ["/api/saving-missions"],
    queryFn: async () => {
      const res = await fetch("/api/saving-missions");
      if (!res.ok) throw new Error("Failed to fetch saving missions");
      return res.json();
    },
  });

  const createMission = useMutation({
    mutationFn: async (data: { title: string; emoji: string; amount: number; repeatable?: boolean; seriesId?: string }) => {
      const res = await fetch("/api/saving-missions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error("Failed to create saving mission");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/saving-missions"] });
      setMissionFormOpen(false);
    },
    onError: () => toast({ title: "No se pudo guardar la misión. Probá de nuevo." }),
  });

  const updateMission = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<Pick<SavingMission, "title" | "emoji" | "amount" | "done" | "completedAt" | "repeatable">> }) => {
      const res = await fetch(`/api/saving-missions/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error("Failed to update saving mission");
      return res.json();
    },
    // Tildado optimista: el check responde al instante sin esperar al servidor.
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey: ["/api/saving-missions"] });
      const prev = queryClient.getQueryData<SavingMission[]>(["/api/saving-missions"]);
      queryClient.setQueryData<SavingMission[]>(["/api/saving-missions"], (old) => (old || []).map((m) => (m.id === id ? { ...m, ...data } : m)));
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(["/api/saving-missions"], ctx.prev);
      toast({ title: "No se pudo guardar la misión. Probá de nuevo." });
    },
    onSuccess: () => setMissionFormOpen(false),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["/api/saving-missions"] }),
  });

  const deleteMission = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/saving-missions/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete saving mission");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/saving-missions"] });
      setMissionFormOpen(false);
    },
  });

  const openMissionForm = (mission: SavingMission | null) => {
    setMissionFormTarget(mission);
    setMissionFormOpen(true);
  };

  const handleMissionToggle = (mission: SavingMission) => {
    updateMission.mutate({ id: mission.id, data: { done: !mission.done, completedAt: mission.done ? null : new Date() } });
    const seriesKey = missionSeriesKey(mission);
    if (mission.done) {
      // Destildar una repetible: se saca la copia pendiente que había generado, para no duplicarla.
      if (mission.repeatable) {
        const copy = savingMissions.find(
          (m) => !m.done && m.id !== mission.id && missionSeriesKey(m) === seriesKey && new Date(m.createdAt).getTime() >= new Date(mission.completedAt || 0).getTime(),
        );
        if (copy) deleteMission.mutate(copy.id);
      }
      return;
    }
    if (mission.repeatable) {
      // Vuelve a aparecer pendiente para la próxima vez, en la misma serie.
      createMission.mutate({ title: mission.title, emoji: mission.emoji, amount: mission.amount, repeatable: true, seriesId: seriesKey });
      const prev = missionStreaks(savingMissions).get(seriesKey) || { count: 0, saved: 0 };
      const count = prev.count + 1;
      const saved = prev.saved + (Number(mission.amount) || 0);
      toast({
        title: `🔥 Racha x${count} · ${mission.emoji} ${mission.title}`,
        description: saved > 0 ? `Llevás ${moneyPairText(saved, dollarRates)} ahorrados repitiendo esta misión.` : `La cumpliste ${count} ${count === 1 ? "vez" : "veces"}. ¡Seguí así!`,
      });
      return;
    }
    toast(
      mission.amount > 0
        ? { title: `+${moneyPairText(mission.amount, dollarRates)}`, description: `${mission.emoji} ¡Misión cumplida! ${mission.title}` }
        : { title: `${mission.emoji} ¡Misión cumplida!`, description: mission.title },
    );
  };

  const handleMissionSubmit = (data: { title: string; emoji: string; amount: number; repeatable: boolean }) => {
    if (missionFormTarget) updateMission.mutate({ id: missionFormTarget.id, data });
    else createMission.mutate(data);
  };

  const handleMissionDelete = () => {
    if (!missionFormTarget) return;
    if (window.confirm(`¿Borrar la misión "${missionFormTarget.title}"?`)) deleteMission.mutate(missionFormTarget.id);
  };

  const createDollarRate = useMutation({
    mutationFn: async (data: { year: number; month: number; rate: number; prices: number[] }) => {
      const res = await fetch("/api/dollar-rates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error("Failed to create dollar rate");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/dollar-rates"] });
      setDollarFormOpen(false);
    },
  });

  const updateDollarRate = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { rate: number; prices: number[] } }) => {
      const res = await fetch(`/api/dollar-rates/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error("Failed to update dollar rate");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/dollar-rates"] });
      setDollarFormOpen(false);
    },
  });

  const openDollarEdit = (year: number, month: number) => {
    setDollarTarget({ year, month });
    setDollarCalendarOpen(false);
    setDollarFormOpen(true);
  };

  const handleDollarSubmit = (data: { year: number; month: number; rate: number; prices: number[] }) => {
    const existing = dollarRates.find((r) => r.year === data.year && r.month === data.month);
    if (existing) {
      updateDollarRate.mutate({ id: existing.id, data: { rate: data.rate, prices: data.prices } });
    } else {
      createDollarRate.mutate(data);
    }
  };

  const { data: goals = [], isLoading } = useQuery<FinancialGoal[]>({
    queryKey: ["/api/financial-goals"],
    queryFn: async () => {
      const res = await fetch("/api/financial-goals");
      if (!res.ok) throw new Error("Failed to fetch financial goals");
      return res.json();
    },
  });

  const { data: budgetQuarters = [] } = useQuery<BudgetQuarter[]>({
    queryKey: ["/api/budget-quarters"],
    queryFn: async () => {
      const res = await fetch("/api/budget-quarters");
      if (!res.ok) throw new Error("Failed to fetch budget quarters");
      return res.json();
    },
  });

  const createBudgetQuarter = useMutation({
    mutationFn: async (data: { months: BudgetMonthEntry[] }) => {
      const res = await fetch("/api/budget-quarters", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error("Failed to create budget quarter");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/budget-quarters"] });
      setBudgetFormOpen(false);
    },
  });

  const updateBudgetQuarter = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { months: BudgetMonthEntry[] } }) => {
      const res = await fetch(`/api/budget-quarters/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error("Failed to update budget quarter");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/budget-quarters"] });
      setBudgetFormOpen(false);
    },
  });

  const openBudgetCreate = () => {
    setBudgetFormMonths(lastThreeMonths());
    setBudgetFormOpen(true);
  };
  // Desde el calendario se carga o edita solo el mes tocado.
  const openBudgetEditMonth = (year: number, month: number) => {
    setBudgetFormMonths([{ year, month, label: monthLabel(year, month) }]);
    setBudgetCalendarOpen(false);
    setBudgetFormOpen(true);
  };
  const handleBudgetFormSubmit = (data: { months: BudgetMonthEntry[] }) => {
    // Cada mes guardado pisa ese mes en todas las cargas que ya lo tenían (se solapan), así
    // todos los promedios usan lo mismo. Los meses que no estaban en ninguna carga van a una
    // carga nueva (salvo los que quedaron vacíos).
    const byKey = new Map(data.months.map((m) => [`${m.year}-${m.month}`, m]));
    const covered = new Set<string>();
    budgetQuarters.forEach((q) => {
      let changed = false;
      const months = q.months.map((m) => {
        const key = `${m.year}-${m.month}`;
        const upd = byKey.get(key);
        if (!upd) return m;
        covered.add(key);
        if (upd.fixed === m.fixed && upd.variable === m.variable && upd.savings === m.savings) return m;
        changed = true;
        return { ...m, fixed: upd.fixed, variable: upd.variable, savings: upd.savings };
      });
      if (changed) updateBudgetQuarter.mutate({ id: q.id, data: { months } });
    });
    const fresh = data.months.filter((m) => !covered.has(`${m.year}-${m.month}`) && !budgetEntryEmpty(m));
    if (fresh.length) createBudgetQuarter.mutate({ months: fresh });
    else setBudgetFormOpen(false);
  };

  const { data: budgetCategories = [] } = useQuery<BudgetCategory[]>({
    queryKey: ["/api/budget-categories"],
    queryFn: async () => {
      const res = await fetch("/api/budget-categories");
      if (!res.ok) throw new Error("Failed to fetch budget categories");
      return res.json();
    },
  });

  const createBudgetCategory = useMutation({
    mutationFn: async (data: { name: string; months: BudgetCategoryMonthEntry[] }) => {
      const res = await fetch("/api/budget-categories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error("Failed to create budget category");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/budget-categories"] });
      setBudgetCategoryFormOpen(false);
    },
  });

  const updateBudgetCategory = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name?: string; months?: BudgetCategoryMonthEntry[] } }) => {
      const res = await fetch(`/api/budget-categories/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error("Failed to update budget category");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/budget-categories"] });
      setBudgetCategoryFormOpen(false);
      setBudgetCategoryFormTarget(null);
      setBudgetRenameOpen(false);
      setRenamingBudgetCategory(null);
    },
  });

  const openBudgetCategoryCreate = () => {
    setBudgetCategoryFormTarget(null);
    setBudgetCategoryFormMonths(lastThreeMonths());
    setBudgetCategoriesDetailOpen(false);
    setBudgetCategoryFormOpen(true);
  };
  const openBudgetCategoryRename = (category: BudgetCategory) => {
    setRenamingBudgetCategory(category);
    setBudgetCategoriesDetailOpen(false);
    setBudgetRenameOpen(true);
  };
  // Desde el calendario se edita solo el mes tocado.
  const openBudgetCategoryEditMonth = (category: BudgetCategory, year: number, month: number) => {
    setBudgetCategoryFormTarget(category);
    setBudgetCategoryFormMonths([{ year, month, label: monthLabel(year, month) }]);
    setBudgetCategoriesCalendarOpen(false);
    setBudgetCategoryFormOpen(true);
  };
  const openBudgetCategoryCreateForMonth = (year: number, month: number) => {
    setBudgetCategoryFormTarget(null);
    setBudgetCategoryFormMonths([{ year, month, label: monthLabel(year, month) }]);
    setBudgetCategoriesCalendarOpen(false);
    setBudgetCategoryFormOpen(true);
  };

  const handleBudgetCategorySubmit = (data: { name: string; months: BudgetCategoryMonthEntry[] }) => {
    const existing =
      budgetCategoryFormTarget || budgetCategories.find((c) => c.name.trim().toLowerCase() === data.name.trim().toLowerCase());
    if (existing) {
      updateBudgetCategory.mutate({ id: existing.id, data: { name: data.name, months: mergeIntoHistory(existing, data.months) } });
    } else {
      createBudgetCategory.mutate({ ...data, months: filledMonths(data.months) });
    }
  };

  const handleBudgetCategoryRename = (name: string) => {
    if (!renamingBudgetCategory) return;
    updateBudgetCategory.mutate({ id: renamingBudgetCategory.id, data: { name } });
  };

  const deleteBudgetCategory = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/budget-categories/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete budget category");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/budget-categories"] });
    },
  });

  const handleBudgetCategoryDelete = (category: BudgetCategory) => {
    if (window.confirm(`¿Eliminar la categoría "${category.name}"? No se puede deshacer.`)) {
      deleteBudgetCategory.mutate(category.id);
    }
  };

  const handleBudgetCategoryUpdateMonths = (category: BudgetCategory, months: BudgetCategoryMonthEntry[]) => {
    updateBudgetCategory.mutate({ id: category.id, data: { months: mergeIntoHistory(category, months) } });
  };

  const { data: incomeSources = [] } = useQuery<IncomeSource[]>({
    queryKey: ["/api/income-sources"],
    queryFn: async () => {
      const res = await fetch("/api/income-sources");
      if (!res.ok) throw new Error("Failed to fetch income sources");
      return res.json();
    },
  });

  const createIncomeSource = useMutation({
    mutationFn: async (data: { name: string; kind: IncomeSourceKind; months: BudgetCategoryMonthEntry[] }) => {
      const res = await fetch("/api/income-sources", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error("Failed to create income source");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/income-sources"] });
      setIncomeFormOpen(false);
    },
  });

  const updateIncomeSource = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name?: string; kind?: IncomeSourceKind; months?: BudgetCategoryMonthEntry[] } }) => {
      const res = await fetch(`/api/income-sources/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error("Failed to update income source");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/income-sources"] });
      setIncomeFormOpen(false);
      setIncomeFormTarget(null);
    },
  });

  const deleteIncomeSource = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/income-sources/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete income source");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/income-sources"] });
    },
  });

  const openIncomeCreate = () => {
    setIncomeFormTarget(null);
    setIncomeFormMonths(lastThreeMonths());
    setIncomeDetailOpen(false);
    setIncomeFormOpen(true);
  };
  // Sin mes elegido (desde el detalle) se editan los últimos 3 meses cargados; desde el calendario,
  // solo el mes tocado.
  const openIncomeEdit = (source: IncomeSource, year?: number, month?: number) => {
    setIncomeFormTarget(source);
    setIncomeFormMonths(year !== undefined && month !== undefined ? [{ year, month, label: monthLabel(year, month) }] : editWindowFor(source));
    setIncomeDetailOpen(false);
    setIncomeCalendarOpen(false);
    setIncomeFormOpen(true);
  };
  const openIncomeCreateForMonth = (year: number, month: number) => {
    setIncomeFormTarget(null);
    setIncomeFormMonths([{ year, month, label: monthLabel(year, month) }]);
    setIncomeCalendarOpen(false);
    setIncomeFormOpen(true);
  };

  const handleIncomeSubmit = (data: { name: string; kind: IncomeSourceKind; months: BudgetCategoryMonthEntry[] }) => {
    const existing =
      incomeFormTarget || incomeSources.find((s) => s.name.trim().toLowerCase() === data.name.trim().toLowerCase());
    if (existing) {
      updateIncomeSource.mutate({ id: existing.id, data: { name: data.name, kind: data.kind, months: mergeIntoHistory(existing, data.months) } });
    } else {
      createIncomeSource.mutate({ ...data, months: filledMonths(data.months) });
    }
  };

  const handleIncomeDelete = (source: IncomeSource) => {
    if (window.confirm(`¿Eliminar el ingreso "${source.name}"? No se puede deshacer.`)) {
      deleteIncomeSource.mutate(source.id);
    }
  };

  // Guarda lo importado con IA usando las mismas reglas que los formularios: cada mes pisa lo que
  // había para ese mes (presupuesto, categorías, ingresos) y conserva el resto del historial.
  // Las categorías e ingresos se buscan por nombre (sin mayúsculas) para sumarse a los existentes.
  const handleAiImportApply = ({ months, newRates, goalSavings }: AiImportApply) => {
    handleBudgetFormSubmit({
      months: months.map((m) => ({ year: m.year, month: m.month, fixed: m.fixed, variable: m.variable, savings: m.savings })),
    });

    // La IA ya intenta reutilizar los nombres existentes; por las dudas, acá se comparan sin
    // mayúsculas, tildes ni espacios de más.
    const norm = normName;
    const groupByName = <T extends { name: string; amount: number }>(pick: (m: AiImportMonth) => T[]) => {
      const out = new Map<string, { name: string; first: T; months: BudgetCategoryMonthEntry[] }>();
      months.forEach((m) =>
        pick(m).forEach((item) => {
          const key = norm(item.name);
          const g = out.get(key) || { name: item.name.trim(), first: item, months: [] };
          // Dos ítems del mismo mes que van al mismo lugar se suman (no se pisan).
          const sameMonth = g.months.find((x) => x.year === m.year && x.month === m.month);
          if (sameMonth) sameMonth.amount = Math.round((sameMonth.amount + item.amount) * 100) / 100;
          else g.months.push({ year: m.year, month: m.month, amount: item.amount });
          out.set(key, g);
        }),
      );
      return Array.from(out.values());
    };

    groupByName((m) => m.categories).forEach((g) => {
      const existing = budgetCategories.find((c) => norm(c.name) === norm(g.name));
      if (existing) updateBudgetCategory.mutate({ id: existing.id, data: { months: mergeIntoHistory(existing, g.months) } });
      else createBudgetCategory.mutate({ name: g.name, months: filledMonths(g.months) });
    });

    groupByName((m) => m.incomes).forEach((g) => {
      const existing = incomeSources.find((s) => norm(s.name) === norm(g.name));
      if (existing) updateIncomeSource.mutate({ id: existing.id, data: { months: mergeIntoHistory(existing, g.months) } });
      else createIncomeSource.mutate({ name: g.name, kind: g.first.kind, months: filledMonths(g.months) });
    });

    // Se guarda en el calendario como un precio anotado ese mes (promedio = ese precio).
    newRates.forEach((r) => createDollarRate.mutate({ year: r.year, month: r.month, rate: Math.round(r.rate), prices: [r.rate] }));

    // Ahorros asignados a metas: cada mes queda como aporte mensual de la meta.
    const byGoal = new Map<string, AiImportApply["goalSavings"]>();
    goalSavings.forEach((g) => byGoal.set(g.goalId, [...(byGoal.get(g.goalId) || []), g]));
    byGoal.forEach((entries, goalId) => {
      const goal = goals.find((g) => g.id === goalId);
      if (!goal) return;
      let updated: FinancialGoal = goal;
      entries.forEach((e) => {
        updated = { ...updated, ...applyMonthlyToGoal(updated, e.year, e.month, e.amount, e.holdingId) };
      });
      updateGoal.mutate({ id: goal.id, data: { monthlyProgress: updated.monthlyProgress, holdings: updated.holdings, history: updated.history } });
    });

    setAiImportOpen(false);
    const n = months.length;
    const toGoals = byGoal.size ? ` y se sumó ahorro a ${byGoal.size} ${byGoal.size === 1 ? "meta" : "metas"}` : "";
    toast({ title: "✨ Importación lista", description: `Se cargaron ${n} ${n === 1 ? "mes" : "meses"} desde el archivo${toGoals}.` });
  };

  const createGoal = useMutation({
    mutationFn: async (data: any) => {
      const res = await fetch("/api/financial-goals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error("Failed to create goal");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/financial-goals"] });
      setFormOpen(false);
    },
    onError: () => toast({ title: "No se pudo crear la meta. Probá de nuevo." }),
  });

  // Si el saldo cruzó algún hito (o el objetivo), lo celebramos.
  const celebrateGoal = (goal: FinancialGoal, before: number, after: number) => {
    if ((goal.target || 0) <= 0) return;
    const unlocked = goalMilestones(goal).filter((m) => before < m.amount && after >= m.amount);
    if (before < goal.target && after >= goal.target) {
      toast({ title: `🏆 ¡Meta completada! ${goal.emoji} ${goal.name}` });
    } else if (unlocked.length) {
      const m = unlocked[unlocked.length - 1];
      toast({ title: `${m.emoji || "⭐"} ¡Hito desbloqueado!`, description: `${m.name || "Hito"} · ${goal.name}` });
    }
  };

  const updateGoal = useMutation({
    // celebrate=false: quien llama celebra por su cuenta (p. ej. al terminar la animación de crecimiento).
    mutationFn: async ({ id, data }: { id: string; data: any; celebrate?: boolean }) => {
      const res = await fetch(`/api/financial-goals/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error("Failed to update goal");
      return res.json();
    },
    onSuccess: (updated: FinancialGoal, { id, celebrate = true }) => {
      const prev = goals.find((g) => g.id === id);
      if (celebrate && prev && updated) celebrateGoal(updated, goalSaved(prev), goalSaved(updated));
      queryClient.invalidateQueries({ queryKey: ["/api/financial-goals"] });
      setFormOpen(false);
    },
    onError: () => {
      toast({ title: "No se pudo guardar. Probá de nuevo." });
    },
  });

  const deleteGoal = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/financial-goals/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete goal");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/financial-goals"] });
      setFormOpen(false);
      setDetailGoalId(null);
    },
  });

  const detailGoal = goals.find((g) => g.id === detailGoalId) || null;
  const timelineGoal = goals.find((g) => g.id === timelineGoalId) || null;
  const totalSaved = goals.reduce((a, g) => a + goalSaved(g), 0);
  const totalTarget = goals.reduce((a, g) => a + (g.target || 0), 0);
  const overallPct = totalTarget > 0 ? Math.round((totalSaved / totalTarget) * 100) : 0;

  const openCreate = (initialDate = "") => {
    setFormGoal(null);
    setFormInitialDate(initialDate);
    setFormOpen(true);
  };
  const openEdit = (g: FinancialGoal) => {
    setFormGoal(g);
    setFormOpen(true);
  };

  const handleFormSubmit = (data: { name: string; emoji: string; color: string; target: number; targetDate: string | null; holdings: Holding[]; flow: Flow }) => {
    if (formGoal) {
      updateGoal.mutate({ id: formGoal.id, data });
    } else {
      const history: HistoryEntry[] = [];
      data.holdings.forEach((h) => {
        if (h.amount > 0) history.push({ id: genId(), amount: h.amount, date: Date.now(), note: "Saldo inicial", inst: h.instrument, holdingId: h.id });
      });
      createGoal.mutate({ ...data, history });
    }
  };

  const handleDelete = () => {
    if (!formGoal) return;
    if (window.confirm(`¿Borrar la meta "${formGoal.name}"? No se puede deshacer.`)) {
      deleteGoal.mutate(formGoal.id);
    }
  };

  const handleAddFlow = (holdingId: string) => {
    if (!detailGoal) return;
    const mf = detailGoal.flow.amount || 0;
    if (mf <= 0) {
      toast({ title: "Definí un monto de flujo primero" });
      return;
    }
    const enable = flowEnable(detailGoal.flow);
    if (Date.now() < enable) {
      toast({ title: `El flujo se habilita el ${dmy(enable)}` });
      return;
    }
    const holding = detailGoal.holdings.find((h) => h.id === holdingId) || detailGoal.holdings[0];
    if (!holding) {
      toast({ title: "Agregá un instrumento a la meta" });
      return;
    }
    const holdings = detailGoal.holdings.map((h) => (h.id === holding.id ? { ...h, amount: (h.amount || 0) + mf } : h));
    const history = [...(detailGoal.history || []), { id: genId(), amount: mf, date: Date.now(), note: "Flujo", inst: holding.instrument, holdingId: holding.id }];
    const flow = { ...detailGoal.flow, anchor: Date.now() };
    updateGoal.mutate({ id: detailGoal.id, data: { holdings, history, flow } });
    toast({ title: `+${moneyPairText(mf, dollarRates)} en ${holding.instrument}` });
  };

  const handleSetFlowAnchor = (timestamp: number) => {
    if (!detailGoal) return;
    updateGoal.mutate({ id: detailGoal.id, data: { flow: { ...detailGoal.flow, anchor: timestamp } } });
  };

  // Lo cargado en un mes de la línea de tiempo también suma al saldo de la meta, en el
  // instrumento elegido para ese mes. Si el mes ya tenía monto, primero se le saca al instrumento
  // donde estaba y después se suma el nuevo (así corregir o cambiar de instrumento no duplica).
  // Secuencia: popup "Agregaste…" → se cierra el detalle → la barra de la meta crece animada.
  const handleSaveMonthlyAmount = (year: number, month: number, amount: number, holdingId: string) => {
    if (!timelineGoal) return;
    const goal = timelineGoal;
    const existing = Array.isArray(goal.monthlyProgress) ? goal.monthlyProgress : [];
    const idx = existing.findIndex((e) => e.year === year && e.month === month);
    const prevEntry = idx >= 0 ? existing[idx] : null;
    const prevAmount = prevEntry?.amount || 0;

    // Meta sin instrumentos: se crea "Aportes mensuales" para recibir el monto.
    let holdings = [...goal.holdings];
    let target = holdings.find((h) => h.id === holdingId);
    if (!target) {
      target = holdings[0] || { id: genId(), instrument: "Aportes mensuales", broker: "", amount: 0 };
      if (!holdings.length) holdings = [target];
    }
    const targetHolding = target;
    // Cargas viejas sin instrumento guardado se habían sumado al primero.
    const prevHolding = prevAmount ? holdings.find((h) => h.id === prevEntry?.holdingId) || holdings[0] : null;

    const next: FinancialGoalMonthlyEntry[] = [...existing];
    const entry: FinancialGoalMonthlyEntry = { year, month, amount, holdingId: targetHolding.id };
    if (idx >= 0) next[idx] = entry;
    else next.push(entry);

    const moved = !!prevHolding && prevHolding.id !== targetHolding.id;
    const delta = amount - prevAmount;
    if (delta === 0 && !moved) {
      updateGoal.mutate({ id: goal.id, data: { monthlyProgress: next } });
      return;
    }

    const adjust = (id: string, by: number) => {
      holdings = holdings.map((h) => (h.id === id ? { ...h, amount: Math.max(0, (h.amount || 0) + by) } : h));
    };
    const note = `Mes ${monthLabel(year, month)}`;
    const history = [...(goal.history || [])];
    const log = (h: Holding, by: number) => history.push({ id: genId(), amount: by, date: Date.now(), note, inst: h.instrument, holdingId: h.id });
    if (moved) {
      adjust(prevHolding!.id, -prevAmount);
      log(prevHolding!, -prevAmount);
      adjust(targetHolding.id, amount);
      if (amount) log(targetHolding, amount);
    } else {
      adjust(targetHolding.id, delta);
      log(targetHolding, delta);
    }

    const before = goalSaved(goal);
    const after = holdings.reduce((a, h) => a + (Number(h.amount) || 0), 0);
    updateGoal.mutate({ id: goal.id, data: { monthlyProgress: next, holdings, history }, celebrate: false });

    const shown = moved ? amount : delta;
    const popup = toast({
      title:
        shown >= 0
          ? `Agregaste ${moneyPairText(shown, dollarRates)} en ${targetHolding.instrument}`
          : `Ajustaste ${moneyPairText(-shown, dollarRates)} menos en ${targetHolding.instrument}`,
      description: `${goal.emoji} ${goal.name} · ${note}`,
    });
    setTimeout(() => {
      popup.dismiss();
      setTimelineGoalId(null);
      // Esperamos a que termine de cerrarse el diálogo para que el crecimiento se vea entero.
      setTimeout(() => {
        setGoalGrow({ goalId: goal.id, from: before, to: after, key: Date.now() });
        setTimeout(() => {
          setGoalGrow((g) => (g && g.goalId === goal.id ? null : g));
          celebrateGoal(goal, before, after);
        }, GOAL_GROW_MS + 100);
      }, 250);
    }, 1600);
  };

  // Guarda una acción que propuso la IA en el chat y que el usuario confirmó. Devuelve un mensaje
  // de error si no se puede guardar (y entonces queda pendiente), o null si se mandó a guardar.
  const handleChatAction = (a: ChatAction): string | null => {
    let rate = 1;
    if (a.currency === "ARS") {
      const r = currentMonthRate(dollarRates);
      if (!r) {
        const now = new Date();
        return `Para registrar montos en pesos anotá la cotización de ${monthLabel(now.getFullYear(), now.getMonth())} en el calendario del dólar.`;
      }
      rate = r;
    }
    const usd = (n: number) => Math.round((n / rate) * 100) / 100;
    const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(a.target_date) ? a.target_date : null;
    const goal = goals.find((g) => normName(g.name) === normName(a.goal_name));

    if (a.type === "crear_meta") {
      if (goal) return `Ya tenés una meta llamada "${goal.name}".`;
      const holdings: Holding[] =
        a.amount > 0 ? [{ id: genId(), instrument: a.instrument.trim() || "Aportes", broker: a.broker.trim(), amount: usd(a.amount) }] : [];
      const history: HistoryEntry[] = holdings.map((h) => ({ id: genId(), amount: h.amount, date: Date.now(), note: "Saldo inicial", inst: h.instrument, holdingId: h.id }));
      createGoal.mutate({
        name: a.goal_name.trim(),
        emoji: a.emoji.trim() || "🎯",
        color: PALETTE[goals.length % PALETTE.length],
        target: Math.round(usd(a.target)),
        targetDate,
        holdings,
        flow: DEFAULT_FLOW,
        history,
      });
      toast({ title: `${a.emoji || "🎯"} Meta creada: ${a.goal_name}` });
      return null;
    }

    if (!goal) return `No encontré la meta "${a.goal_name}". Si es nueva, confirmá primero la creación.`;

    if (a.type === "registrar_inversion") {
      const amount = usd(a.amount);
      if (amount <= 0) return "El monto tiene que ser mayor a cero.";
      const holdings = [...goal.holdings];
      let holding = a.instrument.trim()
        ? holdings.find((h) => normName(h.instrument) === normName(a.instrument) && normName(h.broker || "") === normName(a.broker))
        : holdings[0];
      if (!holding) {
        holding = { id: genId(), instrument: a.instrument.trim() || "Aportes", broker: a.broker.trim(), amount: 0 };
        holdings.push(holding);
      }
      const target = holding;
      const nextHoldings = holdings.map((h) => (h.id === target.id ? { ...h, amount: (h.amount || 0) + amount } : h));
      const history = [...(goal.history || []), { id: genId(), amount, date: Date.now(), note: a.note.trim() || "Inversión", inst: target.instrument, holdingId: target.id }];
      updateGoal.mutate({ id: goal.id, data: { holdings: nextHoldings, history } });
      toast({ title: `+${moneyPairText(amount, dollarRates)} en ${target.instrument}`, description: `${goal.emoji} ${goal.name}` });
      return null;
    }

    const data: { target?: number; targetDate?: string } = {};
    if (a.target > 0) data.target = Math.round(usd(a.target));
    if (targetDate) data.targetDate = targetDate;
    if (!Object.keys(data).length) return "No hay cambios para guardar.";
    updateGoal.mutate({ id: goal.id, data });
    toast({ title: `${goal.emoji} Meta actualizada: ${goal.name}` });
    return null;
  };

  const titleLongPress = useLongPress(
    () => openCreate(),
    () => toast({ title: "Mantené presionado el título para crear una meta" })
  );

  return (
    <DollarRatesContext.Provider value={dollarRates}>
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="px-5 pt-4 pb-3 border-b border-border/60">
        <h2 className="font-display font-semibold text-lg cursor-pointer select-none inline-block" {...titleLongPress}>
          Metas financieras
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">Mantené presionado el título para crear una meta</p>
        <DollarSubtitle rates={dollarRates} onLongPress={() => setDollarActionSheetOpen(true)} />
      </div>

      <div className="px-5 pt-3 flex items-center justify-between gap-3">
        <div className="inline-flex bg-muted rounded-xl p-1 gap-1">
          <button onClick={() => setView("preview")} className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${view === "preview" ? "bg-card shadow-sm text-foreground" : "text-muted-foreground"}`}>
            Objetivos
          </button>
          <button onClick={() => setView("dashboard")} className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${view === "dashboard" ? "bg-card shadow-sm text-foreground" : "text-muted-foreground"}`}>
            Panel
          </button>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-xs text-muted-foreground hidden sm:block">Tocá una meta para ver el detalle · mantené presionada para editar</p>
          <Button type="button" variant="outline" size="sm" className="gap-1.5 shrink-0" onClick={() => setAiImportOpen(true)}>
            <Sparkles className="h-3.5 w-3.5" /> Importar con IA
          </Button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto minimal-scrollbar px-5 py-4">
        {isLoading ? (
          <div className="text-center text-sm text-muted-foreground py-10">Cargando metas...</div>
        ) : view === "preview" ? (
          <div className="space-y-6">
            {GOAL_HORIZONS.map((h) => {
              const goalsInHorizon = goals.filter((g) => goalHorizon(g.targetDate) === h.key);
              if (!goalsInHorizon.length && h.key === "sinFecha") return null;
              const isOpen = !collapsedHorizons.has(h.key);
              return (
                <div key={h.key}>
                  <HorizonHeader
                    horizon={h}
                    count={goalsInHorizon.length}
                    isOpen={isOpen}
                    onToggle={() => toggleHorizon(h.key)}
                    onLongPress={h.key !== "sinFecha" ? () => openCreate(horizonDefaultDate(h.key)) : undefined}
                  />
                  {isOpen && (
                    <div className="grid grid-cols-1 gap-3">
                      {goalsInHorizon.map((g) => (
                        <GoalPreviewCard key={g.id} goal={g} grow={goalGrow?.goalId === g.id ? goalGrow : null} onTap={() => setDetailGoalId(g.id)} onLongPress={() => openEdit(g)} onOpenTimeline={() => setTimelineGoalId(g.id)} />
                      ))}
                      {!goalsInHorizon.length && (
                        <p className="text-xs text-muted-foreground px-0.5">Sin objetivos todavía · mantené presionado el título para agregar uno</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="rounded-2xl border border-border bg-card p-4">
              <div className="text-xs text-muted-foreground">Total ahorrado</div>
              <div className="font-display text-3xl font-medium mt-1"><Money usd={totalSaved} /></div>
              <div className="text-sm text-muted-foreground mt-1">de <Money usd={totalTarget} /> en objetivos</div>
              <div className="h-2 rounded-full bg-muted overflow-hidden mt-3">
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.min(100, overallPct)}%` }} />
              </div>
              <div className="flex justify-between mt-3 text-sm">
                <span>
                  <span className="font-display font-medium">{totalTarget > 0 ? `${overallPct}%` : "—"}</span> <span className="text-muted-foreground">progreso general</span>
                </span>
                <span>
                  <span className="font-display font-medium">{goals.length}</span> <span className="text-muted-foreground">{goals.length === 1 ? "meta activa" : "metas activas"}</span>
                </span>
              </div>
            </div>

            {/* Izquierda: misiones de ahorro e ingresos · derecha: presupuesto e instrumentos */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              <div className="space-y-4">
                <SavingMissionsCard missions={savingMissions} onAdd={() => openMissionForm(null)} onToggle={handleMissionToggle} onEdit={openMissionForm} onOpenCalendar={() => setMissionCalendarOpen(true)} />
                <IncomeCard sources={incomeSources} onOpenDetail={() => setIncomeDetailOpen(true)} onOpenCalendar={() => setIncomeCalendarOpen(true)} />
              </div>
              <div className="space-y-4">
                <BudgetCard
                  quarters={budgetQuarters}
                  categories={budgetCategories}
                  onLongPressQuarter={openBudgetCreate}
                  onOpenCategoriesDetail={() => setBudgetCategoriesDetailOpen(true)}
                  onOpenQuarterCalendar={() => setBudgetCalendarOpen(true)}
                  onOpenCategoriesCalendar={() => setBudgetCategoriesCalendarOpen(true)}
                />
                <DistributionCard goals={goals} />
              </div>
            </div>
            <FinanceChatCard onConfirmAction={handleChatAction} />
            <MovementsCard goals={goals} />
          </div>
        )}
      </div>

      <GoalFormDialog open={formOpen} onOpenChange={setFormOpen} goal={formGoal} initialTargetDate={formInitialDate} onSubmit={handleFormSubmit} onDelete={handleDelete} />
      <GoalDetailDialog
        goal={detailGoal}
        open={!!detailGoal && !calendarOpen}
        onOpenChange={(v) => {
          if (!v) setDetailGoalId(null);
        }}
        onEdit={() => {
          if (detailGoal) {
            setDetailGoalId(null);
            openEdit(detailGoal);
          }
        }}
        onAddFlow={handleAddFlow}
        onSetFlowAnchor={handleSetFlowAnchor}
        onOpenCalendar={() => setCalendarOpen(true)}
      />
      <GoalCalendarDialog
        goal={detailGoal}
        open={!!detailGoal && calendarOpen}
        onOpenChange={(v) => {
          if (!v) setCalendarOpen(false);
        }}
        onBack={() => setCalendarOpen(false)}
      />
      <GoalTimelineDetailDialog
        goal={timelineGoal}
        open={!!timelineGoal}
        onOpenChange={(v) => {
          if (!v) setTimelineGoalId(null);
        }}
        onSaveMonth={handleSaveMonthlyAmount}
      />
      <BudgetFormDialog
        open={budgetFormOpen}
        onOpenChange={setBudgetFormOpen}
        quarters={budgetQuarters}
        months={budgetFormMonths}
        onSubmit={handleBudgetFormSubmit}
      />
      <BudgetCategoriesDetailDialog
        categories={budgetCategories}
        open={budgetCategoriesDetailOpen}
        onOpenChange={setBudgetCategoriesDetailOpen}
        onAddCategory={openBudgetCategoryCreate}
        onRenameCategory={openBudgetCategoryRename}
        onDeleteCategory={handleBudgetCategoryDelete}
        onUpdateCategoryMonths={handleBudgetCategoryUpdateMonths}
      />
      <BudgetCategoryFormDialog
        open={budgetCategoryFormOpen}
        onOpenChange={(v) => {
          setBudgetCategoryFormOpen(v);
          if (!v) setBudgetCategoryFormTarget(null);
        }}
        category={budgetCategoryFormTarget}
        categories={budgetCategories}
        months={budgetCategoryFormMonths}
        onSubmit={handleBudgetCategorySubmit}
      />
      <BudgetCategoryRenameDialog
        category={renamingBudgetCategory}
        open={budgetRenameOpen}
        onOpenChange={(v) => {
          setBudgetRenameOpen(v);
          if (!v) setRenamingBudgetCategory(null);
        }}
        onSubmit={handleBudgetCategoryRename}
      />
      <SavingMissionsCalendarDialog missions={savingMissions} open={missionCalendarOpen} onOpenChange={setMissionCalendarOpen} />
      <SavingMissionFormDialog open={missionFormOpen} onOpenChange={setMissionFormOpen} mission={missionFormTarget} onSubmit={handleMissionSubmit} onDelete={handleMissionDelete} />
      <BudgetCalendarDialog
        quarters={budgetQuarters}
        open={budgetCalendarOpen}
        onOpenChange={setBudgetCalendarOpen}
        onEditMonth={openBudgetEditMonth}
      />
      <BudgetCategoriesCalendarDialog
        categories={budgetCategories}
        open={budgetCategoriesCalendarOpen}
        onOpenChange={setBudgetCategoriesCalendarOpen}
        onEditCategory={openBudgetCategoryEditMonth}
        onSaveMonthAmount={(category, entry) => handleBudgetCategoryUpdateMonths(category, [entry])}
        onCreateForMonth={openBudgetCategoryCreateForMonth}
      />
      <IncomeDetailDialog
        sources={incomeSources}
        open={incomeDetailOpen}
        onOpenChange={setIncomeDetailOpen}
        onAdd={openIncomeCreate}
        onEdit={openIncomeEdit}
        onDelete={handleIncomeDelete}
        onUpdateMonths={(source, months) => updateIncomeSource.mutate({ id: source.id, data: { months: mergeIntoHistory(source, months) } })}
      />
      <IncomeFormDialog
        open={incomeFormOpen}
        onOpenChange={(v) => {
          setIncomeFormOpen(v);
          if (!v) setIncomeFormTarget(null);
        }}
        source={incomeFormTarget}
        sources={incomeSources}
        months={incomeFormMonths}
        onSubmit={handleIncomeSubmit}
      />
      <BudgetCategoriesCalendarDialog
        categories={incomeSources}
        open={incomeCalendarOpen}
        onOpenChange={setIncomeCalendarOpen}
        onEditCategory={openIncomeEdit}
        onCreateForMonth={openIncomeCreateForMonth}
        colorFor={(s) => incomeKindColor(s.kind)}
        text={INCOME_CALENDAR_TEXT}
      />
      <DollarActionSheet
        open={dollarActionSheetOpen}
        onOpenChange={setDollarActionSheetOpen}
        onEdit={() => {
          const d = new Date();
          setDollarTarget({ year: d.getFullYear(), month: d.getMonth() });
          setDollarFormOpen(true);
        }}
        onOpenCalendar={() => setDollarCalendarOpen(true)}
      />
      <AiImportDialog open={aiImportOpen} onOpenChange={setAiImportOpen} goals={goals} incomeSources={incomeSources} onApply={handleAiImportApply} />
      <DollarRateFormDialog open={dollarFormOpen} onOpenChange={setDollarFormOpen} target={dollarTarget} rates={dollarRates} onSubmit={handleDollarSubmit} />
      <DollarCalendarDialog rates={dollarRates} open={dollarCalendarOpen} onOpenChange={setDollarCalendarOpen} onEditMonth={openDollarEdit} />
    </div>
    </DollarRatesContext.Provider>
  );
}
