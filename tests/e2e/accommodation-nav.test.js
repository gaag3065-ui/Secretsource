// เมนูหลัก 5 หน้าของ "จัดการห้องพักพนักงาน": ภาพรวม · ค่าใช้จ่าย · บ้านพัก · จัดหาบ้านพักใหม่ · พนักงานและผู้พัก
//   ข้อมูลในเทสต์นี้เป็นข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, layoutProblems, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const perms = ['SearchData', 'ManageAccommodation', 'EditAccommodation', 'AccommodationFlow', 'AccommodationExpenses', 'AccommodationStatusNote', 'AccommodationPayments'];
const PAGES = ['overview', 'exp', 'houses', 'sourcing'];
const room = (no, extra = {}) => ({ no, project: `อาคารทดสอบ ${no}`, unit: `Unit ${no}`, status: 'ทำสัญญาแล้ว', rent: 200000, type: '2 ห้องนอน 2 ห้องน้ำ', end: '1/1/2569', employees: 2, review: [], ...extra });
const ROOMS = [room(1), room(2, { status: 'รอทำสัญญา' }), room(3, { status: 'วางจองแล้ว' }), room(4, { review: ['ตรวจชื่อ'] })];

// เบราว์เซอร์และเซิร์ฟเวอร์ไฟล์เปิดครั้งเดียวทั้งไฟล์ (แต่ละเทสต์ใช้ context แยก) — เร็วกว่ามากและไม่หมดเวลาเมื่อเครื่องกำลังรันเทสต์อื่น
let shared = null;
const sharedEnv = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open(size, { saved = '', query = '', failOverview = false } = {}) {
    const { browser, origin } = await sharedEnv();
    const session = await newSession(browser, size);
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const overview = { calls: 0 };
    await session.context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        if (url.pathname === '/api/accommodation-rooms/overview') { overview.calls++; if (failOverview && overview.calls === 1) return route.fulfill({ status: 500, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ success: false, message: 'ทดสอบ: เชื่อมต่อชีตไม่ได้' }) }); if (failOverview) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ success: true, rooms: ROOMS, counts: { employeesOnWork: 10, employeesWithoutRoom: 3, employeesMatched: 7 }, issues: [], unmatched: [], employeeDirectory: [] }) }); }
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: Object.fromEntries(perms.map(p => [p, true])), csrfToken: 't' });
        return json({ success: true });
    });
    if (saved) await session.context.addInitScript(key => { try { localStorage.setItem('dxTab', key); } catch { /* ไม่เป็นไร */ } }, saved);
    await session.page.goto(origin + '/accommodation.html' + query);
    await session.page.waitForSelector('.dx-tab', { timeout: 25000 });
    if (failOverview) return { ...session, overview, close: () => session.context.close() };
    await session.page.evaluate(rooms => {
        window.dispatchEvent(new CustomEvent('ro-data', { detail: { rooms, counts: { employeesOnWork: 10, employeesWithoutRoom: 3, employeesMatched: 7 } } }));
        window.dispatchEvent(new CustomEvent('ro-expense-alerts', { detail: { count: 1, alerts: [], stats: { unpaid: 4, rentOver: 1, airOver: 0, noticeDue: 2, paid: 5, total: 9, monthLabel: 'ธ.ค. 2569', cats: [['ค่าน้ำ', 2, 3]] } } }));
    }, ROOMS);
    await session.page.waitForSelector('.dx-todo-item', { state: 'attached' });   // หน้าภาพรวมอาจซ่อนอยู่ (เปิดหน้าอื่นอยู่)
    return { ...session, close: () => session.context.close() };
}
const active = page => page.evaluate(() => [...document.querySelectorAll('.dx-pane')].filter(p => !p.hidden).map(p => p.dataset.pane));
const wrap = (size, options, run) => async () => {
    const s = await open(size, options);
    try { await run(s); assert.deepEqual(s.problems, [], 'ต้องไม่มี error ในคอนโซล'); } finally { await s.close(); }
};

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`เมนูหลัก 4 หน้า (${name}): เริ่มที่ภาพรวม · กดแล้วแสดงทีละหน้า · งานที่ต้องติดตามแสดงตัวเลขจริงและกดไปหน้าที่เกี่ยวข้อง · เลย์เอาต์ไม่ซ้อน`, { skip }, wrap(size, {}, async ({ page }) => {
        assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.dx-tab')].map(b => b.dataset.tab)), PAGES);
        assert.deepEqual(await active(page), ['overview'], 'เปิดครั้งแรกต้องเป็นหน้าภาพรวม');
        // ตัวเลขในรายการงานต้องมาจากข้อมูลที่ป้อน (ค่าใช้จ่ายค้างจ่าย 4 · ยังไม่ระบุที่พัก 3 · ระหว่างจัดหา 2 · รอตรวจ 1)
        const todo = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.dx-todo-item')].map(b => [b.querySelector('span').textContent.trim(), b.querySelector('b').textContent.trim()])));
        assert.equal(todo['ค่าใช้จ่ายเดือนนี้ที่ยังไม่จ่าย'], '4');
        assert.equal(todo['พนักงานที่ยังไม่ระบุที่พัก'], '3');
        assert.equal(todo['ยูนิตที่ยังอยู่ระหว่างจัดหา/ทำสัญญา'], '2');
        assert.equal(todo['ยูนิตที่รอตรวจสอบข้อมูล'], '1');
        assert.deepEqual(await layoutProblems(page, { overflow: true }), []);
        // กดงานค้าง → ไปหน้าที่เกี่ยวข้อง
        for (const [label, target] of [['ค่าใช้จ่ายเดือนนี้ที่ยังไม่จ่าย', 'exp'], ['ยูนิตที่รอตรวจสอบข้อมูล', 'houses'], ['ยูนิตที่ยังอยู่ระหว่างจัดหา/ทำสัญญา', 'sourcing'], ['พนักงานที่ยังไม่ระบุที่พัก', 'houses']]) {
            await page.locator('.dx-tab[data-tab="overview"]').click();
            await page.locator('.dx-todo-item', { hasText: label }).click();
            assert.deepEqual(await active(page), [target], `${label} ต้องไปหน้า ${target}`);
        }
        // เมนูทุกหน้าเปิดได้ทีละหน้า · ป้ายตัวเลขบนเมนู
        for (const key of PAGES) { await page.locator(`.dx-tab[data-tab="${key}"]`).click(); assert.deepEqual(await active(page), [key]); }
        assert.equal(await page.locator('.dx-tab[data-tab="exp"] .dx-badge').textContent(), '7', 'ป้ายค่าใช้จ่าย = ค้างจ่าย 4 + เลยกำหนดเช่า 1 + แจ้งยกเลิก 2');
        assert.equal(await page.locator('.dx-tab[data-tab="houses"] .dx-badge').textContent(), '4', 'ป้ายบ้านพัก = รอตรวจ 1 + พนักงานยังไม่ระบุที่พัก 3');
        // กล่องสถานะในภาพรวม → ไปหน้า "บ้านพัก"
        await page.locator('.dx-tab[data-tab="overview"]').click();
        await page.locator('.dx-bar[data-status="รอทำสัญญา"]').click();
        assert.deepEqual(await active(page), ['houses']);
    }));
}

