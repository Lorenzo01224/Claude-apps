/**
 * Lettura minima dei file Excel (.xlsx): un .xlsx è un archivio zip con fogli in XML.
 * Si legge solo il primo foglio, come valori (testo o numero). Nessuna libreria esterna:
 * la decompressione usa DecompressionStream, presente nel browser e nel programma desktop.
 */

const MAX_ENTRY = 50 * 1024 * 1024;

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Elenco dei file contenuti nell'archivio: { nome: () => Promise<Uint8Array> }. */
export function readZip(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('Il file non è un documento Excel (.xlsx) valido.');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  const entries = {};
  for (let n = 0; n < count; n++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('Archivio Excel danneggiato.');
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extra + comment;
    entries[name] = async () => {
      if (size > MAX_ENTRY) throw new Error('File Excel troppo grande.');
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + size);
      if (method === 0) return data;
      if (method === 8) return inflate(data);
      throw new Error('Compressione del file Excel non supportata.');
    };
  }
  return entries;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const unescapeXML = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, code) => {
  if (code[0] === '#') return String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)));
  return ENTITIES[code] ?? all;
});

/** Testo di un elemento <si> o <is>, unendo i pezzi formattati (<r><t>…</t></r>). */
const richText = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescapeXML(m[1])).join('');

/** "C12" -> 2 (colonne contate da zero). */
function columnIndex(ref) {
  let n = 0;
  for (const ch of ref.match(/^[A-Z]+/)[0]) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

const text = async (entry) => (entry ? new TextDecoder().decode(await entry()) : '');

/** Righe del primo foglio: array di valori (stringa, numero oppure null). */
export async function readXlsxRows(buffer) {
  const zip = readZip(buffer);
  const workbook = await text(zip['xl/workbook.xml']);
  const rels = await text(zip['xl/_rels/workbook.xml.rels']);
  const firstId = workbook.match(/<sheet\b[^>]*\br:id="([^"]+)"/)?.[1];
  const relation = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((tag) => tag.includes(`Id="${firstId}"`));
  const target = firstId ? relation?.match(/Target="([^"]+)"/)?.[1] : undefined;
  const path = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target}`) : 'xl/worksheets/sheet1.xml';
  const sheet = await text(zip[path] ?? zip['xl/worksheets/sheet1.xml']);
  if (!sheet) throw new Error('Il file Excel non contiene fogli leggibili.');
  const shared = [...(await text(zip['xl/sharedStrings.xml'])).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => richText(m[1]));

  const rows = [];
  for (const row of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const index = Number(row[1].match(/\br="(\d+)"/)?.[1] ?? rows.length + 1) - 1;
    const values = [];
    for (const c of (row[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = c[1].match(/\br="([A-Z]+)\d+"/)?.[1];
      const col = ref ? columnIndex(ref) : values.length;
      const type = c[1].match(/\bt="(\w+)"/)?.[1];
      const body = c[2] ?? '';
      const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value = null;
      if (type === 's') value = shared[Number(raw)] ?? null;
      else if (type === 'inlineStr') value = richText(body);
      else if (type === 'str' || type === 'e') value = raw === undefined ? null : unescapeXML(raw);
      else if (type === 'b') value = raw === '1';
      else if (raw !== undefined) value = Number(raw);
      values[col] = value;
    }
    rows[index] = Array.from(values, (v) => v ?? null);
  }
  return Array.from(rows, (r) => r ?? []);
}

/** Numero di serie di Excel (sistema 1900) -> "AAAA-MM-GG". */
export function excelDate(serial) {
  if (!Number.isFinite(serial) || serial < 1 || serial > 100_000) return null;
  const ms = Math.round((Math.floor(serial) - 25569) * 86_400_000);
  return new Date(ms).toISOString().slice(0, 10);
}
