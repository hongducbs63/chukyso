
import { useState } from "react";
import axios from "axios";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import "./App.css";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

function App() {
  const [file, setFile] = useState(null);
  const [pdfUrl, setPdfUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [selectedMarker, setSelectedMarker] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);

const readPdf = async () => {
  if (!file) {
    setError("Vui lòng chọn file PDF!");
    return;
  }

  try {
    setLoading(true);
    setError("");
    setResult(null);
    setSelectedMarker(null);

    const formData = new FormData();
    formData.append("pdf", file);

    // Bước 1: Đọc PDF, tìm nhãn chữ ký
    const readResponse = await axios.post(
      "http://localhost:5000/api/pdf/read-pdf",
      formData
    );

    setResult(readResponse.data);

    if (!readResponse.data.markers?.length) {
      setError("Không tìm thấy vị trí chữ ký trong PDF");
      return;
    }

    // Bước 2: Tự động chèn ảnh chữ ký
    const signFormData = new FormData();
    signFormData.append("pdf", file);

    const signResponse = await axios.post(
      "http://localhost:5000/api/pdf/sign-pdf",
      signFormData,
      {
        responseType: "blob",
      }
    );

    // Bước 3: Hiển thị PDF đã chèn chữ ký
    const signedBlob = new Blob(
      [signResponse.data],
      { type: "application/pdf" }
    );

    const signedUrl = URL.createObjectURL(signedBlob);

    setPdfUrl((oldUrl) => {
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      return signedUrl;
    });

    // Bước 4: Tải PDF đã ký
    const link = document.createElement("a");
    link.href = signedUrl;
    link.download = "BBKS-da-ky.pdf";
    document.body.appendChild(link);
    link.click();
    link.remove();

    setPageNumber(readResponse.data.markers[0].page);

  } catch (err) {
    console.error("Lỗi xử lý PDF:", err);

    if (err.response?.data instanceof Blob) {
      const errorText = await err.response.data.text();
      setError(JSON.parse(errorText).message || "Lỗi chèn chữ ký");
    } else {
      setError(
        err.response?.data?.message ||
        err.message ||
        "Không thể xử lý PDF"
      );
    }
  } finally {
    setLoading(false);
  }
};

  const chooseMarker = (marker) => {
    setSelectedMarker(marker);
    setPageNumber(marker.page);
  };
const signPdf = async () => {
  if (!file) return;

  try {
    setLoading(true);

    const formData = new FormData();
    formData.append("pdf", file);

    const response = await axios.post(
      "http://localhost:5000/api/pdf/sign-pdf",
      formData,
      { responseType: "blob" }
    );

    const url = URL.createObjectURL(response.data);

    const link = document.createElement("a");
    link.href = url;
    link.download = "BBKS-da-ky.pdf";
    link.click();

    URL.revokeObjectURL(url);
  } catch (error) {
    console.error(error);
    alert("Lỗi chèn chữ ký vào PDF");
  } finally {
    setLoading(false);
  }
};
  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>PDF Signature</h1>
          <p>Hệ thống nhận diện vị trí chữ ký tự động</p>
        </div>
      </header>

      <section className="upload-card">
        <h3>Chọn biên bản PDF</h3>

        <div className="upload-row">
          <input
            type="file"
            accept=".pdf"
            onChange={(e) => {
              setFile(e.target.files?.[0] || null);
              setResult(null);
              setSelectedMarker(null);
              setError("");
            }}
          />

          <button onClick={readPdf} disabled={loading || !file}>
            {loading ? "Đang phân tích..." : "Đọc PDF"}
          </button>
        </div>

        {file && <p>File: {file.name}</p>}
        {error && <p className="error">{error}</p>}
      </section>

      {result && (
        <>
          <div className="statistics">
            <div className="stat-card">
              <span>Số trang</span>
              <strong>{numPages || "..."}</strong>
            </div>

            <div className="stat-card">
              <span>Số nhãn tìm được</span>
              <strong>{result.totalMarkers}</strong>
            </div>

            <div className="stat-card">
              <span>Trang có chữ ký</span>
              <strong>
                {[...new Set(result.markers.map(m => m.page))].length}
              </strong>
            </div>
          </div>

          <div className="workspace">
            <div className="preview-panel">
              <div className="panel-heading">
                <h3>Xem trước PDF</h3>

                <div>
                  <button
                    disabled={pageNumber <= 1}
                    onClick={() => setPageNumber(p => p - 1)}
                  >
                    Trước
                  </button>

                  <span>{pageNumber} / {numPages || "..."}</span>

                  <button
                    disabled={pageNumber >= numPages}
                    onClick={() => setPageNumber(p => p + 1)}
                  >
                    Sau
                  </button>
                </div>
              </div>

              {pdfUrl && (
                <div className="pdf-container">
                  <Document
                    file={pdfUrl}
                    onLoadSuccess={({ numPages }) => setNumPages(numPages)}
                    onLoadError={(err) => setError(err.message)}
                  >
                    <div className="pdf-page-wrapper">
                      <Page
                        pageNumber={pageNumber}
                        width={650}
                        renderTextLayer
                        renderAnnotationLayer
                      />

                      {result.markers
                        .filter(m => m.page === pageNumber)
                        .map((marker, index) => {
                          // PDF.js trả tọa độ gốc dưới-trái.
                          // Đổi sang hệ tọa độ trên-trái của giao diện.
                          const scale = 650 / 595.28;
                          const top =
                            (841.89 - marker.y - marker.height) * scale;
                          const left = marker.x * scale;

                          return (
                            <div
                              key={index}
                              className={`marker-box ${
                                selectedMarker === marker ? "active" : ""
                              }`}
                              style={{
                                left,
                                top,
                                width: Math.max(marker.width * scale, 70),
                                height: Math.max(marker.height * scale, 16),
                              }}
                              title={marker.marker}
                            />
                          );
                        })}
                    </div>
                  </Document>
                </div>
              )}
            </div>

            <div className="marker-panel">
              <h3>Danh sách vị trí chữ ký</h3>

              {result.markers.map((marker, index) => (
                <div
                  key={index}
                  className={`marker-item ${
                    selectedMarker === marker ? "selected" : ""
                  }`}
                  onClick={() => chooseMarker(marker)}
                >
                  <div className="marker-number">{index + 1}</div>

                  <div className="marker-info">
                    <strong>{marker.marker}</strong>
                    <span>Trang {marker.page}</span>
                    <small>
                      X: {marker.x.toFixed(2)} | Y: {marker.y.toFixed(2)}
                    </small>
                  </div>
                </div>
              ))}

              {result.markers.length === 0 && (
                <p>Không tìm thấy nhãn chữ ký.</p>
              )}
            </div>
          </div>
        </>
      )}
      <button onClick={readPdf} disabled={loading || !file}>
  {loading ? "Đang đọc và chèn chữ ký..." : "Đọc PDF và ký tự động"}
</button>
    </div>
  );
}

export default App;
