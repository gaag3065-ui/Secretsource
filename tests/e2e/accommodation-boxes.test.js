// กล่องพับได้ของหน้า "จัดการห้องพักพนักงาน": ค่าใช้จ่าย (สาธารณูปโภค / ค่าเช่าล่วงหน้า / รอบล้างแอร์) · บ้านพัก (ภาพรวมห้อง+สัญญาเช่ารายปี / พนักงานและผู้พัก) · จัดหาบ้านพักใหม่ · ภาพรวม
//   ข้อมูลทั้งหมดเป็นข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, layoutProblems, edgePath, API_ORIGIN } = require('./helpers');
const { goto } = require('./acc-nav');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const perms = ['SearchData', 'ManageAccommodation', 'EditAccommodation', 'AccommodationFlow', 'AccommodationExpenses', 'AccommodationStatusNote', 'AccommodationPayments'];
const STEPS = ['ตามบิลกับเจ้าของบ้าน', 'ได้รับบิลและลงเว็บแล้ว', 'ตั้งเบิกแล้ว', 'ได้รับเงินแล้ว', 'จ่ายบิลและส่งหลักฐานแล้ว'];
const CATS = {
    water: { label: 'ค่าน้ำ', kind: 'month', flow: true, states: [...STEPS, 'ไม่มีรายการ'] }, electric: { label: 'ค่าไฟ', kind: 'month', flow: true, states: [...STEPS, 'ไม่มีรายการ'] },
    gas: { label: 'ค่าแก๊ส', kind: 'month', states: ['จ่ายแล้ว', 'ยังไม่จ่าย', 'ไม่มีรายการ'] }, gas_recv: { label: 'รับค่าแก๊สจากพนักงาน', kind: 'month', states: ['รับแล้ว', 'ยังไม่รับ', 'ไม่มีรายการ'] },
    other: { label: 'ค่าอื่นๆ (สาธารณูปโภค)', kind: 'month', flow: true, states: [...STEPS, 'ไม่มีรายการ'] },
    rent_adv: { label: 'รอบจ่ายค่าเช่าล่วงหน้า', kind: 'cycle', states: ['จ่ายแล้ว', 'ยังไม่จ่าย'] }, aircon: { label: 'รอบล้างแอร์', kind: 'cycle', states: ['ทำแล้ว', 'ยังไม่ทำ'] },
    notice: { label: 'แจ้งยกเลิกเช่าล่วงหน้า 3 เดือน', kind: 'cycle', states: ['แจ้งแล้ว', 'ยังไม่แจ้ง', 'ต่อสัญญาใหม่แล้ว'] }
};
const unit = n => ({ no: n, project: `อาคารทดสอบ ${n}`, unit: `U${n}`, status: 'ทำสัญญาแล้ว', rent: 100000 + n, end: '01/01/2027', rentCycle: { months: 6, start: '01/10/2026' }, airCycle: { months: 6, start: '01/10/2026' }, nets: [], contracts: [] });
const expenses = (count, flowRows = []) => ({ success: true, month: '2026-12', today: '2026-12-12', units: Array.from({ length: count }, (_, i) => unit(i + 1)), records: [], flow: flowRows, flowSteps: STEPS, flowReq: [], cats: CATS });
const room = n => ({ no: n, project: `อาคารทดสอบ ${n}`, unit: `U${n}`, status: 'ทำสัญญาแล้ว', rent: 100000, type: '2 ห้องนอน 2 ห้องน้ำ', end: '1/1/2570', employees: 1, review: [], companies: [], internet: [] });

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open(size, { count = 3, saved = '', boxes = null, flowRows = [] } = {}) {
    const { browser, origin } = await env();
    const session = await newSession(browser, size);
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    await session.context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: Object.fromEntries(perms.map(p => [p, true])), csrfToken: 't' });
        if (url.pathname === '/api/accommodation-rooms/expenses') return json(expenses(count, flowRows));
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: Array.from({ length: count }, (_, i) => room(i + 1)), counts: { employeesOnWork: 3, employeesWithoutRoom: 1, employeesMatched: 2 }, issues: [], unmatched: [], employeeDirectory: [] });
        return json({ success: true });
    });
    await session.context.addInitScript(([key, value]) => { try { if (value && !sessionStorage.getItem('boxesSeeded')) { localStorage.setItem('accBoxes', JSON.stringify(value)); sessionStorage.setItem('boxesSeeded', '1'); } } catch { /* ไม่เป็นไร */ } }, [saved, boxes]);
    await session.page.goto(origin + '/accommodation.html' + (saved ? `?page=${saved}` : ''));   // เปิดตรงกล่องที่ต้องการทดสอบ (หน้าโถง → ?page=)
    await session.page.waitForSelector('.dx-hub-card', { state: 'attached' });
    return { ...session, origin, close: () => session.context.close() };
}
const page$ = s => s.page;
const boxIds = (page, pane) => page.evaluate(p => [...document.querySelectorAll(`.dx-pane[data-pane="${p}"] details.bx`)].map(d => d.dataset.box), pane);
const wrapRun = (size, options, run) => async () => { const s = await open(size, options); try { await run(s); assert.deepEqual(s.problems.filter(p => !/status of 4\d\d|status of 5\d\d/.test(p)), [], 'ต้องไม่มี error ในคอนโซล'); } finally { await s.close(); } };

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`หน้าค่าใช้จ่าย (${name}): การ์ด 3 ใบ → กดแล้วเป็นหน้าของรายการนั้น · ปุ่มกลับและปุ่มย้อนกลับของเบราว์เซอร์ใช้ได้ · เลย์เอาต์ไม่ซ้อน`, { skip }, wrapRun(size, { saved: 'exp' }, async ({ page }) => {
        const tiles = page.locator('#roomExpenses .rx-tile');
        await tiles.first().waitFor();
        assert.deepEqual(await tiles.locator('b').allTextContents(), ['ค่าน้ำ ค่าไฟ ค่าแก๊ส ค่าอื่นๆ (สาธารณูปโภค)', 'ค่าเช่าล่วงหน้า', 'รอบล้างแอร์']);
        assert.equal(await page.locator('#roomExpenses table:visible').count(), 0, 'หน้าการ์ดยังไม่แสดงตาราง');
        assert.match(await tiles.nth(1).textContent(), /เลยกำหนด 3/);
        assert.match(await tiles.nth(2).textContent(), /เลยกำหนด 3/);
        assert.equal(await page.locator('#roomExpenses').locator('[data-rx-month], [data-rx-expand], [data-rx-filter], [data-rx-step], [data-rx-reload], .rx-stepbar, details.bx').count(), 0);
        assert.equal(await page.locator('#roomExpenses').getByText('แจ้งยกเลิกเช่าล่วงหน้า 3 เดือน').count(), 0, 'สัญญาเช่า (รายปี) ต้องอยู่หน้าบ้านพัก');
        assert.deepEqual(await layoutProblems(page, { overflow: true }), []);

        const heads = id => page.locator(`.rx-page[data-box="${id}"] thead th`).evaluateAll(list => list.map(th => th.firstChild?.textContent?.trim() || th.textContent.trim()));
        const expected = { 'rx-util': ['ที่พัก / ยูนิต', 'ค่าน้ำ', 'ค่าไฟ', 'ค่าแก๊ส', 'รับค่าแก๊สจากพนักงาน'], 'rx-rent': ['ที่พัก / ยูนิต', 'ค่าเช่า/เดือน', 'รอบจ่ายค่าเช่าล่วงหน้า'], 'rx-air': ['ที่พัก / ยูนิต', 'รอบล้างแอร์'] };
        const shownPages = () => page.locator('.rx-page:visible').evaluateAll(list => list.map(el => el.dataset.box));
        const title = () => page.locator('#dxBarTitle').textContent();
        for (const [index, id] of Object.keys(expected).entries()) {
            const name2 = (await tiles.nth(index).locator('b').textContent());
            await tiles.nth(index).click();
            await page.locator(`.rx-page[data-box="${id}"]`).waitFor();
            assert.deepEqual(await shownPages(), [id]);
            assert.equal(await page.locator('.rx-menu').isVisible(), false);
            assert.equal(await title(), name2);
            assert.equal((await page.locator('[data-back]').textContent()).trim(), '← กลับค่าใช้จ่าย');
            assert.deepEqual((await heads(id)).slice(0, expected[id].length), expected[id]);
            const box = await page.locator(`.rx-page[data-box="${id}"]`).boundingBox();
            assert.ok(box.width >= size.width * 0.75 && box.height >= size.height - 130, `หน้าย่อยต้องใหญ่เต็มจอ (${Math.round(box.width)}x${Math.round(box.height)})`);
            assert.deepEqual(await layoutProblems(page, { overflow: true }), []);
            await page.locator('[data-back]').click();
            await page.locator('.rx-menu').waitFor();
            assert.equal(await title(), 'ค่าใช้จ่าย');
            assert.equal(await page.evaluate(() => document.activeElement.dataset.subOpen), id, 'กลับมาแล้วโฟกัสการ์ดเดิม');
        }
        // ปุ่มย้อนกลับ/เดินหน้าของเบราว์เซอร์: หน้าย่อย → การ์ด → หน้าโถง และกลับเข้าได้
        await tiles.nth(2).click();
        await page.goBack(); await page.locator('.rx-menu').waitFor();
        await page.goForward(); await page.locator('.rx-page[data-box="rx-air"]').waitFor();
        await page.goBack(); await page.goBack(); await page.locator('#dxHub').waitFor({ state: 'visible' });
        await goto(page, 'exp');
        assert.equal(await page.locator('.rx-menu').isVisible(), true, 'เข้าค่าใช้จ่ายใหม่ต้องเจอการ์ดก่อนเสมอ');
        // การวาดข้อมูลใหม่ (เปลี่ยนเดือน/ขยายแถว) ต้องอยู่หน้าเดิม
        await tiles.nth(0).click();
        await page.locator('.rx-page[data-box="rx-util"] [data-rx-toggle]').first().click();
        await page.locator('.rx-page[data-box="rx-util"] .rx-mstrip [data-rx-goto]').first().click();
        await page.waitForTimeout(500);
        assert.deepEqual(await shownPages(), ['rx-util']);
    }));

    test(`หน้าบ้านพัก (${name}): กล่อง "ภาพรวมห้องพักทั้งหมด" มี "สัญญาเช่า (รายปี)" อยู่ข้างใน · "พนักงานและผู้พัก" พับไว้ก่อน · กดช่องในสัญญาเช่าแล้วเปิดกล่องบันทึกได้`, { skip }, wrapRun(size, { saved: 'houses' }, async ({ page }) => {
        await page.locator('#roomLease table').waitFor();
        assert.deepEqual(await boxIds(page, 'houses'), ['houses-all', 'houses-lease', 'houses-people', 'houses-buildings']);
        assert.equal(await page.locator('details[data-box="houses-all"] details[data-box="houses-lease"] #roomLease').count(), 1, 'สัญญาเช่า (รายปี) ต้องอยู่ในกล่องภาพรวมห้องพักทั้งหมด');
        assert.equal(await page.locator('details[data-box="houses-all"] > .bx-body > #roomOverview').count(), 1);
        assert.equal(await page.locator('details[data-box="houses-all"]').evaluate(d => d.open), true);
        assert.equal(await page.locator('details[data-box="houses-people"]').evaluate(d => d.open), false, 'พนักงานและผู้พักเริ่มต้นพับไว้');
        assert.match(await page.locator('details[data-box="houses-lease"] > summary').textContent(), /ถึงกำหนดแจ้ง 3/);
        assert.deepEqual(await page.locator('#roomLease thead th').allTextContents(), ['ที่พัก / ยูนิต', 'หมดสัญญา', 'แจ้งยกเลิกเช่าล่วงหน้า 3 เดือน']);
        await page.locator('#roomLease [data-rx-cell]').first().click();
        await page.locator('dialog.rx-dialog[open]').waitFor();
        await page.keyboard.press('Escape');
        assert.deepEqual(await layoutProblems(page, { overflow: true }), []);
    }));
}

