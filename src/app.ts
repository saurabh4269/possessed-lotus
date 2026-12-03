import { addr, clampPos, indexToCol, MAX_COL, MAX_ROW, parseRef } from "./addr.ts";
import { analyze, installTotals, runAudit, type AuditResult } from "./auditor.ts";
import { parseTable, toCSV } from "./csv.ts";
import { SAMPLES } from "./samples.ts";
import { Sheet, type Persist } from "./sheet.ts";

const SAVE_KEY = "possessed-lotus-v1";

interface Pos {
  c: number;
  r: number;
}

interface Item {
  key: string;
  label: string;
  desc: string;
  children?: Item[];
  action?: string;
}

const MENU: Item[] = [
  {
    key: "W",
    label: "Worksheet",
    desc: "Erase the sheet or set a column width",
    children: [
      {
        key: "E",
        label: "Erase",
        desc: "Erase every cell you typed",
        children: [
          { key: "Y", label: "Yes", desc: "Erase the worksheet", action: "erase-sheet" },
          { key: "N", label: "No", desc: "Leave the sheet as it is", action: "cancel" },
        ],
      },
      {
        key: "C",
        label: "Column",
        desc: "Set the width of the current column",
        children: [{ key: "S", label: "Set-Width", desc: "Type a width from 1 to 72", action: "width" }],
      },
    ],
  },
  {
    key: "R",
    label: "Range",
    desc: "Format or erase the selection",
    children: [
      {
        key: "F",
        label: "Format",
        desc: "Fixed, percent, or general",
        children: [
          { key: "F", label: "Fixed", desc: "Two decimal places", action: "fmt-fixed" },
          { key: "P", label: "Percent", desc: "Show the value as a percent", action: "fmt-percent" },
          { key: "G", label: "General", desc: "Let the sheet choose", action: "fmt-auto" },
        ],
      },
      { key: "E", label: "Erase", desc: "Clear the selected cells", action: "erase-range" },
    ],
  },
  { key: "C", label: "Copy", desc: "Copy the selection. Formulas adjust.", action: "copy" },
  { key: "M", label: "Move", desc: "Move the selection", action: "move" },
  {
    key: "F",
    label: "File",
    desc: "Start over, import, export, or open a sample",
    children: [
      { key: "N", label: "New", desc: "A blank worksheet", action: "new" },
      { key: "I", label: "Import", desc: "Replace the sheet with a CSV file", action: "import" },
      { key: "E", label: "Export", desc: "Download this sheet as CSV", action: "export" },
      {
        key: "S",
        label: "Sample",
        desc: "Open a sample worksheet",
        children: [
          { key: "H", label: "Household", desc: "A month with several subscriptions", action: "sample-household" },
          { key: "T", label: "Tight", desc: "A month the balance does not cover", action: "sample-tight" },
          { key: "L", label: "Ledger", desc: "A bank export with a repeated charge", action: "sample-ledger" },
        ],
      },
    ],
  },
  { key: "G", label: "Graph", desc: "Draw the amounts as a bar chart", action: "graph" },
  {
    key: "S",
    label: "System",
    desc: "Help and the sheet status",
    children: [
      { key: "H", label: "Help", desc: "Keys and formulas", action: "help" },
      { key: "S", label: "Status", desc: "Used range and how many formulas are in it", action: "status" },
    ],
  },
  { key: "Q", label: "Quit", desc: "Close the menu", action: "cancel" },
];

type Mode = "boot" | "ready" | "edit" | "menu" | "prompt" | "graph" | "help";

interface Save extends Persist {
  cursor: [number, number];
}

export function start(): void {
  new App().start();
}

class App {
  sheet = new Sheet();
  audit: AuditResult = emptyAudit();
  cursor: Pos = { c: 0, r: 0 };
  anchor: Pos = { c: 0, r: 0 };
  scroll: Pos = { c: 0, r: 0 };
  mode: Mode = "boot";
  menuStack: { items: Item[]; index: number }[] = [];
  promptKind: "goto" | "width" | "copy" | "move" | null = null;
  endArmed = false;
  whisperIndex = 0;
  topSentence = "";
  dragging = false;
  visRows = 18;
  visCols = 8;
  charW = 9.6;

  screen!: HTMLElement;
  workspace!: HTMLElement;
  panel!: HTMLElement;
  line1!: HTMLElement;
  line2!: HTMLElement;
  line3!: HTMLElement;
  whisper!: HTMLButtonElement;
  grid!: HTMLElement;
  overlay!: HTMLElement;
  boot!: HTMLElement;
  input!: HTMLInputElement;
  file!: HTMLInputElement;

