# PDF Page Splitter

A standalone **Node.js** app that splits a large PDF (e.g. 1000 pages) into single-page
PDFs and lets you download them one at a time. It remembers the last page you downloaded
in a plain text file, so it resumes correctly even after the server restarts.

## Features
- Upload a PDF and split it into single-page files named `QWERTY_1.pdf`, `QWERTY_2.pdf`, …
- **Download Next** button always continues from the last downloaded page.
- **Download by Serial** to grab any specific page.
- Resume state stored in `progress.txt` (survives server restarts).

## Setup
```bash
cd "e:\Source Code\pdf-page-splitter"
npm install
npm start
```
Then open http://localhost:3000

## How it works
| File / folder    | Purpose                                            |
|------------------|----------------------------------------------------|
| `server.js`      | Express server + split/download logic              |
| `public/index.html` | Web UI                                          |
| `output/`        | Generated single-page PDFs (`QWERTY_<n>.pdf`)      |
| `uploads/`       | Temp storage for the uploaded PDF (auto-cleaned)   |
| `progress.txt`   | Last successfully downloaded page number           |

## API
| Method | Route                | Description                                  |
|--------|----------------------|----------------------------------------------|
| POST   | `/upload`            | Upload + split PDF (field name: `pdf`)       |
| GET    | `/status`            | `{ totalPages, lastDownloaded, nextPage, remaining }` |
| GET    | `/download/next`     | Download next page, then advance progress    |
| GET    | `/download/:serial`  | Download a specific page by serial number    |
| POST   | `/reset`             | Reset progress pointer back to 0             |

## Notes
- Progress only advances after a page is **successfully** sent, so aborted downloads
  don't skip pages.
- Uploading a new PDF clears `output/` and resets progress to 0.
