// เส้นผัง WORKFLOW: หักมุมฉาก · คนละกล่องปลายทางไม่ทับกัน · ไม่ลอดกล่อง (สุ่มผังหลายแบบด้วย seed คงที่)
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../assets/js/pages/ga-workflow-lines.js'), 'utf8'), sandbox);
const { layout } = sandbox.window.WfLines;

// ช่วงตรงของ path (ข้ามมุมโค้ง Q) เป็น [แกน, ค่าคงที่, ต้น, ปลาย]
function segments(d) {
    const out = [];
    let at = null;
    for (const [, cmd, body] of d.matchAll(/([MLQ])([^MLQ]+)/g)) {
        const nums = body.trim().split(/[ ,]+/).map(Number), p = nums.slice(-2);
        if (cmd === 'L') {
            assert.ok(at[0] === p[0] || at[1] === p[1], 'เส้นต้องตรงแนวตั้งหรือแนวนอน: ' + d);
            if (at[0] !== p[0]) out.push(['h', p[1], Math.min(at[0], p[0]), Math.max(at[0], p[0])]);
            else if (at[1] !== p[1]) out.push(['v', p[0], Math.min(at[1], p[1]), Math.max(at[1], p[1])]);
        }
        at = p;
    }
    return out;
}

function check(steps) {
    const { pos, W, H, width, height, paths } = layout(steps);
    const all = paths.map(e => ({ ...e, seg: segments(e.d) }));
    for (const e of all) for (const [axis, v, a, b] of e.seg) {
        assert.ok(a >= 0 && b <= (axis === 'h' ? width : height) && v >= 0, 'เส้นอยู่ในผัง');
        for (const { x, y } of pos.values()) {
            const [c1, c2, s1, s2] = axis === 'h' ? [y, y + H, x, x + W] : [x, x + W, y, y + H];
            assert.ok(!(v > c1 && v < c2 && Math.min(b, s2) - Math.max(a, s1) > 0.5), `เส้น ${e.a}->${e.b} ลอดกล่อง ${JSON.stringify(steps.map(s => [s.id, s.after]))}`);
        }
    }
    for (const [i, e] of all.entries()) for (const o of all.slice(i + 1)) {
        if (e.a === o.a || e.b === o.b) continue;   // ต้นทางหรือปลายทางเดียวกัน ใช้ลำต้นร่วมกันได้
        for (const [axis, v, a, b] of e.seg) for (const [axis2, v2, a2, b2] of o.seg) {
            assert.ok(!(axis === axis2 && Math.abs(v - v2) < 3 && Math.min(b, b2) - Math.max(a, a2) > 6),
                `เส้นคนละส่วนทับกัน ${e.a}->${e.b} กับ ${o.a}->${o.b} ${JSON.stringify(steps.map(s => [s.id, s.after]))}`);
        }
    }
}

test('เส้นผังไม่ทับกันและไม่ลอดกล่อง', () => {
    let seed = 7;
    const rand = n => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 1500; round++) {
        const count = 2 + rand(12);
        const steps = [];
        for (let i = 0; i < count; i++) {
            const after = [...new Set(Array.from({ length: i ? rand(4) : 0 }, () => 's' + rand(i)))];
            steps.push({ id: 's' + i, after });
        }
        check(steps);
    }
});

test('ขั้นต่อเนื่องแถวเดียวเป็นเส้นตรง และเส้นเข้ากล่องเดียวกันรวมเป็นลำต้นเดียว', () => {
    const chain = layout([{ id: 'a', after: [] }, { id: 'b', after: ['a'] }, { id: 'c', after: ['b'] }]);
    assert.ok(chain.paths.every(p => /^M[\d.]+,[\d.]+ L[\d.]+,[\d.]+$/.test(p.d)));
    const merge = layout([{ id: 'a', after: [] }, { id: 'b', after: [] }, { id: 'c', after: [] }, { id: 't', after: ['a', 'b', 'c'] }]);
    const trunk = merge.paths.map(p => segments(p.d).filter(s => s[0] === 'v')[0]).filter(Boolean);
    assert.strictEqual(new Set(trunk.map(s => s[1])).size, 1, 'ลำต้นแนวตั้งอยู่ที่ x เดียวกัน');
});

test('after ชี้ id ที่ไม่มี หรือวนกัน ยังได้ขนาดผังเป็นตัวเลข', () => {
    for (const steps of [[{ id: 'a', after: ['ไม่มี'] }], [{ id: 'a', after: ['b'] }, { id: 'b', after: ['a'] }]]) {
        const { width, height } = layout(steps);
        assert.ok(Number.isFinite(width) && Number.isFinite(height));
    }
});
