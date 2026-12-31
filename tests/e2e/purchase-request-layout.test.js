// หน้าขออนุมัติสั่งซื้อ: เต็มจอทุกขนาด ไม่ล้น ไม่ซ้อนทับ + กันร่างเสีย/พิมพ์หลายหน้า
const test = require('node:test'), assert = require('node:assert');
const { chromium, startStaticServer, mockApi, newSession, layoutProblems, edgePath } = require('./helpers');

const SIZES = [
    { name: 'จอใหญ่', width: 2560, height: 1440 }, { name: 'จอคอม', width: 1900, height: 950 }, { name: 'โน้ตบุ๊ก', width: 1366, height: 650 },
    { name: 'iPad แนวนอน', width: 1024, height: 768 }, { name: 'iPad แนวตั้ง', width: 768, height: 1024, mobile: true },
    { name: 'มือถือ', width: 390, height: 844, mobile: true }, { name: 'มือถือเล็ก', width: 320, height: 568, mobile: true }, { name: 'มือถือแนวนอน', width: 844, height: 390, mobile: true }
];
const KEY = 'purchase-request-draft-v1';

test('purchase request: เลย์เอาต์และ UX', { skip: !edgePath() && 'ไม่พบ Edge', timeout: 180000 }, async t => {
    const { server, origin } = await startStaticServer();
    const browser = await chromium.launch({ executablePath: edgePath() });
    t.after(async () => { await browser.close(); server.close(); });
    const open = async (size, draft) => {
        const s = await newSession(browser, size);
        await mockApi(s.context, origin, { as: 'ADMIN' });
        if (draft !== undefined) await s.context.addInitScript(([k, v]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem(k, v); } }, [KEY, draft]);
        await s.page.goto(`${origin}/purchase-request.html`);
        await s.page.waitForSelector('#prPaper .paper-head', { state: 'attached' });
        return s;
    };
    const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };
    // ความกว้างกระดาษที่เห็นจริง เทียบกับกรอบตัวอย่าง
    const fill = page => page.evaluate(() => { const v = document.getElementById('prView'), p = document.getElementById('prPaper').getBoundingClientRect(); return { view: v.clientWidth, paper: p.width, overflowX: v.scrollWidth - v.clientWidth }; });

    for (const size of SIZES) await t.test(size.name, async () => {
        const { context, page, problems } = await open(size);
        const narrow = size.width <= 900 || size.height <= 500;
        await shot(page, `${size.width}x${size.height}-edit`);
        // เปิดทุกหัวข้อก่อนตรวจ (ช่องในหัวข้อที่ปิดอยู่ยังรายงานขนาด ทำให้ตัวตรวจนับผิด)
        await page.evaluate(() => document.querySelectorAll('#prEditor details').forEach(d => { d.open = true; }));
        assert.deepStrictEqual(await layoutProblems(page), []);
        assert.strictEqual(await page.isVisible('.pr-tabs'), narrow);
        if (narrow) await page.click('.pr-tabs [data-view="preview"]');
        await page.waitForTimeout(150);
        const f = await fill(page);
        assert.ok(Math.abs(f.paper - f.view) <= 2 && f.overflowX <= 1, `กระดาษไม่เต็มความกว้าง ${JSON.stringify(f)}`);
        assert.deepStrictEqual(await layoutProblems(page), []);
        await shot(page, `${size.width}x${size.height}-preview`);
        if (size.height > 500) {   // จอปกติ: ตัวหน้าไม่เลื่อน เต็มความสูงพอดี
            const h = await page.evaluate(() => [document.documentElement.scrollHeight, innerHeight, document.querySelector('.pr-layout').getBoundingClientRect().bottom]);
            assert.ok(h[0] <= h[1] + 1 && Math.abs(h[2] - h[1]) <= 2, `ไม่เต็มความสูง ${h}`);
        }
        assert.deepStrictEqual(problems, []);
        await context.close();
    });

    await t.test('ปุ่มขนาดตัวอย่าง: ทั้งหน้า และ 100%', async () => {
        const { context, page } = await open(SIZES[1]);
        await page.click('[data-zoom="page"]');
        // "ทั้งหน้า" = เห็น A4 หนึ่งหน้าเต็มในกรอบ
        assert.ok(await page.evaluate(() => document.getElementById('prPaper').getBoundingClientRect().width * 1123 / 794 <= document.getElementById('prView').clientHeight + 2));
        await page.click('[data-zoom="actual"]');
        assert.strictEqual(Math.round((await fill(page)).paper), 794);
        await context.close();
    });

    await t.test('จอเตี้ย: ปุ่ม "ทั้งหน้า" ย่อกระดาษให้พอดีความสูงจอ', async () => {
        const { context, page } = await open(SIZES[7]);
        await page.click('.pr-tabs [data-view="preview"]');
        await page.click('[data-zoom="page"]');
        assert.ok(await page.evaluate(() => document.getElementById('prPaper').getBoundingClientRect().width * 1123 / 794 <= innerHeight));
        await context.close();
    });

    await t.test('คำเตือนจำนวนหน้าตรงกับ PDF ที่ขอบ 1 หน้า', async () => {
        const { context, page } = await open(SIZES[1]);
        for (const key of ['s1.show', 's2.show', 's4.show']) await page.evaluate(k => { const el = document.querySelector(`[data-k="${k}"]`); el.checked = false; el.dispatchEvent(new Event('input', { bubbles: true })); }, key);
        for (const height of [1100, 1112, 1120, 1129]) {
            const warned = await page.evaluate(h => {
                const paper = document.getElementById('prPaper');
                const nudge = () => document.querySelector('[data-k="to"]').dispatchEvent(new Event('input', { bubbles: true }));
                nudge();
                // ดันความสูงเนื้อหาด้วยบรรทัดว่างในช่อง "เรื่อง" + padding ให้ได้ความสูงตามต้องการ
                paper.style.minHeight = '0';
                const gap = h - paper.offsetHeight;
                paper.style.minHeight = '';
                const style = document.getElementById('pad') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'pad' }));
                style.textContent = `.signs { margin-bottom: ${gap}px; }`;
                nudge();
                return !!document.getElementById('prPages').textContent;
            }, height);
            const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
            const pages = (pdf.match(/\/Type\s*\/Page\b/g) || []).length;
            assert.ok(pages === 1 || warned, `สูง ${height}px: PDF ${pages} หน้า แต่ไม่เตือน`);
            await page.evaluate(() => document.getElementById('pad').remove());
        }
        await context.close();
    });

    await t.test('ร่างเสียบางส่วนไม่ทำให้หน้าว่าง และค่าที่ผู้ใช้กรอกไว้ยังอยู่', async () => {
        const { context, page, problems } = await open(SIZES[1], JSON.stringify({ to: 'คุณทดสอบ', s1: null, s2: { rows: 'x' }, s3: { rows: [null, { name: 'ของทดสอบ', qty: 'ห้า' }] }, proposer: 5 }));
        const text = await page.textContent('#prPaper');
        assert.ok(text.includes('คุณทดสอบ') && text.includes('ของทดสอบ') && !text.includes('undefined'));
        assert.strictEqual(await page.getAttribute('[data-k="s3.rows.0.qty"]', 'aria-invalid'), 'true');
        assert.deepStrictEqual(problems, []);
        await context.close();
    });

    await t.test('ลบแถวต้องยืนยัน · เพิ่มแถวแล้วโฟกัสช่องใหม่ · ข้อความยาวไม่ล้นกระดาษ', async () => {
        const { context, page } = await open(SIZES[2]);
        const count = () => page.locator('[data-k^="s3.rows."][data-k$=".name"]').count();
        page.once('dialog', d => d.dismiss());
        await page.click('[data-act="del"][data-list="s3.rows"][data-i="0"]');
        assert.strictEqual(await count(), 6);
        await page.click('[data-act="add"][data-list="s3.rows"]');
        assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.k), 's3.rows.6.name');
        await page.keyboard.type('A'.repeat(200));
        await page.fill('[data-k="to"]', 'B'.repeat(120));
        const over = await page.evaluate(() => { const p = document.getElementById('prPaper'); return [p.scrollWidth, p.clientWidth]; });
        assert.ok(over[0] <= over[1] + 1, `ล้นกระดาษ ${over}`);
        await context.close();
    });

    await t.test('พิมพ์: ค่าตั้งต้นได้ไม่เกิน 2 หน้า ไม่มีหน้าว่างเกิน และเอกสารยาวมีคำเตือนหน้า', async () => {
        const { context, page } = await open(SIZES[1]);
        const pages = async () => ((await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
        const n = await pages();
        assert.ok(n >= 1 && n <= 2, `หน้า ${n}`);
        for (let i = 0; i < 25; i++) { await page.click('[data-act="add"][data-list="s3.rows"]'); await page.keyboard.type('รายการ ' + i); }
        assert.match(await page.textContent('#prPages'), /หน้า/);
        if (process.env.SHOT_DIR) await page.pdf({ path: `${process.env.SHOT_DIR}/long.pdf`, preferCSSPageSize: true, printBackground: true });
        await context.close();
    });
});
