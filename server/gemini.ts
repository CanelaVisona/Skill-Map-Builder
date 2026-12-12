// Cliente de Gemini compartido por las funciones de IA de finanzas (importar archivos y chat).
// Clave: GEMINI_API_KEY en el .env (se crea gratis en https://aistudio.google.com/apikey).
// Modelo: GEMINI_MODEL en el .env, o el de abajo por defecto.
import { GoogleGenAI, ApiError } from "@google/genai";

export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";

// Error con mensaje para mostrarle al usuario y código HTTP para la respuesta.
export class FinanceAiError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

let client: GoogleGenAI | null = null;
export function getGemini(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new FinanceAiError("Falta configurar GEMINI_API_KEY en el servidor para usar la IA.", 503);
  }
  if (!client) {
    client = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      // En el plan gratis Gemini a veces responde "sobrecargado" (503) o "límite" (429) por unos
      // segundos: se reintenta solo hasta 4 veces, esperando cada vez un poco más.
      httpOptions: { retryOptions: { attempts: 4, initialDelay: 2, maxDelay: 20 } },
    });
  }
  return client;
}

// Traduce los errores de la API de Gemini a mensajes entendibles.
export function toFinanceAiError(error: unknown): unknown {
  if (error instanceof FinanceAiError) return error;
  if (error instanceof ApiError) {
    console.error(`[gemini] ${error.status}: ${error.message.slice(0, 500)}`);
    if (error.status === 400 && /api key/i.test(error.message)) {
      return new FinanceAiError("La clave de Gemini (GEMINI_API_KEY) no es válida.", 503);
    }
    if (error.status === 401 || error.status === 403) {
      return new FinanceAiError("La clave de Gemini (GEMINI_API_KEY) no es válida o no tiene permiso para este modelo.", 503);
    }
    if (error.status === 404) {
      return new FinanceAiError(`El modelo "${GEMINI_MODEL}" no existe. Cambiá GEMINI_MODEL en el .env.`, 503);
    }
    if (error.status === 429) {
      return new FinanceAiError("Se alcanzó el límite gratis de Gemini por ahora. Probá en un rato.", 429);
    }
    if (error.status >= 500) {
      return new FinanceAiError("Gemini está con problemas en este momento. Probá en un rato.", 502);
    }
    return new FinanceAiError(`Gemini rechazó el pedido: ${error.message}`, 400);
  }
  return error;
}
