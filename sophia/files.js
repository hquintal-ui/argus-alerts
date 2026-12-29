// Turns a picked file into text (Excel, Word, CSV, text) in the browser. PDFs and pictures go to Sophia as they are.
// Excel and Word reading is the same code as the ChaosFinancial email agent, with the browser's own unzip.
(function () {
'use strict';
const ent = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (x, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&');
async function unzip(ab) {
  const v = new DataView(ab), u = new Uint8Array(ab); let e = -1;
  for (let i = u.length - 22; i >= Math.max(0, u.length - 65558); i--) { if (v.getUint32(i, true) === 0x06054b50) { e = i; break; } }
  if (e < 0) throw new Error('the file is not a valid Excel or Word file');
  const n = v.getUint16(e + 10, true); let off = v.getUint32(e + 16, true); const files = {};
  for (let k = 0; k < n; k++) {
    if (v.getUint32(off, true) !== 0x02014b50) break;
    const method = v.getUint16(off + 10, true), csize = v.getUint32(off + 20, true), nlen = v.getUint16(off + 28, true), xlen = v.getUint16(off + 30, true), clen = v.getUint16(off + 32, true), lho = v.getUint32(off + 42, true);
    const name = new TextDecoder().decode(u.subarray(off + 46, off + 46 + nlen));
    if (/\.(xml|rels)$/i.test(name)) {
      const start = lho + 30 + v.getUint16(lho + 26, true) + v.getUint16(lho + 28, true), data = u.subarray(start, start + csize);
      if (method === 0) files[name] = new TextDecoder().decode(data);
      else if (method === 8) files[name] = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    off += 46 + nlen + xlen + clen;
  }
  return files;
}
const fileText = (files, name) => files[name] || null;
const colIdx = ref => { const m = String(ref).match(/^([A-Z]+)/); let n = 0; if (m) for (const ch of m[1]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const serialToDate = v => { const d = new Date(Math.round((Number(v) - 25569) * 86400000)); return isNaN(d) ? String(v) : d.toISOString().slice(0, 10); };
function readXlsx(files) {
    const ss = [];
  const sst = fileText(files, 'xl/sharedStrings.xml');
  if (sst) { const re = /<si>([\s\S]*?)<\/si>/g; let m; while ((m = re.exec(sst))) { ss.push(ent((m[1].match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join(''))); } }
  // date styles
  const dateStyle = [];
  const sty = fileText(files, 'xl/styles.xml');
  if (sty) {
    const custom = {}; let m; const nre = /<numFmt [^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g;
    while ((m = nre.exec(sty))) custom[m[1]] = m[2];
    const xfs = (sty.match(/<cellXfs[\s\S]*?<\/cellXfs>/) || [''])[0];
    const xre = /<xf [^>]*numFmtId="(\d+)"/g;
    while ((m = xre.exec(xfs))) { const id = Number(m[1]); const code = custom[m[1]] || ''; dateStyle.push((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (/[dy]/i.test(code.replace(/\[[^\]]*\]|"[^"]*"/g, '')) && !/0\.0/.test(code))); }
  }
  const wb = fileText(files, 'xl/workbook.xml') || '';
  const rels = fileText(files, 'xl/_rels/workbook.xml.rels') || '';
  const attr = (tag, a) => { const m = tag.match(new RegExp('(?:^|\\s)' + a + '="([^"]*)"')); return m ? m[1] : ''; };
  const relMap = {}; (rels.match(/<Relationship [^>]*>/g) || []).forEach(t => { relMap[attr(t, 'Id')] = attr(t, 'Target').replace(/^\/?xl\//, ''); });
  const sheets = []; (wb.match(/<sheet [^>]*>/g) || []).forEach(t => sheets.push({ name: ent(attr(t, 'name')), path: 'xl/' + (relMap[attr(t, 'r:id')] || '') }));
  const out = [];
  for (const s of sheets) {
    const xml = fileText(files, s.path); if (!xml) continue;
    const lines = []; const rre = /<row[^>]*>([\s\S]*?)<\/row>/g; let rm;
    while ((rm = rre.exec(xml))) {
      const cells = []; const cre = /<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let cm;
      while ((cm = cre.exec(rm[1]))) {
        const attrs = cm[1]; const inner = cm[2] || '';
        const ref = (attrs.match(/r="([A-Z]+\d+)"/) || [])[1]; const t = (attrs.match(/t="([^"]+)"/) || [])[1]; const sIdx = Number((attrs.match(/s="(\d+)"/) || [])[1] || -1);
        let v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        if (t === 's') v = ss[Number(v)];
        else if (t === 'inlineStr') v = ent(((inner.match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1]) || '');
        else if (t === 'b') v = v === '1' ? 'TRUE' : 'FALSE';
        else if (v != null && t !== 'str' && t !== 'e' && dateStyle[sIdx]) v = serialToDate(v);
        else if (v != null) v = ent(v);
        const ci = ref ? colIdx(ref) : cells.length; cells[ci] = v == null ? '' : String(v).replace(/[\r\n\t]+/g, ' ');
      }
      if (cells.some(x => x)) lines.push(Array.from(cells, x => x || '').join('|'));
    }
    out.push('Sheet "' + s.name + '" (' + lines.length + ' rows):\n' + lines.join('\n'));
  }
  if (!out.length) throw new Error('the workbook has no sheets with data');
  return out.join('\n\n');
}
function readDocx(files) {
  const xml = fileText(files, 'word/document.xml');
  if (!xml) throw new Error('the Word file has no document text');
  return ent(xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();
}

const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('the file could not be opened')); r.readAsDataURL(blob); });
async function shrink(file) {
  const img = await createImageBitmap(file), m = Math.max(img.width, img.height);
  if (m <= 1600 && file.size < 1500000) return file;
  const k = Math.min(1, 1600 / m), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.9));
}
window.readFile = async function (file) {
  const ext = ((file.name.match(/\.([A-Za-z0-9]{1,6})$/) || [])[1] || '').toLowerCase();
  const o = { name: file.name, mime: file.type || 'application/octet-stream', kind: 'text', b64: '', text: '', error: '', saved: false };
  if (file.size > 8 * 1024 * 1024 && !/^image\//.test(file.type)) { o.error = 'the file is larger than 8 MB'; return o; }
  try {
    if (/^image\//.test(file.type)) { const s = await shrink(file); o.kind = 'image'; o.mime = s.type || file.type; if (o.mime === 'image/jpeg' && !/jpe?g/.test(ext)) o.name = o.name.replace(/\.[^.]*$/, '') + '.jpg'; o.b64 = await b64(s); return o; }
    o.b64 = await b64(file);
    if (ext === 'pdf') { o.kind = 'pdf'; o.mime = 'application/pdf'; return o; }
    if (ext === 'xlsx' || ext === 'xlsm') o.text = readXlsx(await unzip(await file.arrayBuffer()));
    else if (ext === 'docx') o.text = readDocx(await unzip(await file.arrayBuffer()));
    else if (['csv', 'tsv', 'txt', 'md', 'json', 'log'].includes(ext) || /^text\//.test(file.type) && !/html/.test(file.type)) o.text = await file.text();
    else if (ext === 'htm' || ext === 'html') o.text = (await file.text()).replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
    else if (ext === 'xls') throw new Error('old .xls Excel files cannot be read; save it as .xlsx or .csv');
    else throw new Error('this kind of file (.' + (ext || '?') + ') cannot be read; Excel, Word, PDF, CSV, text and pictures work');
    o.text = o.text.replace(/\r/g, '').slice(0, 400000);
  } catch (e) { o.error = String(e.message || e); }
  return o;
};
})();
