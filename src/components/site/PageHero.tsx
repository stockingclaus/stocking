/* A section of a panel: the warm gold heading, then its content. */
export function Block({ id, title, children, className = "" }: { id?: string; title: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={`sk-sec ${className}`}>
      <h2 className="sk-h2">
        {title}
      </h2>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