test('จำสถานะพับ/กางของแต่ละกล่อง: พับแล้วโหลดหน้าใหม่ยังพับอยู่ · กางกลับได้ · กล่องอื่นไม่ถูกกระทบ', { skip }, wrapRun({ width: 1280, height: 800 }, { saved: 'houses' }, async ({ page }) => {
    const open = id => page.locator(`details[data-box="${id}"]`).evaluate(d => d.open);
    const summary = id => page.locator(`details[data-box="${id}"] > summary`);
    const all = async () => [await open('houses-all'), await open('houses-lease'), await open('houses-people')];
    await page.locator('#roomLease table').waitFor();
    assert.deepEqual(await all(), [true, true, false]);
    await summary('houses-lease').click();
    // กดหัวกล่องด้วยแป้นพิมพ์ (Enter) ก็พับ/กางได้
    await summary('houses-people').focus(); await page.keyboard.press('Enter');
    assert.deepEqual(await all(), [true, false, true]);
    await page.waitForFunction(() => /"houses-people":true/.test(localStorage.getItem('accBoxes') || ''));
    await page.reload(); await page.locator('details[data-box="houses-lease"]').waitFor();
    assert.deepEqual(await all(), [true, false, true], 'โหลดหน้าใหม่แล้วต้องจำสถานะ');
    await summary('houses-lease').click();
    assert.equal(await open('houses-lease'), true);
}));

