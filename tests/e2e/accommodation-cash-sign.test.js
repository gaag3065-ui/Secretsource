// ใบรับ - ส่งเงินสด: เซ็นด้วยเมาส์/นิ้ว หรืออัปรูป → ตัดขอบว่าง + พื้นขาวโปร่งใส → ส่งไปกับ PDF · คอมและมือถือ
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, layoutProblems, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';

async function open(size) {
    const { server, origin } = await startStaticServer();
    const browser = await chromium.launch({ executablePath: EDGE, headless: true });
    const { context, page, problems } = await newSession(browser, size);
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
    const sent = [];
    await context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: { ManageAccommodation: true }, csrfToken: 't' });
        if (url.pathname === '/api/room-inspection/pdf') {
            sent.push(req.postDataJSON());
            return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/pdf' }, body: '%PDF-1.4' });
        }
        return json({ success: true });
    });
    await page.goto(origin + '/accommodation.html');
    await page.getByRole('button', { name: 'ใบรับ - ส่งเงินสด' }).click();
    await page.locator('.cr-dialog[open]').waitFor();
    return { page, problems, sent, close: async () => { await browser.close(); server.close(); } };
}

const slot = (page, key) => page.locator(`.cr-sign[data-slot="${key}"]`);
async function draw(page, key) {
    await slot(page, key).getByRole('button', { name: /เซ็น/ }).click();
    const box = await page.locator('.cr-pad[open] canvas').boundingBox();
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.6, { steps: 6 });
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.35, { steps: 6 });
    await page.mouse.up();
    await page.locator('.cr-pad[open] [data-pad="ok"]').click();
    await page.locator('.cr-pad').waitFor({ state: 'detached' });
}
// ขนาดรูป + มุมซ้ายบนโปร่งใสไหม + มีหมึกชิดขอบทั้ง 4 ด้านไหม (ตัดขอบว่างแล้ว = ลายเซ็นอยู่กลางจริง)
const inspect = (page, url) => page.evaluate(async src => {
    const img = new Image(); img.src = src; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let l = c.width, r = -1, t = c.height, b = -1, clear = 0;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
        if (d[(y * c.width + x) * 4 + 3] > 40) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); } else clear++;
    }
    return { w: c.width, h: c.height, margins: [l, c.width - 1 - r, t, c.height - 1 - b], clear: clear / (c.width * c.height) };
}, url);

async function fill(page) {
    await page.locator('.cr-dialog [name="amount"]').fill('100');
    await page.locator('.cr-dialog [name="details"]').fill('ทดสอบ');
}
const download = async (page, sent) => {
    const before = sent.length;
    // Edge ไม่ส่งฟอร์มถ้ากดซ้ำเร็วมากหลังเพิ่งดาวน์โหลด (เร็วกว่าที่คนพิมพ์ทัน) — รอเท่าคนจริง
    await page.waitForTimeout(700);
    await page.locator('.cr-download').click();
    await page.getByText('ดาวน์โหลด PDF แล้ว').waitFor();
    assert.equal(sent.length, before + 1);
    return sent.at(-1).data;
};

