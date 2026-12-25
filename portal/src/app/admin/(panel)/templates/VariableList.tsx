export function VariableList({ groups, used = [] }: { groups: [string, [string, string][]][]; used?: string[] }) {
  return (
    <aside className="card content-start p-6" aria-labelledby="vars-h">
      <h2 id="vars-h" className="text-lg font-semibold">Variables</h2>
      <p className="mt-1 text-sm text-slate">Put one alone on a line to get a list or table where it has one.</p>
      {groups.map(([title, vars]) => (
        <div key={title} className="mt-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate">{title}</h3>
          <ul className="mt-2 grid gap-2">
            {vars.map(([k, d]) => (
              <li key={k} className="text-sm">
                <code className={`rounded-md px-1.5 py-0.5 font-mono text-[.8rem] ${used.includes(k) ? "bg-[#fff1ea] text-ember" : "bg-panel"}`}>{`{{${k}}}`}</code>
                <span className="mt-0.5 block text-slate">{d}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </aside>
  );
}
