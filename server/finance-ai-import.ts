// Importación de finanzas con IA: recibe un PDF, Excel o CSV con movimientos (gastos fijos,
// variables, ahorro, ingresos), le pide a Gemini que extraiga cada movimiento uno por uno y
// después suma en código por mes / categoría / fuente de ingreso. La IA no suma nada: así los
// totales salen exactos aunque el reporte tenga cientos de filas.
import type { Part } from "@google/genai";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { z } from "zod";
import { GEMINI_MODEL, FinanceAiError, getGemini, toFinanceAiError } from "./gemini";

// Texto máximo que se manda de un Excel/CSV (~1M de caracteres, holgado para un año de movimientos).
const MAX_TEXT_CHARS = 1_000_000;

export type ImportFileKind = "pdf" | "xlsx" | "csv";

export function detectFileKind(filename: string, mimeType: string): ImportFileKind | null {
  const name = filename.toLowerCase();
  if (mimeType === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (name.endsWith(".xlsx") || mimeType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") return "xlsx";
  if (name.endsWith(".csv") || name.endsWith(".tsv") || name.endsWith(".txt") || mimeType === "text/csv") return "csv";
  return null;
}

// ---------- Lo que devuelve la IA ----------

const TRANSACTION_TYPES = ["gasto_fijo", "gasto_variable", "ahorro", "ingreso"] as const;

const extractionSchema = z.object({
  currency: z.enum(["ARS", "USD"]),
  transactions: z.array(
    z.object({
      year: z.number().int(),
      month: z.number().int(), // 1-12
      type: z.enum(TRANSACTION_TYPES),
      category: z.string(),
      detail: z.string(),
      amount: z.number(),
      income_kind: z.enum(["activo", "pasivo"]),
    }),
  ),
  notes: z.string(),
});
type Extraction = z.infer<typeof extractionSchema>;

// Mismo esquema en JSON Schema para la salida estructurada (Gemini responde siguiendo este esquema).
const EXTRACTION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["currency", "transactions", "notes"],
  properties: {
    currency: { type: "string", enum: ["ARS", "USD"], description: "Moneda en la que están los montos del documento." },
    transactions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["year", "month", "type", "category", "detail", "amount", "income_kind"],
        properties: {
          year: { type: "integer" },
          month: { type: "integer", description: "Mes del movimiento, 1 = enero ... 12 = diciembre." },
          type: { type: "string", enum: [...TRANSACTION_TYPES] },
          category: { type: "string", description: "Categoría del gasto, o nombre de la fuente de ingreso." },
          detail: { type: "string" },
          amount: { type: "number", description: "Monto positivo, como número (sin separadores de miles)." },
          income_kind: {
            type: "string",
            enum: ["activo", "pasivo"],
            description: "Solo importa para ingresos: activo = requiere trabajo (sueldo, freelance); pasivo = alquileres, dividendos, intereses. Para el resto poné 'activo'.",
          },
        },
      },
    },
    notes: { type: "string", description: "Aclaraciones breves para el usuario (filas dudosas, cosas que no se pudieron leer). Vacío si no hay nada." },
  },
} as const;

const SYSTEM_PROMPT = `Sos un asistente que lee reportes de finanzas personales (exportados de una app o planilla, en PDF, Excel o CSV) y extrae cada movimiento para cargarlo en otra app.

Devolvé UNA entrada por cada fila de movimiento del documento. No sumes ni agrupes vos: el código suma después.
- No incluyas filas de totales o subtotales ("Total de gasto variable", etc.), ni encabezados, ni filas vacías.
- type: "gasto_fijo" para gastos fijos, "gasto_variable" para gastos variables, "ahorro" para lo que se aparta como ahorro o se invierte (en ese caso category = destino del ahorro, ej. "Fondo de emergencia", "Plazo fijo"), "ingreso" para ingresos (sueldo, freelance, cobros).
- amount: número positivo. Ojo con el formato argentino: "1.459.692" son un millón cuatrocientos cincuenta y nueve mil seiscientos noventa y dos; "5.300" son cinco mil trescientos; la coma es el separador decimal.
- year y month: del movimiento (month 1-12). Si el documento solo dice el mes en el título, usalo para todas las filas.
- category: para gastos, la categoría de la fila (completá palabras cortadas por el ancho de columna, ej. "Supermercad" -> "Supermercado", "Comida en la" -> "Comida en la facu" solo si el resto del documento lo deja claro; si no, dejala como está). Si la fila no tiene categoría, elegí la más razonable según el detalle. Para ingresos, el nombre de la fuente (ej. "Freelance", "Sueldo").
- Si el destino de un ahorro equivale a una meta financiera que el usuario ya tiene (te las paso abajo), usá exactamente el nombre de la meta.
- Si una categoría o fuente equivale a una de las que el usuario ya tiene (te las paso abajo), usá exactamente ese nombre, para que se sume a la existente en lugar de crear una duplicada.
- currency: "ARS" si los montos están en pesos (lo normal en reportes argentinos), "USD" si están en dólares.
- Ignorá columnas como "Presupuesto" que no son el monto.`;