test('จำหน้าที่ใช้ล่าสุด · แท็บรุ่นเก่าที่เคยบันทึกไว้ถูกย้ายไปหน้าใหม่ · ลิงก์ ?page=', { skip }, async () => {
    // เปิดเบราว์เซอร์ครั้งเดียวแล้วโหลดหน้าซ้ำทีละกรณี (เร็วกว่าและไม่ล้มเมื่อเครื่องกำลังรันเทสต์อื่น)
    const s = await open({ width: 1280, height: 800 });
    try {
        const { page } = s;
        const origin = new URL(page.url()).origin;
        for (const [saved, query, expected] of [['exp', '', 'exp'], ['units', '', 'houses'], ['ledger', '', 'sourcing'], ['checks', '', 'houses'], ['people', '', 'houses'], ['xyz', '', 'overview'], ['exp', '?page=people', 'houses']]) {
            await page.evaluate(key => localStorage.setItem('dxTab', key), saved);
            await page.goto(`${origin}/accommodation.html${query}`);
            await page.waitForSelector('.dx-tab');
            assert.deepEqual(await active(page), [expected], `saved=${saved} query=${query}`);
        }
        assert.deepEqual(s.problems, []);
    } finally { await s.close(); }
});

test('โหลดข้อมูลล้มเหลว: หน้าภาพรวมแจ้งข้อผิดพลาดพร้อมปุ่มลองใหม่ (ไม่ค้างเป็นกำลังโหลด) · กดแล้วโหลดใหม่ได้', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 }, { failOverview: true });
    try {
        const { page } = s;
        await page.locator('.dx-fail').waitFor();
        assert.match(await page.locator('.dx-fail').textContent(), /ทดสอบ: เชื่อมต่อชีตไม่ได้/);
        assert.equal(await page.locator('.dx-fail').getAttribute('role'), 'alert');
        assert.equal(await page.locator('#dash .sk').count(), 0, 'หน้าภาพรวมต้องไม่ค้างเป็น skeleton กำลังโหลด');
        await page.locator('[data-retry]').click();
        await page.locator('.dx-todo-item').first().waitFor();
        assert.equal(await page.locator('.dx-fail').count(), 0, 'โหลดสำเร็จแล้วต้องไม่เหลือข้อความผิดพลาด');
        assert.equal(s.overview.calls >= 2, true, 'ปุ่มลองใหม่ต้องเรียกโหลดซ้ำจริง');
        // ข้อผิดพลาดของคำขอที่ล้มเหลวเป็นเหตุการณ์ที่คาดไว้ (เบราว์เซอร์จดเป็น error ของคำขอ) — ไม่นับ
        assert.deepEqual(s.problems.filter(p => !/status of 500/.test(p)), []);
    } finally { await s.close(); }
});