for (const [label, size] of [['คอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 780, mobile: true }]]) {
    test(`ใบรับ-ส่งเงินสด (${label}): เซ็นแล้วเห็นตัวอย่างกลางกรอบ ส่งไปกับ PDF ลบได้ ล้างข้อมูลแล้วหาย`, { skip }, async () => {
        const s = await open(size);
        try {
            const { page, sent } = s;
            assert.equal(await page.locator('.cr-sign').count(), 4);
            await fill(page);
            await draw(page, 'paidSign');
            await draw(page, 'receivedSign2');
            assert.equal(await slot(page, 'paidSign').locator('img').count(), 1);
            const img = await slot(page, 'paidSign').locator('img').boundingBox(), frame = await slot(page, 'paidSign').locator('.cr-sign-view').boundingBox();
            assert.ok(Math.abs((img.x + img.width / 2) - (frame.x + frame.width / 2)) < 1.5, 'ตัวอย่างต้องอยู่กึ่งกลาง');
            // ซ่อนหน้าพื้นหลังก่อนตรวจ (หน้าต่างแบบ modal บังอยู่แล้ว) · หน้าต่างต้องไม่เลื่อนแนวนอน
            const style = await page.addStyleTag({ content: 'body > *:not(.cr-dialog) { visibility: hidden !important; }' });
            assert.deepEqual(await layoutProblems(page), []);
            assert.ok(await page.evaluate(() => { const d = document.querySelector('.cr-dialog'); return d.scrollWidth <= d.clientWidth + 2; }), 'หน้าต่างล้นแนวนอน');
            await style.evaluate(node => node.remove());

            let data = await download(page, sent);
            assert.deepEqual(Object.keys(data).filter(k => /Sign2?$/.test(k)).sort(), ['paidSign', 'receivedSign2']);
            const got = await inspect(page, data.paidSign);
            assert.ok(got.w <= 440 && got.h <= 170, `ใหญ่เกิน ${got.w}×${got.h}`);
            assert.ok(got.margins.every(m => m <= 8), `ขอบว่างเหลือ ${got.margins}`);
            assert.ok(got.clear > 0.5, 'พื้นหลังต้องโปร่งใส');

            // ปิดแล้วเปิดใหม่: ลายเซ็นยังอยู่ · ลบรายช่องได้ · ล้างข้อมูลแล้วหายหมด · ไม่เก็บรูปลงเครื่อง
            await page.locator('.cr-dialog [data-cr-close]').click();
            await page.getByRole('button', { name: 'ใบรับ - ส่งเงินสด' }).click();
            assert.equal(await page.locator('.cr-sign img').count(), 2);
            assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes('data:image'), 'ห้ามเก็บลายเซ็นลง localStorage');
            await slot(page, 'paidSign').getByRole('button', { name: 'ลบ' }).click();
            assert.equal(await page.locator('.cr-sign img').count(), 1);
            await page.locator('.cr-dialog [data-cr-reset]').click();
            assert.equal(await page.locator('.cr-sign img').count(), 0);
            await fill(page);
            data = await download(page, sent);
            assert.ok(!Object.keys(data).some(k => /Sign2?$/.test(k)));
            assert.deepEqual(s.problems, []);
        } finally { await s.close(); }
    });
}

test('ใบรับ-ส่งเงินสด: อัปรูปลายเซ็นบนกระดาษ → ตัดพื้นขาว/เทาออก · รูปเปล่าและไฟล์ที่ไม่ใช่รูปแจ้งเตือน · กดใช้ทั้งที่ยังไม่เซ็นไม่ได้', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 });
    try {
        const { page, sent } = s;
        const photo = paint => page.evaluate(withInk => {
            const c = document.createElement('canvas'); c.width = 1600; c.height = 900;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#d9d6cf'; ctx.fillRect(0, 0, 1600, 900);      // กระดาษสีออกเทาแบบถ่ายจากมือถือ
            if (withInk) { ctx.strokeStyle = '#1b2a6b'; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(300, 500); ctx.bezierCurveTo(500, 250, 700, 700, 1000, 400); ctx.stroke(); }
            return c.toDataURL('image/png').split(',')[1];
        }, paint);
        const upload = async (buffer, name, mimeType) => slot(page, 'receivedSign').locator('input[type=file]').setInputFiles({ name, mimeType, buffer });

        await upload(Buffer.from(await photo(false), 'base64'), 'blank.png', 'image/png');
        await page.locator('.cr-status.is-error').filter({ hasText: 'ไม่พบลายเซ็น' }).waitFor();
        await upload(Buffer.from('not an image'), 'x.png', 'image/png');
        await page.locator('.cr-status.is-error').filter({ hasText: 'เปิดรูปนี้ไม่ได้' }).waitFor();
        assert.equal(await page.locator('.cr-sign img').count(), 0);

        await upload(Buffer.from(await photo(true), 'base64'), 'sign.png', 'image/png');
        await slot(page, 'receivedSign').locator('img').waitFor();
        await fill(page);
        const got = await inspect(page, (await download(page, sent)).receivedSign);
        assert.ok(got.margins.every(m => m <= 8), `ขอบว่างเหลือ ${got.margins}`);
        assert.ok(got.clear > 0.6, 'พื้นกระดาษต้องโปร่งใส');

        await slot(page, 'paidSign').getByRole('button', { name: /เซ็น/ }).click();
        await page.locator('.cr-pad[open] [data-pad="ok"]').click();
        await page.locator('.cr-pad[open] [role=status]').filter({ hasText: 'ยังไม่ได้เซ็น' }).waitFor();
        await page.keyboard.press('Escape');
        await page.locator('.cr-pad').waitFor({ state: 'detached' });
        assert.ok(await page.locator('.cr-dialog[open]').count(), 'Esc ต้องปิดแค่กระดานเซ็น');
        assert.deepEqual(s.problems, []);
    } finally { await s.close(); }
});

test('ใบรับ-ส่งเงินสด: รูปถ่ายที่มีเงาไล่ระดับ หรือติดขอบโต๊ะ ต้องได้เฉพาะเส้นลายเซ็น', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 });
    try {
        const { page, sent } = s;
        await fill(page);
        for (const kind of ['shadow', 'table', 'sliver']) {
            const base64 = await page.evaluate(scene => {
                const c = document.createElement('canvas'); c.width = 1200; c.height = 900;
                const ctx = c.getContext('2d');
                if (scene === 'shadow') { const g = ctx.createLinearGradient(0, 0, 1200, 0); g.addColorStop(0, '#ebe9e4'); g.addColorStop(1, '#96948f'); ctx.fillStyle = g; } else ctx.fillStyle = '#e4e2dd';
                ctx.fillRect(0, 0, 1200, 900);
                ctx.fillStyle = '#6b4a2f';
                if (scene === 'table') ctx.fillRect(0, 0, 1200, 80);
                if (scene === 'sliver') ctx.fillRect(0, 0, 14, 900);
                ctx.strokeStyle = '#1b2a6b'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(250, 500); ctx.bezierCurveTo(400, 320, 500, 620, 700, 430); ctx.stroke();
                return c.toDataURL('image/png').split(',')[1];
            }, kind);
            await slot(page, 'paidSign').locator('input[type=file]').setInputFiles({ name: kind + '.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') });
            await slot(page, 'paidSign').locator('img').waitFor();
            const got = await inspect(page, (await download(page, sent)).paidSign);
            // เส้นลายเซ็นกว้าง ~450 สูง ~85 → อัตราส่วนราว 5:1 และพื้นเกือบทั้งหมดโปร่งใส
            assert.ok(got.w / got.h > 4 && got.w / got.h < 7, `${kind}: ครอบผิด ${got.w}×${got.h}`);
            assert.ok(got.clear > 0.8, `${kind}: เหลือปื้นพื้นหลัง (โปร่งใส ${got.clear.toFixed(2)})`);
            await slot(page, 'paidSign').getByRole('button', { name: 'ลบ' }).click();
        }
        assert.deepEqual(s.problems, []);
    } finally { await s.close(); }
});
