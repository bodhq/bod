// umisti do relativni plochy s vlastnim kontextem vrstveni
export function GlassBand({ projection = false }: { projection?: boolean }) {
  return (
    <div className="ui-glass-band" data-projection={projection || undefined} aria-hidden="true" />
  );
}
