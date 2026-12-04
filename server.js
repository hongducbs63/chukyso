const express = require("express");
const cors = require("cors");

const app = express();

app.use(cors());
app.use(express.json());

const pdfSignature = require("./pdfSignature");

app.use("/api/pdf", pdfSignature);

app.get("/", (req, res) => {
  res.send("PDF Signature Server is running!");
});

const PORT = 5000;

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});