test('งานที่ต้องติดตาม → ไปหน้าและเปิดกล่องปลายทางให้ แม้กล่องนั้นพับไว้', { skip }, wrapRun({ width: 1280, height: 800 }, { saved: 'overview', boxes: { 'houses-lease': false, 'houses-people': false, 'rx-rent': false } }, async ({ page }) => {
    await page.locator('.dx-todo-item').first().waitFor();
    const open = id => page.locator(`details[data-box="${id}"]`).evaluate(d => d.open);
    assert.equal(await open('houses-lease'), false);
    await page.locator('.dx-todo-item', { hasText: 'ใกล้ถึงกำหนดแจ้งยกเลิกเช่า' }).click();
    await page.locator('.dx-pane[data-pane="houses"]:not([hidden])').waitFor();
    await page.waitForFunction(() => document.querySelector('details[data-box="houses-lease"]').open && document.querySelector('details[data-box="houses-all"]').open);
    assert.equal(await page.locator('details[data-box="houses-lease"]').isVisible(), true);
    await goto(page, 'overview');
    await page.locator('.dx-todo-item', { hasText: 'ค่าเช่าล่วงหน้าเลยกำหนด' }).click();
    await page.locator('.rx-page[data-box="rx-rent"]').waitFor();
    await page.locator('[data-back]').click();
    await page.locator('.rx-menu').waitFor();   // กลับหนึ่งชั้น = การ์ดค่าใช้จ่าย
    await goto(page, 'overview');
    await page.locator('.dx-todo-item', { hasText: 'พนักงานที่ยังไม่ระบุที่พัก' }).click();
    await page.waitForFunction(() => document.querySelector('details[data-box="houses-people"]').open);
    assert.equal(await open('houses-people'), true);
}));

