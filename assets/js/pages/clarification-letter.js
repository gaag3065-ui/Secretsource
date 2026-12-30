// ปุ่ม "บันทึกข้อความ" (หน้างาน GA): กรอกข้อมูล → ดูตัวอย่างหน้า A4 แบบเรียลไทม์ → พิมพ์/บันทึกเป็น PDF หรือคัดลอกข้อความ
// (เดิมคือ "หนังสือชี้แจง" — เปลี่ยนเป็นรูปแบบบันทึกข้อความมาตรฐาน: ส่วนงาน / วันที่ / เรื่อง / เรียน + ช่องลงนาม + กล่อง "สำหรับผู้บริหารพิจารณา")
(() => {
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
    const fmtDate = (iso, era, en) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${Number(m[3])} ${(en ? MONTHS_EN : MONTHS)[Number(m[2]) - 1]} ${Number(m[1]) + (en || era === 'ad' ? 0 : 543)}` : ''; };
    // ข้อความตายตัวบนหน้ากระดาษ (ผู้ใช้พิมพ์แก้เองไม่ได้) แยกตามภาษา · ฉบับอังกฤษใช้ปี ค.ศ. เสมอ
    const TEXT = {
        th: { title: 'บันทึกข้อความ', dept: 'ส่วนงาน', date: 'วันที่', subject: 'เรื่อง', to: 'เรียน', missing: '[ยังไม่ระบุ]', regards: 'ด้วยความเคารพ', sign: 'ลงชื่อ', sigAlt: 'ลายเซ็น', proposer: 'ชื่อผู้เสนอเรื่อง', unit: 'ส่วนงาน',
            position: 'ตำแหน่ง', signDots: 36, boxDots: 52 },
        en: { title: 'MEMORANDUM', dept: 'Department:', date: 'Date:', subject: 'Subject:', to: 'To:', missing: '[Not specified]', regards: 'Respectfully yours,', sign: 'Signature', sigAlt: 'Signature', proposer: 'Name of Proposer', unit: 'Department',
            position: 'Position:', signDots: 30, boxDots: 42 }
    };
    const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const isEn = v => v.lang === 'en';
    const aud = window.MemoAudience;
    const auto = aud.translate;   // ค่าเริ่มต้นภาษาไทยที่ยังไม่ถูกแก้ → อังกฤษ · ข้อความที่พิมพ์เองคงตามที่พิมพ์
    const CLOSING_EN = 'Please be informed and kindly consider approving the above-mentioned action at your earliest convenience.';
    const today = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const DEFAULT_CLOSING = 'จึงเรียนมาเพื่อโปรดทราบและพิจารณาอนุมัติการดำเนินการดังกล่าวโดยเร็ว';
    // [ชื่อช่อง, ป้าย, ชนิด, ข้อความตัวอย่าง]
    const FIELDS = [
        ['dept', 'ส่วนงาน', 'text', 'เช่น แผนก GA'],
        ['date', 'วันที่', 'date', ''],
        ['era', 'ปีที่แสดง', 'era', ''],
        ['lang', 'ภาษาของหนังสือ', 'lang', ''],
        ['subject', 'เรื่อง', 'text', 'เช่น ชี้แจงและขออนุมัติใช้เงินค่าเช่าเป็นการชั่วคราว'],
        ['to', 'เรียน', 'text', 'เช่น ผู้บริหาร'],
        ['intro', 'ย่อหน้าเกริ่นนำ', 'textarea', 'ข้อความเกริ่นนำ (กด Enter = ขึ้นบรรทัดใหม่ · เว้น 1 บรรทัด = ย่อหน้าใหม่)'],
        ['sections', '', 'sections', ''],   // หัวข้อย่อยได้หลายหัวข้อ แต่ละหัวข้อมีรายการย่อยของตัวเอง
        ['body', 'ย่อหน้าเหตุผล / ข้อเสนอ', 'textarea', 'เนื้อหาส่วนกลางและส่วนสรุป (เว้น 1 บรรทัด = ย่อหน้าใหม่)'],
        ['closing', 'ประโยคปิดท้าย', 'text', DEFAULT_CLOSING],
        ['name', 'ชื่อผู้เสนอเรื่อง', 'text', 'เช่น คัง อภิวัฒน์'],
        ['ownerDept', 'ส่วนงานผู้เสนอ', 'text', 'เช่น แผนก GA'],
        ['signature', 'ลายเซ็นผู้เสนอ (อัปโหลดรูป)', 'file', ''],
        ['audience', 'กล่องพิจารณา สำหรับใคร', 'audience', ''],
        ['audienceOther', 'ระบุชื่อฝ่าย/บุคคล', 'text', 'เช่น แผนกกฎหมาย'],
        ['reviewerName', 'ชื่อผู้พิจารณา (เว้นว่าง = เส้นประให้เซ็น)', 'text', ''],
        ['reviewerPosition', 'ตำแหน่ง', 'position', 'ผู้บริหาร']
    ];
    const WIDE = new Set(['audience', 'audienceOther', 'subject', 'to', 'intro', 'body', 'closing', 'signature']);
    const lines = t => String(t || '').split(/\r?\n/).map(x => x.replace(/\s+$/, '')).filter(x => x.trim());
    const paras = t => String(t || '').split(/\r?\n\s*\r?\n/).map(x => x.split(/\r?\n/).map(l => l.trim()).filter(Boolean).join('\n')).filter(Boolean);
    const val = (v, k) => String(v[k] || '').trim();
    const dots = n => '.'.repeat(n);

    // ข้อมูล → บล็อกของบันทึกข้อความ (ใช้ทั้งตัวอย่าง พิมพ์ และคัดลอก)
    function build(v) {
        const b = [], en = isEn(v), t = TEXT[en ? 'en' : 'th'];
        b.push({ t: 'title', text: t.title });
        b.push({ t: 'kv', missing: t.missing, rows: [[t.dept, auto(val(v, 'dept'), en)], [t.date, fmtDate(val(v, 'date'), v.era, en)], [t.subject, val(v, 'subject')], [t.to, auto(aud.recipient(v), en)]] });
        for (const p of paras(v.intro)) b.push({ t: 'p', text: p });
        for (const s of v.sections || []) {   // แต่ละหัวข้อย่อย + รายการย่อยของหัวข้อนั้น (หัวข้อที่ว่างทั้งคู่จะข้าม)
            const title = String(s.title || '').trim(), items = lines(s.items);
            if (title) b.push({ t: 'h', text: title });
            if (items.length) b.push({ t: 'steps', items });
        }
        for (const p of paras(v.body)) b.push({ t: 'p', text: p });
        const closing = val(v, 'closing') || DEFAULT_CLOSING;
        b.push({ t: 'p', text: en && closing === DEFAULT_CLOSING ? CLOSING_EN : closing });
        b.push({ t: 'sign', L: t, name: val(v, 'name'), dept: auto(val(v, 'ownerDept'), en), img: v.signature || '', reviewerName: val(v, 'reviewerName'), reviewerPosition: aud.position(v, en), box: aud.box(v, en), approve: aud.approveOn(v) });
        return b;
    }
    const signHtml = ({ L, ...x }) => `<div class="cl-signrow">
        <div class="cl-sign-l"><p>${L.regards}</p>
            <div class="cl-sigbox">${x.img ? `<img src="${esc(x.img)}" alt="${L.sigAlt}">` : ''}<p class="cl-sigline">${L.sign}${dots(L.signDots)}</p></div>
            <p><b>(${esc(x.name) || `<span class="cl-ph">${L.proposer}</span>`})</b></p><p>${esc(x.dept) || `<span class="cl-ph">${L.unit}</span>`}</p></div>
        <div class="cl-sign-r"><p class="cl-boxh"><b>${esc(x.box.title)}</b></p>
            <p class="cl-ck"${x.approve ? '' : ' style="visibility:hidden"'}><span>☐ ${x.box.yes}</span><span>☐ ${x.box.no}</span></p>
            <p class="cl-bl">${L.sign} ${dots(L.boxDots)}</p><p>(${x.reviewerName ? esc(x.reviewerName) : dots(52)})</p>
            <p class="cl-pos">${L.position} ${esc(x.reviewerPosition)}</p><p>${L.date} ${dots(12)} / ${dots(12)} / ${dots(12)}</p></div></div>`;
    const html = blocks => blocks.map(x => x.t === 'title' ? `<h1 class="cl-title">${esc(x.text)}</h1>`
        : x.t === 'kv' ? `<div class="cl-kv">${x.rows.map(([k, t]) => `<p><b>${esc(k)}</b> ${esc(t) || `<span class="cl-ph">${x.missing}</span>`}</p>`).join('')}</div>`
        : x.t === 'h' ? `<p class="cl-h"><b>${esc(x.text)}</b></p>`
        : x.t === 'steps' ? `<div class="cl-steps">${x.items.map(i => `<p>${esc(i)}</p>`).join('')}</div>`
        : x.t === 'sign' ? signHtml(x)
        : `<p class="cl-p">${esc(x.text)}</p>`).join('');
    const plainSign = ({ L, ...x }) => `${L.regards}\n${L.sign}.................................\n(${x.name || ''})\n${x.dept || ''}\n\n${x.box.title}\n${x.approve ? `☐ ${x.box.yes}   ☐ ${x.box.no}` : ''}\n${L.sign} ....................  (${x.reviewerName || '....................'})\n${L.position} ${x.reviewerPosition}\n${L.date} ....... / ....... / .......`;
    const plain = blocks => blocks.map(x => x.t === 'title' ? x.text : x.t === 'kv' ? x.rows.map(([k, t]) => `${k} ${t}`).join('\n')
        : x.t === 'h' ? x.text : x.t === 'steps' ? x.items.map(i => '    ' + i).join('\n')
        : x.t === 'sign' ? plainSign(x)
        : '    ' + x.text).join('\n\n');

    // CSS หน้ากระดาษ — ใช้ชุดเดียวกันทั้งตัวอย่างและหน้าพิมพ์ (ตัวอย่าง = ที่จะได้ใน PDF)
    const PAPER_CSS = `
.cl-paper { box-sizing: border-box; width: 210mm; background: #fff; color: #000; font-family: 'TH Sarabun New', 'THSarabunNew', 'TH SarabunPSK', 'Sarabun', Tahoma, sans-serif; font-size: var(--fs, 15pt); line-height: 1.22; font-weight: 300; }
.cl-paper b, .cl-paper .cl-title { font-weight: 600; }
.cl-paper p { margin: 0 0 2pt; overflow-wrap: break-word; }
.cl-paper .cl-title { margin: 0 0 14pt; text-align: center; font-size: calc(var(--fs, 15pt) * 1.4); }
.cl-paper .cl-kv { margin-bottom: 8pt; }
.cl-paper .cl-p { margin: 0 0 6pt; text-indent: 2.2em; white-space: pre-wrap; }
.cl-paper .cl-h { margin: 8pt 0 3pt; }
.cl-paper .cl-steps { margin: 0 0 8pt; padding-left: 2.2em; }
.cl-paper .cl-steps p { white-space: pre-wrap; margin: 0; }
.cl-paper .cl-signrow { display: grid; grid-template-columns: 1fr 1fr; gap: 16pt; margin-top: 14pt; align-items: start; break-inside: avoid; }
.cl-paper .cl-sign-l { text-align: center; }
.cl-paper .cl-sigbox { position: relative; min-height: 46pt; display: flex; flex-direction: column; justify-content: flex-end; }
.cl-paper .cl-sigbox img { position: absolute; left: 50%; top: -2pt; transform: translateX(-50%); max-height: 46pt; max-width: 70%; object-fit: contain; }
.cl-paper .cl-sigline { margin: 0; white-space: nowrap; }
.cl-paper .cl-sign-r { border: 1px solid #000; padding: 8pt 10pt; text-align: center; font-size: calc(var(--fs, 15pt) * 0.87); }
.cl-paper .cl-sign-r p { margin: 0 0 4pt; white-space: nowrap; overflow: hidden; }
.cl-paper .cl-sign-r .cl-pos { white-space: normal; overflow-wrap: anywhere; }
.cl-paper .cl-boxh { margin-bottom: 6pt !important; white-space: normal !important; }
.cl-paper .cl-ck { display: flex; flex-wrap: wrap; justify-content: center; gap: 28pt; margin-bottom: 10pt !important; }
.cl-paper .cl-ph { color: #98a2b3; }
`;
    const CSS = `
.cl-dialog { border: 0; border-radius: 16px; padding: 0; width: min(1180px, 96vw); max-height: 94vh; box-shadow: 0 24px 60px rgba(16,24,40,.35); }
.cl-dialog::backdrop { background: rgba(16,24,40,.55); }
.cl-wrap { display: grid; grid-template-rows: auto 1fr; max-height: 94vh; }
.cl-top { display: flex; align-items: center; justify-content: space-between; padding: 14px 18px; border-bottom: 1px solid #e4e7ec; }
.cl-top h2 { margin: 0; font-size: 18px; }
.cl-top button { border: 0; background: #f2f4f7; width: 32px; height: 32px; border-radius: 8px; cursor: pointer; }
.cl-body { display: grid; grid-template-columns: minmax(300px, 400px) 1fr; gap: 16px; padding: 14px 18px 18px; overflow: auto; min-height: 0; }
.cl-form { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; align-content: start; }
.cl-form label { display: grid; gap: 4px; font-size: 12.5px; font-weight: 600; color: #475467; }
.cl-form label.is-wide { grid-column: 1 / -1; }
.cl-form input, .cl-form textarea, .cl-form select { font: inherit; font-weight: 400; padding: 8px 10px; border: 1px solid #d0d5dd; border-radius: 8px; width: 100%; box-sizing: border-box; }
.cl-form textarea { min-height: 76px; resize: vertical; }
.cl-form label[hidden] { display: none; }
.cl-lang { display: grid; gap: 4px; align-content: start; font-size: 12.5px; font-weight: 600; color: #475467; }
.cl-form .cl-thai { grid-column: 1 / -1; margin: 0; }
.cl-switch { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 37px; border: 1px solid #d0d5dd; border-radius: 8px; background: #fff; cursor: pointer; font: inherit; color: #98a2b3; white-space: nowrap; }
.cl-switch i { display: flex; width: 40px; padding: 2px; border-radius: 99px; background: #d0d5dd; transition: background .15s; }
.cl-switch i::before { content: ''; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: transform .15s; }
.cl-switch[aria-checked=false] .cl-th, .cl-switch[aria-checked=true] .cl-en { color: #101828; font-weight: 700; }
.cl-switch[aria-checked=true] i { background: #4f46e5; }
.cl-switch[aria-checked=true] i::before { transform: translateX(22px); }
.cl-actions { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.cl-actions button { border: 1px solid #d0d5dd; background: #fff; border-radius: 10px; padding: 8px 14px; cursor: pointer; font: inherit; }
.cl-actions .is-primary { background: #4f46e5; border-color: #4f46e5; color: #fff; }
.cl-secs { grid-column: 1 / -1; display: grid; gap: 10px; }
.cl-sec { display: grid; gap: 8px; padding: 10px; border: 1px solid #d0d5dd; border-radius: 10px; background: #f9fafb; }
.cl-sec-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 12.5px; color: #101828; }
.cl-sec-btns { display: flex; gap: 6px; }
.cl-sec-btns button, .cl-secadd { border: 1px solid #d0d5dd; background: #fff; border-radius: 8px; min-height: 30px; padding: 0 10px; cursor: pointer; font: inherit; font-size: 12.5px; white-space: nowrap; }
.cl-sec-btns button:disabled { opacity: .4; cursor: not-allowed; }
.cl-sec-btns button[data-cl=secdel] { color: #b42318; }
.cl-secadd { min-height: 36px; border-style: dashed; color: #4f46e5; font-weight: 600; }
.cl-stage { min-width: 0; }
.cl-fit { position: relative; overflow: hidden; border: 1px solid #d0d5dd; border-radius: 10px; background: #fff; box-shadow: 0 2px 10px rgba(16,24,40,.08); }
.cl-fit .cl-paper { transform-origin: top left; padding: 15mm 18mm; min-height: 297mm; }
.cl-warn { margin: 6px 0 0; font-size: 12.5px; color: #b42318; }
.cl-msg { font-size: 12.5px; color: #027a48; }
.cl-size { grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 600; color: #475467; }
.cl-size button { border: 1px solid #d0d5dd; background: #fff; border-radius: 8px; min-width: 34px; height: 32px; cursor: pointer; font: inherit; font-weight: 700; }
.cl-size output { min-width: 48px; text-align: center; font-weight: 700; color: #101828; }
@media (max-width: 820px) { .cl-body { grid-template-columns: 1fr; } .cl-form { grid-template-columns: 1fr; } }
` + window.MemoAudience.CSS + PAPER_CSS;
    let dlg = null;
    const FS = { min: 9, max: 22, def: 15, step: 0.5 };
    const fsOf = v => Math.min(FS.max, Math.max(FS.min, Number(v.fs) || FS.def));
    const blankSec = () => ({ title: '', items: '' });
    const fresh = () => ({ dept: 'แผนก GA', date: today(), era: 'be', to: 'ผู้บริหาร', closing: DEFAULT_CLOSING, ownerDept: 'แผนก GA', reviewerPosition: 'ผู้บริหาร', sections: [blankSec()] });
    const state = { v: fresh() };
    const KEY = 'gaMemoDraft';
    try {
        const old = JSON.parse(localStorage.getItem(KEY) || '{}');
        if (!Array.isArray(old.sections)) old.sections = (old.stepsTitle || old.steps) ? [{ title: old.stepsTitle || '', items: old.steps || '' }] : [blankSec()];   // ร่างเก่าที่มีหัวข้อเดียว
        old.sections = old.sections.filter(s => s && typeof s === 'object').map(s => ({ title: String(s.title || ''), items: String(s.items || '') }));
        if (!old.sections.length) old.sections = [blankSec()];
        delete old.stepsTitle; delete old.steps;
        Object.assign(state.v, old, { date: today() });
    } catch { /* ไม่มีร่างเก่า */ }
    const secsHtml = () => state.v.sections.map((s, i, all) => `<div class="cl-sec" data-i="${i}">
        <div class="cl-sec-h"><b>หัวข้อย่อยที่ ${i + 1}</b><span class="cl-sec-btns">
            <button type="button" data-cl="secup" aria-label="เลื่อนหัวข้อที่ ${i + 1} ขึ้น" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" data-cl="secdn" aria-label="เลื่อนหัวข้อที่ ${i + 1} ลง" ${i === all.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" data-cl="secdel" aria-label="ลบหัวข้อที่ ${i + 1}">🗑 ลบ</button></span></div>
        <label>หัวข้อย่อย<input data-sec="title" value="${esc(s.title)}" placeholder="${i ? 'เช่น รายละเอียดค่าเสียหาย' : 'เช่น ข้อมูลสัญญาและทรัพย์สิน'}"></label>
        <label>รายการย่อย (1 บรรทัด = 1 รายการ ไม่ใส่เลขข้อ)<textarea data-sec="items" placeholder="26/10  ตรวจสอบห้องพักและส่งเอกสารขอเบิกเงินมัดจำ">${esc(s.items)}</textarea></label></div>`).join('')
        + '<button type="button" class="cl-secadd" data-cl="secadd">＋ เพิ่มหัวข้อย่อย</button>';
    const renderSecs = () => { const box = dlg.querySelector('.cl-secs'); if (box) box.innerHTML = secsHtml(); };
    const A4_PX = 210 / 25.4 * 96;   // ความกว้างหน้ากระดาษ A4 เป็นพิกเซล (ใช้คำนวณย่อให้พอดีช่องแสดง)
    function fit() {
        const fitBox = dlg.querySelector('.cl-fit'), paper = dlg.querySelector('.cl-paper');
        const w = fitBox.clientWidth; if (!w) return;
        const k = Math.min(1, w / A4_PX);
        paper.style.setProperty('--fs', fsOf(state.v) + 'pt');
        dlg.querySelector('.cl-fsval').textContent = fsOf(state.v) + ' pt';
        paper.style.transform = `scale(${k})`;
        fitBox.style.height = Math.ceil(paper.offsetHeight * k) + 'px';
        dlg.querySelector('.cl-long').hidden = paper.offsetHeight <= (297 / 25.4 * 96) + 2;   // ยาวเกิน 1 หน้า A4
    }
    const syncLang = () => {
        const en = isEn(state.v), era = dlg.querySelector('[name=era]');
        dlg.querySelector('.cl-switch').setAttribute('aria-checked', String(en));
        era.value = en ? 'ad' : (state.v.era || 'be');   // ไม่เขียนทับ state.v.era — สลับกลับไทยได้ค่าเดิม
        era.disabled = en;
        dlg.querySelector('[data-cl=approve]').setAttribute('aria-checked', String(aud.approveOn(state.v)));
        dlg.querySelector('[name=audienceOther]').closest('label').hidden = aud.key(state.v) !== 'other';
    };
    const refresh = () => {
        syncLang();
        dlg.querySelector('.cl-paper').innerHTML = html(build(state.v));
        try { localStorage.setItem(KEY, JSON.stringify(state.v)); } catch { /* เก็บร่างไม่ได้ (เช่น รูปใหญ่) ไม่เป็นไร */ }
        dlg.querySelector('.cl-thai').hidden = !(isEn(state.v) && /[\u0E00-\u0E7F]/.test(dlg.querySelector('.cl-paper').textContent));
        fit();
    };
    const fill = () => { dlg.querySelectorAll('.cl-form [name]').forEach(el => { if (el.type !== 'file') el.value = state.v[el.name] || (el.name === 'audience' ? 'exec' : ''); }); renderSecs(); };

    function printable() {
        const w = window.open('', '_blank');
        if (!w) return alert('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ — กรุณาอนุญาต pop-up แล้วลองใหม่');
        w.document.write(`<!doctype html><meta charset="utf-8"><title>${TEXT[isEn(state.v) ? 'en' : 'th'].title}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Sarabun:wght@300;400;600&display=swap"><style>@page{size:A4;margin:0}html,body{margin:0}${PAPER_CSS}.cl-paper{padding:15mm 18mm;min-height:0}</style><div class="cl-paper" style="--fs:${fsOf(state.v)}pt">${html(build(state.v))}</div>`);
        w.document.close();
        w.focus();
        const go = () => w.print();
        (w.document.fonts?.ready || Promise.resolve()).then(() => setTimeout(go, 300)).catch(go);
    }
    const readImage = file => new Promise((res, rej) => {   // ย่อรูปลายเซ็นให้เล็ก (สูงสุด 600px) เก็บเป็น data URL
        const fr = new FileReader();
        fr.onerror = () => rej(new Error('อ่านไฟล์ไม่ได้'));
        fr.onload = () => {
            const img = new Image();
            img.onerror = () => rej(new Error('ไฟล์ไม่ใช่รูปภาพ'));
            img.onload = () => {
                const k = Math.min(1, 600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
                c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                res(c.toDataURL('image/png'));
            };
            img.src = fr.result;
        };
        fr.readAsDataURL(file);
    });
    function open() {
        if (!dlg) {
            document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
            document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Sarabun:wght@300;400;600&display=swap' }));
            dlg = document.createElement('dialog');
            dlg.className = 'cl-dialog';
            const field = ([k, label, type, ph]) => type === 'position' ? aud.positionField(label, ph) : type === 'sections' ? '<div class="cl-secs is-wide"></div>' : type === 'lang' ? `<div class="cl-lang"><span>${esc(label)}</span><button type="button" class="cl-switch" role="switch" aria-checked="false" aria-label="ฉบับภาษาอังกฤษ" data-cl="lang"><span class="cl-th">ไทย</span><i aria-hidden="true"></i><span class="cl-en">English</span></button></div><p class="cl-warn cl-thai" role="status" hidden>⚠ ฉบับภาษาอังกฤษยังมีข้อความภาษาไทยที่พิมพ์ไว้ — ระบบไม่แปลให้ กรุณาพิมพ์ช่องนั้นเป็นภาษาอังกฤษ</p>` : `<label class="${WIDE.has(k) ? 'is-wide' : ''}">${esc(label)}${
                type === 'textarea' ? `<textarea name="${k}" placeholder="${esc(ph)}"></textarea>`
                    : type === 'audience' ? `<select name="${k}">${aud.OPTIONS.map(([o, t]) => `<option value="${o}">${esc(t)}</option>`).join('')}</select>`
                    : type === 'era' ? `<select name="${k}"><option value="be">พ.ศ.</option><option value="ad">ค.ศ.</option></select>`
                        : type === 'file' ? `<span class="cl-file"><input name="${k}" type="file" accept="image/*"><button type="button" data-cl="unsign">เอาลายเซ็นออก</button></span>`
                            : `<input name="${k}" type="${type}" placeholder="${esc(ph)}">`}</label>`;
            dlg.innerHTML = `<div class="cl-wrap">
                <div class="cl-top"><h2>📄 บันทึกข้อความ</h2><button type="button" data-cl-close aria-label="ปิด">✕</button></div>
                <div class="cl-body"><form class="cl-form" autocomplete="off">${FIELDS.map(field).join('')}
                    <div class="cl-size"><span>ขนาดตัวอักษร</span><button type="button" data-cl="fsdown" title="ลดขนาด" aria-label="ลดขนาดตัวอักษร">−</button><output class="cl-fsval"></output><button type="button" data-cl="fsup" title="เพิ่มขนาด" aria-label="เพิ่มขนาดตัวอักษร">+</button><button type="button" data-cl="fsfit" title="ลดขนาดอัตโนมัติให้พอดี 1 หน้า">พอดี 1 หน้า</button></div>
                    <div class="cl-actions"><button type="button" class="is-primary" data-cl="print">🖨️ พิมพ์ / บันทึกเป็น PDF</button><button type="button" data-cl="copy">📋 คัดลอกข้อความ</button><button type="button" data-cl="clear">ล้างฟอร์ม</button><span class="cl-msg" role="status"></span></div></form>
                    <div class="cl-stage"><div class="cl-fit"><div class="cl-paper"></div></div><p class="cl-warn cl-long" hidden>⚠ เนื้อหายาวเกิน 1 หน้า A4 — ลดข้อความให้พอดีหนึ่งหน้า</p></div></div></div>`;
            document.body.append(dlg);
            dlg.querySelector('.cl-form').addEventListener('input', e => {
                const sec = e.target.dataset.sec && state.v.sections[Number(e.target.closest('.cl-sec')?.dataset.i)];
                if (sec) { sec[e.target.dataset.sec] = e.target.value; refresh(); return; }
                if (e.target.name && e.target.type !== 'file') {
                    state.v[e.target.name] = e.target.value;
                    if (e.target.name === 'audience') { aud.apply(state.v); fill(); }
                    refresh();
                }
            });
            dlg.querySelector('.cl-form').addEventListener('change', async e => {
                if (e.target.name !== 'signature' || !e.target.files[0]) return;
                try { state.v.signature = await readImage(e.target.files[0]); refresh(); } catch (error) { dlg.querySelector('.cl-msg').textContent = error.message; }
            });
            if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (dlg.open) fit(); }).observe(dlg.querySelector('.cl-stage'));
            dlg.addEventListener('click', async e => {
                if (e.target.closest('[data-cl-close]') || e.target === dlg) return dlg.close();
                const act = e.target.closest('[data-cl]')?.dataset.cl;
                const msg = dlg.querySelector('.cl-msg');
                if (act === 'print') printable();
                if (act === 'approve') { state.v.approve = aud.approveOn(state.v) ? 'off' : 'on'; refresh(); }
                if (act === 'lang') { state.v.lang = isEn(state.v) ? 'th' : 'en'; refresh(); }
                if (act === 'fsdown' || act === 'fsup') { state.v.fs = fsOf(state.v) + (act === 'fsup' ? FS.step : -FS.step); refresh(); }
                if (act === 'fsfit') {   // ลดทีละขั้นจนพอดี 1 หน้า A4
                    const paper = dlg.querySelector('.cl-paper');
                    let n = 0;
                    while (fsOf(state.v) > FS.min && paper.scrollHeight > 297 / 25.4 * 96 + 2 && n++ < 40) { state.v.fs = fsOf(state.v) - FS.step; paper.style.setProperty('--fs', state.v.fs + 'pt'); }
                    refresh(); msg.textContent = paper.scrollHeight > 297 / 25.4 * 96 + 2 ? 'ลดถึงขนาดต่ำสุดแล้วยังเกิน 1 หน้า — ลดข้อความด้วย' : '✓ พอดี 1 หน้า';
                }
                if (act === 'secadd') { state.v.sections.push(blankSec()); renderSecs(); refresh(); dlg.querySelector('.cl-sec:last-of-type [data-sec=title]')?.focus(); }
                if (act === 'secup' || act === 'secdn' || act === 'secdel') {
                    const secs = state.v.sections, i = Number(e.target.closest('.cl-sec')?.dataset.i), j = act === 'secup' ? i - 1 : i + 1;
                    if (!secs[i]) return;
                    if (act === 'secdel') {
                        if ((secs[i].title.trim() || secs[i].items.trim()) && !confirm(`ลบหัวข้อย่อยที่ ${i + 1} พร้อมรายการย่อยทั้งหมดของหัวข้อนี้?`)) return;
                        secs.splice(i, 1);
                        if (!secs.length) secs.push(blankSec());
                    } else if (secs[j]) [secs[i], secs[j]] = [secs[j], secs[i]];
                    renderSecs(); refresh();
                }
                if (act === 'unsign') { delete state.v.signature; dlg.querySelector('[name=signature]').value = ''; refresh(); }
                if (act === 'copy') {
                    try { await navigator.clipboard.writeText(plain(build(state.v))); msg.textContent = '✓ คัดลอกแล้ว'; } catch { msg.textContent = 'คัดลอกไม่ได้ — ใช้ปุ่มพิมพ์แทน'; }
                }
                if (act === 'clear' && confirm('ล้างข้อมูลที่กรอกทั้งหมด?')) { state.v = { ...fresh(), lang: state.v.lang }; fill(); refresh(); }
            });
        }
        fill();
        dlg.showModal();
        refresh();
    }
    document.addEventListener('click', e => { if (e.target.closest('#gwClarification')) open(); });
})();