export interface AggregatedMonth {
  year: number;
  month: number; // 0-11, como el resto de la app
  fixed: number;
  variable: number;
  savings: number;
  // Ahorro separado por destino (ej. "Fondo de emergencia"), para poder sumarlo a una meta.
  savingsItems: { name: string; amount: number }[];
  categories: { name: string; amount: number }[];
  incomes: { name: string; kind: "activo" | "pasivo"; amount: number }[];
  transactionCount: number;
}

export interface FinanceImportResult {
  currency: "ARS" | "USD";
  months: AggregatedMonth[];
  notes: string;
}


// ---------- Archivo -> contenido para la IA ----------

// Algunas apps exportan hojas con nombres que Excel no permite (ej. "Ingresos/Egresos") y exceljs
// se niega a abrirlas. Antes de leer, se reemplazan esos caracteres en los nombres de hoja del
// archivo. Solo cambia el nombre visible: los valores de las celdas quedan iguales.
async function sanitizeSheetNames(buffer: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);
  const file = zip.file("xl/workbook.xml");
  if (!file) return buffer;
  const xml = await file.async("string");
  const fixed = xml.replace(/(<sheet\b[^>]*?\bname=")([^"]*)(")/g, (_m, pre: string, name: string, post: string) => {
    const clean = name.replace(/[*?:\\/\[\]]/g, "-");
    return pre + clean + post;
  });
  if (fixed === xml) return buffer;
  zip.file("xl/workbook.xml", fixed);
  return zip.generateAsync({ type: "nodebuffer" });
}

async function spreadsheetToText(buffer: Buffer): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load((await sanitizeSheetNames(buffer)) as any);
  } catch {
    throw new FinanceAiError("No se pudo abrir el Excel. Probá guardarlo de nuevo como .xlsx o exportarlo como CSV.");
  }
  const parts: string[] = [];
  workbook.eachSheet((sheet) => {
    const rows: string[] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const values = (row.values as any[]).slice(1).map((v) => cellToText(v));
      if (values.some((v) => v !== "")) rows.push(values.join("\t"));
    });
    if (rows.length) parts.push(`### Hoja: ${sheet.name}\n${rows.join("\n")}`);
  });
  return parts.join("\n\n");
}

function cellToText(v: any): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("result" in v) return cellToText(v.result); // fórmula
    if ("richText" in v) return v.richText.map((t: any) => t.text).join("");
    if ("text" in v) return String(v.text);
    return "";
  }
  return String(v).replace(/[\t\r\n]+/g, " ").trim();
}

// A la IA le llega el contenido del archivo (sin su nombre) y, aparte, los nombres de las
// categorías e ingresos que ya existen. No tiene herramientas: solo responde con el JSON del esquema.
async function buildContent(kind: ImportFileKind, buffer: Buffer): Promise<Part[]> {
  if (kind === "pdf") {
    return [{ inlineData: { mimeType: "application/pdf", data: buffer.toString("base64") } }];
  }
  const text = kind === "xlsx" ? await spreadsheetToText(buffer) : buffer.toString("utf-8");
  if (!text.trim()) throw new FinanceAiError("El archivo está vacío o no se pudo leer.");
  if (text.length > MAX_TEXT_CHARS) {
    throw new FinanceAiError("El archivo es demasiado grande para importarlo de una vez. Probá separándolo por meses.");
  }
  return [{ text: `<archivo>\n${text}\n</archivo>` }];
}

// ---------- Llamada a Gemini ----------

