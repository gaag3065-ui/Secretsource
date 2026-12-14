// ตำแหน่งกล่อง + เส้นเชื่อมของผัง WORKFLOW: เส้นตรงหักมุมฉาก
// เส้นที่เข้ากล่องเดียวกันรวมเป็นลำต้นเดียว · คนละกล่องปลายทางใช้คนละช่อง (lane/channel) จึงไม่ทับกัน
(() => {
    const W = 180, H = 92, GX = 40, GY = 22, PAD = 16;   // แคบพอให้ผังยาว 8 คอลัมน์ไม่ต้องเลื่อนบนจอ 1366
    const LANE_START = 14, LANE_STEP = 12, LANE_END = 26, CHANNEL_STEP = 8, PORT = 14;

    function place(steps) {
        const level = new Map();
        const levelOf = s => {
            if (level.has(s.id)) return level.get(s.id);
            level.set(s.id, 0);
            const v = s.after.length ? 1 + Math.max(...s.after.map(a => levelOf(steps.find(x => x.id === a) || { id: a, after: [] }))) : 0;
            level.set(s.id, v);
            return v;
        };
        steps.forEach(levelOf);
        const cols = [];
        steps.forEach(s => { const l = level.get(s.id); (cols[l] ||= []).push(s); });
        const cell = new Map();
        cols.forEach((col, c) => col.forEach((s, r) => cell.set(s.id, { c, r })));
        return { cols, cell };
    }

    // รูปแบบเส้นของแต่ละคู่ (ยังไม่คิดพิกัด): แถวต้นทางว่างตลอดทาง → วิ่งตรง · มีกล่องขวาง → อ้อมผ่านช่องว่างระหว่างแถว
    function plan(steps, cols, cell) {
        return steps.flatMap(s => s.after.filter(a => cell.has(a)).map(a => {
            const from = cell.get(a), to = cell.get(s.id);
            const blocked = cols.slice(from.c + 1, to.c).some(col => col && col.length > from.r);
            return { a, b: s.id, from, to, blocked, row: Math.min(from.r, to.r) };
        }));
    }

    // จัดช่อง: ช่องแนวตั้งต่อ (ช่องว่างคอลัมน์, กล่องปลายทาง) และช่องแนวนอนต่อ (ช่องว่างแถว, กล่องปลายทาง)
    function reserve(edges, cell) {
        const lanes = [], channels = [];
        const add = (list, i, id) => { (list[i] ||= []); if (!list[i].includes(id)) list[i].push(id); };
        edges.forEach(e => {
            add(lanes, e.to.c - 1, e.b);
            if (e.blocked) { add(lanes, e.from.c, e.b); add(channels, e.row, e.b); }
        });
        lanes.forEach(list => list && list.sort((x, y) => cell.get(x).r - cell.get(y).r || cell.get(x).c - cell.get(y).c));
        return { lanes, channels };
    }

    // จุดหักมุม → path มุมมนเล็กน้อย (ตัดจุดซ้ำและจุดที่อยู่บนเส้นตรงเดียวกันออก)
    function toPath(points) {
        const p = points.filter((q, i) => !i || q[0] !== points[i - 1][0] || q[1] !== points[i - 1][1])
            .filter((q, i, all) => !i || i === all.length - 1 || !((all[i - 1][0] === q[0] && q[0] === all[i + 1][0]) || (all[i - 1][1] === q[1] && q[1] === all[i + 1][1])));
        let d = `M${p[0][0]},${p[0][1]}`;
        for (let i = 1; i < p.length - 1; i++) {
            const [ax, ay] = p[i - 1], [x, y] = p[i], [bx, by] = p[i + 1];
            const r = Math.min(5, Math.hypot(x - ax, y - ay) / 2, Math.hypot(bx - x, by - y) / 2);
            d += ` L${x + Math.sign(ax - x) * r},${y + Math.sign(ay - y) * r} Q${x},${y} ${x + Math.sign(bx - x) * r},${y + Math.sign(by - y) * r}`;
        }
        const end = p[p.length - 1];
        return `${d} L${end[0]},${end[1]}`;
    }

    function layout(steps) {
        const { cols, cell } = place(steps);
        const edges = plan(steps, cols, cell);
        const { lanes, channels } = reserve(edges, cell);
        const gy = channels.reduce((max, l) => Math.max(max, 14 + (l.length - 1) * CHANNEL_STEP), GY);   // reduce ข้ามช่องว่างในอาร์เรย์
        const xs = [];
        for (let c = 0, x = PAD; c < cols.length; c++) {
            xs[c] = x;
            x += W + Math.max(GX, LANE_START + ((lanes[c]?.length || 1) - 1) * LANE_STEP + LANE_END);
        }
        const rows = Math.max(1, ...Array.from(cols, c => c?.length || 0));   // Array.from: คอลัมน์ว่างไม่ทำให้ได้ NaN
        const pos = new Map();
        cell.forEach(({ c, r }, id) => pos.set(id, { x: xs[c], y: PAD + r * (H + gy) }));
        const channelY = (row, id) => PAD + row * (H + gy) + H + 7 + channels[row].indexOf(id) * CHANNEL_STEP;
        const width = (xs[cols.length - 1] ?? PAD) + W + PAD;
        // ช่องอ้อมใต้แถวล่างสุดต้องอยู่ในกรอบผังด้วย
        const height = edges.filter(e => e.blocked).reduce((max, e) => Math.max(max, channelY(e.row, e.b) + CHANNEL_STEP), PAD * 2 + rows * (H + gy) - gy);

        // กล่องสองกล่องแถวเดียวกันที่ต่างมีเส้นของตัวเอง → แยกจุดออก (ล่าง) กับจุดเข้า (บน) ไม่ให้เส้นแนวนอนทับกัน
        const split = new Set();
        edges.forEach(e => {
            const gap = e.blocked ? e.from.c : e.to.c - 1;
            edges.forEach(o => {
                if (o.b === e.b || o.to.r !== e.from.r || o.to.c !== gap + 1) return;   // เส้นออกของ e วิ่งถึงช่องว่างเดียวกับที่ o เลี้ยวเข้า
                if (edges.some(x => x.b === o.b && x.a !== e.a)) { split.add('out:' + e.a); split.add('in:' + o.b); }
            });
        });
        const laneX = (c, id) => xs[c] + W + LANE_START + lanes[c].indexOf(id) * LANE_STEP;

        const paths = edges.map(e => {
            const from = pos.get(e.a), to = pos.get(e.b);
            const y1 = from.y + H / 2 + (split.has('out:' + e.a) ? PORT : 0);
            const y2 = to.y + H / 2 - (split.has('in:' + e.b) ? PORT : 0);
            const start = [from.x + W, y1], end = [to.x - 6, y2], last = laneX(e.to.c - 1, e.b);
            if (!e.blocked) return { a: e.a, b: e.b, d: toPath(y1 === y2 ? [start, end] : [start, [last, y1], [last, y2], end]) };
            const first = laneX(e.from.c, e.b), cy = channelY(e.row, e.b);
            return { a: e.a, b: e.b, d: toPath([start, [first, y1], [first, cy], [last, cy], [last, y2], end]) };
        });
        return { pos, W, H, width, height, paths };
    }

    window.WfLines = { layout };
})();