  start(): void {
    this.screen = document.getElementById("screen") as HTMLElement;
    this.file = document.getElementById("file") as HTMLInputElement;
    this.workspace = el("div", "workspace");
    this.panel = el("div", "panel");
    this.line1 = el("div", "line");
    this.line2 = el("div", "line");
    this.line3 = el("div", "line");
    this.whisper = document.createElement("button");
    this.whisper.id = "whisper";
    this.whisper.type = "button";
    this.grid = el("div", "grid");
    this.grid.id = "grid";
    this.grid.setAttribute("role", "grid");
    this.overlay = el("div", "overlay");
    this.overlay.id = "overlay";
    this.overlay.hidden = true;
    this.boot = el("div", "boot");
    this.input = document.createElement("input");
    this.input.spellcheck = false;
    this.input.autocomplete = "off";
    this.input.setAttribute("aria-label", "Cell editor");
    this.panel.append(this.line1, this.line2, this.line3, this.whisper);
    this.workspace.append(this.panel, this.grid);
    this.screen.append(this.workspace, this.overlay, this.boot);

    const saved = this.readSave();
    if (saved) {
      this.sheet.loadJSON(saved);
      this.cursor = { c: saved.cursor[0], r: saved.cursor[1] };
      this.anchor = { ...this.cursor };
      this.audit = runAudit(this.sheet);
    } else {
      this.loadText(SAMPLES[0].csv, SAMPLES[0].name, false);
    }
    this.mode = "boot";
    this.renderBoot();
    this.bind();
    this.screen.focus();
    window.setTimeout(() => this.dismissBoot(), 1300);
    window.setInterval(() => this.advanceWhisper(), 7000);
  }

