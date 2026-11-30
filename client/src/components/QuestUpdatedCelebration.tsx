import { AnimatePresence, motion } from "framer-motion";
import { createPortal } from "react-dom";
import { Sparkles, Flag } from "lucide-react";
import { usePopupPalette } from "@/lib/popup-theme";

interface QuestUpdatedCelebrationProps {
  text: string | null;
}

// Mismo tratamiento visual que LevelUpCelebration (backdrop, ráfaga de partículas, tarjeta con
// ícono pulsante), reusado acá para "¡Subiste de nivel!" al confirmar el nodo final que abre
// el siguiente nivel — en vez del texto grande suelto que tenía antes ("Level N").
const PARTICLE_COUNT = 14;
const particles = Array.from({ length: PARTICLE_COUNT }).map((_, i) => {
  const angle = (i / PARTICLE_COUNT) * Math.PI * 2;
  const jitter = ((i * 41) % 10) / 10;
  const distance = 70 + jitter * 46;
  return {
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance,
    rotate: (i * 59) % 360,
    delay: (i % 5) * 0.04,
    size: 8 + (i % 3) * 3,
  };
});

// "¡Cumbre alcanzada!" (ver triggerQuestCelebration en skill-context): bandera en vez de
// destellos, y confetti cayendo por toda la pantalla. Dura un poco más que el resto.
export const CUMBRE_CELEBRATION_MS = 2800;
export const isCumbreCelebration = (text: string | null | undefined) => !!text?.startsWith("¡Cumbre alcanzada");

const CONFETTI_COLORS = ["#10b981", "#34d399", "#fbbf24", "#f472b6", "#60a5fa", "#a78bfa", "#f87171"];
const CONFETTI_COUNT = 90;
// Pseudo-aleatorio determinístico: mismo confetti en cada render, sin saltos.
const rand = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const confetti = Array.from({ length: CONFETTI_COUNT }).map((_, i) => ({
  left: rand(i, 1) * 100, // vw
  drift: (rand(i, 2) - 0.5) * 160, // px de deriva lateral
  delay: rand(i, 3) * 0.6,
  duration: 1.8 + rand(i, 4) * 0.9,
  rotate: (rand(i, 5) - 0.5) * 1080,
  width: 6 + rand(i, 6) * 5,
  height: 9 + rand(i, 7) * 7,
  round: rand(i, 8) > 0.75,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
}));

export function QuestUpdatedCelebration({ text }: QuestUpdatedCelebrationProps) {
  const palette = usePopupPalette();
  const isCumbre = isCumbreCelebration(text);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      {text && (
        <motion.div
          key="quest-updated-celebration"
          className="fixed inset-0 z-[300] flex items-center justify-center pointer-events-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          <motion.div
            className="absolute inset-0"
            style={{ backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />

          {isCumbre && (
            <div className="absolute inset-0 overflow-hidden" aria-hidden>
              {confetti.map((c, i) => (
                <motion.span
                  key={i}
                  className="absolute top-0 block"
                  style={{
                    left: `${c.left}vw`,
                    width: c.width,
                    height: c.round ? c.width : c.height,
                    borderRadius: c.round ? 9999 : 2,
                    backgroundColor: c.color,
                  }}
                  initial={{ y: -30, x: 0, rotate: 0, opacity: 1 }}
                  animate={{ y: "105vh", x: c.drift, rotate: c.rotate, opacity: [1, 1, 1, 0] }}
                  transition={{ duration: c.duration, delay: c.delay, ease: [0.3, 0.1, 0.6, 1] }}
                />
              ))}
            </div>
          )}

          <div className="relative flex items-center justify-center">
            {!isCumbre && particles.map((p, i) => (
              <motion.div
                key={i}
                className="absolute left-1/2 top-1/2"
                initial={{ x: 0, y: 0, opacity: 0, scale: 0.3, rotate: 0 }}
                animate={{
                  x: p.x,
                  y: p.y,
                  opacity: [0, 1, 1, 0],
                  scale: [0.3, 1, 1, 0.6],
                  rotate: p.rotate,
                }}
                transition={{ duration: 1.3, delay: p.delay, ease: [0.16, 1, 0.3, 1] }}
              >
                <Sparkles
                  size={p.size}
                  strokeWidth={3}
                  className="text-amber-400 drop-shadow-[0_0_6px_rgba(251,191,36,0.8)]"
                />
              </motion.div>
            ))}

            <motion.div
              initial={{ opacity: 0, scale: 0.7, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85, y: -6 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-[min(84vw,300px)] rounded-lg border px-5 py-5 text-center shadow-[0_20px_60px_rgba(0,0,0,0.5)]"
              style={{ backgroundColor: palette.bg, borderColor: palette.border }}
            >
              <motion.div
                className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full"
                style={{ backgroundColor: palette.blockEmpty, border: `1.5px solid ${palette.text}` }}
                animate={{ scale: [1, 1.12, 1] }}
                transition={{ duration: 1.1, repeat: 2, ease: "easeInOut" }}
              >
                {isCumbre ? (
                  <Flag className="h-6 w-6 fill-emerald-500 text-emerald-500" strokeWidth={2.4} />
                ) : (
                  <Sparkles className="h-6 w-6 text-amber-400" strokeWidth={2.4} />
                )}
              </motion.div>

              <div className="text-xl font-bold" style={{ color: palette.text }}>
                {text}
              </div>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
