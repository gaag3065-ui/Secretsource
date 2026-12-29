// หน้าต่างเลือก "เคสใหม่" หรือ "เคสต่อเนื่อง (อาการเดิม)" — ใช้ทั้งหน้าพนักงานและหน้าบันทึกเปิดเคสของ GA
// askCaseChoice(options) → null (ปิด/ยกเลิก) | { mode: 'new' } | { mode: 'continue', caseId }
(() => {
    const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const text = value => { const s = String(value ?? '').trim(); return s && s !== '-' ? s : ''; };

    window.askCaseChoice = ({ title, intro = '', newText, continueText, confirmText = 'ตกลง', cases = [], preselect = null }) => new Promise(resolve => {
        document.getElementById('caseChoice')?.remove();
        const dialog = document.createElement('dialog');
        dialog.id = 'caseChoice';
        dialog.className = 'case-choice';
        const picked = preselect?.mode === 'continue' && cases.some(c => String(c.caseId) === String(preselect.caseId)) ? String(preselect.caseId) : '';
        const mode = picked ? 'continue' : preselect?.mode === 'new' ? 'new' : '';
        dialog.innerHTML = `<form method="dialog" novalidate>
            <h3>${esc(title)}</h3>${intro ? `<p>${esc(intro)}</p>` : ''}
            <label class="case-choice-mode"><input type="radio" name="caseMode" value="new"${mode === 'new' ? ' checked' : ''}><span>${esc(newText)}</span></label>
            <label class="case-choice-mode"><input type="radio" name="caseMode" value="continue"${mode === 'continue' ? ' checked' : ''}><span>${esc(continueText)}</span></label>
            <fieldset class="case-choice-list" hidden><legend>เป็นเคสต่อเนื่องจากเคสไหน</legend>
                ${cases.map(c => `<label class="case-choice-item"><input type="radio" name="caseId" value="${esc(c.caseId)}"${String(c.caseId) === picked ? ' checked' : ''}>
                    <span><b>เคส #${esc(c.caseId)}</b><small>${esc([text(c.date), text(c.hospital), text(c.symptoms)].filter(Boolean).join(' · ') || 'ไม่มีรายละเอียด')}</small>${text(c.status) ? `<small>${esc(c.status)}</small>` : ''}${c.warn ? `<small class="case-choice-warn">${esc(c.warn)}</small>` : ''}</span></label>`).join('')}
            </fieldset>
            <div class="case-choice-actions"><button type="button" data-choice-cancel>ยกเลิก</button><button type="submit" data-choice-ok disabled>${esc(confirmText)}</button></div>
        </form>`;
        const form = dialog.querySelector('form'), list = dialog.querySelector('.case-choice-list'), ok = dialog.querySelector('[data-choice-ok]');
        const value = () => {
            const chosen = form.querySelector('[name=caseMode]:checked')?.value;
            if (chosen === 'new') return { mode: 'new' };
            const caseId = form.querySelector('[name=caseId]:checked')?.value;
            return chosen === 'continue' && caseId ? { mode: 'continue', caseId } : null;
        };
        const sync = () => { list.hidden = form.querySelector('[name=caseMode]:checked')?.value !== 'continue'; ok.disabled = !value(); };
        let result = null;
        const close = () => { if (dialog.open) dialog.close(); };
        form.addEventListener('change', event => { event.stopPropagation(); sync(); });
        // คลิกในหน้าต่างต้องไม่หลุดไปปิดแผง/พับการ์ดด้านหลัง
        dialog.addEventListener('click', event => { event.stopPropagation(); if (event.target.closest('[data-choice-cancel]')) close(); });
        form.addEventListener('submit', event => { event.preventDefault(); event.stopPropagation(); result = value(); if (result) close(); });
        dialog.addEventListener('close', () => { dialog.remove(); resolve(result); });
        document.body.append(dialog);
        sync();
        dialog.showModal();
    });
})();
