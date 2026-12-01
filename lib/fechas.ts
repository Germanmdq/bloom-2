/** Períodos en hora argentina (UTC−3, sin horario de verano), sin depender de la hora del dispositivo. */
export type Periodo = "hoy" | "semana" | "mes";

const OFFSET = 3 * 3600_000;

export function rangoPeriodo(periodo: Periodo, ahora = new Date()): { desde: Date; hasta: Date } {
  const ar = new Date(ahora.getTime() - OFFSET);
  const y = ar.getUTCFullYear();
  const m = ar.getUTCMonth();
  const d = ar.getUTCDate();
  const inicio =
    periodo === "mes"
      ? Date.UTC(y, m, 1)
      : periodo === "semana"
        ? Date.UTC(y, m, d - ((ar.getUTCDay() + 6) % 7)) // lunes
        : Date.UTC(y, m, d);
  return { desde: new Date(inicio + OFFSET), hasta: new Date(Date.UTC(y, m, d + 1) + OFFSET) };
}
