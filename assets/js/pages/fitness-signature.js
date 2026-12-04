// หน้าต่างแก้ลายเซ็นรับรองในหน้าตรวจ: วาดด้วยเมาส์/นิ้ว หรืออัปโหลดรูป → ส่งเป็น PNG ให้ผู้เรียกบันทึก
// ใช้: FitnessSignature.open({ name, shared, replacing, save: async dataUrl => {} })
window.FitnessSignature = (() => {
    const WIDTH = 800, HEIGHT = 400;
    const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

    function open({ name, shared, replacing, save }) {
        const dialog = Object.assign(document.createElement('dialog'), { id: 'faSignDialog', className: 'fa-sign-dialog' });
        dialog.innerHTML = `<div class="fa-sign-head"><h3>✍️ แก้ลายเซ็น · ${esc(name)}</h3><button type="button" class="fa-close" data-sign="cancel" aria-label="ปิด">×</button></div>
            <p>วาดด้วยเมาส์หรือนิ้วในกรอบ หรืออัปโหลดรูปลายเซ็น${shared ? ' · ลายเซ็นนี้ใช้ร่วมกันทั้งฟอร์มฟิตเนสและฟอร์ม 15 ครั้งที่สร้างจากฟิตเนส' : ''}</p>
            <canvas id="faSignCanvas" width="${WIDTH}" height="${HEIGHT}" aria-label="พื้นที่วาดลายเซ็น"></canvas>
            <p id="faSignMessage" class="fa-sign-message" role="status"></p>
            <div class="fa-sign-actions">
                <label class="fa-btn fa-btn-ghost">อัปโหลดรูป<input id="faSignFile" type="file" accept="image/jpeg,image/png,image/webp" hidden></label>
                <button type="button" class="fa-btn fa-btn-ghost" data-sign="clear">ล้าง</button>
                <span></span>
                <button type="button" class="fa-btn" data-sign="cancel">ยกเลิก</button>
                <button type="button" class="fa-btn fa-btn-primary" data-sign="save">บันทึกลายเซ็น</button>
            </div>`;
        document.body.append(dialog);

        const canvas = dialog.querySelector('canvas');
        const ctx = canvas.getContext('2d');
        const message = dialog.querySelector('#faSignMessage');
        const say = (text, isError = false) => { message.textContent = text; message.classList.toggle('is-error', isError); };
        let drawing = false, hasInk = false, busy = false;
        const clear = () => { ctx.clearRect(0, 0, WIDTH, HEIGHT); hasInk = false; say(''); };
        const close = () => { dialog.close(); dialog.remove(); };

        // พิกัดบนจอ → พิกัดจริงของผืนวาด (กรอบถูกย่อตามความกว้างจอ)
        const point = event => {
            const box = canvas.getBoundingClientRect();
            return { x: (event.clientX - box.left) * WIDTH / box.width, y: (event.clientY - box.top) * HEIGHT / box.height, scale: WIDTH / box.width };
        };
        canvas.addEventListener('pointerdown', event => {
            if (busy) return;
            const p = point(event);
            drawing = true;
            canvas.setPointerCapture(event.pointerId);
            Object.assign(ctx, { lineWidth: 2.4 * p.scale, lineCap: 'round', lineJoin: 'round', strokeStyle: '#10213a' });
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
        });
        canvas.addEventListener('pointermove', event => {
            if (!drawing) return;
            const p = point(event);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
            hasInk = true;
        });
        for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { drawing = false; });

        dialog.querySelector('#faSignFile').addEventListener('change', async event => {
            const file = event.target.files[0];
            event.target.value = '';
            if (!file || busy) return;
            try {
                const bitmap = await createImageBitmap(file);
                const scale = Math.min(1, WIDTH / bitmap.width, HEIGHT / bitmap.height);
                const w = bitmap.width * scale, h = bitmap.height * scale;
                clear();
                ctx.drawImage(bitmap, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h);
                bitmap.close();
                hasInk = true;
                say('ใส่รูปแล้ว — กด "บันทึกลายเซ็น" เพื่อยืนยัน');
            } catch { say('เปิดรูปนี้ไม่ได้ — ใช้ไฟล์ JPG, PNG หรือ WEBP', true); }
        });

        async function submit() {
            if (!hasInk) return say('วาดลายเซ็นหรือเลือกรูปก่อน', true);
            if (replacing && !confirm(`เปลี่ยนลายเซ็นของ ${name}?\nรูปลายเซ็นเดิมจะถูกย้ายไปถังขยะ Google Drive`)) return;
            busy = true;
            const controls = dialog.querySelectorAll('button, input');
            controls.forEach(node => { node.disabled = true; });
            say('กำลังบันทึกลายเซ็น…');
            try {
                await save(canvas.toDataURL('image/png'));
                close();
            } catch (error) {
                busy = false;
                controls.forEach(node => { node.disabled = false; });
                say(error.message, true);
            }
        }

        dialog.addEventListener('click', event => {
            const action = event.target.closest('[data-sign]')?.dataset.sign;
            if (action === 'cancel') close();
            if (action === 'clear') clear();
            if (action === 'save') submit();
        });
        // ปิดด้วยปุ่ม Esc: ระหว่างบันทึกห้ามปิด · ไม่ปิดเมื่อกดฉากหลัง กันลากเส้นเกินกรอบแล้วลายเซ็นหาย
        dialog.addEventListener('cancel', event => {
            if (event.target !== dialog) return;   // ยกเลิกหน้าต่างเลือกไฟล์ก็ส่ง cancel ลอยขึ้นมา — ไม่ใช่การปิดลายเซ็น
            event.preventDefault();
            if (!busy) close();
        });
        dialog.showModal();
    }

    return { open };
})();
