// หน้าตรวจ: ปุ่ม "ผ่านทุกรูป" และ "ลบรูปทั้งหมด" (ข้อมูล/การวาดหน้าใช้ของ fitness-admin.js ผ่าน ctx)
(() => {
    const $ = id => document.getElementById(id);

    // แถบปุ่มใต้ผลการตรวจ — เฉพาะผู้มีสิทธิ์ตรวจ และเฉพาะระบบใหม่
    function bar({ slots, legacy, canReview }) {
        if (legacy || !canReview) return '';
        const waiting = slots.filter(s => !s.review_flag).length;
        const bad = slots.filter(s => s.review_flag === 'bad').length;
        const note = !slots.length ? 'ยังไม่มีรูปในแบบฟอร์มนี้'
            : `ทั้งหมด ${slots.length} รูป · ยังไม่ตรวจ ${waiting} · ไม่ผ่าน ${bad}${bad ? ' (ไม่นำไปทำรายงาน)' : ''}`;
        return `<div class="fa-bulk">
            <button type="button" class="fa-btn fa-pass-all" data-pass-all ${waiting ? '' : 'disabled'} title="ติ๊กผ่านเฉพาะรูปที่ยังไม่ตรวจ รูปที่ไม่ผ่านคงเดิม">✓ ผ่านทุกรูป</button>
            <button type="button" class="fa-photo-delete" data-delete-all ${slots.length ? '' : 'disabled'}>🗑 ลบรูปทั้งหมด</button>
            <small>${note}</small>
        </div>`;
    }

    // ล็อกหน้าต่างระหว่างทำรายการ และคงสิ่งที่พิมพ์/เลือกค้างไว้เมื่อวาดหน้าใหม่
    function freeze(ctx) {
        const form = ctx.detail().form;
        const note = $('faReviewNote')?.value, bill = $('faBillAmount')?.value;
        const picked = document.querySelector('input[name="faReview"]:checked')?.value;
        const keepNote = note !== undefined && note !== String(form.review_note || '');
        const keepBill = bill !== undefined && bill !== String(form.bill_amount ? Number(form.bill_amount) : '');
        const keepPick = picked && picked !== form.review_status;
        const controls = [...$('faDetail').querySelectorAll('button,input,textarea,select')].map(el => [el, el.disabled]);
        controls.forEach(([el]) => { el.disabled = true; });
        return {
            redraw() {
                ctx.redraw();
                if (keepNote && $('faReviewNote')) $('faReviewNote').value = note;
                if (keepBill && $('faBillAmount')) $('faBillAmount').value = bill;
                if (keepPick) { const radio = document.querySelector(`input[name="faReview"][value="${picked}"]`); if (radio) radio.checked = true; }
            },
            release() { controls.forEach(([el, disabled]) => { if (el.isConnected) el.disabled = disabled; }); }
        };
    }

    async function passAll(button, ctx) {
        const { form, slots } = ctx.detail();
        const waiting = slots.filter(s => !s.review_flag), bad = slots.filter(s => s.review_flag === 'bad').length;
        if (!waiting.length) return;
        if (!confirm(`ติ๊ก "ผ่าน" รูปที่ยังไม่ตรวจ ${waiting.length} รูป ของ ${form.fullname}?${bad ? `\nรูปที่ติ๊ก "ไม่ผ่าน" ไว้ ${bad} รูป จะคงเดิม และไม่ถูกนำไปทำรายงาน` : ''}`)) return;
        const lock = freeze(ctx);
        button.textContent = 'กำลังบันทึก…';
        try {
            const result = await ctx.request(`/forms/${form.id}/pass-all`, { method: 'PUT', body: JSON.stringify({ photos: waiting.map(s => ({ slot: s.slot, stamp: s.stamp })) }) });
            waiting.filter(s => result.passed.includes(s.slot)).forEach(s => { s.review_flag = 'ok'; });
            ctx.applyCompanion(form, result.companion);
            lock.redraw();
            const skipped = waiting.length - result.passed.length;
            ctx.toast(skipped ? `ผ่านแล้ว ${result.passed.length} รูป · ${skipped} รูปเปลี่ยนระหว่างตรวจ กรุณาเปิดรายการใหม่` : `ติ๊กผ่านแล้ว ${result.passed.length} รูป${result.companion?.created ? ' และสร้างฟอร์ม 15 ครั้งแล้ว' : ''}`, Boolean(skipped));
            ctx.load();
        } catch (error) { ctx.toast(error.message, true); }
        finally { lock.release(); if (button.isConnected) button.textContent = '✓ ผ่านทุกรูป'; }
    }

    async function deleteAll(button, ctx) {
        const { form, slots } = ctx.detail();
        if (!slots.length) return;
        const id = form.id, seen = slots.map(s => `${s.slot}:${s.stamp}`).join(',');
        const lock = freeze(ctx);
        button.textContent = 'กำลังตรวจ…'; button.setAttribute('aria-busy', 'true');
        let deleted = false;
        try {
            const preview = await ctx.request(`/forms/${id}/images-delete-preview?seen=${encodeURIComponent(seen)}`);
            const shared = preview.forms > 1 ? `\nรูปชุดนี้ใช้ร่วมกับอีก ${preview.forms - 1} แบบฟอร์ม และจะถูกลบจากแบบฟอร์มนั้นด้วย` : '';
            if (!confirm(`ลบรูปทั้งหมด ${preview.photos} รูป ของ ${form.fullname}? (รวมใบเสร็จ ไม่รวมลายเซ็น)${shared}\nไฟล์จะถูกย้ายลงถังขยะ Google Drive และผลตรวจจะกลับเป็นรอตรวจ`)) return;
            button.textContent = 'กำลังลบ…';
            const result = await ctx.request(`/forms/${id}/images`, { method: 'DELETE', body: JSON.stringify({ seen, fingerprint: preview.fingerprint }) });
            deleted = true;
            const gone = new Set(result.removedSlots.filter(r => Number(r.formId) === Number(id)).map(r => Number(r.slot)));
            ctx.detail().slots = ctx.detail().slots.filter(s => !gone.has(s.slot));
            Object.assign(form, { review_status: 'pending', complete: false, completed_at: '', companion_id: null, companion_reason: '' });
            ctx.forget(result.affectedForms);
            const fresh = await ctx.request('/forms/' + id);
            if (ctx.detail().form.id === id) ctx.replace(fresh);
            lock.redraw(); ctx.load();
            ctx.toast(`ลบรูปแล้ว ${result.removedPhotos} รูป และย้ายไฟล์ลงถังขยะ Drive แล้ว${result.driveMissing ? ` (ไม่พบไฟล์เดิมบน Drive ${result.driveMissing} รูป)` : ''}`);
        } catch (error) {
            if (deleted) { lock.redraw(); ctx.load(); }
            ctx.toast(deleted ? 'ลบรูปสำเร็จแล้ว แต่โหลดข้อมูลล่าสุดไม่ได้ กรุณารีเฟรช' : error.message, true);
        } finally {
            lock.release();
            if (button.isConnected) { button.textContent = '🗑 ลบรูปทั้งหมด'; button.removeAttribute('aria-busy'); }
        }
    }

    window.FitnessBulk = { bar, passAll, deleteAll };
})();
