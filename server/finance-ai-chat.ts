// Chat de finanzas: responde preguntas sobre el historial financiero, da recomendaciones y
// propone registrar metas e inversiones. La IA no guarda nada: devuelve "acciones" propuestas que
// el cliente muestra con Confirmar/Descartar y guarda solo si el usuario confirma.
// Datos que ve la IA: solo los de finance-ai-data.ts (Metas financieras) + la conversación.
import type { Content } from "@google/genai";
import { z } from "zod";
import { financeSnapshot } from "./finance-ai-data";
import { GEMINI_MODEL, FinanceAiError, getGemini, toFinanceAiError } from "./gemini";

export const chatRequestSchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "model"]), text: z.string().min(1).max(6000) }))
    .min(1)
    .max(40),
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

// ---------- Acciones que la IA puede proponer ----------

const ACTION_TYPES = ["crear_meta", "registrar_inversion", "editar_meta"] as const;

const actionSchema = z.object({
  type: z.enum(ACTION_TYPES),
  goal_name: z.string(),
  emoji: z.string(),
  target: z.number(),
  target_date: z.string(),
  instrument: z.string(),
  broker: z.string(),
  amount: z.number(),
  currency: z.enum(["USD", "ARS"]),
  note: z.string(),
});
export type ChatAction = z.infer<typeof actionSchema>;

const responseSchema = z.object({ reply: z.string(), actions: z.array(actionSchema) });

const RESPONSE_JSON_SCHEMA = {
  type: "object",
  required: ["reply", "actions"],
  properties: {
    reply: { type: "string", description: "La respuesta para el usuario." },
    actions: {
      type: "array",
      description: "Cambios a registrar que el usuario pidió explícitamente. Vacío si no pidió registrar nada.",
      items: {
        type: "object",
        required: ["type", "goal_name", "emoji", "target", "target_date", "instrument", "broker", "amount", "currency", "note"],
        properties: {
          type: { type: "string", enum: [...ACTION_TYPES] },
          goal_name: { type: "string", description: "Nombre de la meta (nueva o existente, escrito igual que en los datos)." },
          emoji: { type: "string", description: "Un emoji para una meta nueva; vacío en otras acciones." },
          target: { type: "number", description: "Monto objetivo de la meta, en la moneda de 'currency'. 0 si no cambia o no se sabe." },
          target_date: { type: "string", description: "Fecha objetivo YYYY-MM-DD. Vacío si no hay o no cambia." },
          instrument: { type: "string", description: "Instrumento de la inversión (ej. Plazo fijo, CEDEARs, Dólar MEP). Vacío si no aplica." },
          broker: { type: "string", description: "Broker o banco de la inversión. Vacío si no se sabe." },
          amount: { type: "number", description: "Monto invertido (registrar_inversion) o saldo inicial (crear_meta), en la moneda de 'currency'. 0 si no aplica." },
          currency: { type: "string", enum: ["USD", "ARS"], description: "Moneda de target y amount, tal como la dijo el usuario." },
          note: { type: "string", description: "Nota corta opcional." },
        },
      },
    },
  },
} as const;

function systemPrompt(snapshot: unknown): string {
  const today = new Date().toISOString().slice(0, 10);
  return `Sos un asesor de finanzas personales dentro de una app. Hablás en español rioplatense, claro y cercano.
Hoy es ${today}.

Podés hacer tres cosas:
1. Responder preguntas sobre el historial financiero del usuario.
2. Dar recomendaciones concretas para gastar mejor, ahorrar más y llegar a sus metas.
3. Registrar metas financieras e inversiones cuando el usuario lo pide, proponiendo acciones en "actions":
   - crear_meta: meta nueva (goal_name, emoji, target, target_date si la dice; si ya tiene plata puesta, instrument/broker/amount como saldo inicial).
   - registrar_inversion: plata que puso en una meta existente (goal_name exacto de los datos, instrument, broker, amount). Si dice que es para una meta que no existe, proponé primero crear_meta y después registrar_inversion.
   - editar_meta: cambiar el objetivo y/o la fecha de una meta existente (target y/o target_date; dejá en 0 / vacío lo que no cambia).
   Usá la moneda que dijo el usuario en "currency" (si dice pesos, ARS; si no aclara, USD) y no conviertas vos: la app convierte.
   Solo proponé acciones que el usuario pidió explícitamente; si falta un dato imprescindible (monto, a qué meta), preguntá en vez de inventar.
   En "reply" contá brevemente qué vas a registrar y aclará que tiene que confirmarlo con el botón.

Reglas:
- Basate en los datos de abajo. Si algo no está, decilo; no inventes números.
- Cuando des cifras, aclarás si son dólares o pesos. Los datos están en dólares; si hay cotización del mes podés mostrar el equivalente en pesos.
- Hacé las cuentas con cuidado y mostrá de dónde salen cuando sea útil.
- Respuestas cortas: unos pocos párrafos o una lista breve con guiones. Sin tablas ni títulos ni markdown.
- No sos un asesor financiero matriculado: para inversiones, sugerí opciones generales y recomendá informarse antes de decidir.

<datos_financieros>
${JSON.stringify(snapshot)}
</datos_financieros>`;
}

export async function financeChat(userId: string, req: ChatRequest): Promise<{ reply: string; actions: ChatAction[] }> {
  if (req.messages[req.messages.length - 1].role !== "user") {
    throw new FinanceAiError("El último mensaje tiene que ser del usuario.");
  }
  try {
    const snapshot = await financeSnapshot(userId);
    const contents: Content[] = req.messages.map((m) => ({ role: m.role, parts: [{ text: m.text }] }));
    const response = await getGemini().models.generateContent({
      model: GEMINI_MODEL,
      contents,
      config: {
        systemInstruction: systemPrompt(snapshot),
        responseMimeType: "application/json",
        responseJsonSchema: RESPONSE_JSON_SCHEMA,
        maxOutputTokens: 8192,
      },
    });
    if (response.promptFeedback?.blockReason) throw new FinanceAiError("La IA no pudo responder esa pregunta.", 422);
    let parsed: unknown;
    try {
      parsed = JSON.parse(response.text ?? "");
    } catch {
      throw new FinanceAiError("La IA devolvió una respuesta que no se pudo leer. Probá de nuevo.", 502);
    }
    const result = responseSchema.safeParse(parsed);
    if (!result.success || !result.data.reply.trim()) throw new FinanceAiError("La IA no devolvió respuesta. Probá de nuevo.", 502);
    // Se descartan acciones sin lo mínimo para poder guardarlas.
    const actions = result.data.actions.filter((a) => {
      if (!a.goal_name.trim()) return false;
      if (a.type === "registrar_inversion") return a.amount > 0;
      if (a.type === "editar_meta") return a.target > 0 || !!a.target_date;
      return true;
    });
    return { reply: result.data.reply.trim(), actions };
  } catch (error) {
    throw toFinanceAiError(error);
  }
}
