import type { Editor } from '../draw/editor';
import { swatch } from '../draw/paint';
import type { Mirror, Tool } from '../draw/strokes';
import { MAT, MATERIALS, MATERIAL_NAMES, type MaterialName } from '../sim/materials';

const TOOLS: { id: Tool; label: string; key: string; icon: string; how: string }[] = [
  { id: 'ring', label: 'Ring', key: 'r', how: 'Press where the ring starts and drag to where it ends. Rings always share the centre of the board.',
    icon: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/>' },
  { id: 'disc', label: 'Disc', key: 'd', how: 'Press at the middle and drag outward. It works anywhere on the board.',
    icon: '<circle cx="12" cy="12" r="8" fill="currentColor"/>' },
  { id: 'box', label: 'Box', key: 'x', how: 'Drag from one corner to the other.', icon: '<path d="M4 6.5h16v11H4z"/>' },
  { id: 'brush', label: 'Brush', key: 'b', how: 'Drag to paint freehand.',
    icon: '<path d="M20 4 10.5 13.5M9 13c-3 0-3.5 2-3.5 4 0 1.5-1.5 2-1.5 2s7 1.5 7-3.5C11 14 10 13 9 13z"/>' },
  { id: 'fill', label: 'Fill', key: 'f', how: 'Click a patch to change all of it.',
    icon: '<path d="m10 4 8 8-6.5 6.5a2 2 0 0 1-3 0L4 14a2 2 0 0 1 0-3l7-7M20 15c1.5 2 1.5 4 0 4s-1.5-2 0-4z"/>' },
  { id: 'spark', label: 'Spark', key: 's', how: 'Click on charge to add a spark, where the burn begins. Click a spark to take it away.',
    icon: '<path d="M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3"/>' },
];

const ERASE = 'Clears cells with any tool. The right mouse button does this too.';

/** The materials and tools on hand. Missions issue them bit by bit, and the sandbox has them all. */
export interface Kit { materials: MaterialName[]; tools: Tool[] }

/** The tool strip, the palette and the options for the tool in use. */
export class Toolbox {
  private tools = new Map<Tool, HTMLButtonElement>();
  private swatches = new Map<number, HTMLButtonElement>();
  private size = document.getElementById('size') as HTMLInputElement;
  private mirror = document.getElementById('mirror') as HTMLSelectElement;
  private only = document.getElementById('only') as HTMLInputElement;
  /** What to go back to when a material is picked while placing sparks. */
  private drawingTool: Tool = 'ring';
  private kit: Kit | null = null;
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
    const { settings } = editor;
    this.size.oninput = () => editor.resizeBrush(+this.size.value - settings.size);
    this.mirror.onchange = () => { settings.mirror = +this.mirror.value as Mirror; this.show(); };
    this.only.onchange = () => { settings.onlyEmpty = this.only.checked; };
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
    for (const [id, b] of this.swatches) b.hidden = !this.hasMaterial(id);
    const more = MATERIAL_NAMES.filter((n) => !this.hasMaterial(MAT[n])).length;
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
    this.show();
  }

  private take(material: number) {
    if (!this.hasMaterial(material)) return;
    const { settings } = this.editor;
    settings.material = material;
    if (settings.tool === 'spark' && material) settings.tool = this.drawingTool;
    this.show();
  }

  show() {
    const { settings } = this.editor;
    if (settings.tool !== 'spark') this.drawingTool = settings.tool;
    for (const [id, b] of this.tools) b.setAttribute('aria-pressed', String(id === settings.tool));
    for (const [id, b] of this.swatches) b.setAttribute('aria-pressed', String(id === settings.material));
    const tool = TOOLS.find((t) => t.id === settings.tool)!;
    const name = MATERIAL_NAMES.find((n) => MAT[n] === settings.material);
    document.getElementById('material-note')!.textContent = name ? MATERIALS[name].hint : ERASE;
    document.getElementById('tool-title')!.textContent = tool.label;
    document.getElementById('tool-note')!.textContent = tool.how;
    for (const el of document.querySelectorAll<HTMLElement>('[data-for]')) el.hidden = el.dataset.for !== tool.id;
    document.getElementById('mirror-row')!.hidden = tool.id === 'ring';
    document.getElementById('only-row')!.hidden = tool.id === 'spark';
    this.size.value = document.getElementById('size-out')!.textContent = String(settings.size);
    this.mirror.value = String(settings.mirror);
    this.only.checked = settings.onlyEmpty;
    this.editor.redraw();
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
    else if (k === 'i') this.editor.pick();
    else if (k === '[' || k === ']') this.editor.resizeBrush(k === ']' ? 1 : -1);
    else if (k === 'm') { settings.mirror = (settings.mirror === 8 ? 1 : settings.mirror * 2) as Mirror; this.show(); }
    else if (k === 'k') { settings.onlyEmpty = !settings.onlyEmpty; this.show(); }
    else return;
    e.preventDefault();
  }
}