  bind(): void {
    this.input.addEventListener("keydown", (e) => this.onInputKey(e));
    this.whisper.addEventListener("click", () => this.jumpToWhisper());
    this.grid.addEventListener("mousedown", (e) => this.onGridMouse(e));
    window.addEventListener("mousemove", (e) => this.onMouseMove(e));
    window.addEventListener("mouseup", () => {
      this.dragging = false;
    });
    window.addEventListener("resize", () => this.render());
    window.addEventListener("paste", (e) => this.onPaste(e));
    window.addEventListener("dragover", (e) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      this.screen.classList.add("dropping");
    });
    window.addEventListener("dragleave", () => this.screen.classList.remove("dropping"));
    window.addEventListener("drop", (e) => this.onDrop(e));
    this.file.addEventListener("change", () => {
      const file = this.file.files?.[0];
      this.file.value = "";
      if (!file) return;
      void file.text().then((text) => this.loadText(text, fileName(file.name), true));
    });
    document.addEventListener("keydown", (e) => {
      if (this.mode === "boot") {
        e.preventDefault();
        this.dismissBoot();
        return;
      }
      if (e.target === this.input) return;
      this.onKey(e);
    });
  }

  dismissBoot(): void {
    if (this.mode !== "boot") return;
    this.mode = "ready";
    this.boot.hidden = true;
    this.render();
    this.screen.focus();
  }

  renderBoot(): void {
    this.boot.hidden = false;
    this.overlay.hidden = true;
    this.boot.replaceChildren();
    const pre = document.createElement("pre");
    pre.textContent = [
      "POSSESSED LOTUS Release 2.3",
      "",
      "Copyright (C) 1983, 2026",
      "",
      `Loading ${this.sheet.name}`,
      "",
      "Press any key",
    ].join("\n");
    this.boot.append(pre);
  }

  loadText(text: string, name: string, dirty: boolean): void {
    this.sheet = new Sheet();
    this.sheet.name = name;
    this.sheet.loadTable(parseTable(text), true);
    this.sheet.evaluate();
    this.sheet.autofit();
    const analysis = analyze(this.sheet);
    installTotals(this.sheet, analysis);
    this.audit = runAudit(this.sheet);
    this.noteSentences();
    this.cursor = this.focusResult();
    this.anchor = { ...this.cursor };
    this.scroll = { c: 0, r: 0 };
    this.mode = "ready";
    this.endArmed = false;
    if (dirty) this.persist();
    else localStorage.removeItem(SAVE_KEY);
    this.render();
  }

  focusResult(): Pos {
    for (const [key, cell] of this.sheet.cells) {
      if (cell.owner !== "user" || cell.kind !== "label") continue;
      if (cell.literal === "Left" || cell.literal === "Net") {
        const [c, r] = key.split(",").map(Number);
        return { c: c + 1, r };
      }
    }
    return { c: 0, r: 0 };
  }

  recalc(): void {
    this.audit = runAudit(this.sheet);
    this.noteSentences();
    this.persist();
  }

  noteSentences(): void {
    const top = this.audit.sentences[0] ?? "";
    if (top !== this.topSentence) {
      this.topSentence = top;
      this.whisperIndex = 0;
    }
  }

  persist(): void {
    const data: Save = { ...this.sheet.toJSON(), cursor: [this.cursor.c, this.cursor.r] };
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  }

  readSave(): Save | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw) as Save;
      if (!data || !Array.isArray(data.cells)) return null;
      return data;
    } catch {
      return null;
    }
  }

  onKey(event: KeyboardEvent): void {
    if (this.mode === "boot") return;
    if (event.target === this.input) return;
    const key = event.key;
    if (this.mode === "graph" || this.mode === "help") {
      if (key === "Escape" || key === "Enter") {
        event.preventDefault();
        this.mode = "ready";
        this.overlay.hidden = true;
        this.render();
      }
      return;
    }
    if (this.mode === "menu") {
      event.preventDefault();
      this.onMenuKey(key);
      return;
    }
    if (this.mode === "prompt") return;
    if ((event.metaKey || event.ctrlKey) && key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) this.sheet.redoOnce();
      else this.sheet.undoOnce();
      this.recalc();
      this.render();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && key.toLowerCase() === "y") {
      event.preventDefault();
      this.sheet.redoOnce();
      this.recalc();
      this.render();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && key.toLowerCase() === "s") {
      event.preventDefault();
      this.exportCsv();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && key.toLowerCase() === "c") {
      event.preventDefault();
      void this.copySelection();
      return;
    }
    if (key === "F1" || key === "?") {
      event.preventDefault();
      this.showHelp();
      return;
    }
    if (key === "F2") {
      event.preventDefault();
      this.beginEdit(false);
      return;
    }
    if (key === "F5") {
      event.preventDefault();
      this.beginPrompt("goto");
      return;
    }
    if (key === "/") {
      event.preventDefault();
      this.openMenu();
      return;
    }
    if (key === "Escape") {
      this.endArmed = false;
      this.renderMode();
      return;
    }
    if (key === "End") {
      event.preventDefault();
      this.endArmed = true;
      this.renderMode();
      return;
    }
    if (key === "Home") {
      event.preventDefault();
      this.moveTo(event.ctrlKey || event.metaKey ? { c: 0, r: 0 } : { c: 0, r: this.cursor.r }, event.shiftKey);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && key === "End") {
      event.preventDefault();
      this.moveTo({ c: this.audit.originC, r: this.audit.originR }, false);
      return;
    }
    const delta = arrow(key);
    if (delta) {
      event.preventDefault();
      if (this.endArmed || event.ctrlKey || event.metaKey) {
        this.endArmed = false;
        this.moveTo(this.jump(delta), event.shiftKey);
      } else if (key === "PageDown") {
        this.moveBy(0, this.visRows - 1, event.shiftKey);
      } else if (key === "PageUp") {
        this.moveBy(0, -(this.visRows - 1), event.shiftKey);
      } else {
        this.moveBy(delta.c, delta.r, event.shiftKey);
      }
      return;
    }
    if (key === "PageDown" || key === "PageUp") {
      event.preventDefault();
      this.moveBy(0, key === "PageDown" ? this.visRows - 1 : -(this.visRows - 1), event.shiftKey);
      return;
    }
    if (key === "Enter") {
      event.preventDefault();
      this.moveBy(0, event.shiftKey ? -1 : 1, false);
      return;
    }
    if (key === "Tab") {
      event.preventDefault();
      this.moveBy(event.shiftKey ? -1 : 1, 0, false);
      return;
    }
    if (key === "Backspace" || key === "Delete") {
      event.preventDefault();
      this.eraseSelection();
      return;
    }
    if (key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      this.beginEdit(true, key);
    }
  }

  onInputKey(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      this.mode = "ready";
      this.promptKind = null;
      this.render();
      this.screen.focus();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      this.commitInput(false);
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      this.commitInput(true);
    }
  }

  beginEdit(replace: boolean, seed = ""): void {
    this.mode = "edit";
    this.promptKind = null;
    const cell = this.sheet.stored(this.cursor.c, this.cursor.r);
    this.input.value = replace ? seed : cell?.raw ?? "";
    this.render();
    this.input.focus();
    const end = this.input.value.length;
    this.input.setSelectionRange(end, end);
  }

  beginPrompt(kind: "goto" | "width" | "copy" | "move"): void {
    this.mode = "prompt";
    this.promptKind = kind;
    this.input.value = "";
    this.render();
    this.input.focus();
  }

  commitInput(tab: boolean): void {
    const text = this.input.value;
    if (this.mode === "prompt" && this.promptKind) {
      this.finishPrompt(text);
      return;
    }
    this.sheet.setRaw(this.cursor.c, this.cursor.r, text);
    if (tab) this.cursor = clampPos(this.cursor.c + 1, this.cursor.r);
    else this.cursor = clampPos(this.cursor.c, this.cursor.r + 1);
    this.anchor = { ...this.cursor };
    this.mode = "ready";
    this.recalc();
    this.reveal();
    this.render();
    this.screen.focus();
  }

  finishPrompt(text: string): void {
    const kind = this.promptKind;
    this.promptKind = null;
    this.mode = "ready";
    if (kind === "goto") {
      const ref = parseRef(text);
      if (ref) this.cursor = clampPos(ref.c, ref.r);
      this.anchor = { ...this.cursor };
    } else if (kind === "width") {
      const n = Number(text);
      if (Number.isFinite(n)) this.sheet.setWidth(this.cursor.c, n);
    } else if ((kind === "copy" || kind === "move") && text.trim()) {
      const ref = parseRef(text);
      if (ref) {
        const box = this.box();
        if (kind === "copy") this.sheet.copy(box.c0, box.r0, box.c1, box.r1, ref.c, ref.r);
        else this.sheet.move(box.c0, box.r0, box.c1, box.r1, ref.c, ref.r);
        this.cursor = clampPos(ref.c, ref.r);
        this.anchor = { ...this.cursor };
        this.recalc();
      }
    }
    if (kind === "width") this.persist();
    this.reveal();
    this.render();
    this.screen.focus();
  }

  eraseSelection(): void {
    const box = this.box();
    this.sheet.beginUndo();
    for (let r = box.r0; r <= box.r1; r++) {
      for (let c = box.c0; c <= box.c1; c++) this.sheet.erase(c, r);
    }
    this.sheet.endUndo();
    this.recalc();
    this.render();
  }

  moveBy(dc: number, dr: number, extend: boolean): void {
    this.moveTo(clampPos(this.cursor.c + dc, this.cursor.r + dr), extend);
  }

  moveTo(pos: Pos, extend: boolean): void {
    this.cursor = clampPos(pos.c, pos.r);
    if (!extend) this.anchor = { ...this.cursor };
    this.endArmed = false;
    this.reveal();
    this.render();
  }

  reveal(): void {
    if (this.cursor.r < this.scroll.r) this.scroll.r = this.cursor.r;
    if (this.cursor.r >= this.scroll.r + this.visRows) this.scroll.r = this.cursor.r - this.visRows + 1;
    // A wide column past Z has to sit at the left edge or the viewport stops short of it.
    if (this.cursor.c < this.scroll.c || this.cursor.c >= this.scroll.c + this.visCols) this.scroll.c = this.cursor.c;
    this.scroll.r = Math.max(0, this.scroll.r);
    this.scroll.c = Math.max(0, this.scroll.c);
  }

  jump(delta: Pos): Pos {
    const { c, r } = this.cursor;
    const step = (pos: Pos): Pos => ({ c: pos.c + delta.c, r: pos.r + delta.r });
    const inside = (pos: Pos) => pos.c >= 0 && pos.r >= 0 && pos.c <= MAX_COL && pos.r <= MAX_ROW;
    let next = step({ c, r });
    if (!inside(next)) return { c, r };
    if (!this.sheet.has(c, r)) {
      while (inside(next) && !this.sheet.has(next.c, next.r)) next = step(next);
      return inside(next) ? next : towardEdge({ c, r }, delta);
    }
    if (this.sheet.has(next.c, next.r)) {
      while (inside(next) && this.sheet.has(next.c, next.r)) next = step(next);
      return stepBack(next, delta);
    }
    next = step({ c, r });
    while (inside(next) && !this.sheet.has(next.c, next.r)) next = step(next);
    return inside(next) ? next : towardEdge({ c, r }, delta);
  }

  onGridMouse(event: MouseEvent): void {
    if (this.mode === "boot") this.dismissBoot();
    const pos = this.cellFromEvent(event);
    if (!pos) return;
    event.preventDefault();
    this.mode = "ready";
    this.cursor = pos;
    if (!event.shiftKey) this.anchor = { ...pos };
    this.dragging = true;
    this.screen.focus();
    this.render();
  }

  onMouseMove(event: MouseEvent): void {
    if (!this.dragging) return;
    const pos = this.cellFromEvent(event);
    if (!pos) return;
    if (pos.c === this.cursor.c && pos.r === this.cursor.r) return;
    this.cursor = pos;
    this.reveal();
    this.render();
  }

  cellFromEvent(event: MouseEvent): Pos | null {
    const target = (event.target as HTMLElement).closest?.("[data-c]") as HTMLElement | null;
    if (!target) return null;
    return { c: Number(target.dataset.c), r: Number(target.dataset.r) };
  }

  onPaste(event: ClipboardEvent): void {
    if (this.mode === "boot" || this.mode === "menu") return;
    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (!text) return;
    if (this.mode === "edit" || this.mode === "prompt") {
      if (!text.includes("\n") && !text.includes("\t")) return;
    }
    event.preventDefault();
    const block = text.includes("\n") || text.includes("\t") || text.includes(",");
    if (!block) {
      this.sheet.setRaw(this.cursor.c, this.cursor.r, text);
    } else if (this.cursor.c === 0 && this.cursor.r === 0 && text.trim().split(/\r?\n/).length >= 3) {
      this.loadText(text, "CLIPBOARD.WK1", true);
      return;
    } else {
      this.sheet.pasteAt(parseTable(text), this.cursor.c, this.cursor.r);
    }
    this.mode = "ready";
    this.recalc();
    this.render();
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.screen.classList.remove("dropping");
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    void file.text().then((text) => this.loadText(text, fileName(file.name), true));
  }

  async copySelection(): Promise<void> {
    const box = this.box();
    const lines: string[] = [];
    for (let r = box.r0; r <= box.r1; r++) {
      const cols: string[] = [];
      for (let c = box.c0; c <= box.c1; c++) {
        const cell = this.sheet.stored(c, r);
        if (!cell) cols.push("");
        else if (cell.kind === "formula") cols.push(cell.raw);
        else cols.push(this.sheet.view(c, r).text);
      }
      lines.push(cols.join("\t"));
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
    } catch {
      /* the menu export still writes a file */
    }
  }

  openMenu(): void {
    this.mode = "menu";
    this.menuStack = [{ items: MENU, index: 0 }];
    this.render();
  }

  onMenuKey(key: string): void {
    const frame = this.menuStack[this.menuStack.length - 1];
    if (!frame) return;
    if (key === "Escape") {
      this.menuStack.pop();
      if (!this.menuStack.length) this.mode = "ready";
      this.render();
      return;
    }
    if (key === "ArrowRight") {
      frame.index = (frame.index + 1) % frame.items.length;
      this.render();
      return;
    }
    if (key === "ArrowLeft") {
      frame.index = (frame.index - 1 + frame.items.length) % frame.items.length;
      this.render();
      return;
    }
    if (key === "Enter") {
      this.activate(frame.items[frame.index]);
      return;
    }
    const hit = frame.items.find((item) => item.key.toLowerCase() === key.toLowerCase());
    if (hit) {
      frame.index = frame.items.indexOf(hit);
      this.activate(hit);
    }
  }

  activate(item: Item): void {
    if (item.children) {
      this.menuStack.push({ items: item.children, index: 0 });
      this.render();
      return;
    }
    this.mode = "ready";
    this.menuStack = [];
    this.act(item.action ?? "cancel");
  }

  act(action: string): void {
    if (action === "cancel") {
      this.render();
      return;
    }
    if (action === "erase-sheet" || action === "new") {
      this.sheet = new Sheet();
      this.sheet.name = "BLANK.WK1";
      this.cursor = { c: 0, r: 0 };
      this.anchor = { ...this.cursor };
      this.scroll = { c: 0, r: 0 };
      this.audit = runAudit(this.sheet);
      this.noteSentences();
      this.persist();
      this.render();
      return;
    }
    if (action === "erase-range") {
      this.eraseSelection();
      return;
    }
    if (action === "fmt-fixed" || action === "fmt-percent" || action === "fmt-auto") {
      const format = action === "fmt-fixed" ? "fixed" : action === "fmt-percent" ? "percent" : "auto";
      const box = this.box();
      this.sheet.beginUndo();
      for (let r = box.r0; r <= box.r1; r++) {
        for (let c = box.c0; c <= box.c1; c++) this.sheet.setFormat(c, r, format);
      }
      this.sheet.endUndo();
      this.sheet.evaluate();
      this.persist();
      this.render();
      return;
    }
    if (action === "width") return this.beginPrompt("width");
    if (action === "copy") return this.beginPrompt("copy");
    if (action === "move") return this.beginPrompt("move");
    if (action === "import") {
      this.file.click();
      return;
    }
    if (action === "export") {
      this.exportCsv();
      this.render();
      return;
    }
    if (action.startsWith("sample-")) {
      const id = action.slice("sample-".length);
      const sample = SAMPLES.find((item) => item.id === id);
      if (sample) this.loadText(sample.csv, sample.name, true);
      return;
    }
    if (action === "graph") return this.showGraph();
    if (action === "help") return this.showHelp();
    if (action === "status") return this.showStatus();
    this.render();
  }

  exportCsv(): void {
    const bounds = this.sheet.userBounds();
    const rows: string[][] = [];
    if (bounds) {
      for (let r = bounds.r0; r <= bounds.r1; r++) {
        const line: string[] = [];
        for (let c = bounds.c0; c <= bounds.c1; c++) {
          const cell = this.sheet.stored(c, r);
          if (!cell) line.push("");
          else if (cell.kind === "label") line.push(String(cell.literal ?? ""));
          else line.push(cell.raw);
        }
        rows.push(line);
      }
    }
    const blob = new Blob([toCSV(rows)], { type: "text/csv" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = this.sheet.name.replace(/\.WK1$/i, "") + ".csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  showHelp(): void {
    this.mode = "help";
    this.overlay.hidden = false;
    const pre = document.createElement("pre");
    pre.textContent = [
      "POSSESSED LOTUS 2.3",
      "",
      "Arrows move. Type to replace a cell. Enter moves down. Tab moves right.",
      "F2 edits. Esc cancels. F5 goes to an address. / opens the menu.",
      "End, then an arrow, jumps to the next filled cell. Home returns to column A.",
      "",
      "Formulas start with + or @. A leading = is accepted.",
      "@SUM(A1..A10)   @AVG   @MIN   @MAX   @COUNT   @ROUND(n,2)   @IF(test,a,b)",
      "A1:A10 and A1..A10 are the same range. A leading ' forces a label.",
      "",
      "Drop a CSV on the sheet, paste one at A1, or use /File Import.",
      "/File Export writes CSV. /Graph draws the amounts.",
      "",
      "The sheet keeps its own notes past column Z.",
      "",
      "Esc returns to the sheet.",
    ].join("\n");
    this.overlay.replaceChildren(pre);
  }

  showStatus(): void {
    this.mode = "help";
    this.overlay.hidden = false;
    const bounds = this.sheet.userBounds();
    const range = bounds ? `${addr(bounds.c0, bounds.r0)}..${addr(bounds.c1, bounds.r1)}` : "empty";
    const pre = document.createElement("pre");
    pre.textContent = [
      this.sheet.name,
      "",
      `Range ${range}`,
      `Formulas ${this.sheet.formulaCount()}`,
      `Notes ${this.audit.sentences.length}`,
      `Notes begin at ${addr(this.audit.originC, this.audit.originR)}`,
      "",
      "Esc returns to the sheet.",
    ].join("\n");
    this.overlay.replaceChildren(pre);
  }

  showGraph(): void {
    this.mode = "graph";
    this.overlay.hidden = false;
    const lines = ["GRAPH", ""];
    const series = this.audit.series;
    if (!series.length) {
      lines.push("There are not enough amounts to graph.");
    } else {
      const max = Math.max(...series.map((point) => point.value), 1);
      for (const point of series) {
        const n = Math.max(0, Math.min(32, Math.round((point.value / max) * 32)));
        const bar = "#".repeat(n).padEnd(32, ".");
        lines.push(`${point.label.slice(0, 16).padEnd(16, " ")} ${bar}  ${point.value.toFixed(2)}`);
      }
      lines.push("");
      lines.push(`${addr(this.audit.originC, this.audit.originR)} keeps another chart on the sheet.`);
    }
    lines.push("");
    lines.push("Esc returns to the sheet.");
    const pre = document.createElement("pre");
    pre.textContent = lines.join("\n");
    this.overlay.replaceChildren(pre);
  }

  render(): void {
    if (this.mode === "boot") return;
    this.renderPanel();
    this.measure();
    const colHidden = this.cursor.c < this.scroll.c || this.cursor.c >= this.scroll.c + this.visCols;
    const rowHidden = this.cursor.r < this.scroll.r || this.cursor.r >= this.scroll.r + this.visRows;
    if (colHidden) this.scroll.c = this.cursor.c;
    if (rowHidden) this.scroll.r = this.cursor.r < this.scroll.r ? this.cursor.r : Math.max(0, this.cursor.r - this.visRows + 1);
    if (colHidden || rowHidden) this.measure();
    this.renderGrid();
    if (this.mode !== "graph" && this.mode !== "help") this.overlay.hidden = true;
  }

  measure(): void {
    const probe = document.createElement("span");
    probe.textContent = "0000000000";
    probe.style.position = "absolute";
    probe.style.visibility = "hidden";
    probe.style.font = "16px var(--font)";
    this.screen.append(probe);
    this.charW = probe.getBoundingClientRect().width / 10 || 9.6;
    probe.remove();
    const height = this.screen.clientHeight - this.panel.offsetHeight;
    this.visRows = Math.max(8, Math.floor((height - 8) / 22));
    const avail = this.screen.clientWidth - 8 - 5 * this.charW;
    let used = 0;
    let cols = 0;
    while (cols < 40 && this.scroll.c + cols <= MAX_COL) {
      const w = this.sheet.width(this.scroll.c + cols) * this.charW;
      if (cols > 0 && used + w > avail) break;
      used += w;
      cols += 1;
    }
    this.visCols = Math.max(1, cols);
  }

  renderPanel(): void {
    const cell = this.sheet.stored(this.cursor.c, this.cursor.r);
    const where = addr(this.cursor.c, this.cursor.r);
    this.line1.replaceChildren();
    const left = el("div", "grow");
    const address = el("span", "addr");
    address.textContent = where;
    left.append(address, document.createTextNode(cell ? "  " + shownRaw(cell.raw, cell.kind) : ""));
    const file = el("div", "file");
    file.textContent = this.sheet.name;
    this.line1.append(left, file);

    this.line2.replaceChildren();
    if (this.mode === "menu") {
      const frame = this.menuStack[this.menuStack.length - 1];
      const menu = el("div", "menu");
      frame?.items.forEach((item, index) => {
        const button = document.createElement("button");
        button.type = "button";
        if (index === frame.index) button.className = "hot";
        button.append(markKey(item.label, item.key));
        button.addEventListener("click", () => {
          if (frame) frame.index = index;
          this.activate(item);
        });
        menu.append(button);
      });
      this.line2.append(menu);
    } else if (this.mode === "edit" || this.mode === "prompt") {
      const prefix = el("span", "hint");
      prefix.textContent =
        this.promptKind === "goto"
          ? "Go to: "
          : this.promptKind === "width"
            ? "Width: "
            : this.promptKind === "copy"
              ? "Copy to: "
              : this.promptKind === "move"
                ? "Move to: "
                : "";
      if (prefix.textContent) this.line2.append(prefix);
      this.line2.append(this.input);
    } else {
      const value = el("div", "grow");
      value.textContent = this.sheet.panelValue(this.cursor.c, this.cursor.r);
      this.line2.append(value);
    }
    this.renderMode();
    this.renderWhisper();
  }

  renderMode(): void {
    this.line3.replaceChildren();
    const frame = this.menuStack[this.menuStack.length - 1];
    if (this.mode === "menu" && frame) {
      const desc = el("div", "grow");
      desc.textContent = frame.items[frame.index]?.desc ?? "";
      this.line3.append(desc);
    } else {
      const badge = el("span", "badge");
      badge.textContent = this.mode === "edit" ? "EDIT" : this.mode === "prompt" ? "EDIT" : this.endArmed ? "END" : "READY";
      const hint = el("span", "hint grow");
      hint.innerHTML = "<b>/</b> menu    <b>F2</b> edit    <b>F5</b> goto";
      this.line3.append(badge, hint);
    }
    if (this.audit.mode !== "empty") {
      const button = document.createElement("button");
      button.id = "aa";
      button.type = "button";
      button.className = "on";
      button.textContent = addr(this.audit.originC, this.audit.originR);
      button.addEventListener("click", () => this.moveTo({ c: this.audit.originC, r: this.audit.originR }, false));
      this.line3.append(button);
    }
  }

  renderWhisper(): void {
    const sentence = this.audit.sentences[this.whisperIndex % Math.max(1, this.audit.sentences.length)] ?? "";
    this.whisper.classList.remove("pulse");
    if (!sentence) {
      this.whisper.textContent = "";
      this.whisper.disabled = true;
      return;
    }
    this.whisper.disabled = false;
    const hit =
      this.audit.findings.find((finding) => sentence.startsWith(finding.text)) ??
      this.audit.findings[0];
    const where = hit ? addr(hit.c, hit.r) : addr(this.audit.originC, this.audit.originR);
    this.whisper.replaceChildren();
    const loc = el("span", "where");
    loc.textContent = where;
    this.whisper.append(loc, document.createTextNode(" " + sentence));
    this.whisper.title = sentence;
    void this.whisper.offsetWidth;
    this.whisper.classList.add("pulse");
  }

  advanceWhisper(): void {
    if (this.mode !== "ready" || this.audit.sentences.length < 2) return;
    this.whisperIndex = (this.whisperIndex + 1) % this.audit.sentences.length;
    this.renderWhisper();
  }

  jumpToWhisper(): void {
    const sentence = this.audit.sentences[this.whisperIndex % Math.max(1, this.audit.sentences.length)] ?? "";
    const hit = this.audit.findings.find((finding) => sentence.startsWith(finding.text)) ?? this.audit.findings[0];
    if (!hit) return;
    this.moveTo({ c: hit.c, r: hit.r }, false);
  }

  renderGrid(): void {
    this.grid.replaceChildren();
    const head = el("div", "row head");
    head.append(el("div", "gutter"));
    for (let c = 0; c < this.visCols; c++) {
      const col = this.scroll.c + c;
      const cell = el("div", "colhead");
      cell.style.width = this.sheet.width(col) + "ch";
      cell.textContent = indexToCol(col);
      head.append(cell);
    }
    this.grid.append(head);
    const box = this.box();
    for (let r = 0; r < this.visRows; r++) {
      const rowIndex = this.scroll.r + r;
      if (rowIndex > MAX_ROW) break;
      const row = el("div", "row");
      row.setAttribute("role", "row");
      const gutter = el("div", "gutter");
      gutter.textContent = String(rowIndex + 1);
      row.append(gutter);
      for (let c = 0; c < this.visCols; c++) {
        const col = this.scroll.c + c;
        const view = this.sheet.view(col, rowIndex);
        const cell = el("div", "cell");
        cell.dataset.c = String(col);
        cell.dataset.r = String(rowIndex);
        cell.style.width = this.sheet.width(col) + "ch";
        cell.setAttribute("role", "gridcell");
        const selected = col === this.cursor.c && rowIndex === this.cursor.r;
        const inRange = col >= box.c0 && col <= box.c1 && rowIndex >= box.r0 && rowIndex <= box.r1;
        if (selected) cell.classList.add("cursor");
        else if (inRange) cell.classList.add("range");
        if (view.align === "right") cell.classList.add("right");
        if (view.error) cell.classList.add("err");
        const width = this.sheet.width(col);
        cell.textContent = clip(view.text, width, view.align === "right");
        if (selected) cell.setAttribute("aria-selected", "true");
        row.append(cell);
      }
      this.grid.append(row);
    }
  }

  box(): { c0: number; r0: number; c1: number; r1: number } {
    return {
      c0: Math.min(this.anchor.c, this.cursor.c),
      r0: Math.min(this.anchor.r, this.cursor.r),
      c1: Math.max(this.anchor.c, this.cursor.c),
      r1: Math.max(this.anchor.r, this.cursor.r),
    };
  }
}

function emptyAudit(): AuditResult {
  return {
    mode: "empty",
    income: 0,
    expenses: 0,
    net: 0,
    balance: null,
    balanceLabel: "",
    incomeFormula: "0",
    expenseFormula: "0",
    netFormula: "0",
    sentences: [],
    series: [],
    detailRows: 0,
    originC: 26,
    originR: 0,
    findings: [],
  };
}

function shownRaw(raw: string, kind: string): string {
  if (kind === "label") return raw.startsWith("'") ? raw : "'" + raw.replace(/^'/, "");
  return raw;
}

function clip(text: string, width: number, numeric: boolean): string {
  if (text.length <= width) return text;
  if (numeric) return "*".repeat(Math.max(1, width));
  return text.slice(0, width);
}

function arrow(key: string): Pos | null {
  if (key === "ArrowLeft") return { c: -1, r: 0 };
  if (key === "ArrowRight") return { c: 1, r: 0 };
  if (key === "ArrowUp") return { c: 0, r: -1 };
  if (key === "ArrowDown") return { c: 0, r: 1 };
  return null;
}

function stepBack(pos: Pos, delta: Pos): Pos {
  return clampPos(pos.c - delta.c, pos.r - delta.r);
}

function towardEdge(pos: Pos, delta: Pos): Pos {
  if (delta.c > 0) return { c: MAX_COL, r: pos.r };
  if (delta.c < 0) return { c: 0, r: pos.r };
  if (delta.r > 0) return { c: pos.c, r: MAX_ROW };
  return { c: pos.c, r: 0 };
}

function markKey(label: string, key: string): HTMLElement {
  const span = document.createElement("span");
  const index = label.toUpperCase().indexOf(key.toUpperCase());
  if (index < 0) {
    const k = el("span", "k");
    k.textContent = key;
    span.append(k, document.createTextNode(" " + label));
    return span;
  }
  span.append(document.createTextNode(label.slice(0, index)));
  const k = el("span", "k");
  k.textContent = label[index] ?? key;
  span.append(k, document.createTextNode(label.slice(index + 1)));
  return span;
}

function fileName(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "").toUpperCase();
  return (base || "IMPORT") + ".WK1";
}

function el(tag: string, className: string): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}