test('หน้าภาพรวมและจัดหาบ้านพักใหม่เป็นกล่องพับได้ · พนักงานและผู้พักเป็นกล่องในหน้าบ้านพัก (ไม่มีเมนูแยกแล้ว)', { skip }, wrapRun({ width: 1280, height: 800 }, { saved: 'overview' }, async ({ page }) => {
    await page.locator('.dx-todo-item').first().waitFor();
    assert.deepEqual(await boxIds(page, 'overview'), ['ov-kpi', 'ov-todo', 'ov-status']);
    assert.deepEqual(await boxIds(page, 'sourcing'), ['sourcing-flow']);
    assert.equal(await page.locator('details[data-box="sourcing-flow"] #accommodationFlow').count(), 1);
    assert.equal(await page.locator('[data-hub="people"]').count(), 0, 'ไม่มีกล่องแยกของพนักงานและผู้พักบนหน้าโถง');
    assert.equal(await page.locator('details[data-box="houses-people"] #asResults').count(), 1, 'ค้นหาพนักงาน/ที่พักอยู่ในกล่องพนักงานและผู้พัก');
    await page.locator('details[data-box="ov-kpi"] > summary').click();
    assert.equal(await page.locator('details[data-box="ov-kpi"]').evaluate(d => d.open), false);
    // เหตุการณ์ toggle มาช้ากว่าการคลิก — รอให้จำสถานะก่อน ไม่งั้นเทสต์แข่งกับเบราว์เซอร์
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('accBoxes') || '{}')['ov-kpi'] === false);
    // วาดภาพรวมใหม่ (ข้อมูลมาใหม่) ต้องคงสถานะพับ
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('ro-expense-alerts', { detail: { count: 0, alerts: [], stats: { unpaid: 1, rentOver: 0, airOver: 0, noticeDue: 0, paid: 1, total: 2, monthLabel: 'ธ.ค. 2569', cats: [] } } })));
    assert.equal(await page.locator('details[data-box="ov-kpi"]').evaluate(d => d.open), false, 'วาดใหม่แล้วต้องไม่กางเอง');
}));

