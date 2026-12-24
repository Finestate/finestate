// Reads an .xlsx file in the browser, without any outside library: the file is a zip of
// XML parts. Returns [{ name, rows: [[cell, ...], ...] }] with every cell as text.
// Nothing is sent anywhere from here.

async function unzip(buf) {
  const v = new DataView(buf);
  // The end of central directory record sits at the end of the file.
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("This does not look like an .xlsx file");
  const count = v.getUint16(e + 10, true);
  let p = v.getUint32(e + 16, true);
  const out = {};
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    out[name] = { method, size, local };
  }
  const read = async (name) => {
    const f = out[name];
    if (!f) return null;
    const lNameLen = v.getUint16(f.local + 26, true);
    const lExtraLen = v.getUint16(f.local + 28, true);
    const data = new Uint8Array(buf, f.local + 30 + lNameLen + lExtraLen, f.size);
    if (f.method === 0) return dec.decode(data);
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return await new Response(stream).text();
  };
  return { names: Object.keys(out), read };
}

const xml = (s) => new DOMParser().parseFromString(s, "application/xml");
const kids = (el, tag) => Array.from(el.getElementsByTagName(tag));
const colIndex = (ref) => {
  const m = /^([A-Z]+)/.exec(ref || "");
  if (!m) return -1;
  return m[1].split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
};

// Numbers as Excel shows them: dates written out (not their day count), no float noise,
// long numbers in full (never 1.2E+15).
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const isDateFmt = (id, code) => (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (!!code && /[dmyh]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]/g, "")));
const showNumber = (raw, fmt) => {
  const n = Number(raw);
  if (raw === "" || !isFinite(n)) return raw;
  if (fmt && isDateFmt(fmt.id, fmt.code)) {
    const d = new Date(Math.round((n - 25569) * 86400000));
    const day = n >= 1 ? `${String(d.getUTCDate()).padStart(2, "0")} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}` : "";
    const hasTime = n % 1 !== 0 || /h/i.test(fmt.code || "");
    const time = hasTime ? `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}` : "";
    return [day, time].filter(Boolean).join(" ");
  }
  if (Number.isInteger(n)) return BigInt(Math.round(n)).toString();
  return String(Number(n.toPrecision(15)));
};

export async function readXlsx(file) {
  const z = await unzip(await file.arrayBuffer());
  const shared = [];
  const ss = await z.read("xl/sharedStrings.xml");
  if (ss) kids(xml(ss), "si").forEach((si) => shared.push(kids(si, "t").map((t) => t.textContent).join("")));
  // Each cell style's number format, to spot dates.
  const fmts = [];
  const st = await z.read("xl/styles.xml");
  if (st) {
    const doc = xml(st);
    const codes = {};
    kids(doc, "numFmt").forEach((n) => { codes[n.getAttribute("numFmtId")] = n.getAttribute("formatCode"); });
    const xfs = kids(doc, "cellXfs")[0];
    if (xfs) kids(xfs, "xf").forEach((x) => { const id = Number(x.getAttribute("numFmtId") || 0); fmts.push({ id, code: codes[id] || "" }); });
  }
  const wb = xml(await z.read("xl/workbook.xml"));
  const rels = xml((await z.read("xl/_rels/workbook.xml.rels")) || "<r/>");
  const target = {};
  kids(rels, "Relationship").forEach((r) => { target[r.getAttribute("Id")] = r.getAttribute("Target"); });
  const sheets = [];
  for (const s of kids(wb, "sheet")) {
    const rid = s.getAttribute("r:id") || s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    let path = target[rid] || "";
    path = path.startsWith("/") ? path.slice(1) : "xl/" + path.replace(/^\.\//, "");
    const body = await z.read(path);
    if (!body) continue;
    const rows = [];
    kids(xml(body), "row").forEach((row) => {
      const r = [];
      kids(row, "c").forEach((c, ci) => {
        const at = colIndex(c.getAttribute("r"));
        const type = c.getAttribute("t");
        let val = "";
        if (type === "inlineStr") val = kids(c, "t").map((t) => t.textContent).join("");
        else {
          const vEl = kids(c, "v")[0];
          val = vEl ? vEl.textContent : "";
          if (type === "s") val = shared[Number(val)] ?? "";
          else if (!type || type === "n") val = showNumber(val, fmts[Number(c.getAttribute("s") || 0)]);
        }
        r[at >= 0 ? at : ci] = val;
      });
      rows.push(Array.from(r, (x) => (x == null ? "" : String(x))));
    });
    sheets.push({ name: s.getAttribute("name") || "Sheet", rows });
  }
  return sheets;
}
