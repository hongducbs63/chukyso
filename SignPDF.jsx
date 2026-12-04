
import React, { useState } from "react";
import axios from "axios";

export default function SignPDF() {
  const [pdf, setPdf] = useState(null);
  const [signature, setSignature] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSign = async () => {
    if (!pdf || !signature) {
      alert("Vui lòng chọn PDF và chữ ký");
      return;
    }

    try {
      setLoading(true);

      const formData = new FormData();

      formData.append("pdf", pdf);
      formData.append("signature", signature);

      const response = await axios.post(
        "/api/pdf/sign-pdf",
        formData,
        {
          responseType: "blob"
        }
      );

      const url = URL.createObjectURL(
        new Blob([response.data], {
          type: "application/pdf"
        })
      );

      const link = document.createElement("a");

      link.href = url;
      link.download = "signed.pdf";
      link.click();

      URL.revokeObjectURL(url);

    } catch (error) {
      console.error(error);
      alert("Có lỗi khi ký PDF");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ padding: 20 }}>
      <h3>Tự động ký PDF</h3>

      <div>
        <label>Chọn file PDF</label>
        <input
          type="file"
          accept="application/pdf"
          onChange={(e) =>
            setPdf(e.target.files[0])
          }
        />
      </div>

      <br />

      <div>
        <label>Chọn ảnh chữ ký PNG</label>
        <input
          type="file"
          accept="image/png"
          onChange={(e) =>
            setSignature(e.target.files[0])
          }
        />
      </div>

      <br />

      <button
        onClick={handleSign}
        disabled={loading}
      >
        {loading ? "Đang xử lý..." : "Ký PDF"}
      </button>
    </div>
  );
}
