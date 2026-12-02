/** Aparece al instante al tocar una sección, mientras llega la pantalla. */
export default function Loading() {
  return (
    <div role="status" aria-label="Cargando" className="space-y-4">
      <div className="h-9 w-48 rounded-xl bg-background-tertiary-default" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-28 rounded-xl border border-border-table bg-background-primary-default" />)}
      </div>
    </div>
  );
}
