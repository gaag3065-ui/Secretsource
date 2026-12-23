// หน้า "สรุปรายตึก": ตัวเลขสรุป · กล่องต่อตึก (ประเภทห้อง/ค่าเช่า/บิลที่ตั้งเบิกแล้ว/ผู้พัก) · ยกเลิกเช่า → หน้าบ้านที่ยกเลิก → กู้คืน · ดาวน์โหลดรายงาน XLSX · โหลดไม่สำเร็จ
//   ข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs');
const { chromium, startStaticServer, newSession, edgePath, API_ORIGIN } = require('./helpers');
const { goto } = require('./acc-nav');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const STEPS = ['ตามบิลกับเจ้าของบ้าน', 'ได้รับบิลและลงเว็บแล้ว', 'ตั้งเบิกแล้ว', 'ได้รับเงินแล้ว', 'จ่ายบิลและส่งหลักฐานครบ'];
const room = (no, project, unit, extra = {}) => ({ no, project, unit, status: 'ทำสัญญาแล้ว', type: '3 ห้องนอน 2 ห้องน้ำ', rent: 400000, start: '01/01/2026', end: '31/12/2026', agent: 'A', ...extra });
const ROOMS = [room(1, 'Summer 64', '4/7'), room(2, 'Summer 64', '5/7', { type: '2 ห้องนอน 1 ห้องน้ำ', rent: 250000 }), room(3, 'Summer 64', '6/1', { status: 'รอทำสัญญา' }), room(4, 'Allium <Tower> ชื่อยาวมากๆ เพื่อทดสอบการตัดบรรทัดในกล่อง', '4B')];
const emp = (roomNo, name, employeeId) => ({ roomNo, name, employeeId, company: 'EC 88s', nickname: 'น', englishName: '', centralId: '' });
const PEOPLE = [emp(1, 'สมชาย ใจดี', 'G1'), emp(1, '=HYPERLINK("x")', 'G2'), emp(4, 'สมหญิง', 'G3'), emp(null, 'อยู่ปอยเปต', 'G4')];
const rec = (no, cat, period, amount, status, extra = {}) => ({ no, cat, period, amount: String(amount), status, note: '', kind: '', ...extra });
const FLOW = [
    rec(1, 'water', '2026-10', 111, 'จ่ายบิลและส่งหลักฐานครบ'), rec(1, 'water', '2026-11', 2000, 'ตั้งเบิกแล้ว'),
    rec(2, 'water', '2026-11', 500, 'ได้รับเงินแล้ว'), rec(1, 'water', '2026-12', 999, 'ได้รับบิลและลงเว็บแล้ว'),   // ยังไม่ตั้งเบิก = ไม่นับ
    rec(1, 'other', '2026-11', 15000, 'ตั้งเบิกแล้ว', { note: 'ค่าส่วนกลาง พ.ย.' }), rec(1, 'other2', '2026-11', '7,990', 'ตั้งเบิกแล้ว', { kind: 'internet' })
];

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function start(size, { failExpenses = false, edit = true, rooms = ROOMS } = {}) {
    const { browser, origin } = await env();
    const s = await newSession(browser, size);
    s.cancelled = []; s.puts = []; s.failPut = false;
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
    const perms = { SearchData: true, ManageAccommodation: true, EditAccommodation: edit };
    await s.context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = (body, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'u', name: 'ผู้ใช้', role: edit ? 'ADMIN' : 'USER' }, permissions: perms, csrfToken: 't' });
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, at: new Date().toISOString(), rooms, employeeDirectory: PEOPLE, counts: {}, issues: [], unmatched: [] });
        if (url.pathname === '/api/accommodation-rooms/expenses') return failExpenses ? json({ success: false, message: 'ชีตไม่ตอบ' }, 502) : json({ success: true, month: '2026-12', flowSteps: STEPS, flow: FLOW, records: [], units: [], flowReq: [], history: { rows: [] }, cats: {} });
        if (url.pathname === '/api/accommodation-rooms/cancelled') {
            if (req.method() === 'GET') return json({ success: true, units: s.cancelled });
            const body = req.postDataJSON(); s.puts.push([req.method(), body]);
            if (s.failPut) return json({ success: false, message: 'บันทึกไม่ได้' }, 500);
            if (req.method() === 'PUT') s.cancelled = body.units.map(u => ({ ...u, key: (u.project + '|' + u.unit).normalize('NFKC').toLowerCase().replace(/[()\s]+/g, ''), id: (u.project + '|' + u.unit).normalize('NFKC').toLowerCase().replace(/[()\s]+/g, '') + '|' + u.no, date: body.date, note: body.note, by: 'u' }));
            else s.cancelled = s.cancelled.filter(x => !body.keys.includes(x.id));
            return json({ success: true, units: s.cancelled });
        }
        return json({ success: true });
    });
    await s.page.goto(origin + '/accommodation.html');
    await s.page.waitForSelector('.dx-hub-card', { timeout: 25000 });
    await goto(s.page, 'houses');
    await s.page.locator('[data-sub-open="houses-buildings"]').click();
    await s.page.locator('#buildingSummary .bs-tile').first().waitFor();
    return s;
}
const tile = (page, key) => page.locator(`[data-tile="${key}"] b`).textContent();
const card = (page, name) => page.locator('.bs-card', { has: page.locator(`h3:text-is("${name}")`) });
const overflow = page => page.evaluate(() => [...document.querySelectorAll('#buildingSummary *')].filter(e => e.offsetParent && e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).map(e => e.className).slice(0, 5));

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`สรุปรายตึก (${name}): ตัวเลขสรุป + กล่องตึก + รายห้อง`, { skip }, async () => {
        const s = await start(size);
        try {
            const { page } = s;
            assert.deepEqual([await tile(page, 'buildings'), await tile(page, 'employees'), await tile(page, 'vacant')], ['2', '3', '1']);
            const c = card(page, 'Summer 64');
            assert.match(await c.locator('.bs-types').textContent(), /3 ห้องนอน 2 ห้องน้ำ × 2.*2 ห้องนอน 1 ห้องน้ำ × 1/);
            assert.match(await c.locator('.bs-rent b').textContent(), /650,000/);
            assert.match(await c.locator('[data-bill="water"] b').textContent(), /^2,500$/, 'งวดล่าสุดที่ตั้งเบิกแล้ว (ไม่นับ ต.ค. และบิลที่ยังไม่ตั้งเบิก)');
            assert.match(await c.locator('[data-bill="common"] b').textContent(), /15,000/);
            assert.match(await c.locator('[data-bill="other"] b').textContent(), /7,990/);
            assert.match(await c.locator('[data-bill="electric"] em').textContent(), /ยังไม่มีบิลมา/);
            assert.match(await c.locator('.bs-sum b').textContent(), /25,490/);
            await c.locator('[data-bs-toggle]').click();
            assert.equal(await c.locator('.bs-unit').count(), 3);
            assert.match(await c.locator('.bs-unit').first().textContent(), /สมชาย ใจดี/);
            assert.deepEqual(await overflow(page), [], 'ไม่ล้นจอ');
            await c.locator('[data-bs-toggle]').click();
            assert.equal(await c.locator('.bs-unit').count(), 0);
            if (process.env.BS_SHOT) await page.screenshot({ path: `${process.env.BS_SHOT}/bs-${size.width}.png` });
            assert.deepEqual(s.problems, []);
        } finally { await s.context.close(); }
    });

    test(`สรุปรายตึก (${name}): ยกเลิกเช่า → หน้าบ้านที่ยกเลิก → กู้คืน · บันทึกไม่ได้แจ้งในกล่อง`, { skip }, async () => {
        const s = await start(size);
        try {
            const { page } = s;
            await card(page, 'Summer 64').locator('[data-bs-cancel]').click();
            const dlg = page.locator('dialog.bs-dialog');
            assert.equal(await dlg.locator('[name="unit"]').count(), 3);
            if (process.env.BS_SHOT) await page.screenshot({ path: `${process.env.BS_SHOT}/bs-dlg-${size.width}.png` });
            for (const box of await dlg.locator('[name="unit"]').all()) await box.uncheck();
            await dlg.locator('[data-bs-confirm]').click();
            assert.match(await dlg.locator('[data-bs-error]').textContent(), /อย่างน้อย 1/);
            assert.equal(s.puts.length, 0);
            for (const box of await dlg.locator('[name="unit"]').all()) await box.check();
            s.failPut = true;
            await dlg.locator('[data-bs-confirm]').click();
            await page.waitForFunction(() => /บันทึกไม่ได้/.test(document.querySelector('[data-bs-error]')?.textContent || ''));
            assert.equal(await dlg.evaluate(d => d.open), true);
            s.failPut = false;
            await dlg.locator('[name="note"]').fill('หมดสัญญา');
            await dlg.locator('[data-bs-confirm]').click();
            await page.waitForSelector('dialog.bs-dialog:not([open])', { state: 'attached' });
            assert.equal(await card(page, 'Summer 64').count(), 0, 'กล่องตึกหายไป');
            assert.equal(await tile(page, 'buildings'), '1');
            await page.locator('[data-bs-view="cancelled"]').click();
            assert.equal(await page.locator('.bs-card.is-gone').count(), 3);
            assert.match(await page.locator('.bs-card.is-gone').first().textContent(), /หมดสัญญา/);
            assert.deepEqual(await overflow(page), []);
            if (process.env.BS_SHOT) await page.screenshot({ path: `${process.env.BS_SHOT}/bs-gone-${size.width}.png` });
            page.on('dialog', d => d.accept());
            await page.locator('[data-bs-restore]').first().click();
            await page.waitForFunction(() => document.querySelectorAll('.bs-card.is-gone').length === 2);
            await page.locator('[data-bs-view="main"]').click();
            assert.equal(await card(page, 'Summer 64').count(), 1);
            assert.equal(await page.locator('[data-bs-legacy]').count(), 0, 'ไม่มีปุ่มมุมมองเดิมแล้ว');
            assert.equal(await page.locator('.accommodation-shell').isVisible(), false);
        } finally { await s.context.close(); }
    });
}

