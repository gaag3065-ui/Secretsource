// สรุปรายตึก — คำนวณข้อมูล (ล้วนๆ ไม่แตะหน้าจอ): ยูนิตจากทะเบียน "ภาพรวมห้องพักทั้งหมด" · พนักงานจากไฟล์ DataBase · ยอดบิลที่ "ตั้งเบิกแล้ว" จากหน้าค่าใช้จ่าย
(() => {
    const CONTRACTED = 'ทำสัญญาแล้ว';
    const norm = v => String(v ?? '').normalize('NFKC').toLowerCase().replace(/[()\s]+/g, '');   // ต้องตรงกับหลังบ้าน (cancelled-units.js)
    const unitKey = (project, unit) => norm(project) + '|' + norm(unit);
    const buildingKey = name => String(name || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
    const amountOf = v => Number(String(v ?? '').replace(/,/g, '')) || 0;
    // หมวดบิลที่โชว์ในกล่อง — 4 หมวดแรกโชว์เสมอ (ไม่มี = "ยังไม่มีบิลมา") ค่าล้างแอร์/ค่าแก๊สโชว์เมื่อมีบิล
    const BILLS = [['water', 'ค่าน้ำ', true], ['electric', 'ค่าไฟ', true], ['common', 'ค่าส่วนกลาง', true], ['other', 'ค่าอื่นๆ', true], ['aircon', 'ค่าล้างแอร์', false], ['gas', 'ค่าแก๊ส', false]];
    const nameOf = r => String(r.note || '').trim() || (r.kind === 'internet' ? 'ค่าอินเทอร์เน็ต' : 'ค่าอื่นๆ');
    function billType(r) {
        if (r.cat === 'water' || r.cat === 'electric' || r.cat === 'gas') return r.cat;
        if (r.cat === 'aircon_pay') return 'aircon';
        if (/^other\d*$/.test(r.cat)) return /ส่วนกลาง/.test(r.note || '') ? 'common' : 'other';
        return '';
    }
    // บิลที่ตั้งเบิกแล้ว (ขั้น "ตั้งเบิกแล้ว" ขึ้นไป) · ค่าแก๊สไม่มีขั้นตั้งเบิก นับเมื่อบันทึกว่าจ่ายแล้ว
    function claimedRecords(rx) {
        const steps = rx.flowSteps || [];
        const flow = [...(rx.flow || []), ...(rx.records || []).filter(r => r.cat === 'aircon_pay')].filter(r => steps.indexOf(r.status) >= 2);
        const gas = (rx.gas || rx.records || []).filter(r => r.cat === 'gas' && r.status === 'จ่ายแล้ว' && amountOf(r.amount));
        return [...flow, ...gas];
    }
    // ยอดปัจจุบันของยูนิต = งวดล่าสุดที่ตั้งเบิกแล้วของแต่ละหมวด (หมวดเดียวกันหลายรายการในงวดเดียวกันรวมกัน)
    function unitBills(records) {
        const out = {};
        for (const r of records) {
            const type = billType(r); if (!type) continue;
            const cur = out[type];
            if (cur && cur.period > r.period) continue;
            if (!cur || r.period > cur.period) out[type] = { period: r.period, to: r.period, amount: 0, names: [] };
            out[type].amount += amountOf(r.amount);
            if (type === 'other' || type === 'common') out[type].names.push(nameOf(r));
        }
        return out;
    }
    function mergeBills(list) {
        const out = {};
        for (const bills of list) for (const [type, b] of Object.entries(bills)) {
            const cur = out[type] ||= { period: b.period, to: b.to, amount: 0, names: [] };
            if (b.period < cur.period) cur.period = b.period;
            if (b.to > cur.to) cur.to = b.to;
            cur.amount += b.amount; cur.names.push(...b.names);
        }
        return out;
    }
    const billTotal = bills => Math.round(Object.values(bills).reduce((n, b) => n + b.amount, 0) * 100) / 100;
    const monthText = p => {
        const m = /^(\d{4})-(\d{2})/.exec(String(p || '')); if (!m) return '';
        return new Date(Date.UTC(+m[1], +m[2] - 1, 1)).toLocaleDateString('th-TH', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    };
    const periodText = b => monthText(b.period) === monthText(b.to) ? monthText(b.to) : `${monthText(b.period)} – ${monthText(b.to)}`;

    function build(ro, rx, cancelledList) {
        const cancelled = new Map((cancelledList || []).map(c => [c.id || c.key, c]));
        const people = new Map();
        for (const e of ro.employeeDirectory || []) if (e.roomNo) (people.get(e.roomNo) || people.set(e.roomNo, []).get(e.roomNo)).push(e);
        const byNo = new Map();
        if (rx) for (const r of claimedRecords(rx)) (byNo.get(r.no) || byNo.set(r.no, []).get(r.no)).push(r);
        const rooms = ro.rooms || [];
        const gone = [...cancelled.values()].map(c => ({ ...c, source: 'manual', employees: [] }));
        const has = (key, no) => rooms.some(r => r.no === no && unitKey(r.project, r.unit) === key);
        // ยูนิตตรงกันด้วยลำดับ · ถ้าลำดับในทะเบียนถูกเลื่อน ใช้วันเริ่มสัญญาเดิมแทน (สัญญาใหม่ = ปล่อยเช่าใหม่ ต้องกลับมาแสดง)
        const entryFor = (room, key) => gone.find(g => g.source === 'manual' && g.key === key && g.no === room.no)
            || gone.find(g => g.source === 'manual' && g.key === key && !has(key, g.no) && String(g.start || '') === String(room.start || ''));
        const active = [];
        for (const room of rooms) {
            const key = unitKey(room.project, room.unit);
            const entry = entryFor(room, key);
            if (entry) { entry.employees.push(...(people.get(room.no) || [])); continue; }
            // "รอตรวจ" = DataBase ลงชื่อที่พักนี้ไว้ แต่ยูนิตไม่ตรงกับทะเบียน (หลังบ้านส่งมาใน room.review) — อาจอยู่ห้องนี้ จึงยังไม่นับว่าว่าง
            const unit = { ...room, key: key + '|' + room.no, people: people.get(room.no) || [], pending: (room.review || []).filter(x => x.kind === 'unit'), bills: unitBills(byNo.get(room.no) || []) };
            // สถานะในทะเบียนที่เขียนว่า "ยกเลิก…" = ยกเลิกไปแล้ว (แก้กลับได้ที่ทะเบียน)
            if (/ยกเลิก/.test(room.status || '')) gone.push({ id: unit.key, key, no: room.no, project: room.project, unit: room.unit, type: room.type, rent: room.rent, start: room.start, end: room.end, agent: room.agent, date: '', note: `สถานะในทะเบียน: ${room.status}`, by: '', source: 'register', employees: unit.people });
            else active.push(unit);
        }
        const groups = new Map();
        for (const u of active) (groups.get(buildingKey(u.project)) || groups.set(buildingKey(u.project), []).get(buildingKey(u.project))).push(u);
        const buildings = [...groups.entries()].map(([key, units]) => {
            units.sort((a, b) => String(a.unit).localeCompare(String(b.unit), 'th', { numeric: true }));
            const contracted = units.filter(u => u.status === CONTRACTED);
            const types = new Map(); units.forEach(u => types.set(u.type || 'ไม่ระบุประเภทห้อง', (types.get(u.type || 'ไม่ระบุประเภทห้อง') || 0) + 1));
            const bills = mergeBills(units.map(u => u.bills));
            const empty = contracted.filter(u => !u.people.length);
            return { key, name: units[0].project, units, contracted: contracted.length, vacant: empty.filter(u => !u.pending.length).length, review: empty.filter(u => u.pending.length).length,
                employees: units.reduce((n, u) => n + u.people.length, 0), rent: contracted.reduce((n, u) => n + (u.rent || 0), 0), types: [...types.entries()], bills, total: billTotal(bills) };
        }).sort((a, b) => a.name.localeCompare(b.name, 'th', { numeric: true }));
        const rooms_ = new Map(rooms.map(r => [r.no, { project: String(r.project || ''), unit: String(r.unit || '') }]));
        const roomOf = no => rooms_.get(no) || { project: `ลำดับ ${no}`, unit: '' };
        const sum = f => buildings.reduce((n, b) => n + f(b), 0);
        const employees = sum(b => b.employees);
        return { buildings, records: rx ? claimedRecords(rx) : [], month: rx?.month || '', roomOf, cancelled: gone.sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.project.localeCompare(b.project)),
            totals: { buildings: buildings.length, contractedBuildings: buildings.filter(b => b.contracted).length, units: sum(b => b.units.length), contracted: sum(b => b.contracted), vacant: sum(b => b.vacant), review: sum(b => b.review),
                employees, onWork: (ro.employeeDirectory || []).length, outside: (ro.employeeDirectory || []).filter(e => !e.roomNo).length, rent: sum(b => b.rent), bills: Math.round(sum(b => b.total) * 100) / 100 } };
    }
    // ชื่อคอลัมน์ Excel (0 = A)
    const colName = i => (i >= 26 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
    window.AccBuildingsModel = { build, unitKey, BILLS, billTotal, periodText, billType, amountOf, colName };
})();