test('แป้นพิมพ์และการช่วยการเข้าถึง: ลูกศร/Home/End สลับเมนู · aria เชื่อมเมนูกับหน้า · มีเมนูเดียวที่โฟกัสได้ · กดงานค้างแล้วโฟกัสย้ายมาที่เมนู', { skip }, wrap({ width: 1280, height: 800 }, {}, async ({ page }) => {
    const tab = key => page.locator(`.dx-tab[data-tab="${key}"]`);
    await tab('overview').focus();
    await page.keyboard.press('ArrowRight'); assert.deepEqual(await active(page), ['exp']);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.tab), 'exp', 'โฟกัสต้องตามหน้าที่เปิด');
    await page.keyboard.press('End'); assert.deepEqual(await active(page), ['sourcing']);
    await page.keyboard.press('ArrowRight'); assert.deepEqual(await active(page), ['overview'], 'ถึงท้ายสุดต้องวนกลับต้น');
    await page.keyboard.press('ArrowLeft'); assert.deepEqual(await active(page), ['sourcing']);
    await page.keyboard.press('Home'); assert.deepEqual(await active(page), ['overview']);
    const aria = await page.evaluate(() => [...document.querySelectorAll('.dx-tab')].map(b => ({ selected: b.getAttribute('aria-selected'), tabindex: b.tabIndex, panel: document.getElementById(b.getAttribute('aria-controls'))?.getAttribute('aria-labelledby') === b.id })));
    assert.equal(aria.filter(a => a.selected === 'true').length, 1);
    assert.equal(aria.filter(a => a.tabindex === 0).length, 1, 'ต้องมีเมนูเดียวที่กด Tab เข้าถึงได้ (roving tabindex)');
    assert.ok(aria.every(a => a.panel), 'ทุกเมนูต้องชี้ไปหน้าที่ติดป้ายกลับมาที่เมนูนั้น');
    await page.locator('.dx-todo-item', { hasText: 'ค่าใช้จ่ายเดือนนี้ที่ยังไม่จ่าย' }).focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(await active(page), ['exp']);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.tab), 'exp', 'กดงานค้างด้วยแป้นพิมพ์แล้วโฟกัสต้องไปอยู่ที่เมนูหน้าที่เปิด ไม่ค้างที่ปุ่มที่ซ่อนไปแล้ว');
}));

test('สลับหน้าตอนเลื่อนลงลึกแล้วเริ่มที่ต้นหน้าใหม่ · ตอนอยู่ต้นหน้าไม่เลื่อนหน้าเอง', { skip }, wrap({ width: 1280, height: 420 }, {}, async ({ page }) => {
    const top = () => page.evaluate(() => document.querySelector('.dx-tabs-wrap').getBoundingClientRect().top);
    const before = await top();
    await page.locator('.dx-tab[data-tab="exp"]').click();
    assert.ok(Math.abs((await top()) - before) < 2, 'อยู่ต้นหน้าอยู่แล้วต้องไม่เลื่อน');
    await page.locator('.dx-tab[data-tab="overview"]').click();
    await page.mouse.move(600, 300); await page.mouse.wheel(0, 700); await page.waitForTimeout(250);
    assert.ok((await top()) < -1, 'เตรียมเงื่อนไข: ต้องเลื่อนลงจนพ้นต้นเมนู');
    await page.locator('.dx-tab[data-tab="houses"]').click();
    await page.waitForTimeout(150);
    const after = await top();
    assert.ok(after >= -1, `สลับหน้าแล้วต้องเห็นต้นหน้าใหม่ ไม่ค้างกลางหน้า (ตำแหน่งต้นเมนู ${after})`);
}));

test('มือถือ: เมนูเป็นแถวเดียวเลื่อนซ้าย-ขวาได้ · หน้าที่เปิดอยู่ถูกเลื่อนให้เห็นเสมอ · หน้าไม่ล้นแนวนอน', { skip }, wrap({ width: 360, height: 760 }, { saved: 'sourcing' }, async ({ page }) => {
    await page.waitForLoadState('load'); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(100);   // รอฟอนต์โหลดเสร็จก่อนวัดตำแหน่ง
    const rows = await page.evaluate(() => new Set([...document.querySelectorAll('.dx-tab')].map(b => Math.round(b.getBoundingClientRect().top))).size);
    assert.equal(rows, 1, 'เมนูต้องอยู่แถวเดียว');
    const info = await page.evaluate(() => { const bar = document.querySelector('.dx-tabs'), on = document.querySelector('.dx-tab.is-on'), r = on.getBoundingClientRect(), b = bar.getBoundingClientRect(); return { scrollable: bar.scrollWidth > bar.clientWidth, visible: r.left >= b.left - 1 && r.right <= b.right + 1 }; });
    assert.equal(info.scrollable, true, 'เมนู 5 หน้าบนจอ 360 ต้องเลื่อนได้');
    assert.equal(info.visible, true, 'หน้าที่เปิดอยู่ (จัดหาบ้านพักใหม่) ต้องอยู่ในช่วงที่มองเห็น');
    assert.deepEqual(await layoutProblems(page, { overflow: true }), []);
}));
