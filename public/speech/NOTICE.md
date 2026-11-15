# Bộ tổng hợp giọng tiếng Việt

Trang `engine.html` và chương trình `engine.js` chạy bộ tổng hợp sanoTTS độc lập và trả về mẫu âm thanh qua `postMessage`. `engine.js` được phân phối theo GPL-3.0-or-later. Xem [nội dung giấy phép](COPYING).

- Runtime WebAssembly và JavaScript lấy nguyên bản từ [sanotts-web 0.3.0](https://registry.npmjs.org/sanotts-web/-/sanotts-web-0.3.0.tgz). Mã nguồn và hướng dẫn build có trong [sanoTTS của Ampixa](https://github.com/Ampixa/sanoTTS), bao gồm thư mục `npmpkg/` và bộ phát âm eSpeak NG.
- Trọng số `vietnamese` lấy nguyên bản từ [bộ model sanoTTS](https://huggingface.co/ampixa/sanoTTS/tree/86f37c79a89ec308434485e8846ffe66068c4a56/web/voices/vietnamese). Giọng được huấn luyện từ mô hình Piper [vais1000](https://huggingface.co/rhasspy/piper-voices/blob/main/vi/vi_VN/vais1000/medium/MODEL_CARD), dựa trên bộ dữ liệu VAIS-1000 (CC BY 4.0).