// อ่าน .xlsx (ZIP ไม่บีบอัด) และตรวจ CRC ทุกไฟล์ → { ชื่อไฟล์: XML }
function unzip(buf) {
    const files = {};
    for (let at = 0; buf.readUInt32LE(at) === 0x04034b50;) {
        const size = buf.readUInt32LE(at + 18), n = buf.readUInt16LE(at + 26);
        const data = buf.subarray(at + 30 + n, at + 30 + n + size);
        assert.equal(require('zlib').crc32(data), buf.readUInt32LE(at + 14), 'CRC ตรง');
        files[buf.toString('utf8', at + 30, at + 30 + n)] = data.toString('utf8');
        at += 30 + n + size;
    }
    assert.equal(buf.readUInt32LE(buf.length - 22), 0x06054b50, 'มีสารบัญท้ายไฟล์ ZIP');
    return files;
}

test('สรุปรายตึก: ดาวน์โหลดรายงาน XLSX ได้จริง (ภาษาไทย · ไม่มีสูตรแฝง · ยอดตรงกับหน้า)', { skip }, async () => {
    const s = await start({ width: 1440, height: 900 });
    try {
        const [download] = await Promise.all([s.page.waitForEvent('download'), s.page.locator('[data-bs-download]').click()]);
        assert.match(download.suggestedFilename(), /^รายงานสรุปรายตึก \d{4}-\d{2}-\d{2}\.xlsx$/);
        const files = unzip(fs.readFileSync(await download.path()));
        assert.deepEqual([...files['xl/workbook.xml'].matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1]).slice(0, 5), ['สรุป', 'รายเดือน', 'รายยูนิต', 'พนักงานรายห้อง', 'รายการบิล']);
        for (const [name, xml] of Object.entries(files)) {
            const bad = await s.page.evaluate(x => new DOMParser().parseFromString(x, 'application/xml').getElementsByTagName('parsererror').length, xml);
            assert.equal(bad, 0, `${name} เป็น XML ที่ถูกต้อง`);
            assert.doesNotMatch(xml, /<f>/, 'ไม่มีสูตรในไฟล์');
        }
        const sheet = n => files[`xl/worksheets/sheet${n}.xml`];
        const names = [...files['xl/workbook.xml'].matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1]);
        // อ่านกลับเป็นตาราง เพื่อเทียบยอดข้ามแท็บ
        const grid = await s.page.evaluate(list => list.map(xml => [...new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('row')].map(row => [...row.getElementsByTagName('c')].map(c => {
            const v = c.getElementsByTagName('v')[0];
            return v ? Number(v.textContent) : c.textContent;
        }))), names.map((_, i) => sheet(i + 1)));
        const of = name => grid[names.indexOf(name)];
        const line = (name, label) => of(name).find(r => String(r[0]).startsWith(label));
        assert.equal(line('สรุป', 'ตึกทั้งหมด')[2], 2); assert.equal(line('สรุป', 'ห้องว่าง')[2], 1);
        const grand = line('สรุป', 'รวมทั้งสิ้น')[3], units = line('รายยูนิต', 'รวมทั้งหมด');
        assert.equal(units[13], grand, 'ยอดรวมแท็บรายยูนิต = แท็บสรุป');
        assert.equal(units[5] + units[12], grand, 'ค่าเช่า + บิล = รวมทั้งสิ้น');
        const people = of('พนักงานรายห้อง').slice(4);
        assert.equal(Math.round(people.reduce((n, r) => n + (typeof r[9] === 'number' ? r[9] : 0), 0) * 100) / 100, grand, 'ยอดต่อยูนิตไม่ถูกนับซ้ำตามจำนวนคน');
        const month = of('รายเดือน'), monthTotal = line('รายเดือน', 'รวมทั้งสิ้น'), billTotal = of('รายการบิล').at(-1).at(-1);
        assert.equal(monthTotal.at(-1), billTotal, 'ยอดรายเดือน = ผลรวมรายการบิล');
        assert.equal(month.find(r => r[0] === 'รวมทุกยูนิต').at(-1), billTotal);
        const aircon = await s.page.evaluate(() => {
            const rx = { month: '2026-12', flowSteps: ['a', 'b', 'c'], flow: [{ no: 1, cat: 'water', period: '2026-12', amount: '100', status: 'c' }],
                records: ['2025-02-10', '2026-11-05'].map(period => ({ no: 1, cat: 'aircon_pay', period, amount: '700', status: 'c' })) };
            const list = window.AccBuildingsReport.sheets(window.AccBuildingsModel.build({ rooms: [{ no: 1, project: 'A', unit: '1', status: 'ทำสัญญาแล้ว', rent: 1 }] }, rx, []), '2026-12-23');
            return ['รายเดือน', 'รายการบิล'].map(n => list.find(x => x.name === n).rows.at(-1).at(-1).v).concat(list[1].rows[3].length);
        });
        assert.deepEqual(aircon, [800, 800, 5], 'ค่าล้างแอร์ปีเก่าไม่ปนในช่วงงวดของบิลอื่น');
        const unitsXml = sheet(names.indexOf('รายยูนิต') + 1);
        assert.match(unitsXml, /t="inlineStr"><is><t xml:space="preserve">4\/7</, 'เลขยูนิตเป็นข้อความ ไม่ใช่วันที่');
        assert.match(unitsXml, /<v>2000<\/v>/);
        assert.match(unitsXml, /<pane xSplit="3" ySplit="4"/); assert.match(unitsXml, /<autoFilter ref="A4:O\d+"\/><mergeCells/);
        if (process.env.XLSX_OUT) fs.copyFileSync(await download.path(), process.env.XLSX_OUT);
    } finally { await s.context.close(); }
});

