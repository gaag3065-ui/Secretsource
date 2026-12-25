// ซิงก์ร่างกล่อง "ตั้งเบิกตามรอบ" กับหลังบ้าน — กรอก/ติ๊กเครื่องไหน เครื่องอื่นเห็นเหมือนกัน
// ส่งเฉพาะช่องที่เปลี่ยนจาก "ฐาน" (ค่ากลางที่เห็นล่าสุด) จึงไม่เขียนทับช่องที่เครื่องอื่นกรอก · ระหว่างผู้ใช้กำลังพิมพ์จะยังไม่วาดหน้าใหม่
(() => {
    const EVERY = 3000, TYPING = 4000;
    const copy = v => JSON.parse(JSON.stringify(v));
    const empty = () => ({ rows: {}, sel: {}, top: {} });
    const canon = v => v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',')}}` : JSON.stringify(v);
    const has = d => Boolean(d && (Object.keys(d.rows || {}).length || Object.keys(d.sel || {}).length || Object.keys(d.top || {}).length));

    function fieldOps(now = {}, before = {}) {
        const out = {};
        for (const [k, v] of Object.entries(now)) if (before[k] !== v) out[k] = v;
        for (const k of Object.keys(before)) if (!(k in now)) out[k] = null;
        return out;
    }
    function diff(now, before) {
        const rows = {}, sel = {};
        for (const k of new Set([...Object.keys(now.rows), ...Object.keys(before.rows)])) {
            const patch = fieldOps(now.rows[k], before.rows[k]);
            if (Object.keys(patch).length) rows[k] = patch;
        }
        for (const k of Object.keys(now.sel)) if (!before.sel[k]) sel[k] = true;
        for (const k of Object.keys(before.sel)) if (!now.sel[k]) sel[k] = false;
        const top = fieldOps(now.top, before.top);
        return Object.keys(rows).length || Object.keys(sel).length || Object.keys(top).length ? { rows, sel, top } : null;
    }
    function patch(target, ops) {
        for (const [k, v] of Object.entries(ops || {})) v === null ? delete target[k] : target[k] = v;
        return target;
    }
    function merge(draft, ops) {
        const out = copy({ ...empty(), ...draft });
        if (!ops) return out;
        for (const [k, p] of Object.entries(ops.rows)) {
            const row = patch(out.rows[k] || {}, p);
            if (Object.keys(row).length) out.rows[k] = row; else delete out.rows[k];
        }
        for (const [k, on] of Object.entries(ops.sel)) on ? out.sel[k] = true : delete out.sel[k];
        patch(out.top, ops.top);
        return out;
    }
    // เปิดครั้งแรกของเครื่องที่มีร่างเก่าค้างอยู่: ของกลางชนะ เติมเฉพาะช่องที่กลางยังไม่มี
    function fill(central, local) {
        const out = copy({ ...empty(), ...central });
        for (const [k, row] of Object.entries(local.rows)) out.rows[k] = { ...row, ...(out.rows[k] || {}) };
        Object.assign(out.sel, local.sel);
        out.top = { ...local.top, ...out.top };
        return out;
    }

    function create({ dialog, request, path, base: saved, collect, apply, reload, redraw, busy, persist }) {
        let base = saved ? { ...empty(), ...saved } : null, stamp = null, running = null, again = false, timer = null;
        let typedAt = 0, listUntil = 0, pointer = false, picking = false, status = '';
        const show = text => { status = text; const el = dialog.querySelector('[data-pm-sync]'); if (el) el.textContent = text; };
        const typingIn = () => {
            const el = document.activeElement;
            return el && dialog.contains(el) && el.matches('input:not([type=checkbox]):not([type=file]), textarea') ? el : null;
        };
        const hold = () => busy() || pointer || picking || Date.now() < listUntil || Boolean(typingIn() && Date.now() - typedAt < TYPING);
        // ฐานต้องถูกเก็บลงเครื่องทุกครั้งที่เปลี่ยน — ไม่งั้นเปิดหน้าใหม่แล้วค่าเก่าจะถูกมองเป็นการแก้ใหม่และไปทับของเครื่องอื่น
        const setBase = next => { const changed = canon(next) !== canon(base); base = next; if (changed) persist(); };

        // วาดใหม่โดยคงช่องที่เคอร์เซอร์อยู่และตำแหน่งเลื่อนแนวนอนไว้
        function repaint() {
            const el = typingIn(), side = dialog.querySelector('.pm-scroll')?.scrollLeft || 0;
            let selector = '', typed = null, start = null, end = null;
            if (el) {
                const key = el.closest('tr[data-key]')?.dataset.key;
                if (el.dataset.f && key) selector = `tr[data-key="${CSS.escape(key)}"] [data-f="${el.dataset.f}"]`;
                else for (const a of ['data-pm-top', 'data-pm-cogrpin', 'data-pm-pastq', 'data-pm-ev-date']) if (el.hasAttribute(a)) selector = `[${a}="${CSS.escape(el.getAttribute(a))}"]`;
                if (el.hasAttribute('data-pm-cogrpin')) typed = el.value;   // ช่องเดียวที่ค่ายังไม่เข้าร่าง — ช่องอื่นใช้ค่าจากร่าง (อาจเพิ่งถูกเครื่องอื่นแก้)
                start = el.selectionStart; end = el.selectionEnd;
            }
            redraw();
            const wrap = dialog.querySelector('.pm-scroll'); if (wrap) wrap.scrollLeft = side;
            const next = selector && dialog.querySelector(selector);
            if (!next) return;
            if (typed !== null) next.value = typed; next.focus({ preventScroll: true });
            if (start !== null) next.setSelectionRange(start, end);
        }

        // คำตอบที่ไม่มีร่าง (หลังบ้านคนละรุ่น/ผิดรูป) ห้ามเอาไปทับค่าที่กรอกไว้
        const call = async options => {
            const res = await request(path, options);
            if (!res?.draft) throw new Error('หลังบ้านยังไม่รองรับการซิงก์');
            return res;
        };
        async function once() {
            if (base === null) {
                const res = await call();
                const local = collect(), merged = fill(res.draft, local);
                stamp = res.stamp; base = { ...empty(), ...res.draft };
                apply(merged); persist(); repaint(); again = true;
                return;
            }
            const sent = collect(), ops = diff(sent, base);
            const res = await call(ops ? { method: 'POST', body: JSON.stringify({ ops }) } : undefined);
            if (ops) setBase(sent);   // ส่งสำเร็จแล้ว — แม้ขั้นโหลดรายการต่อจากนี้ล้ม ก็ไม่ส่งค่าชุดเดิมซ้ำไปทับของเครื่องอื่น
            if (hold()) { setBase(sent); return; }   // รอให้พิมพ์เสร็จก่อนค่อยดึงค่าของเครื่องอื่นมาแสดง
            const moved = stamp !== null && res.stamp !== stamp;
            if (moved) await reload();   // มีเครื่องสร้าง/ส่งคืนชุดตั้งเบิก — โหลดรายการใหม่
            stamp = res.stamp;
            const current = collect(), merged = merge(res.draft, diff(current, sent));
            const next = { ...empty(), ...res.draft };
            if (canon(merged) !== canon(current)) { base = next; apply(merged); repaint(); } else { setBase(next); if (moved) repaint(); }
        }
        function now() {
            if (running) { again = true; return running; }
            running = (async () => {
                try {
                    let rounds = 0;
                    do { again = false; await once(); } while (again && ++rounds < 3);
                    show('🔄 ซิงก์ทุกเครื่องแล้ว');
                } catch (error) { show(`⚠ ยังไม่ซิงก์กับเครื่องอื่น (${error.message}) — เก็บในเครื่องนี้ไว้ก่อน`); }
                running = null;
            })();
            return running;
        }
        const soon = () => { clearTimeout(timer); timer = setTimeout(() => { if (base !== null && diff(collect(), base)) now(); }, 400); };

        setInterval(() => { if (dialog.open && !document.hidden) now(); }, EVERY);
        document.addEventListener('visibilitychange', () => { if (dialog.open) now(); });
        dialog.addEventListener('input', () => { typedAt = Date.now(); }, true);
        dialog.addEventListener('pointerdown', () => { pointer = true; }, true);
        // รายการตัวเลือกที่กำลังเปิดอยู่: อย่าเพิ่งวาดใหม่ (รายการจะปิดเอง)
        for (const type of ['pointerdown', 'keydown']) dialog.addEventListener(type, e => { if (e.target.matches('select')) listUntil = Date.now() + 8000; }, true);
        dialog.addEventListener('change', e => { if (e.target.matches('select')) listUntil = 0; }, true);
        for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => setTimeout(() => { pointer = false; }, 0), true);
        // กำลังเลือกไฟล์แนบอยู่: ห้ามวาดใหม่ (ช่องเลือกไฟล์เดิมจะหายและไฟล์ไม่ถูกอัปโหลด)
        dialog.addEventListener('click', e => { picking = Boolean(e.target.closest('.pm-up')); }, true);
        dialog.addEventListener('change', e => { if (e.target.matches('input[type=file]')) picking = false; }, true);
        dialog.addEventListener('cancel', () => { picking = false; }, true);

        return { now, soon, base: () => base, has, status: () => status };
    }

    window.AccPaySync = { create };
})();
