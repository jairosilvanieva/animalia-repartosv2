// El backend entrega "2 x [022255] NOMBRE | 1 x NOMBRE": acá se separa para resaltar cantidad y código.
export function ProductSummary({ summary }: { summary?: string | null }) {
  if (!summary) return <span className="text-muted">—</span>;
  return (
    <span className="block truncate text-ink-2" title={summary.split(" | ").join("\n")}>
      {summary.split(" | ").map((line, index) => {
        const match = line.match(/^(\S+) x (?:\[([^\]]+)\] )?(.*)$/);
        return (
          <span key={index} className={index ? "ml-2 border-l border-line pl-2" : ""}>
            {match ? (
              <>
                <b className="text-ink">{match[1]}×</b>{" "}
                {match[2] && <code className="mr-1 rounded bg-panel-2 px-1.5 py-0.5 text-[11px] text-info">{match[2]}</code>}
                {match[3]}
              </>
            ) : (
              line
            )}
          </span>
        );
      })}
    </span>
  );
}
