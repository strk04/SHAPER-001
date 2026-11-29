// export-image.js — helpers canònics d'export d'imatge (Biblia CC/BIBLES/export-imatge)
// Copiar al projecte; editar el canònic aquí i re-sincronitzar.

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadSvg(svgStr, filename) {
  downloadBlob(new Blob([svgStr], { type: "image/svg+xml" }), filename);
}

// Captura raster directa d'un canvas (2D o WebGL amb preserveDrawingBuffer).
export function downloadCanvasPng(canvas, filename) {
  canvas.toBlob((blob) => {
    if (blob) downloadBlob(blob, filename);
  }, "image/png");
}

export async function pngBlobFromCanvas(canvas) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("PNG encoding failed.");
  return blob;
}

// Formats de paper canònics (Biblia formats): mida lògica → [amplada, alçada] en mm.
// Un PNG d'aquests formats es calcula per mida física: A4 a 300 dpi = 2480 × 3508.
// Les dues mides: amb només l'amplada, l'A4 apaïsat sortia 3508 × 2481 (la mida
// lògica 2100 × 1485 no té la proporció ISO exacta). Auditoria 2026-11-29.
export const PAPER_MM = { "1485x2100": [210, 297], "2100x1485": [297, 210], "2100x2970": [297, 420], "2970x2100": [420, 297] };

// Calcula la mida real i el nom de fitxer per a un export PNG a DPI donat,
// amb el clamp de memòria aplicat. Pura (sense DOM) perquè es pugui testejar
// amb node:assert directe — la resta d'aquest fitxer necessita un navegador.
// Escala: amb mida física (widthMm, o un format de PAPER_MM) els píxels
// surten dels mm; sense, 1 px lògic = 1/72 de polzada (formats de pantalla).
// MAX 8000px per costat: és un límit de memòria, no una DPI garantida. Quan
// el clamp actua, el nom de fitxer i el missatge diuen la mida i el dpi reals.
export function dpiExportPlan({ svgWidth, svgHeight, dpi, baseName, max = 8000, widthMm, heightMm }) {
  // Un Custom sense validar (0, buit, NaN) donava «1 × 417 px» o Infinity al nom.
  if (![svgWidth, svgHeight, dpi].every((v) => Number.isFinite(v) && v > 0)) {
    throw new Error(`Invalid export size: ${svgWidth} × ${svgHeight} px at ${dpi} dpi.`);
  }
  // El paper canònic només s'infereix si no s'ha passat widthMm (0 = píxels explícits).
  const paper = widthMm == null ? PAPER_MM[`${svgWidth}x${svgHeight}`] : undefined;
  const mm = widthMm ?? paper?.[0];
  // heightMm: null = sense alçada física (upscalePlan: el bitmap manté la seva proporció).
  if (heightMm === undefined) heightMm = paper?.[1];
  const pxPerDpi = mm ? mm / 25.4 / svgWidth : 1 / 72;
  const scale = mm ? (dpi * mm) / 25.4 / svgWidth : dpi / 72; // sense passar per pxPerDpi: 1350 × 150/72 ha de donar 2812,5 → 2813
  const rawW = svgWidth * scale;
  const rawH = mm && heightMm != null ? (dpi * heightMm) / 25.4 : svgHeight * scale;
  const longest = Math.max(rawW, rawH);
  // Tolerància de coma flotant: 1920 × 300/72 dóna 8000.000000000001 i un
  // export d'exactament 8000px no és cap retall.
  const capped = longest > max + 1e-6;
  const clamp = capped ? max / longest : 1;
  // Mínim 1 px per costat: un pla molt allargat (100000 × 2 a 72 dpi) arrodonia
  // l'alçada a 0 i el PNG sortia sense imatge (auditoria 2026-11-20).
  const w = Math.max(1, Math.round(rawW * clamp));
  const h = Math.max(1, Math.round(rawH * clamp));
  const effectiveDpi = Number((dpi * clamp).toFixed(1));
  const dpiTag = `${Math.round(effectiveDpi)}dpi`;
  const filename = `${baseName}-${capped ? `${dpiTag}-${w}x${h}` : dpiTag}-${Date.now()}.png`;
  const mmLabel = paper || (widthMm == null && heightMm == null) ? Math.round : fmt;
  const physical = mm ? `, ${mmLabel(mm)} × ${mmLabel(heightMm ?? mm * svgHeight / svgWidth)} mm` : "";
  const message = `PNG exported at ${w} × ${h} px (${effectiveDpi} dpi effective${physical}).`
    + (capped ? ` Requested ${dpi} dpi capped at ${max}px.` : "");
  return { w, h, effectiveDpi, capped, filename, message, pxPerDpi };
}

