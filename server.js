const express = require('express');
const multer = require('multer');
const { PDFDocument } = require('pdf-lib');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT =  3001;

const ROOT = __dirname;
const OUTPUT_DIR = path.join(ROOT, 'output');     // split single-page PDFs live here
const UPLOAD_DIR = path.join(ROOT, 'uploads');    // temp store for the uploaded PDF
const PROGRESS_FILE = path.join(ROOT, 'progress.txt');
const PUBLIC_DIR = path.join(ROOT, 'public');
const PREFIX = 'QWERTY';                           // serial-number prefix for output files

// --- Make sure the working folders exist ------------------------------------
for (const dir of [OUTPUT_DIR, UPLOAD_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

// --- Progress persistence (the txt file that survives restarts) -------------
function readProgress() {
  try {
    const raw = fs.readFileSync(PROGRESS_FILE, 'utf8').trim();
    const n = parseInt(raw, 10);
    return Number.isNaN(n) || n < 0 ? 0 : n;
  } catch {
    return 0; // no file yet => nothing downloaded
  }
}

function writeProgress(n) {
  fs.writeFileSync(PROGRESS_FILE, String(n), 'utf8');
}

// --- Helpers ----------------------------------------------------------------
function pageFileName(serial) {
  return `${PREFIX}_${serial}.pdf`;
}

function totalPages() {
  if (!fs.existsSync(OUTPUT_DIR)) return 0;
  return fs
    .readdirSync(OUTPUT_DIR)
    .filter((f) => f.startsWith(`${PREFIX}_`) && f.toLowerCase().endsWith('.pdf')).length;
}

// --- Middleware -------------------------------------------------------------
app.use(express.static(PUBLIC_DIR));

const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 1024 * 1024 * 1024 }, // 1 GB, plenty for a 1000-page PDF
});

// --- Routes -----------------------------------------------------------------

// Upload a PDF and split it into single-page PDFs.
app.post('/upload', upload.single('pdf'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded. Use the "pdf" field.' });
  }

  try {
    const bytes = fs.readFileSync(req.file.path);
    const srcPdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const count = srcPdf.getPageCount();

    // Clear any previously split pages so serial numbers stay clean.
    for (const f of fs.readdirSync(OUTPUT_DIR)) {
      fs.unlinkSync(path.join(OUTPUT_DIR, f));
    }

    // Copy each page into its own one-page document.
    for (let i = 0; i < count; i++) {
      const newPdf = await PDFDocument.create();
      const [page] = await newPdf.copyPages(srcPdf, [i]);
      newPdf.addPage(page);
      const outBytes = await newPdf.save();
      fs.writeFileSync(path.join(OUTPUT_DIR, pageFileName(i + 1)), outBytes);
    }

    // Fresh upload => reset the resume pointer.
    writeProgress(0);

    // Remove the temp upload.
    fs.unlinkSync(req.file.path);

    res.json({ message: 'PDF split successfully.', totalPages: count });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ error: `Failed to split PDF: ${err.message}` });
  }
});

// Current state — read straight from disk so it is always correct after restart.
app.get('/status', (req, res) => {
  const total = totalPages();
  const last = readProgress();
  res.json({
    totalPages: total,
    lastDownloaded: last,
    nextPage: last < total ? last + 1 : null,
    remaining: Math.max(total - last, 0),
  });
});

// Download the next page (resume point), then advance the progress file.
app.get('/download/next', (req, res) => {
  const total = totalPages();
  const last = readProgress();
  const next = last + 1;

  if (total === 0) {
    return res.status(404).json({ error: 'No pages available. Upload a PDF first.' });
  }
  if (next > total) {
    return res.status(404).json({ error: 'All pages have already been downloaded.' });
  }

  const fileName = pageFileName(next);
  const filePath = path.join(OUTPUT_DIR, fileName);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: `Page ${next} not found.` });
  }

  res.download(filePath, fileName, (err) => {
    // Only advance the pointer if the file was actually sent.
    if (!err) writeProgress(next);
  });
});

// Download a specific page by serial number.
app.get('/download/:serial', (req, res) => {
  const serial = parseInt(req.params.serial, 10);
  const total = totalPages();

  if (Number.isNaN(serial) || serial < 1) {
    return res.status(400).json({ error: 'Serial number must be a positive integer.' });
  }
  if (serial > total) {
    return res.status(404).json({ error: `Page ${serial} does not exist (total ${total}).` });
  }

  const fileName = pageFileName(serial);
  const filePath = path.join(OUTPUT_DIR, fileName);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: `Page ${serial} not found.` });
  }

  res.download(filePath, fileName, (err) => {
    // Move the resume pointer forward if this page is ahead of it.
    if (!err && serial > readProgress()) writeProgress(serial);
  });
});

// Optional: reset the resume pointer back to the start.
// app.post('/reset', (req, res) => {
//   writeProgress(0);
//   res.json({ message: 'Progress reset to 0.' });
// });

app.listen(PORT, () => {
  console.log(`PDF Page Splitter running at http://localhost:${PORT}`);
  console.log(`Resume pointer (last downloaded page): ${readProgress()}`);
});
