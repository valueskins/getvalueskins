/** One quiet line with a tick, for a section where everything is fine (docs/DESIGN.md 5.13). */
export function AllClear({ children }: { children: string }) {
  return (
    <p className="owner-allclear">
      <span className="owner-allclear-tick" aria-hidden="true">
        ✓
      </span>
      {children}
    </p>
  );
}
