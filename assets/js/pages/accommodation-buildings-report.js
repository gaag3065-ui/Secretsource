// สรุปรายตึก — รายงาน Excel สำหรับแผนกบัญชี
//   แท็บ: สรุป · รายเดือน · รายยูนิต · พนักงานรายห้อง · รายการบิล · รอตรวจชื่อ · ยกเลิกเช่า (สองแท็บหลังมีเมื่อมีข้อมูล)
(() => {
    const M = window.AccBuildingsModel;
    const CONTRACTED = 'ทำสัญญาแล้ว';
    const GROUPS = [['สาธารณูปโภค', ['water', 'electric', 'gas']], ['ค่าบริการ / อื่นๆ', ['common', 'other', 'aircon']]];
    const TYPES = GROUPS.flatMap(g => g[1]);
    const LABEL = Object.fromEntries(M.BILLS.map(([type, label]) => [type, label]));
    const cell = s => v => ({ v: v ?? '', s });
    const text = cell('text'), mid = cell('mid'), cat = cell('cat'), sub = cell('subLabel'), tot = cell('totalLabel');
    const round = v => Math.round((v || 0) * 100) / 100;
    const money = v => ({ v: round(v), s: 'money' }), subMoney = v => ({ v: round(v), s: 'subMoney' }), totMoney = v => ({ v: round(v), s: 'totalMoney' });
    const int = v => ({ v, s: 'int' });
    const orDash = v => (v === undefined || v === null ? mid('–') : money(v));
    const sum = (list, f) => round(list.reduce((n, x) => n + (f(x) || 0), 0));
    const title = (name, note) => [[cell('title')(name)], [cell('note')(note)]];
    const head = (list, s = 'head') => list.map(cell(s));
    const nameOf = e => e.name || e.englishName || '-';
    const idOf = e => e.employeeId || e.centralId || '-';
    const rentOf = u => (u.status === CONTRACTED ? u.rent || 0 : null);
    const flat = buildings => buildings.flatMap(b => b.units.map(u => ({ b, u })));

    function summarySheet(model, today) {
        const t = model.totals, units = flat(model.buildings);
        const bill = type => sum(units, ({ u }) => u.bills[type]?.amount);
        const count = type => units.filter(({ u }) => u.bills[type]).length;
        const billsAll = sum(TYPES, bill), grand = round(t.rent + billsAll);
        const pct = v => ({ v: grand ? v / grand : 0, s: 'pct' });
        const rows = [...title('สรุปค่าใช้จ่ายบ้านพักพนักงาน', `ข้อมูล ณ ${today} · หน่วย: LKR · ค่าเช่า 1 เดือน + บิลงวดล่าสุดของแต่ละยูนิตที่ตั้งเบิกแล้ว`), [],
            head(['หมวด', 'รายการ', 'จำนวนยูนิต', 'ยอดเงิน (LKR)', 'สัดส่วน'])];
        const merges = ['A1:E1', 'A2:E2'];
        const block = (name, lines, label) => {
            const from = rows.length + 1, total = sum(lines, l => l[2]);
            lines.forEach(([item, units_, amount], i) => rows.push([cat(i ? '' : name), text(item), int(units_), money(amount), pct(amount)]));
            rows.push([cat(''), sub(label), sub(''), subMoney(total), { v: grand ? total / grand : 0, s: 'subPct' }]);
            merges.push(`A${from}:A${rows.length}`);
        };
        block('ค่าเช่า', [['ค่าเช่าต่อเดือน (ยูนิตที่ทำสัญญาแล้ว)', t.contracted, t.rent]], 'รวมค่าเช่า');
        for (const [name, types] of GROUPS) block(name, types.map(type => [LABEL[type], count(type), bill(type)]), `รวม${name}`);
        rows.push([tot('รวมทั้งสิ้น'), tot(''), tot(''), totMoney(grand), { v: grand ? 1 : 0, s: 'totalPct' }]);
        merges.push(`A${rows.length}:C${rows.length}`);
        rows.push([], head(['ข้อมูลประกอบ', '', 'จำนวน']));
        merges.push(`A${rows.length}:B${rows.length}`);
        for (const [label, value] of [['ตึกทั้งหมด', t.buildings], ['ยูนิตทั้งหมด', t.units], ['ยูนิตที่ทำสัญญาแล้ว', t.contracted], ['ห้องว่าง', t.vacant], ['ยูนิตรอตรวจ (ยูนิตใน DataBase ไม่ตรงทะเบียน)', t.review], ['จำนวนพนักงานในตึกตามทะเบียน', t.employees]]) {
            rows.push([text(label), text(''), int(value)]);
            merges.push(`A${rows.length}:B${rows.length}`);
        }
        return { name: 'สรุป', widths: [22, 44, 14, 20, 12], rows, merges };
    }

    // หลังบ้านส่งบิลรายเดือนแค่ 3 เดือนก่อนหน้าถึงเดือนถัดไป แต่ค่าล้างแอร์ส่งมาทุกปี — ตัดให้เป็นช่วงเดียวกัน ไม่ให้เดือนเก่าดูเหมือนไม่มีค่าน้ำค่าไฟ
    function inWindow(model) {
        if (!model.month) return { records: model.records, range: '' };
        const [y, m] = model.month.split('-').map(Number), shift = n => new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
        const from = shift(-3), to = shift(1), name = p => M.periodText({ period: p, to: p });
        return { records: model.records.filter(r => { const p = String(r.period).slice(0, 7); return p >= from && p <= to; }), range: ` · งวด ${name(from)} – ${name(to)}` };
    }
    const SCOPE = 'รวมค่าแก๊สที่จ่ายแล้ว และบิลของยูนิตที่ยกเลิกเช่า (ยอดจึงอาจไม่เท่าแท็บสรุป)';

    // ยอดตามงวดของบิลที่ตั้งเบิกแล้ว — รวมยูนิตที่ยกเลิกแล้วด้วยเพราะเป็นเงินที่เกิดจริง
    function monthSheet(model, today) {
        const { records, range } = inWindow(model);
        const list = records.map(r => ({ ...r, month: String(r.period).slice(0, 7), type: M.billType(r), value: M.amountOf(r.amount) })).filter(r => r.type && r.month);
        const months = [...new Set(list.map(r => r.month))].sort();
        const n = months.length + 3;
        const amounts = (pick, make) => [...months.map(m => make(sum(list.filter(r => r.month === m && pick(r)), r => r.value))), make(sum(list.filter(pick), r => r.value))];
        const header = (a, b) => head([a, b, ...months.map(m => M.periodText({ period: m, to: m })), 'รวม']);
        const rows = [...title('ค่าใช้จ่ายรายเดือน (ตามงวดบิล)', `ข้อมูล ณ ${today} · หน่วย: LKR${range} · บิลที่ตั้งเบิกแล้ว ไม่รวมค่าเช่า · ${SCOPE}`), [], header('หมวด', 'รายการ')];
        const merges = [], last = M.colName(n - 1);
        merges.push(`A1:${last}1`, `A2:${last}2`);
        for (const [name, types] of GROUPS) {
            const from = rows.length + 1;
            types.forEach((type, i) => rows.push([cat(i ? '' : name), text(LABEL[type]), ...amounts(r => r.type === type, money)]));
            rows.push([cat(''), sub(`รวม${name}`), ...amounts(r => types.includes(r.type), subMoney)]);
            merges.push(`A${from}:A${rows.length}`);
        }
        rows.push([tot('รวมทั้งสิ้น'), tot(''), ...amounts(() => true, totMoney)]);
        merges.push(`A${rows.length}:B${rows.length}`);
        rows.push([], header('ตึก', 'ยูนิต'));
        const nos = [...new Set(list.map(r => r.no))].map(no => ({ no, room: model.roomOf(no) }))
            .sort((a, b) => a.room.project.localeCompare(b.room.project, 'th', { numeric: true }) || String(a.room.unit).localeCompare(String(b.room.unit), 'th', { numeric: true }));
        for (const { no, room } of nos) rows.push([text(room.project), text(room.unit), ...amounts(r => r.no === no, money)]);
        rows.push([tot('รวมทุกยูนิต'), tot(''), ...amounts(() => true, totMoney)]);
        merges.push(`A${rows.length}:B${rows.length}`);
        return { name: 'รายเดือน', widths: [28, 24, ...months.map(() => 16), 18], rows, merges, freeze: [4, 2] };
    }

    function unitSheet(buildings, today) {
        const top = ['ลำดับ', 'ตึก', 'ยูนิต', 'สถานะ', 'พนักงาน (คน)', 'ค่าเช่า / เดือน', 'สาธารณูปโภค', '', '', 'ค่าบริการ / อื่นๆ', '', '', 'รวมบิล', 'รวมทั้งสิ้น', 'งวดบิล'];
        const second = ['', '', '', '', '', '', ...TYPES.map(t => LABEL[t]), '', '', ''];
        const rows = [...title('ค่าใช้จ่ายรายยูนิต', `ข้อมูล ณ ${today} · หน่วย: LKR · – = ยังไม่มีบิลมา / ยังไม่ทำสัญญา · แถวรวมไม่เปลี่ยนตามตัวกรอง`), head(top), head(second)];
        const merges = ['A1:O1', 'A2:O2', 'G3:I3', 'J3:L3', ...['A', 'B', 'C', 'D', 'E', 'F', 'M', 'N', 'O'].map(c => `${c}3:${c}4`)];
        const units = flat(buildings);
        units.forEach(({ b, u }, i) => {
            const periods = TYPES.filter(t => u.bills[t]).map(t => `${LABEL[t]} ${M.periodText(u.bills[t])}`);
            rows.push([mid(i + 1), text(b.name), mid(u.unit), mid(u.status), int(u.people.length), orDash(rentOf(u)), ...TYPES.map(t => orDash(u.bills[t]?.amount)),
                money(M.billTotal(u.bills)), subMoney((rentOf(u) || 0) + M.billTotal(u.bills)), text(periods.join('\n'))]);
        });
        const lastData = rows.length;
        rows.push([]);
        rows.push([tot('รวมทั้งหมด'), tot(''), tot(''), tot(''), { v: sum(units, x => x.u.people.length), s: 'totalInt' }, totMoney(sum(units, x => rentOf(x.u))),
            ...TYPES.map(t => totMoney(sum(units, x => x.u.bills[t]?.amount))), totMoney(sum(units, x => M.billTotal(x.u.bills))),
            totMoney(sum(units, x => (rentOf(x.u) || 0) + M.billTotal(x.u.bills))), tot('')]);
        merges.push(`A${rows.length}:D${rows.length}`);
        return { name: 'รายยูนิต', widths: [8, 30, 10, 16, 12, 17, 14, 14, 12, 14, 14, 13, 17, 18, 26], rows, merges, freeze: [4, 3], filter: [3, lastData - 1] };
    }

    // ชื่อคนละบรรทัด ตัวเลขของยูนิตรวมช่องครอบทุกคนในห้อง (ยอดจึงไม่ถูกนับซ้ำ)
    function peopleSheet(buildings, today) {
        const rows = [...title('พนักงานรายห้อง', `ข้อมูล ณ ${today} · หน่วย: LKR · ยอดเงินเป็นของทั้งยูนิต (ไม่ได้หารต่อคน)`), [],
            head(['ตึก', 'ยูนิต', 'ลำดับ', 'รหัสพนักงาน', 'ชื่อ - สกุล', 'ชื่อเล่น', 'บริษัท', 'ค่าเช่า / เดือน', 'รวมบิล', 'รวมทั้งสิ้น'])];
        const merges = ['A1:J1', 'A2:J2'];
        let no = 0;
        for (const { b, u } of flat(buildings)) {
            const from = rows.length + 1, people = u.people.length ? u.people : [null];
            const figures = [orDash(rentOf(u)), money(M.billTotal(u.bills)), subMoney((rentOf(u) || 0) + M.billTotal(u.bills))];
            people.forEach((e, i) => rows.push([text(i ? '' : b.name), mid(i ? '' : u.unit),
                ...(e ? [mid(++no), mid(idOf(e)), text(nameOf(e)), mid(e.nickname), mid(e.company)] : [mid('–'), mid('–'), text(u.pending.length ? `รอตรวจชื่อ ${u.pending.length} คน (ดูแท็บรอตรวจชื่อ)` : 'ไม่มีพนักงาน'), mid(''), mid('')]),
                ...(i ? [text(''), text(''), text('')] : figures)]));
            if (rows.length > from) for (const c of ['A', 'B', 'H', 'I', 'J']) merges.push(`${c}${from}:${c}${rows.length}`);
        }
        return { name: 'พนักงานรายห้อง', widths: [30, 10, 8, 18, 34, 12, 16, 17, 16, 18], rows, merges, freeze: [4, 2] };
    }

    function billSheet(model, today) {
        const { records, range } = inWindow(model);
        const list = records.filter(r => M.billType(r)).map(r => ({ r, room: model.roomOf(r.no) }))
            .sort((a, b) => a.room.project.localeCompare(b.room.project, 'th', { numeric: true }) || String(a.room.unit).localeCompare(String(b.room.unit), 'th', { numeric: true }) || String(a.r.period).localeCompare(String(b.r.period)));
        const rows = [...title('รายการบิลที่ตั้งเบิกแล้ว', `ข้อมูล ณ ${today} · หน่วย: LKR${range} · ${SCOPE} · แถวรวมไม่เปลี่ยนตามตัวกรอง`), [], head(['ตึก', 'ยูนิต', 'หมวด', 'รายการ', 'งวด', 'สถานะ', 'ยอดเงิน (LKR)'])];
        for (const { r, room } of list) rows.push([text(room.project), mid(room.unit), text(LABEL[M.billType(r)]), text(r.note), mid(M.periodText({ period: r.period, to: r.period })), mid(r.status), money(M.amountOf(r.amount))]);
        const lastData = rows.length;
        rows.push([]);   // เว้นแถว ไม่ให้ Excel ดึงแถวรวมไปเรียง/กรองด้วย
        rows.push([tot(`รวม ${list.length} รายการ`), tot(''), tot(''), tot(''), tot(''), tot(''), totMoney(sum(list, x => M.amountOf(x.r.amount)))]);
        return { name: 'รายการบิล', widths: [30, 10, 16, 46, 14, 20, 18], rows, merges: ['A1:G1', 'A2:G2', `A${rows.length}:F${rows.length}`], freeze: [4, 2], filter: [3, lastData - 1] };
    }

    // หนึ่งคนหนึ่งบรรทัด แม้จะอาจอยู่ได้หลายยูนิตในตึกเดียวกัน
    function pendingSheet(buildings, today) {
        const found = new Map();
        for (const { b, u } of flat(buildings)) for (const e of u.pending) {
            const key = [b.key, idOf(e), nameOf(e)].join('|');
            (found.get(key) || found.set(key, { e, building: b.name, units: [] }).get(key)).units.push(u.unit);
        }
        if (!found.size) return null;
        const rows = [...title('พนักงานรอตรวจชื่อ / ยูนิต', `ข้อมูล ณ ${today} · DataBase ลงชื่อที่พักไว้ แต่ยูนิตไม่ตรงกับทะเบียน`), [],
            head(['ลำดับ', 'รหัสพนักงาน', 'ชื่อ - สกุล', 'ชื่อเล่น', 'บริษัท', 'ตึก', 'ยูนิตที่อาจอยู่', 'DataBase ลงไว้ว่า'])];
        [...found.values()].forEach(({ e, building, units }, i) => rows.push([mid(i + 1), mid(idOf(e)), text(nameOf(e)), mid(e.nickname), mid(e.company), text(building), mid(units.join(', ')), text([e.building, e.floor, e.room].filter(Boolean).join(' '))]));
        return { name: 'รอตรวจชื่อ', widths: [8, 18, 34, 12, 16, 28, 18, 36], rows, merges: ['A1:H1', 'A2:H2'], freeze: [4, 3], filter: [3, rows.length - 1] };
    }

    const cancelledSheet = list => ({
        name: 'ยกเลิกเช่า', freeze: [2, 1], filter: [1, list.length + 1], widths: [30, 10, 22, 18, 16, 36, 18],
        rows: [[cell('title')('ยูนิตที่ยกเลิกเช่าแล้ว (ไม่นับในยอดสรุป)')], head(['ตึก', 'ยูนิต', 'ประเภทห้อง', 'ค่าเช่า/เดือน (LKR)', 'วันที่ยกเลิก', 'หมายเหตุ', 'บันทึกโดย']),
            ...list.map(c => [text(c.project), mid(c.unit), text(c.type), money(c.rent), mid(c.date), text(c.note), text(c.by)])]
    });

    const sheets = (model, today) => [summarySheet(model, today), monthSheet(model, today), unitSheet(model.buildings, today), peopleSheet(model.buildings, today),
        billSheet(model, today), pendingSheet(model.buildings, today), model.cancelled.length ? cancelledSheet(model.cancelled) : null].filter(Boolean);
    function download(model, today) {
        const bytes = window.AccBuildingsXlsx.build(sheets(model, today));
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: `รายงานสรุปรายตึก ${today}.xlsx` });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    window.AccBuildingsReport = { sheets, download };
})();
