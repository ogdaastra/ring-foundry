import type { Editor } from '../draw/editor';
import { swatch } from '../draw/paint';
import { STAMPS, type Stamp } from '../draw/shapes';
import { CLOSED, HOLDING, usesWidth, type Area, type Mirror, type Tool } from '../draw/strokes';
import { DEEP_NAMES } from '../sim/deep';
import { GROUPS, MAT, MATERIALS, MATERIAL_NAMES, type MaterialName } from '../sim/materials';
import { TIPS } from '../sim/tips';

const TOOLS: { id: Tool; label: string; key: string; icon: string; how: string }[] = [
  { id: 'shape', label: 'Shape', key: 'p', how: 'Draw any outline by hand and it fills in. Or click corner by corner, and click the first one again to close it.',
    icon: '<path d="M5 15c-3-5 2-11 6-9 3 1.5 4-2 7 1 4 4-1 6 0 9 1 4-10 5-13-1z"/>' },
  { id: 'brush', label: 'Brush', key: 'b', how: 'Drag to paint freehand.',
    icon: '<path d="M20 4 10.5 13.5M9 13c-3 0-3.5 2-3.5 4 0 1.5-1.5 2-1.5 2s7 1.5 7-3.5C11 14 10 13 9 13z"/>' },
  { id: 'line', label: 'Line', key: 'l', how: 'Drag from one end to the other.', icon: '<path d="M5 19 19 5"/>' },
  { id: 'box', label: 'Box', key: 'x', how: 'Drag from one corner to the other.', icon: '<path d="M4 6.5h16v11H4z"/>' },
  { id: 'disc', label: 'Disc', key: 'd', how: 'Drag outward from the middle, or click to put down the size you see. The wheel changes it.',
    icon: '<circle cx="12" cy="12" r="8" fill="currentColor"/>' },
  { id: 'ring', label: 'Ring', key: 'r', how: 'Press where the ring starts and drag to where it ends. Rings always share the centre of the board. For a hollow circle anywhere else, use Disc with Hollow.',
    icon: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/>' },
  { id: 'stamp', label: 'Stamp', key: 't', how: 'Press at the middle and drag to where the top should point.',
    icon: '<path d="m12 3 2.7 5.8 6.3.8-4.6 4.3 1.2 6.2-5.6-3-5.6 3 1.2-6.2L3 9.6l6.3-.8z"/>' },
  { id: 'wrap', label: 'Wrap', key: 'w', how: 'Press on the edge of a piece and drag outward to add a layer that follows its shape. Drag inward to change its skin.',
    icon: '<path d="M9 9h6v3h-3v3H9z" fill="currentColor"/><path d="M4 4h16v13h-3v3H4z"/>' },
  { id: 'fill', label: 'Fill', key: 'f', how: 'Click a patch to change all of it.',
    icon: '<path d="m10 4 8 8-6.5 6.5a2 2 0 0 1-3 0L4 14a2 2 0 0 1 0-3l7-7M20 15c1.5 2 1.5 4 0 4s-1.5-2 0-4z"/>' },
  { id: 'select', label: 'Select', key: 'a', how: 'Draw round any part, even the middle of a shape. Then drag that part away, and it leaves a gap behind.',
    icon: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M11 4h2M11 20h2M4 11v2M20 11v2"/>' },
  { id: 'move', label: 'Move', key: 'v', how: 'Drag a whole piece, or loop round several. The round handle turns it, and the square one resizes it, or stretches it with Shift.',
    icon: '<path d="M12 3v18M3 12h18M9.5 5.5 12 3l2.5 2.5M9.5 18.5 12 21l2.5-2.5M5.5 9.5 3 12l2.5 2.5M18.5 9.5 21 12l-2.5 2.5"/>' },
  { id: 'spark', label: 'Spark', key: 's', how: 'Click on charge to add a spark, where the burn begins, or drag to draw a trail. Drag a spark to move it, or click it to take it away.',
    icon: '<path d="M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3"/>' },
];

const ERASE = 'Clears cells with any tool. The right mouse button does this too.';

/** The materials and tools on hand. Missions issue them bit by bit, and the sandbox has them all. */
export interface Kit { materials: MaterialName[]; tools: Tool[] }

/** The tool strip, the palette and the options for the tool in use. */
export class Toolbox {
  private tools = new Map<Tool, HTMLButtonElement>();
  private swatches = new Map<number, HTMLButtonElement>();
  private shelves = new Map<string, HTMLButtonElement>();
  /** The group of materials on show. A mission's few materials are shown together instead. */
  private shelf = GROUPS[0].title;
  private size = document.getElementById('size') as HTMLInputElement;
  private mirror = document.getElementById('mirror') as HTMLSelectElement;
  private only = document.getElementById('only') as HTMLInputElement;
  private hollow = document.getElementById('hollow') as HTMLInputElement;
  private smooth = document.getElementById('smooth') as HTMLInputElement;
  private whole = document.getElementById('whole') as HTMLSelectElement;
  private area = document.getElementById('area') as HTMLSelectElement;
  private stamp = document.getElementById('stamp') as HTMLSelectElement;
  private gap = document.getElementById('gap') as HTMLInputElement;
  /** What to go back to when a material is picked while placing sparks or moving things. */
  private drawingTool: Tool = 'shape';
  private kit: Kit | null = null;
  private shown = 0;
  private pieceButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-piece]')];
  private tip = document.getElementById('tip')!;
  private tipButton = document.getElementById('tip-open') as HTMLButtonElement;
  private reading = false;
  private stores = Object.assign(document.createElement('p'), { className: 'note', hidden: true });

  constructor(private editor: Editor) {
    for (const t of TOOLS) {
      const b = this.button(`<svg viewBox="0 0 24 24" aria-hidden="true">${t.icon}</svg>`, t.label, `${t.label} (${t.key.toUpperCase()})`, () => this.use(t.id));
      this.tools.set(t.id, b);
    }
    document.getElementById('tools')!.append(...this.tools.values());
    MATERIAL_NAMES.forEach((name, i) => {
      const b = this.button('', MATERIALS[name].label, i < 9 ? `${MATERIALS[name].label} (${i + 1})` : MATERIALS[name].label, () => this.take(MAT[name]));
      b.prepend(swatch(MAT[name]));
      this.swatches.set(MAT[name], b);
    });
    this.swatches.set(0, this.button('<i></i>', 'Erase', 'Erase (E)', () => this.take(0)));
    document.getElementById('palette')!.append(...this.swatches.values());
    document.getElementById('palette')!.after(this.stores);
    for (const { title, names } of GROUPS) this.shelves.set(title, this.button('', title, names.map((n) => MATERIALS[n].label).join(', '), () => { this.shelf = title; this.show(); }));
    document.getElementById('shelves')!.append(...this.shelves.values());
    const { settings } = editor;
    this.size.oninput = () => editor.resizeBrush(+this.size.value - settings.size);
    this.mirror.onchange = () => { settings.mirror = +this.mirror.value as Mirror; this.show(); };
    this.only.onchange = () => { settings.onlyEmpty = this.only.checked; };
    this.stamp.append(...Object.entries(STAMPS).map(([id, { label }]) => new Option(label, id)));
    this.stamp.onchange = () => { settings.stamp = this.stamp.value as Stamp; };
    this.hollow.onchange = () => { settings.hollow = this.hollow.checked; this.show(); };
    this.smooth.onchange = () => { settings.smooth = this.smooth.checked; };
    this.whole.onchange = () => { settings.whole = this.whole.value === 'all'; };
    this.area.onchange = () => { settings.area = this.area.value as Area; };
    this.gap.oninput = () => { settings.gap = +this.gap.value; this.show(); };
    this.tipButton.onclick = () => { this.reading = !this.reading; this.show(); };
    document.getElementById('tip-close')!.onclick = () => { this.reading = false; this.show(); this.tipButton.focus(); };
    const doing: Record<string, () => void> = {
      copy: () => editor.copy(), remove: () => editor.remove(), across: () => editor.flip('across'), down: () => editor.flip('down'),
      left: () => editor.turn(-15), right: () => editor.turn(15), bigger: () => editor.resize(1.1), smaller: () => editor.resize(1 / 1.1),
    };
    for (const b of this.pieceButtons) b.onclick = doing[b.dataset.piece!];
    addEventListener('keydown', (e) => this.key(e));
    this.show();
  }

  private button(picture: string, label: string, title: string, click: () => void) {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = picture;
    b.append(label);
    b.title = title;
    b.onclick = click;
    return b;
  }

  /** Hides what a mission has not issued yet. Null shows everything. */
  limit(kit: Kit | null) {
    this.kit = kit;
    for (const [id, b] of this.tools) b.hidden = !this.hasTool(id);
    const issued = MATERIAL_NAMES.filter((n) => !(DEEP_NAMES as MaterialName[]).includes(n));
    const more = issued.filter((n) => !this.hasMaterial(MAT[n])).length;
    this.stores.hidden = !more;
    this.stores.textContent = `${more} more ${more === 1 ? 'material is' : 'materials are'} still in the stores. Missions issue them.`;
    const { settings } = this.editor;
    if (!this.hasMaterial(settings.material)) settings.material = MAT.core;
    if (!this.hasTool(this.drawingTool)) this.drawingTool = 'ring';
    if (!this.hasTool(settings.tool)) settings.tool = this.drawingTool;
    this.show();
  }

  private hasTool(tool: Tool) { return !this.kit || this.kit.tools.includes(tool); }
  private hasMaterial(id: number) { return !id || !this.kit || this.kit.materials.some((n) => MAT[n] === id); }

  private use(tool: Tool) {
    if (!this.hasTool(tool)) return;
    this.editor.settings.tool = tool;
    this.reading = false; // The tool's options are under it.
    this.show();
  }

  private take(material: number) {
    if (!this.hasMaterial(material)) return;
    const { settings } = this.editor;
    settings.material = material;
    this.reveal(material);
    if ((settings.tool === 'spark' && material) || HOLDING.includes(settings.tool)) settings.tool = this.drawingTool;
    this.show();
  }

  /** Turns to the group that holds a material. */
  private reveal(material: number) {
    this.shelf = GROUPS.find((g) => g.names.some((n) => MAT[n] === material))?.title ?? this.shelf;
  }

  show() {
    const { settings } = this.editor;
    // Picking a material up from the board comes through here too.
    if (settings.material !== this.shown) this.reveal(this.shown = settings.material);
    document.getElementById('shelves')!.hidden = !!this.kit;
    for (const [title, b] of this.shelves) b.setAttribute('aria-pressed', String(title === this.shelf));
    const names = GROUPS.find((g) => g.title === this.shelf)!.names;
    for (const [id, b] of this.swatches) b.hidden = !this.hasMaterial(id) || (!this.kit && !!id && !names.some((n) => MAT[n] === id));
    if (settings.tool !== 'spark' && !HOLDING.includes(settings.tool)) this.drawingTool = settings.tool;
    for (const [id, b] of this.tools) b.setAttribute('aria-pressed', String(id === settings.tool));
    for (const [id, b] of this.swatches) b.setAttribute('aria-pressed', String(id === settings.material));
    const tool = TOOLS.find((t) => t.id === settings.tool)!;
    const name = MATERIAL_NAMES.find((n) => MAT[n] === settings.material);
    document.getElementById('material-note')!.textContent = name ? MATERIALS[name].hint : ERASE;
    // Neither of these tools uses the material, and their own options need the room.
    document.getElementById('material-note')!.hidden = HOLDING.includes(tool.id) || tool.id === 'spark';
    this.showTip(document.getElementById('material-note')!.hidden ? undefined : name);
    document.getElementById('tool-title')!.textContent = tool.label;
    document.getElementById('tool-note')!.textContent = tool.how;
    for (const el of document.querySelectorAll<HTMLElement>('[data-for]')) el.hidden = !el.dataset.for!.split(' ').includes(tool.id);
    document.getElementById('size-row')!.hidden = !usesWidth(settings);
    document.getElementById('hollow-row')!.hidden = !CLOSED.includes(tool.id);
    document.getElementById('mirror-row')!.hidden = tool.id === 'ring' || HOLDING.includes(tool.id);
    document.getElementById('only-row')!.hidden = tool.id === 'spark' || HOLDING.includes(tool.id) || tool.id === 'wrap';
    this.size.value = document.getElementById('size-out')!.textContent = String(settings.size);
    this.mirror.value = String(settings.mirror);
    this.only.checked = settings.onlyEmpty;
    this.hollow.checked = settings.hollow;
    this.smooth.checked = settings.smooth;
    this.whole.value = settings.whole ? 'all' : 'one';
    this.stamp.value = settings.stamp;
    this.area.value = settings.area;
    this.gap.value = document.getElementById('gap-out')!.textContent = String(settings.gap);
    this.editor.toolChanged();
    for (const b of this.pieceButtons) b.disabled = !this.editor.piece;
  }

  /** How to use the material in hand. It stays open while the player looks through the others. */
  private showTip(name?: MaterialName) {
    this.tipButton.hidden = !name;
    this.tip.hidden = !name || !this.reading;
    this.tipButton.setAttribute('aria-expanded', String(!this.tip.hidden));
    if (!name) return;
    const { where, how, test } = TIPS[name];
    const line = (lead: string, text: string) => [Object.assign(document.createElement('b'), { textContent: `${lead} ` }), text];
    this.tipButton.textContent = `How to use ${MATERIALS[name].label.toLowerCase()}`;
    document.getElementById('tip-where')!.replaceChildren(...line('Where:', where));
    document.getElementById('tip-how')!.replaceChildren(...how.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
    document.getElementById('tip-test')!.replaceChildren(...line('Try it:', test));
    const note = document.getElementById('material-note')!;
    this.tip.style.top = `${note.offsetTop + note.offsetHeight + 6}px`;
  }

  private key(e: KeyboardEvent) {
    const typing = (e.target as Element).closest?.('input:not([type=range], [type=checkbox]), select, dialog');
    if (typing || e.altKey || document.querySelector('.tools')!.hasAttribute('inert')) return;
    const k = e.key.toLowerCase();
    const { settings } = this.editor;
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z') e.shiftKey ? this.editor.redo() : this.editor.undo();
      else if (k === 'y') this.editor.redo();
      else return;
      return e.preventDefault();
    }
    const tool = TOOLS.find((t) => t.key === k);
    if (tool) this.use(tool.id);
    else if (k >= '1' && +k <= MATERIAL_NAMES.length) this.take(MAT[MATERIAL_NAMES[+k - 1]]);
    else if (k === 'e' || k === '0') this.take(0);
    else if ((k === 'delete' || k === 'backspace') && this.editor.piece) this.editor.remove();
    else if (k === 'escape' && this.reading) { this.reading = false; this.show(); }
    else if (k === 'i') this.editor.pick();
    else if (k === '[' || k === ']') {
      const by = k === ']' ? 1 : -1;
      if (settings.tool === 'disc' && !settings.hollow) this.editor.resizeDisc(by);
      else this.editor.resizeBrush(by);
    }
    else if (k === 'm') { settings.mirror = (settings.mirror === 8 ? 1 : settings.mirror * 2) as Mirror; this.show(); }
    else if (k === 'h') { settings.hollow = !settings.hollow; this.show(); }
    else if (k === 'k') { settings.onlyEmpty = !settings.onlyEmpty; this.show(); }
    else return;
    e.preventDefault();
  }
}
