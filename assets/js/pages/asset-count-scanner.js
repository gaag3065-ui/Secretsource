// กล้องสแกนต่อเนื่อง: เปิดค้างไว้ เดินสแกนได้หลายชิ้น · รหัสเดิมภายใน 4 วินาทีไม่ส่งซ้ำ
window.AssetScanner = (() => {
    const FORMATS = ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'data_matrix'];
    let stream = null, timer = null, session = 0, last = { code: '', at: 0 };
    const supported = () => Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia && 'BarcodeDetector' in window);

    function stop() {
        session += 1;
        window.clearTimeout(timer);
        stream?.getTracks().forEach(track => track.stop());
        stream = null;
    }

    async function start(video, onCode) {
        stop();
        const mine = session;
        const available = await window.BarcodeDetector.getSupportedFormats();
        const formats = FORMATS.filter(f => available.includes(f));
        const detector = new window.BarcodeDetector(formats.length ? { formats } : undefined);
        const opened = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } });
        if (mine !== session) { opened.getTracks().forEach(track => track.stop()); return; }   // ถูกปิดระหว่างรอสิทธิ์
        stream = opened;
        video.srcObject = stream;
        await video.play();
        const frame = async () => {
            if (mine !== session) return;
            try {
                const code = String((await detector.detect(video))?.[0]?.rawValue || '').trim();
                if (code && (code !== last.code || Date.now() - last.at > 4000)) {
                    last = { code, at: Date.now() };
                    navigator.vibrate?.(80);
                    await onCode(code);
                }
            } catch (error) {
                console.warn('scan frame:', error.message);
            }
            if (mine === session) timer = window.setTimeout(frame, 300);
        };
        frame();
    }

    return { supported, start, stop };
})();
