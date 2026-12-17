// ปุ่ม "นำเข้าบิลจากโฟลเดอร์": เลือกโฟลเดอร์ในเครื่องที่มีไฟล์ นำเข้าบิล.json + รูปบิล + PDF ใบตั้งเบิก
// → ดูตัวอย่างก่อน → ยืนยัน → บันทึกลงแต่ละบ้านตามลำดับขั้นจริง (ได้รับบิล → ตั้งเบิกแล้ว)
// กดซ้ำได้: รายการที่ตั้งเบิกแล้วและไฟล์ที่แนบแล้วจะถูกข้าม · ข้อมูลบิลอยู่ในเครื่องผู้ใช้เท่านั้น ไม่อยู่ในโค้ดเว็บ
(() => {
    const MANIFEST = 'นำเข้าบิล.json';
    const STEPS = ['ตามบิลกับเจ้าของบ้าน', 'ได้รับบิลและลงเว็บแล้ว', 'ตั้งเบิกแล้ว', 'ได้รับเงินแล้ว', 'จ่ายบิลและส่งหลักฐานครบ'];
    const CAT = { water: 'ค่าน้ำ', electric: 'ค่าไฟ', other: 'ค่าเน็ต/อื่นๆ' };
    const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };
    const WAITS = [20, 40, 60, 90, 120];   // วินาที — Google Sheet จำกัดจำนวนคำขอต่อนาที รอแล้วลองใหม่เอง
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const money = v => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
    const api = () => `${window.APP_CONFIG.API_BASE_URL}/api/accommodation-rooms/expenses`;
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    const pace = () => window.__ACC_IMPORT_PACE ?? 2500;
    let dialog = null, plan = null, running = false, stop = false;

    async function request(url, options) {
        const response = await window.authFetch(url, { cache: 'no-store', ...(options || {}), headers: { 'Content-Type': 'application/json' } });
        const data = await response.json().catch(() => ({}));
        if (response.status === 401 || response.status === 403) throw Object.assign(new Error(data.message || 'ไม่มีสิทธิ์หรือเซสชันหมดอายุ — เข้าสู่ระบบใหม่แล้วกดนำเข้าอีกครั้ง'), { fatal: true });
        if (!response.ok || !data.success) throw Object.assign(new Error(data.message || 'ทำรายการไม่สำเร็จ'), { status: response.status });
        return data;
    }
    const write = async (url, options) => { const data = await request(url, options); await sleep(pace()); return data; };
    // ลองใหม่เฉพาะปัญหาชั่วคราว (เน็ตหลุด / โควตา Google / สถานะเปลี่ยนระหว่างทาง) — ข้อมูลผิดรูปแบบลองซ้ำไปก็ไม่ผ่าน
    const transient = e => !e.fatal && (e.status !== 400 || /quota|แก้ไขชีต|ยังไม่มีรายการ|ข้ามขั้นตอน|ต้องแนบ/i.test(e.message));
    async function pause(seconds) {
        if (window.__ACC_IMPORT_PACE !== undefined) return sleep(10);
        for (let i = 0; i < seconds && !stop; i += 1) await sleep(1000);
    }

    // ---------------------------------------------------------------- จับคู่ชื่อบ้านกับทะเบียน (ไม่แน่ใจ = ไม่นำเข้า)
    const unitKey = v => String(v || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9/]/g, '').replace(/^0+(?=\d)/, '');
    const nameKey = v => String(v || '').toLowerCase().replace(/[^a-z0-9ก-๙]/g, '');
    function matchUnit(units, item) {
        const house = nameKey(item.house);
        const found = units.filter(u => {
            const project = nameKey(u.project);
            return unitKey(u.unit) === unitKey(item.unit) && house && project && (project.includes(house) || house.includes(project));
        });
        return found.length === 1 ? found[0] : null;
    }
    const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };
    // หลังบ้านส่งบิลย้อนหลัง 3 เดือน + ถัดไป 1 เดือน ต่อการถาม 1 ครั้ง → ถามเป็นช่วงจนครบทุกงวดในรายการ
    async function readCurrent(periods) {
        const sorted = [...new Set(periods)].sort(), records = new Map();
        let units = [];
        for (let from = sorted[0]; from && from <= sorted.at(-1); from = shiftMonth(from, 5)) {
            const data = await request(`${api()}?month=${shiftMonth(from, 3)}`);
            units = data.units || [];
            for (const r of [...(data.records || []), ...(data.flow || [])]) records.set(`${r.no}|${r.cat}|${r.period}`, r);
        }
        return { units, records };
    }

    // ---------------------------------------------------------------- เทียบกับข้อมูลบนเว็บ
    const amountOf = v => Number(String(v ?? '').replace(/,/g, '')) || 0;
    const sameAmount = (a, b) => Math.abs(amountOf(a) - amountOf(b)) <= 1.01;
    const noteKey = v => String(v || '').trim().slice(0, 200).trim();
    const fromImport = rec => noteKey(rec.note).startsWith('ตั้งเบิกรอบ');
    // done = มีครบแล้ว · conflict = มีข้อมูลที่ไม่ได้มาจากการนำเข้า (ห้ามทับ/ห้ามสร้างซ้ำ) · job = นำเข้า/ทำต่อได้
    function classify(job, records) {
        const { item, unit, wanted } = job;
        const current = records.get(`${unit.no}|${item.cat}|${item.period}`);
        if (!current) {
            const twin = [...records.values()].find(r => r.no === unit.no && r.cat === item.cat && r.period !== item.period && !fromImport(r) && amountOf(r.amount) && sameAmount(r.amount, item.amount));
            return twin ? { kind: 'conflict', why: `บนเว็บมียอดนี้ (${money(amountOf(twin.amount))}) อยู่แล้วที่เดือน ${twin.period}` } : { kind: 'job', step: -1, uploads: wanted };
        }
        const step = STEPS.indexOf(current.status), files = current.files || [];
        const ours = noteKey(current.note) === noteKey(item.note)
            || (step >= 0 && !noteKey(current.note) && !amountOf(current.amount) && files.every(f => wanted.some(w => w.step === f.step && w.name === f.name)));
        if (step >= 2 && (ours || sameAmount(current.amount, item.amount))) return { kind: 'done' };
        if (!ours) return { kind: 'conflict', why: `บนเว็บ ${amountOf(current.amount) ? money(amountOf(current.amount)) : 'ไม่มียอด'} (${current.status}) · ในไฟล์ ${money(item.amount)}` };
        if (!job.ready) return { kind: 'done' };
        return { kind: 'job', step, uploads: wanted.filter(w => !files.some(f => f.step === w.step && f.name === w.name)) };
    }

    // ---------------------------------------------------------------- อ่านโฟลเดอร์ → แผนนำเข้า
    async function buildPlan(fileList) {
        const files = new Map([...fileList].map(f => [(f.webkitRelativePath || f.name).split('/').slice(1).join('/').normalize(), f]));
        const source = files.get(MANIFEST.normalize());
        if (!source) throw new Error(`ไม่พบไฟล์ "${MANIFEST}" ในโฟลเดอร์ที่เลือก — เลือกโฟลเดอร์ "ตรวจสอบรายการค่าน้ำ ค่าไฟ ย้อนหลัง"`);
        const manifest = JSON.parse(await source.text());
        if (manifest.version !== 1 || !Array.isArray(manifest.records) || !manifest.records.length) throw new Error('ไฟล์รายการนำเข้าไม่ถูกต้อง');
        const periods = manifest.records.map(r => r.period);
        // อ่าน 2 ครั้งต้องได้เท่ากัน: ตอน Google โควตาเต็ม หลังบ้านอาจตอบว่า "ไม่มีข้อมูล" ทั้งที่มี
        const first = await readCurrent(periods), { units, records } = await readCurrent(periods);
        if (first.records.size !== records.size) throw new Error('อ่านข้อมูลบนเว็บได้ไม่ครบ — รอ 1 นาทีแล้วเลือกโฟลเดอร์อีกครั้ง');
        const rounds = Object.keys(manifest.claims || {});
        const out = { periods, jobs: [], done: [], conflicts: [], noPhoto: [], unmatched: [], unsigned: [], missing: [], pairs: new Set(), skipped: manifest.skipped || [], old: [...records.values()].filter(r => ['water', 'electric', 'other'].includes(r.cat) && !fromImport(r)).length };
        for (const item of manifest.records) {
            const label = `${item.house} ${item.unit} · ${CAT[item.cat] || item.cat} · ${item.period}`;
            const unit = matchUnit(units, item);
            if (!unit) { out.unmatched.push(label); continue; }
            out.pairs.add(`${item.house} ${item.unit} → ${unit.project} ${unit.unit}`);
            if (unit.status !== 'ทำสัญญาแล้ว') out.unsigned.push(`${unit.project} ${unit.unit}`);
            const ready = Boolean(item.photos?.length), wanted = [], lost = [];
            if (ready) {
                const n = rounds.indexOf(item.claim) + 1;
                for (const [step, path, name] of [...item.photos.map(p => [1, p, `r${n}-${p.split('/').pop()}`]), [2, manifest.claims?.[item.claim]?.file, `claim-r${n}.pdf`]]) {
                    const file = files.get(String(path || '').normalize());
                    if (file) wanted.push({ step, file, name }); else lost.push(`${label}: ${path}`);
                }
            }
            if (lost.length) { out.missing.push(...lost); continue; }
            const job = { item, unit, label, ready, wanted };
            const verdict = classify(job, records);
            if (verdict.kind === 'done') out.done.push(label);
            else if (verdict.kind === 'conflict') out.conflicts.push(`${label} — ${verdict.why}`);
            else { if (!ready) out.noPhoto.push(label); out.jobs.push({ ...job, uploads: verdict.uploads }); }
        }
        return out;
    }

    // ---------------------------------------------------------------- นำเข้า
    const dataUrl = file => new Promise((resolve, reject) => {
        const reader = new FileReader();
        const type = file.type || MIME[file.name.split('.').pop().toLowerCase()] || '';
        reader.onload = () => resolve(String(reader.result).replace(/^data:[^;,]*/, `data:${type}`));
        reader.onerror = () => reject(new Error('อ่านไฟล์ในเครื่องไม่ได้: ' + file.name));
        reader.readAsDataURL(file);
    });
    async function runJob(job, step, uploads) {
        const { item, unit } = job;
        const base = { no: unit.no, cat: item.cat, period: item.period };
        const put = status => write(api(), { method: 'PUT', body: JSON.stringify({ ...base, status, amount: String(item.amount), date: item.date, note: item.note, kind: item.kind || '', checks: [] }) });
        if (!job.ready) return put(STEPS[0]);   // ไม่มีรูปบิล = หยุดที่ขั้นแรก
        for (const u of uploads) await write(`${api()}/files`, { method: 'POST', body: JSON.stringify({ ...base, name: u.name, step: u.step, dataUrl: await dataUrl(u.file) }) });
        if (step < 1) await put(STEPS[1]);
        await put(STEPS[2]);
    }
    async function start() {
        const status = dialog.querySelector('[data-imp-status]'), bar = dialog.querySelector('progress'), log = dialog.querySelector('[data-imp-log]');
        running = true; stop = false;
        dialog.querySelector('[data-imp-start]').hidden = true;
        dialog.querySelector('[data-imp-stop]').hidden = false;
        dialog.querySelector('[data-imp-file]').disabled = true;
        bar.hidden = false; bar.max = plan.jobs.length; bar.value = 0;
        let ok = 0, snapshot = null, at = 0, fatal = false; const failed = [], skipped = [], written = [];
        // สถานะบนเว็บอาจถูกคนอื่นแก้ระหว่างรันนาน → อ่านใหม่ทุก 1 นาที (และทุกครั้งที่ลองใหม่)
        const fresh = async () => {
            if (snapshot && Date.now() - at < 60000) return snapshot;
            const { records } = await readCurrent(plan.periods);
            if (written.some(k => !records.has(k))) throw new Error('อ่านข้อมูลบนเว็บได้ไม่ครบ');
            snapshot = records; at = Date.now();
            return records;
        };
        for (let i = 0; i < plan.jobs.length && !stop && !fatal; i += 1) {
            const job = plan.jobs[i];
            status.textContent = `กำลังนำเข้า ${i + 1}/${plan.jobs.length} — ${job.label}`;
            for (let attempt = 0; ; attempt += 1) {
                try {
                    const verdict = classify(job, await fresh());
                    if (verdict.kind === 'job') { await runJob(job, verdict.step, verdict.uploads); written.push(`${job.unit.no}|${job.item.cat}|${job.item.period}`); snapshot?.set(written.at(-1), { no: job.unit.no, cat: job.item.cat, period: job.item.period, amount: job.item.amount, note: job.item.note, status: STEPS[job.ready ? 2 : 0], files: job.wanted }); ok += 1; }
                    else if (verdict.kind === 'done') ok += 1;
                    else skipped.push(`${job.label} — ${verdict.why}`);
                    break;
                } catch (error) {
                    if (stop) break;
                    if (!transient(error) || attempt >= WAITS.length) { failed.push(`${job.label}: ${error.message}`); fatal = Boolean(error.fatal); break; }
                    status.textContent = `${job.label}: ${error.message} — รอ ${WAITS[attempt]} วินาทีแล้วลองใหม่`;
                    snapshot = null;
                    await pause(WAITS[attempt]);
                    if (stop) break;
                }
            }
            log.innerHTML = list('นำเข้าไม่สำเร็จ', failed, true) + list('มีคนแก้ข้อมูลระหว่างนำเข้า — ข้าม', skipped, true);
            bar.value = i + 1;
        }
        running = false;
        dialog.querySelector('[data-imp-stop]').hidden = true;
        dialog.querySelector('[data-imp-file]').disabled = false;
        status.textContent = `${stop ? 'หยุดแล้ว' : 'จบการนำเข้า'} — สำเร็จ ${ok}/${plan.jobs.length} รายการ${failed.length ? ` · ไม่สำเร็จ ${failed.length}` : ''}${ok < plan.jobs.length ? ' · เลือกโฟลเดอร์เดิมอีกครั้งเพื่อทำต่อ (รายการที่เสร็จแล้วจะถูกข้าม)' : ''}`;
        document.querySelector('[data-rx-reload]')?.click();
        window.dispatchEvent(new CustomEvent('acc-import-done'));
    }

    // ---------------------------------------------------------------- กล่องนำเข้า
    const list = (title, items, open) => items.length ? `<details${open ? ' open' : ''}><summary>${esc(title)} (${items.length})</summary><ul>${items.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>` : '';
    function preview() {
        const total = plan.jobs.reduce((n, j) => n + Number(j.item.amount || 0), 0);
        const ready = plan.jobs.filter(j => j.ready).length;
        const requests = plan.jobs.reduce((n, j) => n + (j.ready ? j.uploads.length + 2 : 1), 0);
        const minutes = Math.max(1, Math.ceil(requests * (pace() + 1500) / 60000));
        return `<p class="imp-sum"><b>จะนำเข้า ${plan.jobs.length} รายการ</b> (ตั้งเป็น "ตั้งเบิกแล้ว" ${ready} · ไม่มีรูปบิล ${plan.jobs.length - ready}) · รวม LKR ${money(total)} · ใช้เวลาประมาณ ${minutes} นาที ห้ามปิดหน้านี้</p>`
            + (plan.old ? `<p class="imp-warn">⚠ เว็บยังมีข้อมูลน้ำ/ไฟ/อื่นๆ เดิม ${plan.old} รายการที่ไม่ได้มาจากการนำเข้า — ควรล้างก่อนกดยืนยัน ไม่เช่นนั้นเดือนอาจซ้ำกัน</p>` : '')
            + list('ขัดกับข้อมูลบนเว็บ — ไม่นำเข้า', plan.conflicts, true)
            + list('บ้านที่หาในทะเบียนไม่พบ — ไม่นำเข้า', plan.unmatched, true)
            + list('ไฟล์ที่หาไม่พบ — ไม่นำเข้า', plan.missing, true)
            + list('ไม่มีรูปบิล — บันทึกยอดไว้ แต่ยังไม่ตั้งเป็นตั้งเบิกแล้ว', plan.noPhoto, true)
            + list('บ้านที่ยังไม่ "ทำสัญญาแล้ว" — บันทึกให้ แต่หน้านี้จะไม่แสดง', [...new Set(plan.unsigned)], true)
            + list('จับคู่บ้าน (ชื่อในไฟล์ → ทะเบียน)', [...plan.pairs])
            + list('มีบนเว็บอยู่แล้ว — ข้าม', plan.done)
            + list('ตั้งเบิกซ้ำในใบตั้งเบิก — นับครั้งเดียว', plan.skipped);
    }
    async function pick(event) {
        const status = dialog.querySelector('[data-imp-status]'), body = dialog.querySelector('[data-imp-body]'), go = dialog.querySelector('[data-imp-start]');
        go.hidden = true; body.innerHTML = ''; dialog.querySelector('[data-imp-log]').innerHTML = ''; dialog.querySelector('progress').hidden = true;
        if (!event.target.files.length) return;
        status.textContent = 'กำลังอ่านโฟลเดอร์และเทียบกับข้อมูลบนเว็บ…';
        try {
            plan = await buildPlan(event.target.files);
            body.innerHTML = preview();
            status.textContent = plan.jobs.length ? 'ตรวจรายการด้านบน แล้วกดยืนยันเพื่อเริ่มนำเข้า' : 'ไม่มีรายการใหม่ที่ต้องนำเข้า';
            go.hidden = !plan.jobs.length;
        } catch (error) { status.textContent = error.message; }
        event.target.value = '';
    }
    function open() {
        if (!dialog) {
            dialog = document.createElement('dialog');
            dialog.className = 'imp-dialog';
            dialog.setAttribute('aria-label', 'นำเข้าบิลจากโฟลเดอร์');
            dialog.innerHTML = `<div class="imp-head"><h3>📥 นำเข้าบิลจากโฟลเดอร์</h3><button type="button" data-imp-close aria-label="ปิด">✕</button></div>
                <label class="imp-pick">เลือกโฟลเดอร์ข้อมูล (ใช้บนคอมพิวเตอร์)<input type="file" data-imp-file webkitdirectory multiple></label>
                <p class="imp-status" data-imp-status role="status"></p><progress hidden value="0"></progress>
                <div class="imp-body" data-imp-body></div><div class="imp-body" data-imp-log></div>
                <div class="imp-actions"><button type="button" class="imp-go" data-imp-start hidden>ยืนยันนำเข้า</button><button type="button" data-imp-stop hidden>หยุดชั่วคราว</button></div>`;
            document.body.append(dialog);
            dialog.querySelector('[data-imp-file]').addEventListener('change', pick);
            dialog.querySelector('[data-imp-start]').addEventListener('click', start);
            dialog.querySelector('[data-imp-stop]').addEventListener('click', e => { stop = true; e.target.hidden = true; });
            dialog.querySelector('[data-imp-close]').addEventListener('click', () => { if (!running) dialog.close(); else dialog.querySelector('[data-imp-status]').textContent = 'กำลังนำเข้าอยู่ — กด "หยุดชั่วคราว" ก่อนปิด'; });
            dialog.addEventListener('cancel', e => { if (running) e.preventDefault(); });
        }
        if (!dialog.open) dialog.showModal();
    }
    document.addEventListener('click', e => { if (e.target.closest('[data-imp-launch]')) open(); });
    window.addEventListener('beforeunload', e => { if (running) { e.preventDefault(); e.returnValue = ''; } });
})();
