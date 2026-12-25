import { useState } from "react";

// cols: [[header, row => cell]]   rows need an `id`   actions: row => node   search: row => text to match
export default function DataTable({ cols, rows, empty = "Nothing here yet.", actions, search }) {
  const [q, setQ] = useState("");
  const shown = search && q ? rows.filter((r) => search(r).toLowerCase().includes(q.toLowerCase())) : rows;
  return (
    <>
      {search && rows.length > 0 && (
        <input className="search" type="search" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      <div className="tablewrap">
        {shown.length === 0 ? <p className="empty">{rows.length ? "No matches." : empty}</p> : (
          <table>
            <thead><tr>{cols.map(([h]) => <th key={h}>{h}</th>)}{actions && <th></th>}</tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  {cols.map(([h, f]) => <td key={h} data-label={h}>{f(r)}</td>)}
                  {actions && <td className="acts">{actions(r)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