// Pla per ampliar un bitmap ja pintat (nearest-neighbour). El factor ha de ser
// enter: amb ×2,08 o ×4,17 unes columnes surten de 2 px i d'altres de 3, i a
// scanlines o tramats es veuen bandes. Es baixa al factor enter de sota i el
// dpi del fitxer és el real (300 → 288 en pantalla). Si el pla queda per sota
// de la mida del bitmap (A4 a 72 dpi), es redueix amb suavitzat.
export function upscalePlan({ width, height, dpi, baseName, max = 8000, widthMm }) {
  // heightMm: null — l'alçada del paper (A3 = 420 mm) trencaria el factor enter: 2970 ×2 sortia 5939.
  const options = { svgWidth: width, svgHeight: height, dpi, baseName, max, widthMm, heightMm: null };
  const first = dpiExportPlan(options);
  const target = dpi * first.pxPerDpi;
  const fit = Math.floor(max / Math.max(width, height));
  const k = Math.min(Math.floor(target + 1e-9), fit);
  if (k < 1) return { ...first, smooth: true };
  const plan = dpiExportPlan({ ...options, dpi: k / first.pxPerDpi });
  if (Math.round(plan.effectiveDpi) !== dpi) {
    plan.message += k > 1 ? ` Requested ${dpi} dpi; whole-pixel upscale ×${k}.` : ` Requested ${dpi} dpi; kept at native resolution.`;
  }
  return { ...plan, smooth: false };
}

// El navegador no avisa si un canvas és massa gran: es crea, però no pinta i
// toBlob dona null (Chromium: 20000²). Ho comprova pintant i llegint un píxel.
export function assertCanvasUsable(canvas, ctx = canvas.getContext("2d")) {
  if (ctx) {
    const prev = ctx.fillStyle;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 1, 1);
    const ok = ctx.getImageData(0, 0, 1, 1).data[3] === 255;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = prev;
    if (ok) return ctx;
  }
  throw new Error(`Canvas ${canvas.width} × ${canvas.height} px is too large for this browser.`);
}

export function createExportCanvas(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: assertCanvasUsable(canvas) };
}

// WebGL redueix el drawing buffer en silenci si no hi cap (16384 → 8192).
// Cridar-ho després de redimensionar el canvas WebGL a la mida d'export.
export function assertDrawingBuffer(canvas, w, h) {
  const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
  if (!gl || gl.isContextLost()) throw new Error("WebGL is unavailable for PNG export.");
  if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h) {
    throw new Error(`WebGL can only render ${gl.drawingBufferWidth} × ${gl.drawingBufferHeight} px here (asked ${w} × ${h}).`);
  }
}

// Escriu la densitat (chunk pHYs, píxels per metre) dins el PNG perquè
// Photoshop/InDesign/Preview l'obrin a la mida física real: sense aquest
// chunk un "300 dpi" s'obre a 72 ppp i fa 4× més gran del que toca.
// Substitueix qualsevol pHYs existent (l'especificació n'admet un de sol) i
// afegeix sRGB al canvas d'export si el PNG no declara l'espai de color.
// Només llegeix la capçalera fins al primer IDAT: la resta del fitxer es copia
// sense carregar-la a memòria (un PNG de 8000² pot fer 100 MB).
// Retorna el mateix blob si no és un PNG.
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const IHDR_END = 33; // signatura 8 + longitud 4 + "IHDR" 4 + dades 13 + CRC 4
const COLOR_CHUNKS = new Set(["sRGB", "iCCP", "cICP", "gAMA", "cHRM"]);
let crcTable = null;
function crc32(bytes) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

const chunkType = (bytes, pos) => String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);

