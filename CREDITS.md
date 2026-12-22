# Credits, Licenses & Historical Attribution — KrokyHradistem

> **KrokyHradistem** (*Kroky Hradištěm* / *Steps Through Hradiště*) documents every historical reference, 3D model embed, visual asset, and ML model used by the application.

## 1. Historical & Archival Factual Sources
- **Město Uherské Hradiště — *Stavebně-historický průzkum města Uherské Hradiště*** (municipal heritage GIS & historical survey). Used as factual reference for Masarykovo náměstí, Stará radnice, Jezuitská kolej (Reduta), town fortifications, and urban development.
- **Moravský zemský archiv / Město Uherské Hradiště — Foundation Charter of 1257** (King Přemysl Otakar II., royal river-island founding of *Nový Velehrad* / *Hradiště*). Public domain historical fact.
- **Slovácké muzeum v Uherském Hradišti** — Regional archaeological and ethnographic heritage context.
- **Historický spolek / Město Uherské Hradiště — Cultural Calendar References** — *Slovácké slavnosti vína*, *Letní filmová škola (LFŠ)*, *Hradišťské Vánoce*, *Otevřená minulost* (HUB123).

## 2. 3D Models & Digitized Heritage (Attributed Official Embeds — Not Redistributed)
The following models are rendered via official **Sketchfab `<iframe>` embeds** (lazy-loaded on demand when a visitor opens a `model_3d` hotspot). They are **not** downloaded or redistributed inside this repository (`isDownloadable: false` via Sketchfab API).

| Model | Author | Platform & UID | Usage | License / Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Ungarish Hradisch (Uherské Hradiště ~1720)** | Pechacek (`@pechy.v`) | [Sketchfab `4fef067b637746289f5d9ff22c20fec2`](https://sketchfab.com/3d-models/none-4fef067b637746289f5d9ff22c20fec2) | Stop 1 `hs_fortress_1720_3d` embed | Sketchfab Standard Embed (non-downloadable). Approximate visualization of Uherské Hradiště circa 1720. |
| **Kachel (Historical Stove Tile)** | Slovácké muzeum v Uherském Hradišti (`@slovackemuzeum`) | [Sketchfab `d22dffcde4e946eeb280344913ab62de`](https://sketchfab.com/3d-models/none-d22dffcde4e946eeb280344913ab62de) | Stop 1 `hs_kachel_3d` embed | Sketchfab Standard Embed (non-downloadable). Digitized museum collection object. |
| **Gombík (Great Moravian / Historical Button)** | Slovácké muzeum v Uherském Hradišti (`@slovackemuzeum`) | [Sketchfab `88b92658404c419cbc549bde415d101d`](https://sketchfab.com/3d-models/none-88b92658404c419cbc549bde415d101d) | Cataloged for Phase 3 Stop 3 (*Slovácké muzeum*) | Sketchfab Standard Embed (non-downloadable). Digitized museum collection object. |

> Note: No archival photos are copied into the repo yet. All SVG era maps (`assets/maps/uh-*.svg`) and poster/comparison diagrams (`assets/images/city-center/*.svg`) in Phase 1 are original project illustrations created specifically for KrokyHradistem under this repository's MIT license.

## 3. Machine Learning & Voiceover Models
- **Phase 1–2 Audio Mode:** Uses **timed transcripts** + procedural Web Audio ambient soundscapes (zero machine-generated voice files yet).
- **Phase 3 Offline Voiceover (Planned):** **`Supertone/supertonic-3`** (99M ONNX Runtime, Czech `cs` & English `en`).
  - **License:** BigScience **OpenRAIL-M**.
  - **Mandatory Disclosure:** Once Phase 3 TTS narration is generated, the UI player bar and Credits view explicitly disclose that voiceover audio is machine-generated and adhere to all OpenRAIL-M use restrictions. *(Note: `Kokoro-82M` is not used because it lacks Czech support.)*
- **Phase 3 Optional Semantic Search (Planned):** **`intfloat/multilingual-e5-small`** (INT8 ONNX, 384d).
  - **License:** MIT.

## 4. Open-Source Runtime Libraries
- Backend: `axum`, `tokio`, `sqlx` (SQLite with WAL + FTS5), `tower-http`, `tracing`, `schemars`, `icalendar`.
- Frontend: `preact`, `vite`, `vite-plugin-pwa`, `typescript`, `vitest`.