test('ความเร็ว: ตาราง 150 ยูนิตกับรายการ 2,250 รายการ วาดใหม่ (เปลี่ยนตัวกรอง/พิมพ์ค้นหา) เร็วพอ · พิมพ์ค้นหาถูกหน่วงไม่วาดทุกตัวอักษร', { skip }, async () => {
    const flowRows = []; for (let n = 1; n <= 150; n++) for (const cat of ['water', 'electric', 'other']) for (const period of ['2026-10', '2026-11', '2026-12']) flowRows.push({ no: n, cat, period, status: STEPS[1], amount: '100', date: '01/12/2026', files: [], hist: [] });
    const s = await open({ width: 1440, height: 900 }, { count: 150, saved: 'exp', flowRows });
    try {
        const { page } = s;
        await page.locator('#roomExpenses .rx-tile').first().click();
        await page.locator('.rx-page[data-box="rx-util"] tbody tr').first().waitFor();   // จับเวลาตอนตารางแสดงจริง
        const timings = await page.evaluate(() => { const out = []; for (let i = 0; i < 5; i++) { const t = performance.now(); document.querySelector('[data-rx-toggle]').click(); out.push(performance.now() - t); } return out; });
        const median = timings.sort((a, b) => a - b)[2];
        console.log(`ความเร็ววาดตาราง 150 ยูนิต (ms): ${timings.map(t => Math.round(t)).join(', ')}`);
        assert.ok(median < 400, `วาดใหม่ 150 ยูนิตต้องไม่เกิน 400ms (ค่ากลาง ${Math.round(median)}ms: ${timings.map(t => Math.round(t)).join(', ')})`);
        // พิมพ์ค้นหา 6 ตัวอักษรเร็วๆ: วาดตารางไม่เกิน 2 รอบ (หน่วง 150ms) แทน 6 รอบ
        const renders = await page.evaluate(async () => {
            let n = 0; const target = document.getElementById('roomExpenses');
            const obs = new MutationObserver(() => { n++; }); obs.observe(target, { childList: true });
            const word = 'abcdef';
            for (let i = 1; i <= word.length; i++) {
                const input = target.querySelector('[data-rx-serial]');   // วาดใหม่แล้วช่องพิมพ์เป็นตัวใหม่ — ต้องหาใหม่ทุกครั้งเหมือนผู้ใช้พิมพ์จริง
                input.value = word.slice(0, i); input.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 20));
            }
            await new Promise(r => setTimeout(r, 400)); obs.disconnect(); return n;
        });
        assert.ok(renders <= 2, `พิมพ์ต่อเนื่องควรวาดตารางไม่เกิน 2 รอบ (วาด ${renders} รอบ)`);
    } finally { await s.close(); }
});

