// ตัวเขียนไฟล์ .xlsx ขนาดเล็ก (ไม่พึ่งไลบรารีภายนอก): ZIP แบบไม่บีบอัด + XML ตามมาตรฐาน OOXML
// build([{ name, rows, widths, merges, freeze: [แถว, คอลัมน์], filter: [แถวหัว, แถวสุดท้าย] }]) → Uint8Array · เซลล์ = ข้อความ | ตัวเลข | { v, s } (s = ชื่อรูปแบบใน STYLE)
(() => {
    const STYLE = { plain: 0, title: 1, head: 2, money: 3, text: 4, int: 5, note: 6, mid: 7, cat: 8, subLabel: 9, subMoney: 10, totalLabel: 11, totalMoney: 12, totalInt: 13, pct: 14, subPct: 15, totalPct: 16 };
    const enc = new TextEncoder();
    // ตัดอักขระควบคุมที่ XML รับไม่ได้ (Excel จะเปิดไฟล์ไม่ได้ทั้งไฟล์)
    const esc = s => String(s).replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const colName = i => (i >= 26 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
    const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

    function cellXml(value, ref) {
        const obj = value && typeof value === 'object';
        const v = obj ? value.v : value;
        const num = typeof v === 'number' && Number.isFinite(v);
        const s = STYLE[obj && value.s] ?? (num ? STYLE.money : STYLE.plain);
        if (num) return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
        const text = String(v ?? '').slice(0, 32767);
        // ข้อความแบบ inline ไม่ถูกตีความเป็นสูตรหรือวันที่ (เลขยูนิต 4/7 คงเดิม)
        return text ? `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(text)}</t></is></c>` : `<c r="${ref}" s="${s}"/>`;
    }
    const lastCol = (rows, at) => colName(rows[at].length - 1);
    function sheetXml({ rows, widths = [], merges = [], freeze, filter }) {
        const [fr, fc] = freeze || [0, 0];
        const pane = fr ? `<pane${fc ? ` xSplit="${fc}"` : ''} ySplit="${fr}" topLeftCell="${colName(fc)}${fr + 1}" activePane="${fc ? 'bottomRight' : 'bottomLeft'}" state="frozen"/>` : '';
        const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
        const data = rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cellXml(v, colName(c) + (r + 1))).join('')}</row>`).join('');
        const auto = filter ? `<autoFilter ref="A${filter[0] + 1}:${lastCol(rows, filter[0])}${filter[1] + 1}"/>` : '';
        const merged = merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';
        // พิมพ์: A4 แนวนอน บีบความกว้างให้พอดีหนึ่งหน้า
        return `${XML}<worksheet xmlns="${NS}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/>${cols}<sheetData>${data}</sheetData>${auto}${merged}<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
    }
    function stylesXml() {
        const font = (extra = '', size = 11) => `<font>${extra}<sz val="${size}"/><name val="Tahoma"/></font>`;
        const xf = (numFmt, fontId, fill, border, align = '') => `<xf numFmtId="${numFmt}" fontId="${fontId}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"${align ? ` horizontal="${align}"` : ''}/></xf>`;
        const side = n => `<${n} style="thin"><color rgb="FFB7C4C1"/></${n}>`;
        const solid = rgb => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
        const fonts = [font(), font('<b/>'), font('<b/><color rgb="FF0F766E"/>', 15), font('<b/><color rgb="FFFFFFFF"/>'), font('<color rgb="FF5B6B73"/>', 10), font('<b/><color rgb="FFB42318"/>')];
        // สีพื้น: 2 หัวตาราง · 3 หมวด · 4 รวมย่อย · 5 รวมทั้งสิ้น
        const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', solid('FF0F766E'), solid('FFF1F5F4'), solid('FFFFF4D6'), solid('FFFFE699')];
        const xfs = [xf(0, 0, 0, 0), '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>', xf(0, 3, 2, 1, 'center'), xf(4, 0, 0, 1), xf(0, 0, 0, 1), xf(3, 0, 0, 1, 'center'),
            '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>', xf(0, 0, 0, 1, 'center'), xf(0, 1, 3, 1, 'center'), xf(0, 1, 4, 1), xf(4, 1, 4, 1),
            xf(0, 5, 5, 1), xf(4, 5, 5, 1), xf(3, 5, 5, 1, 'center'), xf(10, 0, 0, 1, 'center'), xf(10, 1, 4, 1, 'center'), xf(10, 5, 5, 1, 'center')];
        return `${XML}<styleSheet xmlns="${NS}"><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${side('left')}${side('right')}${side('top')}${side('bottom')}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    }

    const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    const crc32 = bytes => { let c = 0xFFFFFFFF; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
    function zip(files) {
        const parts = [], central = [];
        let offset = 0;
        const record = (size, fields) => { const view = new DataView(new ArrayBuffer(size)); fields.forEach(([at, len, v]) => len === 2 ? view.setUint16(at, v, true) : view.setUint32(at, v, true)); return new Uint8Array(view.buffer); };
        for (const [path, content] of files) {
            const name = enc.encode(path), data = enc.encode(content), crc = crc32(data);
            // 0x0800 = ชื่อไฟล์เป็น UTF-8 · 0x21 = วันที่ 1980-01-01
            const common = [[6, 2, 0x0800], [12, 2, 0x21], [14, 4, crc], [18, 4, data.length], [22, 4, data.length], [26, 2, name.length]];
            parts.push(record(30, [[0, 4, 0x04034b50], [4, 2, 20], ...common]), name, data);
            central.push(record(46, [[0, 4, 0x02014b50], [4, 2, 20], [6, 2, 20], [8, 2, 0x0800], [14, 2, 0x21], [16, 4, crc], [20, 4, data.length], [24, 4, data.length], [28, 2, name.length], [42, 4, offset]]), name);
            offset += 30 + name.length + data.length;
        }
        const size = central.reduce((n, p) => n + p.length, 0);
        const all = [...parts, ...central, record(22, [[0, 4, 0x06054b50], [8, 2, files.length], [10, 2, files.length], [12, 4, size], [16, 4, offset]])];
        const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
        all.reduce((at, p) => { out.set(p, at); return at + p.length; }, 0);
        return out;
    }

    function build(sheets) {
        const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
        const rel = (id, kind, target) => `<Relationship Id="rId${id}" Type="${REL}/${kind}" Target="${target}"/>`;
        const rels = list => `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list}</Relationships>`;
        // ชื่อแท็บ Excel: ยาวไม่เกิน 31 และห้าม \ / ? * [ ] :
        const tab = name => name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
        const filters = sheets.map((s, i) => s.filter ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(tab(s.name))}'!$A$${s.filter[0] + 1}:$${lastCol(s.rows, s.filter[0])}$${s.filter[1] + 1}</definedName>` : '').join('');
        return zip([
            ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}.worksheet+xml"/>`).join('')}</Types>`],
            ['_rels/.rels', rels(rel(1, 'officeDocument', 'xl/workbook.xml'))],
            ['xl/workbook.xml', `${XML}<workbook xmlns="${NS}" xmlns:r="${REL}"><bookViews><workbookView/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${esc(tab(s.name))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${filters ? `<definedNames>${filters}</definedNames>` : ''}</workbook>`],
            ['xl/_rels/workbook.xml.rels', rels(sheets.map((_, i) => rel(i + 1, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('') + rel(sheets.length + 1, 'styles', 'styles.xml'))],
            ['xl/styles.xml', stylesXml()],
            ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)])
        ]);
    }
    window.AccBuildingsXlsx = { build };
})();