test('สรุปรายตึก: บิลโหลดไม่สำเร็จ → บอกว่าโหลดไม่สำเร็จ (ไม่ใช่ "ยังไม่มีบิล") และปิดปุ่มดาวน์โหลด · ไม่มีสิทธิ์แก้ → ไม่มีปุ่มยกเลิกเช่า', { skip }, async () => {
    const s = await start({ width: 1440, height: 900 }, { failExpenses: true, edit: false });
    try {
        assert.match(await s.page.locator('.bs-alert').textContent(), /ชีตไม่ตอบ/);
        assert.match(await s.page.locator('[data-bill="water"] em').first().textContent(), /โหลดบิลไม่สำเร็จ/);
        assert.equal(await s.page.locator('[data-bs-download]').isDisabled(), true);
        assert.equal(await s.page.locator('[data-bs-cancel]').count(), 0);
    } finally { await s.context.close(); }
});

test('สรุปรายตึก: ยูนิตซ้ำ/ปล่อยเช่าใหม่ไม่หาย · แถวทะเบียนที่เขียนว่ายกเลิกไม่กลบแถวใหม่', { skip }, async () => {
    const s = await start({ width: 1440, height: 900 });
    try {
        const out = await s.page.evaluate(() => {
            const M = window.AccBuildingsModel, r = (no, unit, status, start) => ({ no, project: 'A', unit, status, start, rent: 1 });
            const rooms = [r(1, '1/1', 'ยกเลิกเช่า', '1'), r(2, '1/1', 'ทำสัญญาแล้ว', '2'), r(3, '2/2', 'ทำสัญญาแล้ว', '3'), r(4, '2/2', 'ทำสัญญาแล้ว', '3'), r(6, '3/3', 'ทำสัญญาแล้ว', 'NEW'), r(8, '4/4', 'ทำสัญญาแล้ว', 'S')];
            const c = (no, unit, start) => ({ id: M.unitKey('A', unit) + '|' + no, key: M.unitKey('A', unit), no, project: 'A', unit, start, date: '2026-01-01' });
            const m = M.build({ rooms, employeeDirectory: [] }, null, [c(3, '2/2', '3'), c(5, '3/3', 'OLD'), c(7, '4/4', 'S')]);
            return m.buildings.flatMap(b => b.units.map(u => u.no));
        });
        assert.deepEqual(out.sort(), [2, 4, 6], '2 = แถวใหม่ของยูนิตที่เคยยกเลิก · 4 = แถวซ้ำที่ไม่ได้ยกเลิก · 6 = สัญญาใหม่ · 8 = ลำดับเลื่อน ยังถือว่ายกเลิก');
    } finally { await s.context.close(); }
});
// DataBase ลงชื่อที่พักถูก แต่ยูนิตไม่ตรง → "รอตรวจ" ไม่นับเป็นห้องว่าง
for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`สรุปรายตึก (${name}): ยูนิตที่อาจมีคนอยู่ขึ้น "รอตรวจ" ไม่นับว่าง`, { skip }, async () => {
        const who = (kind, person) => ({ kind, row: 9, name: person, employeeId: 'G9', company: 'EC', nickname: '', building: 'Summer64 Apartment', floor: '', room: '99/1' });
        const rooms = ROOMS.map(r => r.no === 2 ? { ...r, review: [who('unit', 'คนรอตรวจ <b>')] } : r.no === 1 ? { ...r, review: [who('name', 'จับคู่แล้ว')] } : r);
        const s = await start(size, { rooms });
        try {
            const { page } = s;
            assert.equal(await tile(page, 'vacant'), '0');
            assert.match(await page.locator('[data-tile="vacant"] small').textContent(), /อีก 1 ยูนิตรอตรวจ/);
            const c = card(page, 'Summer 64');
            assert.match(await c.locator('[data-review]').textContent(), /รอตรวจ 1 ยูนิต/);
            await c.locator('[data-bs-toggle]').click();
            const unit = c.locator('.bs-unit', { hasText: 'ห้อง 5/7' });
            assert.equal(await unit.locator('.bs-badge').textContent(), 'รอตรวจ');
            assert.match(await unit.locator('[data-pending]').textContent(), /คนรอตรวจ <b>.*Summer64 Apartment · 99\/1/);
            assert.equal(await unit.locator('a[href="hr-housing.html"]').isVisible(), true, 'มีลิงก์ไปหน้าแก้ข้อมูลในที่ที่มองเห็น');
            assert.equal(await c.locator('[data-pending]').count(), 1, 'คนที่จับคู่แล้ว (name) ไม่ขึ้นรอตรวจ');
            assert.deepEqual(await overflow(page), [], 'ไม่ล้นจอ');
            if (process.env.BS_SHOT) await unit.screenshot({ path: `${process.env.BS_SHOT}/bs-pending-${size.width}.png` });
            const sheets = await page.evaluate(([ro]) => window.AccBuildingsReport.sheets(window.AccBuildingsModel.build(ro, null, []), '2026-12-22'), [{ rooms, employeeDirectory: PEOPLE }]);
            assert.equal(sheets[0].rows.find(r => r[0]?.v?.startsWith('ยูนิตรอตรวจ'))[2].v, 1);
            const waiting = sheets.find(x => x.name === 'รอตรวจชื่อ').rows.slice(4).map(r => r.map(x => x.v));
            assert.deepEqual(waiting, [[1, 'G9', 'คนรอตรวจ <b>', '', 'EC', 'Summer 64', '5/7', 'Summer64 Apartment 99/1']]);
            await c.locator('[data-bs-cancel]').click();
            assert.match(await page.locator('dialog.bs-dialog .bs-checks').textContent(), /อาจมีพนักงาน 1 คน \(รอตรวจ\)/);
            assert.deepEqual(s.problems, []);
        } finally { await s.context.close(); }
    });
}
for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`สรุปรายตึก (${name}): รายชื่อไม่ซ้ำข้อมูลด้านบน · หลายยูนิตแยกยอด · แถบบนไม่ตรึง`, { skip }, async () => {
        const s = await start(size);
        try {
            const { page } = s;
            assert.equal(await page.locator('#dxBar').evaluate(e => getComputedStyle(e).position), 'static');
            const one = card(page, 'Allium <Tower> ชื่อยาวมากๆ เพื่อทดสอบการตัดบรรทัดในกล่อง'), many = card(page, 'Summer 64');
            assert.doesNotMatch(await one.textContent(), /รวมทุกยูนิต/);
            assert.equal((await one.locator('[data-bs-toggle]').textContent()).trim(), '▼ ดูรายชื่อพนักงาน');
            await one.locator('[data-bs-toggle]').click();
            const only = one.locator('.bs-unit');
            assert.match(await only.textContent(), /ห้อง 4B.*G3 · สมหญิง/s);
            assert.equal(await only.locator('.bs-bills, .bs-badge, h4').count(), 0, 'ยูนิตเดียว: ไม่โชว์บิล/สถานะซ้ำ');
            assert.doesNotMatch(await only.textContent(), /ค่าเช่า|ห้องนอน/);
            assert.match(await many.locator('.bs-rent span').textContent(), /รวมทุกยูนิต/);
            assert.match(await many.locator(':scope > .bs-sum span').textContent(), /^รวมทุกยูนิต$/);
            await many.locator('[data-bs-toggle]').click();
            const u1 = many.locator('.bs-unit', { hasText: 'ห้อง 4/7' }), u2 = many.locator('.bs-unit', { hasText: 'ห้อง 5/7' });
            assert.match(await u1.locator('[data-bill="water"] b').textContent(), /^2,000$/);
            assert.match(await u2.locator('[data-bill="water"] b').textContent(), /^500$/);
            assert.match(await u2.textContent(), /HR ยังไม่จัดพนักงานลง/);
            assert.match(await u2.locator('.bs-sum b').textContent(), /^500$/);
            assert.doesNotMatch(await page.locator('#buildingSummary').textContent(), /ไม่มีพนักงานในไฟล์/);
            assert.deepEqual(await overflow(page), [], 'ไม่ล้นจอ');
            if (process.env.BS_SHOT) { await many.screenshot({ path: `${process.env.BS_SHOT}/bs-many-${size.width}.png` }); await one.screenshot({ path: `${process.env.BS_SHOT}/bs-one-${size.width}.png` }); }
            assert.deepEqual(s.problems, []);
        } finally { await s.context.close(); }
    });
}
test('สรุปรายตึก: ยูนิตเดียวที่ยังไม่ทำสัญญา ยังเห็นค่าเช่าและสถานะ', { skip }, async () => {
    const s = await start({ width: 390, height: 800 }, { rooms: [{ ...ROOMS[2], no: 9, project: 'Luna', rent: 250000 }] });
    try {
        const c = card(s.page, 'Luna');
        assert.match(await c.locator('.bs-rent b').textContent(), /250,000/);
        assert.match(await c.textContent(), /สถานะ: รอทำสัญญา/);
        assert.deepEqual(s.problems, []);
    } finally { await s.context.close(); }
});