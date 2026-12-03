/** A small CSV reader and writer. Commas, semicolons, and tabs. Quotes are honored. */

export function parseTable(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (src.trim() === "") return [];
  const delim = detectDelim(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quote = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quote = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') {
      quote = true;
      continue;
    }
    if (ch === delim) {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += ch;
  }
  row.push(cell);
  const trailingEmpty = row.length === 1 && row[0] === "" && rows.length > 0;
  if (!trailingEmpty) rows.push(row);
  return rows.filter((r, idx) => r.some((c) => c.trim() !== "") || idx < rows.length - 1);
}

function detectDelim(src: string): string {
  const first = src.split("\n", 1)[0] ?? "";
  const commas = count(first, ",");
  const semis = count(first, ";");
  const tabs = count(first, "\t");
  if (tabs >= commas && tabs >= semis && tabs > 0) return "\t";
  if (semis > commas) return ";";
  return ",";
}

function count(s: string, ch: string): number {
  let n = 0;
  for (const c of s) if (c === ch) n++;
  return n;
}

export function toCSV(rows: string[][]): string {
  return rows.map((row) => row.map(escapeCell).join(",")).join("\n") + "\n";
}

function escapeCell(value: string): string {
  if (/[",\n]/.test(value)) return '"' + value.replace(/"/g, '""') + '"';
  return value;
}