test('การ์ดพอดีกับข้อความและข้อความอยู่กลาง · ชื่อที่พักในหน้ารายการตัวใหญ่ขึ้น', { skip }, wrapRun({ width: 1900, height: 900 }, {}, async ({ page }) => {
    const check = async (selector, count) => {
        const cards = await page.locator(selector).evaluateAll(list => list.map(el => { const r = el.getBoundingClientRect(), t = el.querySelector('b').getBoundingClientRect(); return { w: r.width, h: r.height, off: Math.abs((t.left + t.right) / 2 - (r.left + r.right) / 2), left: r.left, right: r.right }; }));
        assert.equal(cards.length, count);
        for (const c of cards) { assert.ok(c.w <= 370 && c.h <= 200, `การ์ดต้องไม่ใหญ่ (${Math.round(c.w)}x${Math.round(c.h)})`); assert.ok(c.off <= 2, 'หัวข้อต้องอยู่กลางการ์ด'); }
        assert.ok(Math.abs(Math.min(...cards.map(c => c.left)) - (1900 - Math.max(...cards.map(c => c.right)))) <= 30, 'กลุ่มการ์ดต้องอยู่กลางจอ');
    };
    await check('.dx-hub-card', 4);
    await goto(page, 'exp');
    await check('.rx-tile', 3);
    await page.locator('.rx-tile').first().click();
    assert.equal(await page.locator('.rx-page[data-box="rx-util"] .rx-unit b').first().evaluate(el => getComputedStyle(el).fontSize), '16px');
}));

test('รีเฟรชแล้วอยู่หน้าเดิม (ทั้งหน้าเดี่ยวและในกรอบพอร์ทัล) · เข้าใหม่จากเมนูยังเจอหน้าโถง', { skip }, wrapRun({ width: 1280, height: 800 }, {}, async ({ page }) => {
    const inUtil = f => f.locator('.rx-page[data-box="rx-util"]').waitFor();
    const openUtil = async f => { await f.locator('[data-hub="exp"]').click(); await f.locator('.rx-tile').first().click(); await inUtil(f); };
    const toHubTwice = async f => {   // ย้อนกลับ 2 ชั้นยังถูกต้องหลังรีเฟรช
        await f.locator('[data-back]').click(); await f.locator('.rx-menu').waitFor();
        await f.locator('[data-back]').click(); await f.locator('#dxHub').waitFor({ state: 'visible' });
    };
    const url = page.url();
    await openUtil(page);
    await page.reload(); await inUtil(page);
    await toHubTwice(page);
    await page.reload(); await page.locator('#dxHub').waitFor({ state: 'visible' });
    // ผ่าน portal.html จริง: รีเฟรชแล้วพอร์ทัลเปิดหน้าเดิมกลับมา · กลับหน้าหลักแล้วเข้าใหม่จากการ์ดต้องเจอหน้าโถง (แม้เพิ่งรีเฟรช)
    await page.goto(new URL('portal.html', url).href);
    const frame = page.frameLocator('#workspaceFrame');
    const card = page.locator('[data-service-id="accommodation"]:visible').first();
    await card.click();
    await frame.locator('#dxHub').waitFor({ state: 'visible' });
    await openUtil(frame);
    await page.reload(); await inUtil(frame);
    await toHubTwice(frame);
    await openUtil(frame);
    await page.reload(); await inUtil(frame);
    await page.locator('.fullpage-bar [data-fullpage-back]').click();
    await card.click();
    await frame.locator('#dxHub').waitFor({ state: 'visible' });
    // กลับหน้าหลักแล้วรีเฟรช = อยู่หน้าหลัก ไม่ถูกพากลับเข้าห้องพัก
    await openUtil(frame);
    await page.locator('.fullpage-bar [data-fullpage-back]').click();
    await page.reload(); await card.waitFor();
    await page.waitForTimeout(1500);
    assert.equal(await page.locator('#workspaceView').isVisible(), false);
    assert.doesNotMatch((await page.locator('#workspaceFrame').getAttribute('src')) || '', /accommodation\.html/);
}));
