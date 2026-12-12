// ÚNICO punto por el que la IA de finanzas (Gemini) puede leer datos del usuario.
//
// Regla de privacidad: los módulos de IA (finance-ai-chat.ts, finance-ai-import.ts) no importan
// `storage` ni `db`; solo usan las funciones de este archivo, que leen exclusivamente tablas de
// Metas financieras. Nada del resto de la app (habilidades, diario, hábitos, perfil, cuenta,
// email, etc.) pasa por acá, así que nunca puede llegar a la IA. Si en el futuro hace falta darle
// más datos, tiene que ser de finanzas y agregarse en este archivo.
//
// La IA tampoco tiene herramientas ni acceso a la base: solo lee lo que se le manda en el pedido
// y responde texto/JSON. Cualquier cambio que proponga lo guarda el cliente, con las rutas de
// siempre, recién cuando el usuario lo confirma.
import { storage } from "./storage";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const ym = (year: number, month: number) => `${MONTHS[month]} ${year}`;
const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const byMonth = <T extends { year: number; month: number }>(a: T, b: T) => a.year * 12 + a.month - (b.year * 12 + b.month);

// Nombres de categorías de gasto, ingresos y metas ya cargados (para que la importación los reutilice).
export async function financeCategoryNames(userId: string): Promise<{ categories: string[]; incomes: string[]; goals: string[] }> {
  const [categories, incomes, goals] = await Promise.all([
    storage.getBudgetCategories(userId),
    storage.getIncomeSources(userId),
    storage.getFinancialGoals(userId),
  ]);
  return { categories: categories.map((c) => c.name), incomes: incomes.map((s) => s.name), goals: goals.map((g) => g.name) };
}

// Todos los datos de Metas financieras del usuario en un JSON compacto (montos en dólares, como se
// guardan). Se eligen campo por campo: no se manda ningún id interno, userId ni fecha de creación.
export async function financeSnapshot(userId: string) {
  const [quarters, categories, incomes, rates, goals, missions] = await Promise.all([
    storage.getBudgetQuarters(userId),
    storage.getBudgetCategories(userId),
    storage.getIncomeSources(userId),
    storage.getDollarRates(userId),
    storage.getFinancialGoals(userId),
    storage.getSavingMissions(userId),
  ]);

  // Presupuesto por mes: igual que en la app, cada campo sale de la carga más reciente que lo tiene.
  const budget = new Map<string, { year: number; month: number; fixed: number; variable: number; savings: number }>();
  [...quarters]
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .forEach((q) =>
      q.months.forEach((m) => {
        const key = `${m.year}-${m.month}`;
        const cur = budget.get(key) || { year: m.year, month: m.month, fixed: 0, variable: 0, savings: 0 };
        if (m.fixed) cur.fixed = m.fixed;
        if (m.variable) cur.variable = m.variable;
        if (m.savings) cur.savings = m.savings;
        budget.set(key, cur);
      }),
    );

  const monthly = (months: { year: number; month: number; amount: number }[]) =>
    [...months].sort(byMonth).map((m) => ({ mes: ym(m.year, m.month), usd: r2(m.amount) }));

  return {
    nota: "Todos los montos están en dólares (USD). Para pasarlos a pesos usá la cotización del mes.",
    // Cotización de cada mes = promedio de los precios anotados en el calendario del dólar.
    cotizacion_dolar_en_pesos: [...rates].sort(byMonth).map((r) => {
      const prices = (r.prices || []).filter((n) => n > 0);
      const avg = prices.length ? prices.reduce((a, n) => a + n, 0) / prices.length : r.rate;
      return { mes: ym(r.year, r.month), pesos_por_dolar: r2(avg) };
    }),
    presupuesto_mensual: Array.from(budget.values())
      .sort(byMonth)
      .map((m) => ({ mes: ym(m.year, m.month), gastos_fijos: r2(m.fixed), gastos_variables: r2(m.variable), ahorro: r2(m.savings) })),
    gastos_por_categoria: categories.map((c) => ({ categoria: c.name, meses: monthly(c.months) })),
    ingresos: incomes.map((s) => ({ fuente: s.name, tipo: s.kind, meses: monthly(s.months) })),
    metas_financieras: goals.map((g) => ({
      meta: g.name,
      objetivo: r2(g.target),
      ahorrado: r2((g.holdings || []).reduce((a, h) => a + (Number(h.amount) || 0), 0)),
      fecha_objetivo: g.targetDate || null,
      inversiones: (g.holdings || []).map((h) => ({ instrumento: h.instrument, broker: h.broker, monto: r2(h.amount) })),
      aporte_periodico: g.flow?.amount ? { monto: r2(g.flow.amount), cada: `${g.flow.every} ${g.flow.unit}` } : null,
    })),
    misiones_de_ahorro: missions.map((m) => ({
      mision: m.title,
      ahorro_usd: r2(m.amount),
      cumplida: m.done,
      cumplida_el: m.completedAt ? new Date(m.completedAt).toISOString().slice(0, 10) : null,
    })),
  };
}
