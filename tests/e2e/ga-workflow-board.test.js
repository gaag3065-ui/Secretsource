// บอร์ดงาน GA: ผังขั้นตอนกางเต็มกล่อง ไม่มีบาร์เลื่อน (ผังกว้างย่อให้พอดี) และกล่องขั้นตอนยังกดได้
const test = require('node:test'), assert = require('node:assert');
const { chromium, startStaticServer, mockApi, newSession, layoutProblems, edgePath } = require('./helpers');

const step = (id, after = []) => ({ id, title: 'ติดตามร่างสัญญาเช่า Private Apartment ขั้นตอน ' + id, type: 'general', status: 'todo', ready: !after.length, after, assignees: id === 'a0' ? ['สมชาย ใจดีมากที่สุด', 'สมหญิง รักษาการณ์', 'วอน อโนชา'] : ['staff1'] });
const project = (id, steps) => ({ id, title: 'งานทดสอบ ' + id, section_title: 'งานสวัสดิการ', status: 'open', steps });
const tall = project(1, [...Array.from({ length: 7 }, (_, i) => step('a' + i)), step('z', ['a0', 'a6'])]);
const wide = project(2, Array.from({ length: 4 }, (_, i) => step('w' + i, i ? ['w' + (i - 1)] : [])));

const long = project(3, Array.from({ length: 8 }, (_, i) => step('L' + i, i ? ['L' + (i - 1)] : [])));

// ขั้นเก็บข้อมูลทุกสถานะ (มีตัวเลขส่งแล้ว + ผู้รับผิดชอบหลายคน)
const collect = project(4, ['todo', 'doing', 'done', 'skip'].map((status, i) => ({ ...step('a0'), id: 'c' + i, type: 'collect', status, ready: i !== 0, progress: { submitted: 120, total: 150, acknowledged: 150 } })));

const boards = page => page.$$eval('#wfCards .wf-diagram-board', list => list.map(b => ({
    x: b.scrollWidth - b.clientWidth, y: b.scrollHeight - b.clientHeight, zoom: Number(b.firstElementChild.style.zoom)
})));

test('ผังบนบอร์ดแสดงครบทุกกล่องโดยไม่ต้องเลื่อน', { skip: !edgePath() }, async t => {
    const { server, origin } = await startStaticServer();
    const browser = await chromium.launch({ executablePath: edgePath() });
    t.after(async () => { await browser.close(); server.close(); });
    for (const size of [{ width: 1600, height: 900 }, { width: 1366, height: 768 }, { width: 900, height: 800 }, { width: 390, height: 800, mobile: true }]) {
        const { context, page, problems } = await newSession(browser, size);
        await mockApi(context, origin, { as: 'ADMIN', extra: { '/api/staff/projects': { success: true, projects: [tall, wide, long, collect], stepTypes: { general: 'ทั่วไป' }, stepStatus: { todo: 'รอ' } }, '/api/staff/ga-work': { success: true, staff: [], sections: [] } } });
        await page.goto(`${origin}/ga-work.html`);
        await page.waitForSelector('#wfCards .wf-node');
        const [first, second, third] = await boards(page);
        const nodes = await page.$$eval('#wfCards .wf-node', list => list.map(n => {
            const top = n.querySelector('.wf-node-top'), name = n.querySelector('b'), foot = n.querySelector('small');
            return { id: n.dataset.wfStep, top: top.offsetHeight, name: name.offsetHeight, foot: foot.offsetHeight, over: foot.offsetTop + foot.offsetHeight - n.clientHeight, text: foot.textContent };
        }));
        for (const n of nodes) assert.ok(n.top < 24 && n.name > 14 && n.foot > 10 && n.over <= 0, `กล่องแสดงครบทุกบรรทัดที่ ${size.width}px: ${JSON.stringify(n)}`);
        assert.ok(nodes.some(n => n.id === 'c2' && n.text.startsWith('ส่งแล้ว 120/150')), 'ตัวเลขส่งแล้วอยู่บรรทัดล่าง');
        const title = await page.$eval('#wfCards [data-wf-project="1"] [data-wf-step="a0"]', n => ({ cut: n.querySelector('b').clientHeight < 30, name: n.title }));
        assert.ok(!title.cut, 'ชื่อขั้นตอนแสดงครบ 2 บรรทัดแม้มีผู้รับผิดชอบหลายคน');
        assert.ok(title.name.includes('สมหญิง'), 'ดูชื่อเต็มได้เมื่อชี้ที่กล่อง');
        if (size.width >= 1366) assert.ok(third.x <= 0 && third.y === 0, `ผังยาว 8 ขั้นไม่ต้องเลื่อนที่ ${size.width}px`);
        assert.strictEqual(first.y, 0, 'ไม่มีบาร์แนวตั้ง');
        assert.strictEqual(second.y, 0, 'ไม่มีบาร์แนวตั้ง');
        assert.ok(first.zoom >= 0.7 && second.zoom >= 0.7, 'ย่อไม่เกิน 70%');
        if (size.width >= 900) { assert.ok(first.x <= 0 && second.x <= 0, `ไม่มีบาร์แนวนอนที่ ${size.width}px`); }
        assert.deepStrictEqual(await layoutProblems(page), []);
        // กดด้วยเมาส์ที่กลางกล่องจริง (ตำแหน่งที่ผู้ใช้เห็น) — ตัวช่วยคลิกของ Playwright คำนวณพิกัดคลาดเมื่อมี CSS zoom
        const at = await page.$eval('#wfCards [data-wf-project="1"] [data-wf-step="a6"]', n => { n.scrollIntoView({ block: 'center' }); const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
        await page.mouse.click(at.x, at.y);
        await page.waitForSelector('#wfDialog[open]');
        assert.strictEqual(await page.textContent('#wfStep h3').then(x => x.includes('ขั้นตอน a6')), true, 'เปิดตรงขั้นตอนที่กด');
        assert.deepStrictEqual(problems.filter(p => p.startsWith('pageerror')), []);
        await context.close();
    }
});
