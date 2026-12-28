import { FuzzySuggestModal, MarkdownRenderChild, Notice } from "obsidian";
import { mountInto, openBeside } from "./view.js";

/* A map inside a note, from Nick Milo's Maps of the Ideaverse 0.8.171, adapted for Exploration Maps:
     ```exploration-map
     view: 2026 Annual Review
     height: 520
     ```
   The map starts only when it scrolls into view, and a veil keeps the page scrolling until you click into it.
   It borrows the main map's settings and saved views but never changes them: what you do in an embed stays in the embed. */

export const EMBED_LANG = "exploration-map";
// an embed never follows the note it sits in, opens no editors of its own, and starts with the legend and animations tucked away: there is little room
const EMBED_OFF = { "iv-follow": false, "iv-editm": false, "iv-edleft": false, "iv-legend": false, "iv-acol": true };

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export function embedStore(main) {
  const own = {};
  return { get: key => has(own, key) ? own[key] : has(EMBED_OFF, key) ? EMBED_OFF[key] : main.get(key), set: (key, value) => { own[key] = value; } };
}

/** Read a code block: "view: Name" and "height: 520" lines, or a bare name on its own. */
export function parseSpec(src) {
  const spec = { view: "", height: 0 };
  for (const line of String(src || "").split(/\r?\n/)) { const t = line.trim(); if (!t) continue;
    const m = /^(view|height)\s*:\s*(.*)$/i.exec(t);
    if (m && m[1].toLowerCase() === "view") spec.view = m[2].trim().replace(/^["']|["']$/g, "");
    else if (m) spec.height = parseInt(m[2], 10) || 0;
    else if (!spec.view) spec.view = t; }
  return spec;
}

class MapEmbed extends MarkdownRenderChild {
  constructor(el, plugin, src) { super(el); this.plugin = plugin; this.app = plugin.app; this.spec = parseSpec(src); this.map = null; this.noteLeaf = null; this.gone = false; }
  onload() {
    const box = this.box = this.containerEl.createDiv({ cls: "ivm-embed is-quiet" });   // quiet: until you click in, the note panel stays tucked away so the map has the room
    box.setCssProps({ "--ivm-embed-h": `${Math.max(240, Math.min(1400, this.spec.height || 480))}px` });
    this.host = box.createDiv({ cls: "ivm-embed-host" });
    const veil = box.createDiv({ cls: "ivm-embed-veil" }); veil.createSpan({ cls: "ivm-embed-hint", text: "Click to explore" });
    veil.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); veil.remove(); box.removeClass("is-quiet"); });
    const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); void this.mount(); } }, { rootMargin: "200px" });
    io.observe(box); this.register(() => io.disconnect());
  }
  async mount() {
    const map = await mountInto(this, this.host, {
      store: embedStore(this.plugin.store), embed: true,
      isActive: () => this.box.isConnected && this.box.contains(document.activeElement || null),
      openNote: (p, t, b) => { let own = null; this.app.workspace.iterateAllLeaves(l => { if (!own && l.view && l.view.containerEl && l.view.containerEl.contains(this.box)) own = l; });
        this.noteLeaf = openBeside(this.app, own, this.noteLeaf, p, t, b); },
    });
    if (!map) return;
    if (this.gone) { map.destroy(); return; }   // the note was closed while the vault was being read
    this.map = map;
    if (this.spec.view && !await map.showSaved(this.spec.view) && !this.gone)
      this.box.createDiv({ cls: "ivm-embed-miss", text: `No saved view called “${this.spec.view}”. Showing the map as it is.` });
  }
  onunload() { this.gone = true; if (this.map) { this.map.destroy(); this.map = null; } }
}

class ViewPicker extends FuzzySuggestModal {
  constructor(app, items, done) { super(app); this.items = items; this.done = done; this.setPlaceholder("Which saved view do you want in a note?"); }
  getItems() { return this.items; }
  getItemText(v) { return v.group ? `${v.name}  ·  ${v.group}` : v.name; }
  onChooseItem(v) { this.done(v); }
}

export function registerEmbeds(plugin) {
  plugin.registerMarkdownCodeBlockProcessor(EMBED_LANG, (src, el, ctx) => { ctx.addChild(new MapEmbed(el, plugin, src)); });
  plugin.addCommand({ id: "copy-embed", name: "Copy a saved view to embed in a note", callback: () => {
    const views = plugin.store.get("iv-views"), list = Array.isArray(views) ? views.filter(v => v && v.name) : [];
    if (!list.length) { new Notice("No saved views yet. Save one from the map's Saved menu first."); return; }
    new ViewPicker(plugin.app, list, v => { const text = `\`\`\`${EMBED_LANG}\nview: ${v.name}\nheight: 480\n\`\`\`\n`;
      navigator.clipboard.writeText(text).then(() => new Notice(`Copied. Paste it into any note to show “${v.name}” there.`), () => new Notice("Couldn't copy to the clipboard.")); }).open(); } });
}