export async function pngWithDpi(blob, dpi) {
  const perMetre = Math.round(Number(dpi) / 0.0254);
  if (!(perMetre > 0 && perMetre <= 0xffffffff)) return blob;
  let headLen = Math.min(blob.size, 65536);
  for (;;) {
    const bytes = new Uint8Array(await blob.slice(0, headLen).arrayBuffer());
    if (bytes.length < IHDR_END || PNG_SIGNATURE.some((value, i) => bytes[i] !== value)) return blob;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(8) !== 13 || chunkType(bytes, 8) !== "IHDR") return blob;
    const kept = [];
    let pos = IHDR_END, hasColour = false, foundImage = false;
    while (pos + 12 <= bytes.length) {
      const type = chunkType(bytes, pos);
      const end = pos + 12 + view.getUint32(pos);
      if (end > blob.size || type === "IEND") return blob;
      if (type === "IDAT") { foundImage = true; break; }
      if (end > bytes.length) break;
      if (COLOR_CHUNKS.has(type)) hasColour = true;
      if (type !== "pHYs") kept.push(bytes.subarray(pos, end));
      pos = end;
    }
    if (!foundImage) {
      if (headLen === blob.size) return blob;
      headLen = Math.min(blob.size, headLen * 4);
      continue;
    }
    const phys = new Uint8Array(9);
    const physView = new DataView(phys.buffer);
    physView.setUint32(0, perMetre);
    physView.setUint32(4, perMetre);
    phys[8] = 1; // unitat: metre
    const parts = [bytes.subarray(0, IHDR_END), pngChunk("pHYs", phys)];
    if (!hasColour) parts.push(pngChunk("sRGB", [0])); // intent perceptual
    return new Blob([...parts, ...kept, blob.slice(pos)], { type: "image/png" });
  }
}

// Descarrega un PNG amb el dpi real del pla (effectiveDpi, mai el nominal).
// Si no es pot escriure pHYs, el consumidor rep l'error abans de baixar res.
export async function downloadPngAtDpi(blob, plan) {
  const out = await pngWithDpi(blob, plan.effectiveDpi);
  if (out === blob) throw new Error("Could not write PNG resolution.");
  downloadBlob(out, plan.filename);
}

// Un sol export alhora: cada un pot ocupar centenars de MB (8000² ≈ 244 MB
// només el canvas) i tres clics seguits feien tres exports simultanis.
let exporting = false;

// Posa width/height de l'arrel a la mida d'export (i un viewBox si no en té):
// sense mida, el navegador dona a l'SVG 300 × 150, Firefox pot refusar
// dibuixar-lo i Safari el pot rasteritzar petit i ampliar-lo borrós.
export function withRootSize(svgCode, w, h, viewW, viewH) {
  // Preserve the XML prolog without parsing or serializing the artwork.
  const [prolog] = svgCode.match(/^(?:\s+|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^>"'[\]]|"[^"]*"|'[^']*'|\[(?:<!--[\s\S]*?-->|<\?[\s\S]*?\?>|[^"'\]]|"[^"]*"|'[^']*')*\])*>)*/);
  return prolog + svgCode.slice(prolog.length).replace(/^<svg(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>/, (tag) => {
    let hasViewBox = false;
    const out = tag.replace(/\s+([^\s=]+)\s*=\s*(?:"[^"]*"|'[^']*')/g, (attribute, name) => {
      if (name === "viewBox") hasViewBox = true;
      return name === "width" || name === "height" ? "" : attribute;
    });
    const viewBox = hasViewBox ? "" : ` viewBox="0 0 ${viewW} ${viewH}"`;
    return out.replace(/^<svg/, `<svg width="${w}" height="${h}"${viewBox}`);
  });
}

