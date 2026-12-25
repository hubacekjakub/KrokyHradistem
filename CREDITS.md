# Credits, Licenses & Historical Attribution — KrokyHradistem

> **KrokyHradistem** (*Kroky Hradištěm* / *Steps Through Hradiště*) documents every historical map, archival image, 3D model embed, and ML model used by the application.

## 1. Historical & Archival Maps / Images (Verified Wikimedia Commons)

| Asset Path | Title & Description | Author / Source | License | Commons Link |
| :--- | :--- | :--- | :--- | :--- |
| `assets/maps/uh-1716-linck.jpg`<br>`assets/maps/uh-1716-plan.jpg`<br>`assets/images/city-center/linck-1716-panorama.jpg` | *Grund Riß und Prospect Der Kayser und Königl. Stadt und Vestung Hradisch* (1716) — full sheet, cropped ground plan, and top painted panorama | Norbert Wenzel von Linck (1716) | **Public domain** | [File:Linck, Uherské Hradiště Fortress, 1716.jpg](https://commons.wikimedia.org/wiki/File:Linck,_Uhersk%C3%A9_Hradi%C5%A1t%C4%9B_Fortress,_1716.jpg) |
| `assets/maps/uh-1827-mza.jpg` | *MZA, D9, MOR274418730 — Ungarisch Hradisch - Zentrum* (Imperial Cadastre / Stabilní katastr, 1827) | Moravský zemský archiv (unknown cartographer, 1827) | **Public domain** | [File:MZA, D9, MOR274418730, Ungarisch Hradisch - Zentrum.jpg](https://commons.wikimedia.org/wiki/File:MZA,_D9,_MOR274418730,_Ungarisch_Hradisch_-_Zentrum.jpg) |
| `assets/maps/uh-today-ztm10.png` | *Základní topografická mapa ČR 1 : 10 000 (ZTM10)* — Uherské Hradiště historic center (`WMS`, `EPSG:3857`) | © ČÚZK (otevřená data) | **CC BY 4.0** | [Geoprohlížeč ČÚZK](https://geoprohlizec.cuzk.cz/) |
| `assets/maps/uh-today-ortofoto.jpg` | *Ortofoto ČR* — Uherské Hradiště historic center (`WMS`, `EPSG:3857`) | © ČÚZK (otevřená data) | **CC BY 4.0** | [Geoprohlížeč ČÚZK](https://geoprohlizec.cuzk.cz/) |
| `assets/images/city-center/veduta-1728.jpg` | *Die Königliche Stadt Hradisch* (1728 engraving) | Benedict Wheel (1728) | **Public domain** | [File:Uherske-hradiste-veduta-1728.jpg](https://commons.wikimedia.org/wiki/File:Uherske-hradiste-veduta-1728.jpg) |
| `assets/images/city-center/medieval-model.jpg` | Digital reconstruction model of medieval Uherské Hradiště | Howard Percy | **CC BY-SA 3.0** | [File:UherskeHradisteMedievalTimesModel.jpg](https://commons.wikimedia.org/wiki/File:UherskeHradisteMedievalTimesModel.jpg) |
| `assets/images/city-center/square-1905.jpg`<br>`assets/images/city-center/panorama-1905.jpg` | *Gruss aus Ung. Hradisch* (1905 postcard, full & cropped skyline panorama) | Unknown (1905) | **Public domain** | [File:Uherske hradiste 1905 postcard.jpg](https://commons.wikimedia.org/wiki/File:Uherske_hradiste_1905_postcard.jpg) |
| `assets/images/city-center/square-today.jpg` | *Uherské Hradiště - Masarykovo náměstí - View SW* (kept in archive; candidate for clean sunny replacement later) | Txllxt TxllxT | **CC BY-SA 4.0** | [File:Uherské Hradiště - Masarykovo náměstí - View SW.jpg](https://commons.wikimedia.org/wiki/File:Uhersk%C3%A9_Hradi%C5%A1t%C4%9B_-_Masarykovo_n%C3%A1m%C4%9Bst%C3%AD_-_View_SW.jpg) |

*(Modern base layers `uh-today-ztm10` and `uh-today-ortofoto` are sourced directly from ČÚZK Open Data WMS services under CC BY 4.0 via `tools/fetch_cuzk_maps.py`.)*

## 2. Historical & Archival Factual Sources
- **Město Uherské Hradiště — *Stavebně-historický průzkum města Uherské Hradiště*** (municipal heritage GIS & historical survey).
- **Moravský zemský archiv / Město Uherské Hradiště — Foundation Charter of 1257** (King Přemysl Otakar II., royal river-island founding).
- **Slovácké muzeum v Uherském Hradišti** — Regional archaeological and ethnographic heritage context.
- **Cultural Calendar References** — *Slovácké slavnosti vína*, *Letní filmová škola (LFŠ)*, *Hradišťské Vánoce*, *Otevřená minulost* (HUB123).

## 3. 3D Models & Digitized Heritage (Attributed Official Embeds — Not Redistributed)
Rendered via official **Sketchfab `<iframe>` embeds** (lazy-loaded on demand inside the `3D & Srovnání` stage). **Not** downloaded or redistributed inside this repository (`isDownloadable: false`).

| Model | Author | Platform & UID | Usage | License / Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Ungarish Hradisch (Uherské Hradiště ~1720)** | Pechacek (`@pechy.v`) | [Sketchfab `4fef067b637746289f5d9ff22c20fec2`](https://sketchfab.com/3d-models/none-4fef067b637746289f5d9ff22c20fec2) | Stop 1 `hs_fortress_1720_3d` embed | Sketchfab Standard Embed (non-downloadable). Approximate visualization of Uherské Hradiště circa 1720. |
| **Kachel (Historical Stove Tile)** | Slovácké muzeum v Uherském Hradišti (`@slovackemuzeum`) | [Sketchfab `d22dffcde4e946eeb280344913ab62de`](https://sketchfab.com/3d-models/none-d22dffcde4e946eeb280344913ab62de) | Stop 1 `hs_kachel_3d` embed | Sketchfab Standard Embed (non-downloadable). Digitized museum collection object. |
| **Gombík (Great Moravian / Historical Button)** | Slovácké muzeum v Uherském Hradišti (`@slovackemuzeum`) | [Sketchfab `88b92658404c419cbc549bde415d101d`](https://sketchfab.com/3d-models/none-88b92658404c419cbc549bde415d101d) | Cataloged for Phase 3 Stop 3 (*Slovácké muzeum*) | Sketchfab Standard Embed (non-downloadable). Digitized museum collection object. |
| **Uherské Hradiště 3D Photogrammetry** | Seznam.cz / Mapy.com & TopGis (Melown) | [Mapy.com 3D](https://mapy.com/cs/letecka?m3d=1&x=17.4596&y=49.0697&z=17&pitch=50&yaw=20) | Stop 1 `hs_city_mapy_3d` / `hs_intro_city_mapy_3d` | Official Mapy.com `frame=1` Embed (full aerial facade & roof photogrammetry, not redistributed). |
| **Offline 3D City Diorama (`assets/models/uh-city-today.glb`)** | Generated via `tools/build_city_3d.py` from © ČÚZK Open Data | [Geoprohlížeč ČÚZK](https://geoprohlizec.cuzk.cz/) | Stop 1 `hs_city_cuzk_glb` / `hs_intro_city_cuzk_glb` | **CC BY 4.0** — 804 buildings, 16,866 tris, 1.12 MB (INSPIRE BU + DMP 1G + DMR 5G + Ortofoto ČR). |

## 4. Machine Learning & Voiceover Models
- **Phase 1–2 Audio Mode:** Timed transcripts + procedural Web Audio ambient soundscapes (zero machine-generated voice files yet).
- **Phase 3 Offline Voiceover (Planned):** **`Supertone/supertonic-3`** (99M ONNX Runtime, Czech `cs` & English `en`, **BigScience OpenRAIL-M** — requires visible UI disclosure once generated).
- **Phase 3 Optional Semantic Search (Planned):** **`intfloat/multilingual-e5-small`** (INT8 ONNX, 384d, **MIT**).

## 5. Open-Source Build & Runtime Libraries
- Build-time validator/exporter (`guide-validate`): `clap`, `serde`, `serde_json`, `schemars`, `anyhow`, `sha2`, `hex`.
- Frontend PWA (`web/`): `preact`, `@google/model-viewer` (Apache 2.0, lazy-loaded), `vite`, `vite-plugin-pwa`, `typescript`, `vitest`.
- Python tooling (`tools/`): `Pillow` (WebP optimization), `numpy` (`build_city_3d.py`), stdlib `urllib` (`fetch_cuzk_maps.py`, `sync_events.py`).
