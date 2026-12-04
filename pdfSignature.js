const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const { PDFDocument, rgb } = require("pdf-lib");

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 30 * 1024 * 1024 },
});

// Đọc nhãn và vị trí bằng PDF.js
async function readPdfMarkers(pdfBuffer) {
  // pdfjs-dist hiện nay dùng ES Module, nên import động
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdfBuffer),
    useSystemFonts: true,
  });

  const pdf = await loadingTask.promise;
  const markers = [];

  const markerNames = [
    "{{P_KY_THUAT}}",
    "{{DDLD_DVCQ}}",
    "{{DD_P.KY_THUAT}}",
    "{{DD_DVCQ}}",
    "{{DD_DVSC}}",
  ];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const textContent = await page.getTextContent();

    for (const item of textContent.items) {
      if (!item.str) continue;

      for (const marker of markerNames) {
        const index = item.str.indexOf(marker);

        if (index === -1) continue;

        const transform = item.transform;

        // Phần văn bản đứng trước nhãn, ví dụ: "1.. "
        const prefix = item.str.substring(0, index);

        // Ước lượng chiều rộng phần prefix
        const prefixWidth =
          item.str.length > 0
            ? item.width * (prefix.length / item.str.length)
            : 0;

        // Vị trí bắt đầu chính xác hơn của nhãn
        const markerX = transform[4] + prefixWidth;
        const markerWidth = item.width - prefixWidth;

        const fontHeight =
          Math.hypot(transform[2], transform[3]) || item.height || 10;

        markers.push({
          marker,
          page: pageNumber,
          x: markerX,
          y: transform[5],
          width: markerWidth,
          height: fontHeight,
          text: item.str,
          prefix,
        });
      }
    }
  }

  await loadingTask.destroy();

  return markers;
}

// API 1: Đọc PDF và trả về danh sách nhãn + vị trí
router.post("/read-pdf", upload.single("pdf"), async (req, res) => {
  console.log("FILE:", req.file);
  console.log("BODY:", req.body);
  try {
    if (!req.file) {
      return res.status(400).json({
        message: "Bạn chưa chọn file PDF",
      });
    }

    const markers = await readPdfMarkers(req.file.buffer);

    res.json({
      totalMarkers: markers.length,
      markers,
    });
  } catch (error) {
    console.error("Lỗi đọc PDF:", error);

    res.status(500).json({
      message: error.message,
    });
  }
});

// API 2: Tự động chèn chữ ký theo nhãn
router.post("/sign-pdf", upload.single("pdf"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        message: "Bạn chưa chọn file PDF",
      });
    }

    const pdfBuffer = req.file.buffer;

    // 1. Đọc vị trí các nhãn
    const markers = await readPdfMarkers(pdfBuffer);

    console.log("Số nhãn tìm thấy:", markers.length);
    console.log("Danh sách nhãn:", markers);

    if (markers.length === 0) {
      return res.status(400).json({
        message: "Không tìm thấy nhãn chữ ký trong PDF",
      });
    }

    // 2. Khai báo ảnh tương ứng
    const signatureMap = {
      "{{P_KY_THUAT}}": "P_KY_THUAT.png",
      "{{DDLD_DVCQ}}": "DDLD_DVCQ.png",
      "{{DD_P.KY_THUAT}}": "DD_P_KY_THUAT.png",
      "{{DD_DVCQ}}": "DD_DVCQ.png",
      "{{DD_DVSC}}": "DD_DVSC.png",
    };

    const signatureDir = path.join(__dirname, "signatures");

    // 3. Kiểm tra tất cả ảnh trước khi xử lý
    const missingImages = [];

    for (const marker of markers) {
      const fileName = signatureMap[marker.marker];

      if (!fileName) {
        missingImages.push(`Chưa khai báo ảnh cho ${marker.marker}`);
        continue;
      }

      const imagePath = path.join(signatureDir, fileName);

      if (!fs.existsSync(imagePath)) {
        missingImages.push(fileName);
      }
    }

    if (missingImages.length > 0) {
      return res.status(400).json({
        message: "Thiếu ảnh chữ ký",
        missingImages,
        signatureDir,
      });
    }

    // 4. Mở PDF
    const pdfDoc = await PDFDocument.load(pdfBuffer);

    let insertedCount = 0;

    // 5. Chèn từng ảnh chữ ký
    for (const marker of markers) {
      const fileName = signatureMap[marker.marker];
      const imagePath = path.join(signatureDir, fileName);
      const imageBuffer = fs.readFileSync(imagePath);

      let image;

      if (/\.(jpg|jpeg)$/i.test(fileName)) {
        image = await pdfDoc.embedJpg(imageBuffer);
      } else {
        image = await pdfDoc.embedPng(imageBuffer);
      }

      const page = pdfDoc.getPage(marker.page - 1);

      // Vùng nhãn cần xóa
      page.drawRectangle({
        x: marker.x - (marker.prefix ? 10 : 2),
        y: marker.y - 3,
        width: marker.width + (marker.prefix ? 13 : 4),
        height: marker.height + 6,
        color: rgb(1, 1, 1),
        borderWidth: 0,
      });

      // Kích thước chữ ký
      const maxWidth = 110;
      const maxHeight = 28;

      // Giữ nguyên tỷ lệ ảnh
      const ratio = Math.min(maxWidth / image.width, maxHeight / image.height);

      const signatureWidth = image.width * ratio;
      const signatureHeight = image.height * ratio;

      // Đặt ảnh trong vùng chữ ký, không đè lên dòng hướng dẫn
      const signatureX = marker.x;
      const signatureY = marker.y - 12;

      // Chèn ảnh chữ ký
      page.drawImage(image, {
        x: signatureX,
        y: signatureY,
        width: signatureWidth,
        height: signatureHeight,
      });

      insertedCount++;

      console.log("Đã chèn chữ ký:", {
        marker: marker.marker,
        image: fileName,
        page: marker.page,
        x: signatureX,
        y: signatureY,
        width: signatureWidth,
        height: signatureHeight,
      });
    }

    // 6. Xuất PDF
    const signedPdf = await pdfDoc.save();

    console.log(`Hoàn tất: ${insertedCount}/${markers.length} chữ ký`);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="BBKS-da-ky.pdf"',
    );

    res.send(Buffer.from(signedPdf));
  } catch (error) {
    console.error("Lỗi ký PDF:", error);

    res.status(500).json({
      message: error.message,
    });
  }
});

module.exports = router;