async function extract(content: Part[], existing: { categories: string[]; incomes: string[]; goals: string[] }): Promise<Extraction> {
  const context =
    `Categorías de gasto que el usuario ya tiene: ${existing.categories.length ? existing.categories.join(", ") : "(ninguna)"}\n` +
    `Fuentes de ingreso que el usuario ya tiene: ${existing.incomes.length ? existing.incomes.join(", ") : "(ninguna)"}\n` +
    `Metas financieras que el usuario ya tiene: ${existing.goals.length ? existing.goals.join(", ") : "(ninguna)"}\n\n` +
    "Extraé todos los movimientos de este archivo.";

  const response = await getGemini().models.generateContent({
    model: GEMINI_MODEL,
    contents: [{ role: "user", parts: [...content, { text: context }] }],
    config: {
      systemInstruction: SYSTEM_PROMPT,
      responseMimeType: "application/json",
      responseJsonSchema: EXTRACTION_JSON_SCHEMA,
      maxOutputTokens: 65536,
    },
  });

  const finish = response.candidates?.[0]?.finishReason;
  if (finish === "MAX_TOKENS") {
    throw new FinanceAiError("El archivo tiene demasiados movimientos para importarlo de una vez. Probá separándolo por meses.", 422);
  }
  if (response.promptFeedback?.blockReason || finish === "SAFETY" || finish === "PROHIBITED_CONTENT") {
    throw new FinanceAiError("La IA no pudo procesar este archivo.", 422);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(response.text ?? "");
  } catch {
    throw new FinanceAiError("La IA devolvió una respuesta que no se pudo leer. Probá de nuevo.", 502);
  }
  const result = extractionSchema.safeParse(parsed);
  if (!result.success) throw new FinanceAiError("La IA devolvió datos incompletos. Probá de nuevo.", 502);
  return result.data;
}

// ---------- Suma por mes ----------

const round2 = (n: number) => Math.round(n * 100) / 100;

export function aggregate(extraction: Extraction): AggregatedMonth[] {
  const months = new Map<string, AggregatedMonth & { cat: Map<string, number>; inc: Map<string, { kind: "activo" | "pasivo"; amount: number }>; sav: Map<string, number> }>();
  for (const t of extraction.transactions) {
    const amount = Math.abs(t.amount);
    if (!amount || t.month < 1 || t.month > 12) continue;
    const key = `${t.year}-${t.month - 1}`;
    let m = months.get(key);
    if (!m) {
      m = { year: t.year, month: t.month - 1, fixed: 0, variable: 0, savings: 0, savingsItems: [], categories: [], incomes: [], transactionCount: 0, cat: new Map(), inc: new Map(), sav: new Map() };
      months.set(key, m);
    }
    m.transactionCount++;
    const name = t.category.trim() || (t.type === "ingreso" ? "Ingresos" : "Otros");
    if (t.type === "ingreso") {
      const prev = m.inc.get(name);
      m.inc.set(name, { kind: prev?.kind ?? t.income_kind, amount: (prev?.amount ?? 0) + amount });
    } else if (t.type === "ahorro") {
      m.savings += amount;
      m.sav.set(name, (m.sav.get(name) ?? 0) + amount);
    } else {
      if (t.type === "gasto_fijo") m.fixed += amount;
      else m.variable += amount;
      m.cat.set(name, (m.cat.get(name) ?? 0) + amount);
    }
  }
  return Array.from(months.values())
    .sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month))
    .map(({ cat, inc, sav, ...m }) => ({
      ...m,
      fixed: round2(m.fixed),
      variable: round2(m.variable),
      savings: round2(m.savings),
      savingsItems: Array.from(sav, ([name, amount]) => ({ name, amount: round2(amount) })),
      categories: Array.from(cat, ([name, amount]) => ({ name, amount: round2(amount) })).sort((a, b) => b.amount - a.amount),
      incomes: Array.from(inc, ([name, v]) => ({ name, kind: v.kind, amount: round2(v.amount) })),
    }));
}

export async function importFinanceFile(
  file: { buffer: Buffer; filename: string; mimeType: string },
  existing: { categories: string[]; incomes: string[]; goals: string[] },
): Promise<FinanceImportResult> {
  const kind = detectFileKind(file.filename, file.mimeType);
  if (!kind) throw new FinanceAiError("Formato no soportado. Subí un PDF, un Excel (.xlsx) o un CSV.");
  const content = await buildContent(kind, file.buffer);
  try {
    const extraction = await extract(content, existing);
    const months = aggregate(extraction);
    if (!months.length) throw new FinanceAiError("No se encontraron movimientos en el archivo.", 422);
    return { currency: extraction.currency, months, notes: extraction.notes };
  } catch (error) {
    throw toFinanceAiError(error);
  }
}