// Rasteritza un SVG (string) a PNG a la resolució demanada.
// svgWidth/svgHeight: mida lògica del document SVG en px.
// baseName: prefix del fitxer, sense extensió ni dpi — dpiExportPlan hi afegeix
// el sufix (dpi real, i la mida si s'ha clampat) i la marca de temps.
// widthMm/heightMm: mida física opcional (el paper canònic ja la porta).
// Un SVG carregat com a imatge no pot carregar res de fora: lletres de la
// pàgina, <image> amb http: o blob:. Cal incrustar-ho (data URI).
export async function svgToPng({ svgCode, svgWidth, svgHeight, dpi = 72, baseName, widthMm, heightMm, onSuccess, onError }) {
  if (exporting) { onError?.(new Error("A PNG export is already running.")); return; }
  exporting = true;
  let plan;
  let canvas;
  let url;
  let failure;
  try {
    plan = dpiExportPlan({ svgWidth, svgHeight, dpi, baseName, widthMm, heightMm });
    let ctx;
    ({ canvas, ctx } = createExportCanvas(plan.w, plan.h));
    // Avisos, no errors: href/url()/@import de fora no es carreguen, i un <text>
    // sense @font-face incrustat surt amb una lletra de substitució.
    if (/\s(?:xlink:)?href\s*=\s*["'](?!data:|#)|url\((?!\s*["']?(?:data:|#))|@import/.test(svgCode)) {
      console.warn("svgToPng: the SVG links to external files; they will be missing from the PNG.");
    }
    if (/<text[\s>]/.test(svgCode) && !/@font-face/.test(svgCode)) {
      console.warn("svgToPng: <text> without an embedded @font-face; the PNG may use a fallback font.");
    }
    url = URL.createObjectURL(new Blob([withRootSize(svgCode, plan.w, plan.h, svgWidth, svgHeight)], { type: "image/svg+xml" }));
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("SVG rasterization failed"));
      image.src = url;
    });
    // WebKit pot disparar onload abans de descodificar els <image> data: de dins
    // l'SVG. decode() ho espera; si el navegador el refusa per a SVG, onload ja val.
    await img.decode?.().catch(() => {});
    ctx.drawImage(img, 0, 0, plan.w, plan.h);
    await downloadPngAtDpi(await pngBlobFromCanvas(canvas), plan);
  } catch (error) {
    failure = { error };
  } finally {
    exporting = false;
    if (url) URL.revokeObjectURL(url);
    // Safari reté la memòria del canvas fins al GC; a l'iPad, el segon export fallava.
    if (canvas) canvas.width = canvas.height = 0;
  }
  if (failure) onError?.(failure.error);
  else onSuccess?.(plan);
}

// Amplia un canvas JA renderitzat (nearest-neighbour, factor enter: vegeu
// upscalePlan) — per a efectes intrínsecament ràster sense representació
// vectorial. Reescala el bitmap existent en lloc de tornar a calcular
// l'efecte: el soroll per píxel o les scanlines canviarien de densitat.
// canvas.width/height han de ser la mida lògica: si el backing store va a
// ×devicePixelRatio, passa-hi un canvas a mida lògica.
export async function canvasToPngAtDpi({ canvas, dpi = 72, baseName, widthMm, onSuccess, onError }) {
  if (exporting) { onError?.(new Error("A PNG export is already running.")); return; }
  exporting = true;
  let plan;
  let off;
  let failure;
  try {
    plan = upscalePlan({ width: canvas.width, height: canvas.height, dpi, baseName, widthMm });
    let ctx;
    ({ canvas: off, ctx } = createExportCanvas(plan.w, plan.h));
    ctx.imageSmoothingEnabled = plan.smooth;
    ctx.drawImage(canvas, 0, 0, plan.w, plan.h);
    await downloadPngAtDpi(await pngBlobFromCanvas(off), plan);
  } catch (error) {
    failure = { error };
  } finally {
    exporting = false;
    if (off) off.width = off.height = 0; // vegeu svgToPng: memòria a Safari
  }
  if (failure) onError?.(failure.error);
  else onSuccess?.(plan);
}

// Rasteritza un SVG (string) a un <img> ja carregat, a mida lògica
// (svgWidth×svgHeight, 1:1). Per compondre'l en un canvas (drawImage) sense
// descarregar-lo — cas d'ús diferent de svgToPng (que sempre desa un PNG).
// ponytail: NO usar createImageBitmap(blob) per SVG — falla a Chromium
// ("source image could not be decoded") encara amb SVG vàlid; el <img> +
// data URL és el camí provat en aquest projecte (svgToPng, engine.js clàssic).
export function rasterizeSvg(svgCode) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("SVG rasterization failed"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgCode)}`;
  });
}

// Escapat SVG estàndard.
export const escapeText = (v) =>
  String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const escapeAttr = (v) => escapeText(v).replace(/"/g, "&quot;");
// Números curts per a atributs SVG.
export const fmt = (v) => Number(Number(v).toFixed(3));
