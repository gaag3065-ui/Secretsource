// บันทึกข้อความ: กล่องพิจารณาเป็น "สำหรับใคร" (ผู้บริหาร / แผนกบัญชี / เจ้าของบ้าน / ระบุเอง) — ใช้โดย clarification-letter.js
(() => {
    const PRESETS = {
        exec: { th: 'ผู้บริหาร', en: 'Executive', toEn: 'Executive Management', boxEn: 'For Executive Consideration' },
        acc: { th: 'แผนกบัญชี', en: 'Accounting Department', boxEn: 'For Accounting Department Consideration' },
        landlord: { th: 'เจ้าของบ้าน', en: 'Landlord', boxEn: 'For Landlord Consideration', yes: ['ยินยอม', 'Agreed'], no: ['ไม่ยินยอม', 'Not Agreed'] }
    };
    const NAMES = Object.values(PRESETS).map(p => p.th);
    const isAuto = text => !text || NAMES.includes(text);   // ค่าว่างหรือชื่อสำเร็จรูป = เปลี่ยนตามผู้พิจารณาได้ · ที่พิมพ์เองคงไว้
    const key = v => (Object.hasOwn(PRESETS, v.audience) || v.audience === 'other' ? v.audience : 'exec');
    const custom = v => String(v.audienceOther || '').trim();

    // ข้อความในกล่องตามภาษา
    function box(v, en) {
        const p = PRESETS[key(v)];
        const who = p ? p.th : custom(v) || (en ? '……' : '..........');
        return {
            title: en ? (p ? p.boxEn : `For ${who} Consideration`) : `สำหรับ${who}พิจารณา`,
            yes: p?.yes?.[en ? 1 : 0] || (en ? 'Approved' : 'อนุมัติ'),
            no: p?.no?.[en ? 1 : 0] || (en ? 'Not Approved' : 'ไม่อนุมัติ')
        };
    }
    // ตำแหน่งใต้ลายเซ็นผู้พิจารณา
    function position(v, en) {
        const typed = String(v.reviewerPosition || '').trim(), p = PRESETS[key(v)];
        const text = typed || (p ? p.th : custom(v));   // ช่องที่มีข้อความ = ใช้ตามนั้น (apply() เปลี่ยนค่าในช่องตอนเลือกผู้พิจารณาแล้ว)
        const preset = Object.values(PRESETS).find(x => x.th === text);
        return en && preset ? preset.en : text;
    }
    // "เรียน" ที่เว้นว่างตอนเลือก "ระบุเอง" = ใช้ชื่อที่ระบุ
    const recipient = v => String(v.to || '').trim() || (key(v) === 'other' ? custom(v) : '');
    // ค่าเริ่มต้นภาษาไทย → อังกฤษ (ช่อง ส่วนงาน / เรียน)
    const DEFAULTS = Object.fromEntries([['แผนก GA', 'GA Department'], ...Object.values(PRESETS).map(p => [p.th, p.toEn || p.en])]);
    const translate = (text, en) => (en && Object.hasOwn(DEFAULTS, text) ? DEFAULTS[text] : text);
    // เลือกผู้พิจารณาใหม่ → "เรียน" และ "ตำแหน่ง" ที่ยังไม่ได้พิมพ์เอง เปลี่ยนตาม
    function apply(v) {
        const name = PRESETS[key(v)]?.th || custom(v);
        for (const field of ['to', 'reviewerPosition']) if (isAuto(v[field])) v[field] = PRESETS[key(v)] ? name : '';
    }
    const OPTIONS = [...Object.entries(PRESETS).map(([k, p]) => [k, p.th]), ['other', 'อื่นๆ (พิมพ์เอง)']];
    // สวิตช์อนุมัติ: ปิด = แถวช่องติ๊กในกล่องพิจารณาเว้นว่าง (ร่างเก่าที่ไม่มีค่า = เปิด)
    const approveOn = v => v.approve !== 'off';
    // ช่อง "ตำแหน่งผู้พิจารณา" มีสวิตช์อยู่ท้ายหัวช่อง
    const positionField = (label, ph) => `<div class="cl-posfield"><span class="cl-poshead"><label for="clPosition">${label}</label><button type="button" class="cl-mini" role="switch" aria-checked="true" data-cl="approve">สวิตช์อนุมัติ<i aria-hidden="true"></i></button></span><input id="clPosition" name="reviewerPosition" type="text" placeholder="${ph}"></div>`;
    const CSS = `
.cl-posfield { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.cl-posfield input { flex: 1; }
.cl-poshead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2px 6px; }
.cl-mini { display: inline-flex; align-items: center; gap: 4px; border: 0; background: none; padding: 0; cursor: pointer; font: inherit; font-size: 11.5px; font-weight: 600; color: #475467; white-space: nowrap; }
.cl-mini i { display: flex; width: 30px; padding: 2px; border-radius: 99px; background: #d0d5dd; transition: background .15s; }
.cl-mini i::before { content: ''; width: 12px; height: 12px; border-radius: 50%; background: #fff; transition: transform .15s; }
.cl-mini[aria-checked=true] i { background: #4f46e5; }
.cl-mini[aria-checked=true] i::before { transform: translateX(14px); }
`;
    window.MemoAudience = { approveOn, positionField, CSS, box, position, recipient, translate, apply, key, OPTIONS };
})();
