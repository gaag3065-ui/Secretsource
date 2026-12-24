// วงเงิน OPD หมด → ฟอร์มอัปเดตเคสพับช่องยอดเงินไว้ก่อน แล้วถามว่าเป็น "เคสต่อเนื่อง" (ใช้วงเงิน IPD ร่วม — มีปุ่มดาวน์โหลดใบยินยอม)
// หรือ "IPD ปกติ" (ไม่ต้องใช้ใบยินยอม) · ไฟล์แบบฟอร์มเป็นแบบกลาง ไม่มีข้อมูลส่วนบุคคล
(function () {
    const FORM_URL = 'ipd-opd-consent-form.pdf?v=20261110';
    const FORM_NAME = 'หนังสือยินยอมใช้วงเงิน OPD-IPD ร่วมกัน.pdf';
    window.openIpdShareConsentForm = function () {
        const link = document.createElement('a');
        link.href = FORM_URL;
        link.download = FORM_NAME;
        document.body.appendChild(link);
        link.click();
        link.remove();
    };

    // วงเงิน OPD คงเหลือจากชีตหมดแล้ว (ช่องว่าง / "-" = ไม่ทราบ ไม่ถือว่าหมด)
    // รูปแบบบัญชีของชีต: 0 แสดงเป็น " - " (มีช่องว่าง) และติดลบอยู่ในวงเล็บ
    window.isOpdLimitExhausted = function (value) {
        const raw = String(value ?? '');
        const text = raw.replace(/[,\s฿บาท]/g, '');
        if (text === '-') return raw !== '-';   // "-" เปล่าๆ = หลังบ้านใส่แทนช่องว่าง
        const number = /^\(.+\)$/.test(text) ? -Number(text.slice(1, -1)) : Number(text);
        return text !== '' && Number.isFinite(number) && number <= 0;
    };

    const byId = id => document.getElementById(id);

    // หายอดคงเหลือของพนักงานเจ้าของเคส: ใช้คนที่เลือกไว้ถ้าตรงกัน ไม่ตรง (ดูทุกคน/กรอง) ค้นใหม่จากรหัสประกัน
    async function findEmployee(code) {
        const selected = typeof selectedLimitEmployee !== 'undefined' ? selectedLimitEmployee?.employee : null;
        if (selected && String(selected.colC || '').trim() === code) return selected;
        const response = await window.authFetch(`${window.APP_CONFIG.API_BASE_URL}/api/search`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', gaSilent: true,
            body: JSON.stringify({ keyword: code })
        });
        const data = await response.json();
        if (!response.ok || !data.success) return null;
        return (data.employees || [data.employee]).find(item => String(item?.colC || '').trim() === code) || null;
    }

    // คำถามหนึ่งชุด (กล่องคำถาม + ช่องยอดเงินที่พับไว้) — ใช้ทั้งป๊อปอัปและแถวกรอกของหน้าค้นหาการรักษาต่อเนื่อง
    function createGate(box, targets) {
        let pending = false;    // true = แสดงคำถามแล้วแต่ยังไม่ได้เลือก
        let checking = false;   // true = ยังรอยอดวงเงินจากหลังบ้าน
        let sequence = 0;
        const part = name => box.querySelector(`[data-ipd-${name}]`);
        const fold = hidden => targets.forEach(el => el.classList.toggle('ipd-money-folded', hidden));

        function show(choice) {
            pending = !choice;
            fold(!choice);
            part('download-row').hidden = choice !== 'shared';
            box.querySelectorAll('[data-ipd-choice]').forEach(button => {
                const active = button.dataset.ipdChoice === choice;
                button.classList.toggle('is-active', active);
                button.setAttribute('aria-pressed', String(active));
            });
        }

        function reset() {
            box.hidden = true;
            show(null);
            pending = false;
            fold(false);
        }

        box.addEventListener('click', event => {
            event.stopPropagation();
            const choice = event.target.closest('[data-ipd-choice]');
            if (choice) show(choice.dataset.ipdChoice);
            else if (event.target.closest('[data-ipd-download]')) window.openIpdShareConsentForm();
        });

        return {
            async open(eventItem, code) {
                const current = ++sequence;
                checking = false;
                reset();
                if (!code || code === '-') return;
                checking = true;
                try {
                    const employee = await findEmployee(code);
                    if (current === sequence) checking = false;
                    if (current !== sequence || !employee || !window.isOpdLimitExhausted(employee.colBA)) return;
                    const note = part('note');
                    const used = typeof analyzeLimits === 'function' ? analyzeLimits(employee).sharedCase : null;
                    const elsewhere = used && String(used.caseId) !== String(eventItem.CaseIdNew);
                    note.hidden = !elsewhere;
                    note.textContent = elsewhere ? `⚠️ ใช้วงเงิน IPD ร่วมไปแล้วในเคส #${used.caseId} — ใช้ร่วมได้ครั้งเดียว` : '';
                    box.hidden = false;
                    show(null);
                } catch (error) {
                    if (current === sequence) checking = false;   // ตรวจไม่ได้ (ออฟไลน์/ไม่มีสิทธิ์ค้นหา) ไม่ขวางการบันทึก
                    console.error('IPD share choice:', error);
                }
            },
            // เรียกตอนกดบันทึก: ยังไม่เลือกชนิดเคส → เตือนและพาไปที่คำถาม
            confirmed() {
                if (checking) {
                    alert('กำลังตรวจยอดวงเงิน OPD อยู่ กรุณารอสักครู่แล้วกดบันทึกอีกครั้ง');
                    return false;
                }
                if (!pending) return true;
                alert('วงเงิน OPD หมดแล้ว กรุณาเลือกก่อนว่าเป็น "เคสต่อเนื่อง" หรือ "IPD ปกติ"');
                box.scrollIntoView({ block: 'center' });
                box.querySelector('[data-ipd-choice]').focus();
                return false;
            }
        };
    }

    const codeOf = eventItem => String(eventItem?.insuranceId || byId('hiddenInsuranceId')?.value || '').trim();
    let modalGate = null, modalBox = null;

    window.IpdShareChoice = {
        open(eventItem) {
            const box = byId('ocIpdShareChoice');
            if (!box) return;
            if (box !== modalBox) { modalBox = box; modalGate = createGate(box, [byId('ocMoneySection')]); }
            void modalGate.open(eventItem, codeOf(eventItem));
        },
        confirmed: () => modalGate ? modalGate.confirmed() : true,
        // แถวกรอกของหน้าค้นหาการรักษาต่อเนื่อง: คัดลอกกล่องคำถามจากป๊อปอัปมาวางหน้าช่องยอดเงิน
        attachToRow(row, eventItem) {
            const source = byId('ocIpdShareChoice');
            const money = [...row.querySelectorAll('td.continuity-money-value, td[data-label^="เรท"]')];
            if (!source || !money.length) return null;
            const box = source.cloneNode(true);
            [box, ...box.querySelectorAll('[id]')].forEach(el => el.removeAttribute('id'));
            box.querySelector('[data-ipd-download-row] p').textContent =
                'ดาวน์โหลดใบยินยอม ให้พนักงานเซ็น แล้วอัปโหลดในช่อง "ใบยินยอมใช้วงเงิน IPD ร่วม OPD" ของรายการนี้';
            const cell = document.createElement('td');
            cell.className = 'ipd-share-cell';
            cell.appendChild(box);
            money[0].before(cell);
            const gate = createGate(box, money);
            void gate.open(eventItem, codeOf(eventItem));
            return gate;
        }
    };
})();
