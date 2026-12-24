"use strict";
/* Radio Weather Globe — public-data prototype for Merry Shipmas.
   Data: NOAA nowCOAST WMS (clouds), Open-Meteo (weather points),
   tle.ivanstanojevic.me (Meteor-M TLEs) + satellite.js (SGP4 in browser).
   No private data, no keys. */

const $ = (id) => document.getElementById(id);
const statusEl = $("status");
function setStatus(text) { if (statusEl) statusEl.textContent = text; }
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}
function fmtTime(d) {
  return d.toLocaleString("en-GB", {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false
  });
}
function fmtUTC(d) {
  const p = (n) => String(n).padStart(2, "0");
  const mon = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][d.getUTCMonth()];
  return d.getUTCDate() + " " + mon + ", " + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes()) + " UTC";
}
function fmtLocalHM(d) {
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
}
/* Feedback (@han): "local" was ambiguous when tracking a remote receiver.
   Bracketed times are always the viewer's browser timezone, never the
   receiver's; say so, with the UTC offset. */
function fmtBrowserHM(d) {
  const offMin = -d.getTimezoneOffset();
  const sign = offMin < 0 ? "-" : "+";
  const abs = Math.abs(offMin);
  const off = "UTC" + sign + Math.floor(abs / 60) +
    (abs % 60 ? ":" + String(abs % 60).padStart(2, "0") : "");
  return fmtLocalHM(d) + " your browser time, " + off;
}
/* Feedback (@mia-li6257/@era): "over you" must say which receiver. */
function receiverLabel() {
  const lat = Number($("obs-lat").value), lon = Number($("obs-lon").value);
  if (!isFinite(lat) || !isFinite(lon)) return "your receiver";
  if (Math.abs(lat - 25.205) < 0.01 && Math.abs(lon - 55.271) < 0.01)
    return "the Dubai demo receiver";
  const la = Math.abs(lat).toFixed(3) + "°" + (lat >= 0 ? "N" : "S");
  const lo = Math.abs(lon).toFixed(3) + "°" + (lon >= 0 ? "E" : "W");
  return "receiver " + la + ", " + lo;
}

/* ---------- Cesium globe ---------- */
/* Embedded previews (hackathon platform iframe) get a compact, lighter
   mode: panels start hidden, lower MSAA/resolution, and an "open full"
   escape hatch. If Cesium or WebGL fails to start, show a fallback card
   with that link instead of a blank globe area. */
const EMBEDDED = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
const SMALL_VIEW = window.innerWidth < 1100 || window.innerHeight < 700;
if (EMBEDDED) document.body.classList.add("embed");
if (SMALL_VIEW) document.body.classList.add("small-view");
function showGlobeFallback() {
  const el = $("globe-fallback");
  if (el) el.hidden = false;
  setStatus("3D globe could not start here — open the full globe.");
}
if (typeof Cesium === "undefined") { showGlobeFallback(); throw new Error("Cesium failed to load"); }
Cesium.Ion.defaultAccessToken = "";
/* Rendering matches our single-target replay pages (which match the main
   site): Esri satellite imagery via ArcGisMapServerImageryProvider with
   brightness/contrast/saturation lift, main-site atmosphere parameters,
   Re:Earth keyless 3D terrain, MSAA 4, no globe lighting darkening. */
let viewer;
try {
  viewer = new Cesium.Viewer("globe", {
  baseLayerPicker: false,
  geocoder: false,
  homeButton: false,
  sceneModePicker: false,
  navigationHelpButton: false,
  animation: false,
  timeline: false,
  fullscreenButton: false,
  vrButton: false,
  infoBox: false,
  selectionIndicator: false,
  baseLayer: false,
  msaaSamples: EMBEDDED ? 2 : 4
  });
} catch (e) { showGlobeFallback(); throw e; }
if (EMBEDDED) viewer.resolutionScale = Math.min(window.devicePixelRatio || 1, 1.25);
/* An iframe may start hidden or 0-sized and only gain its real size after
   load, without a resize event Cesium notices. Nudge it a few times. */
[0, 300, 1000, 2500].forEach((t) => setTimeout(() => { try { viewer.resize(); } catch (e) {} }, t));
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) { try { viewer.resize(); } catch (e) {} }
});
viewer.targetFrameRate = 60;
viewer.scene.skyAtmosphere.show = true;
viewer.scene.skyAtmosphere.atmosphereLightIntensity = 18;
viewer.scene.skyAtmosphere.saturationShift = -0.12;
viewer.scene.skyAtmosphere.brightnessShift = -0.08;
viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString("#0d1420");
/* Fixed late-afternoon sun (11:30 UTC = 15:30 Dubai) so the 3D buildings
   always get long raking shadows in the demo view; countdowns and satellite
   passes use real Date time and are unaffected. */
viewer.clock.currentTime = Cesium.JulianDate.fromIso8601("2026-12-15T11:30:00Z");
viewer.clock.shouldAnimate = false;
viewer.scene.globe.enableLighting = true;
viewer.shadows = true;
viewer.scene.shadowMap.size = 1024;
viewer.scene.shadowMap.softShadows = true;
viewer.scene.shadowMap.maximumDistance = 15000;
viewer.scene.shadowMap.darkness = 0.75;
viewer.scene.globe.depthTestAgainstTerrain = false;
let esriLayer = null;

(async () => {
  try {
    const esri = await Cesium.ArcGisMapServerImageryProvider.fromUrl(
      "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer",
      { credit: "Powered by Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
        enablePickFeatures: false });
    esriLayer = viewer.imageryLayers.addImageryProvider(esri, 0);
    esriLayer.brightness = 1.12;
    esriLayer.contrast = 1.05;
    esriLayer.saturation = 1.15;
  } catch (e) { /* clouds/weather still work without base imagery */ }
  try {
    const terrain = await Cesium.CesiumTerrainProvider.fromUrl(
      "https://terrain.reearth.land/cesium-mesh/ellipsoid");
    viewer.scene.setTerrain(new Cesium.Terrain(terrain));
  } catch (e) {
    viewer.scene.setTerrain(new Cesium.Terrain(new Cesium.EllipsoidTerrainProvider()));
  }
})();

/* Camera defined by TARGET point (replay-page rule), but at globe altitude
   the flat-earth retreat formula breaks: from 6,200 km up, pitch -50 puts
   the Earth 40 degrees off-axis while its angular radius is only ~30
   degrees, so it sinks out of frame. Cesium lookAt handles the curvature:
   target stays centred at any pitch/range. */
function setCam(lon, lat, rangeM, pitchDeg) {
  viewer.camera.lookAt(
    Cesium.Cartesian3.fromDegrees(lon, lat, 0),
    new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(pitchDeg), rangeM)
  );
  viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
}
/* Centre the Middle East demo area; portrait phones get a closer range
   or the Earth shrinks in the tall screen. */
const isPortrait = window.innerHeight > window.innerWidth;
setCam(52.0, 31.0, isPortrait ? 19000000 : 21000000, -88);
const HOME = { lon: 52.0, lat: 31.0, range: isPortrait ? 19000000 : 21000000, pitch: -88 };
function resetView() {
  viewer.camera.flyToBoundingSphere(
    new Cesium.BoundingSphere(Cesium.Cartesian3.fromDegrees(HOME.lon, HOME.lat, 0), 0),
    { offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(HOME.pitch), HOME.range),
      duration: 1.6,
      complete: () => viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY) });
}
$("reset-view").addEventListener("click", resetView);
viewer.screenSpaceEventHandler.setInputAction(resetView,
  Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
/* Easier dragging: gentler tilt limits + spin inertia so the globe
   glides instead of sticking. */
const ctl = viewer.scene.screenSpaceCameraController;
ctl.inertiaSpin = 0.92;
ctl.inertiaTranslate = 0.9;
ctl.minimumZoomDistance = 500;
ctl.maximumZoomDistance = 40000000;

/* Satellite clouds: NOAA nowCOAST global longwave infrared mosaic.
   Keyless WMS, hourly, ~3 km, 60S-60N. One fixed image avoids tile seams. */
const cloudLayer = viewer.imageryLayers.addImageryProvider(
  new Cesium.WebMapServiceImageryProvider({
    url: "https://nowcoast.noaa.gov/geoserver/observations/satellite/ows",
    layers: "global_longwave_imagery_mosaic",
    parameters: { transparent: "true", format: "image/png" },
    maximumLevel: 5,
    credit: "NOAA nowCOAST"
  })
);
cloudLayer.colorToAlpha = Cesium.Color.BLACK;
cloudLayer.colorToAlphaThreshold = 0.45;
let userCloudAlpha = 0.65;
/* NOAA infrared is ~4 km native: at city zoom it becomes giant triangles.
   Fade it out below 60 km camera height, gone under 15 km. */
function updateCloudFade() {
  const h = viewer.camera.positionCartographic.height;
  const fade = Math.max(0, Math.min(1, (h - 15000) / 45000));
  cloudLayer.alpha = userCloudAlpha * fade;
}
cloudLayer.alpha = userCloudAlpha;
viewer.camera.changed.addEventListener(updateCloudFade);
$("toggle-clouds").addEventListener("change", (e) => { cloudLayer.show = e.target.checked; });
$("cloud-opacity").style.setProperty("--pct", $("cloud-opacity").value + "%");
$("cloud-opacity").addEventListener("input", (e) => {
  e.target.style.setProperty("--pct", e.target.value + "%");
  userCloudAlpha = Number(e.target.value) / 100;
  updateCloudFade();
});

/* ---------- Info panel ---------- */
/* Numeric tween (Ola-style easing, native implementation): values roll
   from old to new instead of jumping. */
function tweenText(el, to, format, dur) {
  const from = parseFloat(el.dataset.tweenVal || "0");
  const start = performance.now();
  const ms = dur || 600;
  function frame(t) {
    const k = Math.min(1, (t - start) / ms);
    const e = 1 - Math.pow(1 - k, 3); // easeOutCubic
    el.textContent = format(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(frame);
    else el.dataset.tweenVal = String(to);
  }
  requestAnimationFrame(frame);
}
function showInfo(html) {
  $("info-body").innerHTML = html;
  $("info").hidden = false;
  // Roll the numeric values in the detail card instead of jumping.
  document.querySelectorAll("#info-body .kv dd").forEach((dd) => {
    const m = dd.textContent.match(/^(-?[\d.]+)(.*)$/);
    if (!m) return;
    const target = parseFloat(m[1]), suffix = m[2];
    const decimals = (m[1].split(".")[1] || "").length;
    dd.dataset.tweenVal = "0";
    tweenText(dd, target, (v) => v.toFixed(decimals) + suffix, 550);
  });
}
$("info-close").addEventListener("click", () => { $("info").hidden = true; });


/* Argon balloon GLB from the sonde replay pages, wrapped in the marker
   interface ({entity, update, setShow, destroy}). */
const markerModels = []; // {ent, base} for camera-height icon sizing
function balloonMarker(name, labelText, lon, lat, alt, description, scale) {
  const ent = viewer.entities.add({
    name, description,
    position: Cesium.Cartesian3.fromDegrees(lon, lat, alt),
    model: { uri: "models/balloon_c1.glb", minimumPixelSize: 64, scale: scale || 1.6,
      lightColor: new Cesium.Cartesian3(1.7, 1.7, 1.7) },
    label: { text: labelText, show: false }
  });
  markerModels.push({ ent, base: 64 });
  return {
    entity: ent,
    update(pos) { ent.position = Cesium.Cartesian3.fromDegrees(pos.lon, pos.lat, pos.height); },
    setShow(v) { ent.show = !!v; },
    destroy() { viewer.entities.remove(ent); }
  };
}

/* Neon GLB markers (cloud / satellite / aircraft), same spec family as the
   balloon: glTF 2.0, Y up, origin bottom-centre, PBR flat colours.
   Renamed *_neon on deploy so no browser cache can serve the old
   procedural cloud.glb / satellite.glb that crashed phones on 2026-12-13. */
function glbMarker(uri, scale, minimumPixelSize, headingOffsetDeg, tint, tintAmount, silhouette, replace) {
  return function (name, labelText, lon, lat, alt, description, headingDeg) {
    const position = Cesium.Cartesian3.fromDegrees(lon, lat, alt);
    const orient = (pos, heading) => Cesium.Transforms.headingPitchRollQuaternion(
      pos, new Cesium.HeadingPitchRoll(
        Cesium.Math.toRadians((heading || 0) + (headingOffsetDeg || 0)), 0, 0));
    const ent = viewer.entities.add({
      name, description, position,
      orientation: orient(position, headingDeg),
      model: { uri, minimumPixelSize, scale,
        lightColor: new Cesium.Cartesian3(2.6, 2.6, 2.6),
        silhouetteColor: Cesium.Color.fromCssColorString("#0b1120").withAlpha(0.5),
        silhouetteSize: silhouette != null ? silhouette : 1.0,
        color: tint ? Cesium.Color.fromCssColorString(tint) : Cesium.Color.WHITE,
        colorBlendMode: replace ? Cesium.ColorBlendMode.REPLACE : Cesium.ColorBlendMode.MIX,
        colorBlendAmount: tintAmount != null ? tintAmount : 0.28 },
      label: { text: labelText, show: false }
    });
    markerModels.push({ ent, base: minimumPixelSize });
    return {
      entity: ent,
      update(pos, heading) {
        const p = Cesium.Cartesian3.fromDegrees(pos.lon, pos.lat, pos.height);
        ent.position = p;
        if (heading != null) ent.orientation = orient(p, heading);
      },
      setShow(v) { ent.show = !!v; },
      destroy() {
        viewer.entities.remove(ent);
        const i = markerModels.findIndex((m) => m.ent === ent);
        if (i >= 0) markerModels.splice(i, 1);
      }
    };
  };
}
function flatMarker(draw, sizePx) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  draw(c.getContext("2d"));
  const image = c.toDataURL();
  return function (name, labelText, lon, lat, alt, description) {
    const ent = viewer.entities.add({
      name, description,
      position: Cesium.Cartesian3.fromDegrees(lon, lat, alt),
      billboard: { image, width: sizePx, height: sizePx,
        disableDepthTestDistance: 0,
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 4000000) },
      label: { text: labelText, show: false }
    });
    return {
      entity: ent,
      update(pos) { ent.position = Cesium.Cartesian3.fromDegrees(pos.lon, pos.lat, pos.height); },
      setShow(v) { ent.show = !!v; },
      destroy() { viewer.entities.remove(ent); }
    };
  };
}
function tempColor(t) {
  if (t == null) return "#94a3b8";
  if (t <= 0) return "#38bdf8";
  if (t <= 10) return "#34d399";
  if (t <= 20) return "#facc15";
  if (t <= 28) return "#fb923c";
  return "#ef4444";
}
function weatherMarker(tempC) {
  return flatMarker((ctx) => {
    ctx.beginPath(); ctx.arc(32, 32, 17, 0, Math.PI * 2);
    ctx.fillStyle = tempColor(tempC); ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = "#0b1120"; ctx.stroke();
    ctx.beginPath(); ctx.arc(32, 32, 6, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.9)"; ctx.fill();
  }, 22);
}
const stationMarker = flatMarker((ctx) => {
  // radiosonde launch-site glyph: balloon envelope + strings + payload box
  ctx.lineWidth = 5; ctx.strokeStyle = "#0b1120"; ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(24, 40); ctx.lineTo(29, 52);
  ctx.moveTo(40, 40); ctx.lineTo(35, 52);
  ctx.stroke();
  ctx.beginPath(); ctx.ellipse(32, 24, 17, 20, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#f59e0b"; ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#0b1120";
  ctx.fillRect(26, 52, 12, 9);
}, 26);
const satelliteMarker = glbMarker("models/satellite_vc.glb", 1.8, 72);
/* Cesium's HPR frame treats model +X as forward; the Neon aircraft nose
   is +Z, i.e. 90 deg clockwise from heading — crab-walking sideways.
   Offset -90 puts the nose on the heading. */
const aircraftMarker = glbMarker("models/aircraft_vc.glb", 1.1, 44, -90, "#22d3ee", 0.9, 0, true);

/* Icon size by camera height: full size regionally, ~half at globe scale
   so the Gulf cluster stops overlapping. Smooth log interpolation. */
function iconScaleFactor() {
  const h = viewer.camera.positionCartographic.height;
  const t = Math.max(0, Math.min(1,
    (Math.log10(Math.max(h, 1)) - Math.log10(400000)) /
    (Math.log10(6000000) - Math.log10(400000))));
  return 1 - 0.48 * t;
}
function updateIconSizes() {
  const f = iconScaleFactor();
  for (const m of markerModels) {
    if (m.ent.model) m.ent.model.minimumPixelSize = Math.round(m.base * f);
  }
}
viewer.camera.changed.addEventListener(updateIconSizes);

/* ---------- Weather points (Open-Meteo, CORS-friendly) ---------- */
const WEATHER_POINTS = [
  ["Dubai", 25.20, 55.27], ["Riyadh", 24.71, 46.68], ["Doha", 25.29, 51.53],
  ["Muscat", 23.59, 58.41], ["Tehran", 35.69, 51.39], ["Baghdad", 33.31, 44.36],
  ["Cairo", 30.04, 31.24], ["Istanbul", 41.01, 28.98],
  ["Xiamen", 24.48, 118.09], ["Fuzhou", 26.08, 119.30], ["Shantou", 23.35, 116.68],
  ["Taipei", 25.03, 121.56], ["Shanghai", 31.23, 121.47], ["Beijing", 39.90, 116.40],
  ["Hong Kong", 22.32, 114.17], ["Tokyo", 35.68, 139.69], ["Seoul", 37.57, 126.98],
  ["Singapore", 1.35, 103.82], ["Sydney", -33.87, 151.21], ["London", 51.51, -0.13],
  ["New York", 40.71, -74.01], ["San Francisco", 37.77, -122.42]
];
const weatherEntities = [];
async function loadWeather() {
  const lats = WEATHER_POINTS.map((p) => p[1]).join(",");
  const lons = WEATHER_POINTS.map((p) => p[2]).join(",");
  const url = "https://api.open-meteo.com/v1/forecast?latitude=" + lats +
    "&longitude=" + lons +
    "&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,cloud_cover,pressure_msl";
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("Open-Meteo HTTP " + res.status);
    const data = await res.json();
    const rows = Array.isArray(data) ? data : [data];
    rows.forEach((row, i) => {
      const [name, lat, lon] = WEATHER_POINTS[i];
      const c = row.current || {};
      const label = name + " " + (c.temperature_2m != null ? Math.round(c.temperature_2m) + "°C" : "");
      const ent = weatherMarker(c.temperature_2m)(name, label, lon, lat, 2000,
          "<h3>" + esc(name) + "</h3>" +
          "<p class=\"info-sub\">Live weather · Open-Meteo " + esc(c.time || "") + " UTC</p>" +
          "<dl class=\"kv\">" +
          "<div><dt>Temperature</dt><dd>" + esc(c.temperature_2m) + " °C</dd></div>" +
          "<div><dt>Humidity</dt><dd>" + esc(c.relative_humidity_2m) + " %</dd></div>" +
          "<div><dt>Wind</dt><dd>" + esc(c.wind_speed_10m) + " km/h from " + esc(c.wind_direction_10m) + "°</dd></div>" +
          "<div><dt>Cloud cover</dt><dd>" + esc(c.cloud_cover) + " %</dd></div>" +
          "<div><dt>Pressure</dt><dd>" + esc(c.pressure_msl) + " hPa</dd></div>" +
          "</dl>");
      weatherEntities.push(ent);
    });
    setStatus("Weather points loaded (" + rows.length + "). Click a point.");
  } catch (err) {
    console.warn(err);
    if (!loadWeather.retried) {
      loadWeather.retried = true;
      setTimeout(loadWeather, 4000);
      setStatus("Weather points retrying…");
    } else {
      setStatus("Weather points failed to load; globe and passes still work.");
    }
  }
}
$("toggle-weather").addEventListener("change", (e) => {
  weatherEntities.forEach((m) => m.setShow(e.target.checked));
});

/* ---------- Radiosonde launch stations + countdown ---------- */
const SONDE_STATIONS = [
  ["Dubai", 25.20, 55.27], ["Riyadh", 24.71, 46.68], ["Doha", 25.29, 51.53],
  ["Muscat", 23.59, 58.41],
  ["Fuzhou 58847", 26.08, 119.30], ["Shantou 59316", 23.35, 116.68],
["Taipei 58968", 25.03, 121.56],
  ["Shanghai 58367", 31.40, 121.48], ["Beijing 54511", 39.93, 116.28],
  ["Hong Kong 45004", 22.31, 114.17], ["Naha 47936", 26.21, 127.69],
  ["SANTA-1 Rovaniemi", 66.50, 25.70]
];
const sondeEntities = [];
SONDE_STATIONS.forEach(([name, lat, lon]) => {
  const num = name.match(/\d{5}/);
  const santa = name.startsWith("SANTA-1");
  const short = santa ? "SANTA-1" : (num ? num[0] : name);
  const ent = glbMarker("models/station_vc.glb", 1.1, 52)("radiosonde:" + name, (santa ? "🎅 " : "🎈 ") + short, lon, lat, 0,
    santa
      ? "<h3>SANTA-1 · Rovaniemi</h3><p>Holiday upper-air sounding (SIMULATED). " +
        "Merry Shipmas from the Arctic Circle — the reindeer handle the 400 MHz " +
        "telemetry tonight.</p>"
      : "<h3>" + esc(name) + "</h3><p>Radiosonde station. Balloons launch about 45 min " +
        "before the 00 / 12 UTC synoptic times (07:15 / 19:15 in China). " +
        "Listen near 400–406 MHz with an SDR and a simple ground-plane antenna.</p>");
  sondeEntities.push(ent);
});
$("toggle-sonde").addEventListener("change", (e) => {
  sondeEntities.forEach((m) => m.setShow(e.target.checked));
});

function nextSondeLaunch(now) {
  // Typical launch window: ~45 min before the 00 / 12 UTC synoptic times,
  // i.e. 23:15 / 11:15 UTC (07:15 / 19:15 in China).
  const candidates = [];
  for (let d = -1; d <= 1; d++) {
    const base = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + d);
    candidates.push(new Date(base + 11.25 * 3600000));
    candidates.push(new Date(base + 23.25 * 3600000));
  }
  return candidates.filter((t) => t > now).sort((a, b) => a - b)[0];
}
function tickCountdown() {
  const now = new Date();
  const next = nextSondeLaunch(now);
  const mins = Math.max(0, Math.round((next - now) / 60000));
  const h = Math.floor(mins / 60), m = mins % 60;
  $("sonde-countdown").textContent =
    (h > 0 ? h + " h " : "") + m + " min  ·  " + fmtUTC(next) +
    " (" + fmtBrowserHM(next) + ")";
}
tickCountdown();
setInterval(tickCountdown, 30000);

/* ---------- Meteor-M pass prediction (SGP4 in the browser) ---------- */
const SATS = [
  { name: "METEOR-M2 3", norad: 57166 },
  { name: "METEOR-M2 4", norad: 59051 }
];
let satRecords = [];
const satEntities = [];

async function loadTles() {
  const out = [];
  for (const sat of SATS) {
    const key = "rwg-tle-" + sat.norad;
    let tle = null, cachedAt = 0;
    try {
      const raw = localStorage.getItem(key);
      if (raw) { const c = JSON.parse(raw); tle = c.tle; cachedAt = c.at; }
    } catch (e) { /* storage unavailable */ }
    if (!tle || Date.now() - cachedAt > 12 * 3600000) {
      try {
        const res = await fetch("https://tle.ivanstanojevic.me/api/tle/" + sat.norad);
        if (!res.ok) throw new Error("TLE HTTP " + res.status);
        tle = await res.json();
        try { localStorage.setItem(key, JSON.stringify({ tle, at: Date.now() })); } catch (e) {}
      } catch (err) {
        console.warn("TLE fetch failed, using cache if any", sat.name, err);
      }
    }
    if (tle && tle.line1 && tle.line2) {
      out.push({ name: sat.name, norad: sat.norad, tleDate: tle.date,
                 rec: satellite.twoline2satrec(tle.line1, tle.line2) });
    }
  }
  return out;
}

function lookAngles(rec, date, observer) {
  const pv = satellite.propagate(rec, date);
  if (!pv || !pv.position) return null;
  const gmst = satellite.gstime(date);
  const posEcf = satellite.eciToEcf(pv.position, gmst);
  const look = satellite.ecfToLookAngles(observer, posEcf);
  const geo = satellite.eciToGeodetic(pv.position, gmst);
  return {
    elevationDeg: satellite.radiansToDegrees(look.elevation),
    azimuthDeg: (satellite.radiansToDegrees(look.azimuth) + 360) % 360,
    rangeKm: look.rangeSat,
    lat: satellite.radiansToDegrees(geo.latitude),
    lon: satellite.radiansToDegrees(geo.longitude),
    heightKm: geo.height
  };
}

function predictPasses(observerLat, observerLon) {
  const observer = {
    latitude: satellite.degreesToRadians(observerLat),
    longitude: satellite.degreesToRadians(observerLon),
    height: 0.05
  };
  const start = new Date();
  const passes = [];
  for (const sat of satRecords) {
    let cur = null;
    for (let s = 0; s <= 36 * 3600; s += 30) {
      const t = new Date(start.getTime() + s * 1000);
      const la = lookAngles(sat.rec, t, observer);
      const el = la ? la.elevationDeg : -90;
      if (el > 10) {
        if (!cur) cur = { name: sat.name, aos: t, maxEl: el, maxT: t, maxAz: la.azimuthDeg };
        if (el > cur.maxEl) { cur.maxEl = el; cur.maxT = t; cur.maxAz = la.azimuthDeg; }
        cur.los = t;
      } else if (cur) {
        passes.push(cur); cur = null;
      }
    }
    if (cur) passes.push(cur);
  }
  return passes.sort((a, b) => a.aos - b.aos).slice(0, 6);
}

function renderPasses() {
  updateGridLocator();
  const lat = Number($("obs-lat").value), lon = Number($("obs-lon").value);
  if (!isFinite(lat) || !isFinite(lon)) {
    $("pass-list").textContent = "Enter a valid latitude and longitude.";
    return;
  }
  if (!satRecords.length) {
    $("pass-list").textContent = "TLEs not loaded yet — check your connection and reload.";
    return;
  }
  const passes = predictPasses(lat, lon);
  if (!passes.length) {
    $("pass-list").textContent = "No pass above 10° in the next 36 hours from here.";
    return;
  }
  window.__passes = passes;
  updateNextPassPill();
  $("pass-list").innerHTML = passes.map((p, i) => {
    const day = p.maxT.getHours() >= 7 && p.maxT.getHours() < 17;
    return "<div class='pass' data-idx='" + i + "' title='Click to fly to this pass'><b>" + esc(p.name) + "</b> · max " + Math.round(p.maxEl) + "° " +
      (day ? "(daylight, visible channels)" : "(night, infrared)") + "<br>" +
      "AOS " + esc(fmtUTC(p.aos)) + " (" + esc(fmtBrowserHM(p.aos)) + ") → max " +
      esc(fmtUTC(p.maxT).slice(-9)) + " (az " + Math.round(p.maxAz) + "°) → LOS " +
      esc(fmtUTC(p.los).slice(-9)) + "</div>";
  }).join("");
}

function maidenhead(lat, lon) {
  const A = "ABCDEFGHIJKLMNOPQR", a = "abcdefghijklmnopqrstuvwx";
  let x = lon + 180, y = lat + 90, out = "";
  out += A[Math.floor(x / 20)] + A[Math.floor(y / 10)];
  x %= 20; y %= 10;
  out += Math.floor(x / 2) + "" + Math.floor(y);
  x %= 2; y %= 1;
  out += a[Math.floor(x * 12)] + a[Math.floor(y * 24)];
  return out;
}
function updateGridLocator() {
  const lat = Number($("obs-lat").value), lon = Number($("obs-lon").value);
  if (isFinite(lat) && isFinite(lon)) {
    $("grid-locator").textContent = "Grid locator: " + maidenhead(lat, lon) +
      " · " + lat.toFixed(3) + ", " + lon.toFixed(3);
  }
}
function updateNextPassPill() {
  const pill = $("next-pass");
  const passes = window.__passes || [];
  const now = new Date();
  const p = passes.find((q) => q.los > now);
  if (!p) { pill.hidden = true; return; }
  pill.hidden = false;
  if (p.aos <= now) {
    pill.innerHTML = "<b>" + esc(p.name) + "</b> overhead " + esc(receiverLabel()) + " now · max " +
      Math.round(p.maxEl) + "° · tune 137.9 MHz";
  } else {
    const sec = Math.max(0, Math.round((p.aos - now) / 1000));
    const hh = Math.floor(sec / 3600), mm = Math.floor((sec % 3600) / 60), ss = sec % 60;
    const cd = (hh > 0 ? hh + "h " : "") + String(mm).padStart(2, "0") + ":" + String(ss).padStart(2, "0");
    pill.innerHTML = "<b>" + esc(p.name) + "</b> over " + esc(receiverLabel()) + " in " + cd +
      " · max " + Math.round(p.maxEl) + "° · 137.9 MHz";
  }
}
setInterval(updateNextPassPill, 1000);
let passArc = null;
$("pass-list").addEventListener("click", (e) => {
  const div = e.target.closest(".pass");
  if (!div || !window.__passes) return;
  const p = window.__passes[Number(div.dataset.idx)];
  if (!p) return;
  const lat = Number($("obs-lat").value), lon = Number($("obs-lon").value);
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(lon, lat - 18, 4200000),
    orientation: { heading: 0, pitch: Cesium.Math.toRadians(-55), roll: 0 },
    duration: 2.2
  });
  const rec = (satRecords.find((r) => r.name === p.name) || {}).rec;
  if (!rec) return;
  const pts = [];
  for (let t = p.aos.getTime(); t <= p.los.getTime(); t += 20000) {
    const la = lookAngles(rec, new Date(t), { latitude: 0, longitude: 0, height: 0 });
    if (la) pts.push(Cesium.Cartesian3.fromDegrees(la.lon, la.lat, la.heightKm * 1000));
  }
  if (passArc) viewer.entities.remove(passArc);
  if (pts.length > 1) {
    passArc = viewer.entities.add({
      name: "selected pass arc",
      polyline: { positions: pts, width: 5,
        material: Cesium.Color.fromCssColorString("#f59e0b").withAlpha(0.95) }
    });
  }
});

function drawSatellites() {
  satEntities.forEach((m) => { if (m.destroy) m.destroy(); else viewer.entities.remove(m); });
  satEntities.length = 0;
  const now = new Date();
  for (const sat of satRecords) {
    const la = lookAngles(sat.rec, now, {
      latitude: satellite.degreesToRadians(Number($("obs-lat").value) || 25.205),
      longitude: satellite.degreesToRadians(Number($("obs-lon").value) || 55.271),
      height: 0.05
    });
    if (!la) continue;
    // Ground track: next 100 minutes
    const track = [];
    for (let s = 0; s <= 6000; s += 120) {
      const t = new Date(now.getTime() + s * 1000);
      const p = lookAngles(sat.rec, t, {
        latitude: 0, longitude: 0, height: 0
      });
      if (p) track.push(Cesium.Cartesian3.fromDegrees(p.lon, p.lat, p.heightKm * 1000));
    }
    const ent = satelliteMarker(sat.name, "🛰 " + sat.name, la.lon, la.lat, la.heightKm * 1000,
      "<h3>" + esc(sat.name) + "</h3><p>LRPT weather pictures at 137.100 / 137.900 MHz, " +
        "72k / 80k OQPSK, about 1 km resolution. Height " + Math.round(la.heightKm) + " km.</p>");
    satEntities.push(ent);
    // Radio horizon footprint: central angle acos(R/(R+h)) at satellite
    // height. Drawn as a spherical circle polyline + translucent polygon
    // (Cesium ellipse geometry misbehaves at 3,000 km radii).
    const horizonRad = Math.acos(6371 / (6371 + la.heightKm));
    const lat0 = Cesium.Math.toRadians(la.lat), lon0 = Cesium.Math.toRadians(la.lon);
    const circle = [];
    for (let b = 0; b <= 360; b += 4) {
      const brg = Cesium.Math.toRadians(b);
      const lat1 = Math.asin(Math.sin(lat0) * Math.cos(horizonRad) +
        Math.cos(lat0) * Math.sin(horizonRad) * Math.cos(brg));
      const lon1 = lon0 + Math.atan2(
        Math.sin(brg) * Math.sin(horizonRad) * Math.cos(lat0),
        Math.cos(horizonRad) - Math.sin(lat0) * Math.sin(lat1));
      circle.push(Cesium.Cartesian3.fromRadians(lon1, lat1, 3000));
    }
    satEntities.push(viewer.entities.add({
      name: sat.name + " footprint",
      polygon: {
        hierarchy: new Cesium.PolygonHierarchy(circle),
        material: Cesium.Color.fromCssColorString("#ff7b72").withAlpha(0.07),
        height: 3000
      },
      polyline: {
        positions: circle, width: 2,
        material: Cesium.Color.fromCssColorString("#ff7b72").withAlpha(0.75)
      }
    }));
    if (track.length > 1) {
      satEntities.push(viewer.entities.add({
        name: sat.name + " track",
        polyline: { positions: track, width: 2,
          material: Cesium.Color.fromCssColorString("#ff7b72").withAlpha(0.65) }
      }));
    }
  }
}
$("toggle-sat").addEventListener("change", (e) => {
  satEntities.forEach((m) => { if (m.setShow) m.setShow(e.target.checked); else m.show = e.target.checked; });
});
function flyToObserver() {
  const lat = parseFloat($("obs-lat").value), lon = parseFloat($("obs-lon").value);
  if (isFinite(lat) && isFinite(lon))
    viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(lon, lat - 12, 4200000), duration: 2.2 });
}
$("obs-apply").addEventListener("click", () => { renderPasses(); drawSatellites(); flyToObserver(); });
$("obs-geo").addEventListener("click", () => {
  if (!navigator.geolocation) { setStatus("Geolocation is not available in this browser."); return; }
  navigator.geolocation.getCurrentPosition((pos) => {
    $("obs-lat").value = pos.coords.latitude.toFixed(3);
    $("obs-lon").value = pos.coords.longitude.toFixed(3);
    renderPasses(); drawSatellites(); flyToObserver();
  }, () => setStatus("Could not get your location; type lat/lon instead."));
});

/* Selection: pulsing amber ring follows the selected point, its canvas
   label turns accent, and clicking empty space clears both. */
window.__rwgSelected = null;
const selRing = viewer.entities.add({
  name: "__selection_ring",
  position: new Cesium.CallbackProperty(() => {
    const ent = window.__rwgSelected;
    if (!ent || !ent.position) return Cesium.Cartesian3.fromDegrees(0, -90, 0);
    return ent.position.getValue ? ent.position.getValue(Cesium.JulianDate.now()) : ent.position;
  }, false),
  point: {
    pixelSize: new Cesium.CallbackProperty(
      () => 30 + 7 * Math.sin(Date.now() / 280), false),
    color: Cesium.Color.fromCssColorString("#f59e0b").withAlpha(0.18),
    outlineColor: Cesium.Color.fromCssColorString("#fbbf24"),
    outlineWidth: 3,
    disableDepthTestDistance: 0
  },
  show: false
});
let selPrevStyle = null;
function selectEntity(ent) {
  const prev = window.__rwgSelected;
  if (prev && prev.point && selPrevStyle) {
    prev.point.color = selPrevStyle.color;
    prev.point.pixelSize = selPrevStyle.pixelSize;
    prev.point.outlineColor = selPrevStyle.outlineColor;
    prev.point.outlineWidth = selPrevStyle.outlineWidth;
  }
  selPrevStyle = null;
  window.__rwgSelected = ent || null;
  selRing.show = !!ent;
  if (ent && ent.point) {
    const now = Cesium.JulianDate.now();
    selPrevStyle = {
      color: ent.point.color.getValue(now),
      pixelSize: ent.point.pixelSize.getValue(now),
      outlineColor: ent.point.outlineColor.getValue(now),
      outlineWidth: ent.point.outlineWidth.getValue(now)
    };
    ent.point.color = Cesium.Color.fromCssColorString("#f59e0b");
    ent.point.pixelSize = Math.max(14, selPrevStyle.pixelSize + 6);
    ent.point.outlineColor = Cesium.Color.WHITE;
    ent.point.outlineWidth = 2;
  }
}
$("info-close").addEventListener("click", () => selectEntity(null));

/* Click handling for entities */
const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
handler.setInputAction((click) => {
  const lab = (window.__rwgLabels || []).find((d) => d.ent &&
    click.position.x >= d.x && click.position.x <= d.x + d.w &&
    click.position.y >= d.y && click.position.y <= d.y + d.h);
  const picked = lab ? { id: lab.ent }
    : (viewer.scene.drillPick(click.position, 1, 16, 16)[0] ||
       viewer.scene.pick(click.position));
  const pickedEnt = Cesium.defined(picked) && picked.id
    ? (picked.id.parent || picked.id) : null;
  if (pickedEnt && pickedEnt.description &&
      pickedEnt.name !== "__selection_ring") {
    selectEntity(pickedEnt);
    const info = $("info");
    const rect = info.getBoundingClientRect();
    if (rect.width) {
      const ox = Math.max(0, Math.min(100, ((click.position.x - rect.left) / rect.width) * 100));
      const oy = Math.max(0, Math.min(100, ((click.position.y - rect.top) / rect.height) * 100));
      info.style.transformOrigin = ox + "% " + oy + "%";
    }
    info.classList.remove("info-in");
    void info.offsetWidth; // restart the entrance motion
    info.classList.add("info-in");
    showInfo(pickedEnt.description.getValue ? pickedEnt.description.getValue() : pickedEnt.description);
  } else {
    selectEntity(null);
    $("info").hidden = true;
  }
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);

/* ---------- Boot ---------- */
loadWeather();
loadTles().then((records) => {
  satRecords = records;
  if (records.length) {
    const ages = records.map((r) => {
      const d = r.tleDate ? new Date(r.tleDate) : null;
      return d && isFinite(d) ? Math.max(0, Math.round((Date.now() - d) / 3600000)) : null;
    }).filter((v) => v != null);
    setStatus("Meteor TLEs loaded (" + records.map((r) => r.name).join(", ") + ")" +
      (ages.length ? " · TLE age ~" + Math.max(...ages) + " h" : "") + ".");
    renderPasses();
    drawSatellites();
    setInterval(drawSatellites, 30000);
  } else {
    $("pass-list").textContent = "Could not load Meteor TLEs. Check your connection and reload.";
  }
});

/* ---------- Simulated receiver demo (synthetic data only) ----------
   Inspired by SDR apps' built-in test signals: everything here is
   generated in the browser, labelled SIMULATED, and derived from no
   real reception, location, or timestamp. Safe to publish. */
const simEntities = [];
let simTimer = null;
let simPlaying = false;
let simDisplayAlt = 0;

function simSondeTrajectory() {
  // Simulated launch near Dubai (demo centre, Middle East). Ascent 5 m/s to 28 km,
  // wind drift grows with altitude, then parachute descent at ~5 m/s.
  const pts = [];
  let lat = 25.20, lon = 55.27, alt = 0;
  const dt = 60; // 1 simulated minute per step
  for (let t = 0; t <= 140 * 60; t += dt) {
    const tempC = alt < 11000 ? 34 - 6.5 * (alt / 1000) : -56 + Math.max(0, (alt - 20000) / 1000);
    const pressure = 1013 * Math.exp(-alt / 7500);
    pts.push({ t, lat, lon, alt, tempC, pressure });
    const rising = alt < 28000 && t < 95 * 60;
    alt += (rising ? 5 : -5.5) * dt;
    if (alt < 0) { pts.push({ t: t + dt, lat, lon, alt: 0, tempC: 24, pressure: 1013 }); break; }
    const windMs = 4 + 26 * Math.min(1, alt / 12000); // m/s, mostly eastward aloft
    lon += (windMs * dt) / (111320 * Math.cos(lat * Math.PI / 180));
    lat += (windMs * 0.22 * dt) / 110540;
  }
  return pts;
}

const simTraj = simSondeTrajectory();
const simLine = viewer.entities.add({
  name: "Simulated sonde trajectory",
  polyline: {
    positions: simTraj.map((p) => Cesium.Cartesian3.fromDegrees(p.lon, p.lat, p.alt)),
    width: 2,
    material: new Cesium.PolylineDashMaterialProperty({
      color: Cesium.Color.fromCssColorString("#7ee787").withAlpha(0.75)
    })
  },
  description: "<h3>Simulated radiosonde flight</h3><p>Synthetic demo data generated in your browser. " +
    "Not a real reception. A real balloon rises at about 5 m/s to roughly 28 km, bursts, " +
    "and descends by parachute while drifting with the wind.</p>"
});
simEntities.push(simLine);

const simBalloon = balloonMarker("Simulated sonde", "🎈 SIM sonde",
  simTraj[0].lon, simTraj[0].lat, simTraj[0].alt,
  "<h3>Simulated sonde</h3><p>Synthetic demo data. Press “Play simulated sonde flight”.</p>", 1.8);
simEntities.push(simBalloon);

/* Synthetic aircraft around a generic demo centre (Dubai / Gulf area, like common SDR demo data).
   Callsigns are SIMxxx on purpose: these are not real flights. */
const simPlanes = [];
for (let i = 0; i < 8; i++) {
  const plane = {
    id: "SIM" + String(i + 1).padStart(3, "0"),
    lat: 25.20 + (Math.sin(i * 2.39) * 1.6),
    lon: 55.27 + (Math.cos(i * 1.71) * 2.0),
    alt: 6000 + (i % 6) * 1100,
    headingDeg: (i * 47) % 360,
    speedMs: 180 + (i % 5) * 22
  };
  plane.marker = aircraftMarker(plane.id + " (simulated)", "✈ " + plane.id,
    plane.lon, plane.lat, plane.alt,
    "<h3>" + plane.id + " (simulated)</h3><p>Synthetic demo traffic generated in your browser. " +
      "Not ADS-B, not a real flight. Real ADS-B is broadcast at 1090 MHz.</p>",
    plane.headingDeg);
  plane.entity = plane.marker.entity;
  simPlanes.push(plane);
  simEntities.push(plane.marker);
}
// Continuous interpolation: same x20 speed, but per-frame so planes glide
// instead of jumping every 2 s; boundary turns ease round instead of flipping.
let lastPlaneTick = performance.now();
function tickPlanes(now) {
  const dt = Math.min(0.1, (now - lastPlaneTick) / 1000) * 20;
  lastPlaneTick = now;
  for (const p of simPlanes) {
    if (Math.abs(p.lat - 25.20) > 2.2 || Math.abs(p.lon - 55.27) > 2.8) {
      p.targetHeading = (Math.atan2(55.27 - p.lon, 25.20 - p.lat) * 180 / Math.PI + 360) % 360;
    }
    if (p.targetHeading != null) {
      let diff = ((p.targetHeading - p.headingDeg + 540) % 360) - 180;
      const step = Math.max(-3, Math.min(3, diff * 0.04));
      p.headingDeg = (p.headingDeg + step + 360) % 360;
      if (Math.abs(diff) < 2) p.targetHeading = null;
    }
    const rad = p.headingDeg * Math.PI / 180;
    p.lat += (Math.cos(rad) * p.speedMs * dt) / 110540;
    p.lon += (Math.sin(rad) * p.speedMs * dt) / (111320 * Math.cos(p.lat * Math.PI / 180));
    p.marker.update({ lon: p.lon, lat: p.lat, height: p.alt }, p.headingDeg);
  }
  requestAnimationFrame(tickPlanes);
}
requestAnimationFrame(tickPlanes);

$("toggle-sim").addEventListener("change", (e) => {
  simEntities.forEach((m) => { if (m.setShow) m.setShow(e.target.checked); else m.show = e.target.checked; });
});

$("sim-play").addEventListener("click", () => {
  if (simPlaying) return;
  simPlaying = true;
  simDisplayAlt = simTraj[0].alt;
  $("sim-play").innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 1 1 0 12 6 6 0 0 1 0-12ZM8.6 13.8 10.4 18M15.4 13.8 13.6 18M10 18h4v3h-4z"/></svg>Simulated flight playing…';
  const t0 = performance.now(), dur = simTraj.length * 175;
  const step = (now) => {
    const f = Math.min(1, (now - t0) / dur);
    const pos = f * (simTraj.length - 1), i = Math.floor(pos), fr = pos - i;
    const a = simTraj[i], b = simTraj[Math.min(i + 1, simTraj.length - 1)];
    const lon = a.lon + (b.lon - a.lon) * fr, lat = a.lat + (b.lat - a.lat) * fr;
    const alt = a.alt + (b.alt - a.alt) * fr;
    simBalloon.update({ lon, lat, height: alt }, 0);
    simDisplayAlt += (alt - simDisplayAlt) * 0.2;
    simBalloon.entity.label.text =
      "\u{1F388} SIM sonde " + Math.round(simDisplayAlt) + " m \u00B7 " + a.tempC.toFixed(0) + "\u00B0C \u00B7 " +
      Math.round(a.pressure) + " hPa";
    viewer.camera.lookAt(
      Cesium.Cartesian3.fromDegrees(lon, lat, alt),
      new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-50),
        Math.max(90000, alt * 4))
    );
    viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
    if (f < 1) { simTimer = requestAnimationFrame(step); return; }
    simPlaying = false;
    $("sim-play").innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>Play simulated sonde flight';
    showInfo("<h3>Simulated flight complete</h3><p>Synthetic demo data \u2014 burst near 28 km, " +
      "parachute descent, landing downwind. A real sonde transmits temperature, humidity, " +
      "pressure and GPS near 400\u2013406 MHz; receiving it yourself is the radio-amateur part.</p>");
  };
  simTimer = requestAnimationFrame(step);
});

function collapseSheetOnMobile() {
  if (window.innerWidth > 820) return;
  const sheet = $("sheet");
  if (!sheet.classList.contains("sheet-hidden")) {
    sheet.classList.add("sheet-hidden");
    $("panel-toggle").textContent = "Show panels";
    $("panel-toggle").setAttribute("aria-expanded", "false");
  }
}
/* Panel toggle: hide the panels to see the whole globe (mobile especially). */
$("panel-toggle").addEventListener("click", () => {
  const sheet = $("sheet");
  const hidden = sheet.classList.toggle("sheet-hidden");
  $("panel-toggle").textContent = hidden ? "Show panels" : "Hide panels";
  $("panel-toggle").setAttribute("aria-expanded", String(!hidden));
});

/* ---------- Crisp canvas labels (replay-page label engine approach) ----------
   Native Cesium labels are texture-rendered and go fuzzy at oblique angles
   and on high-DPI phones. Like our single-target replay pages, draw labels
   on a 2D canvas each frame instead: JetBrains Mono stack, dark pill backing,
   devicePixelRatio scaling, horizon occlusion, and overlap declutter. */
(function crispLabels() {
  const canvas = document.createElement("canvas");
  canvas.id = "label-canvas";
  canvas.style.cssText = "position:fixed;inset:0;z-index:5;pointer-events:none;";
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  let dpr = 1;
  function resize() {
    dpr = Math.min(EMBEDDED ? 2 : 3, window.devicePixelRatio || 1);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + "px";
    canvas.style.height = window.innerHeight + "px";
  }
  resize();
  window.addEventListener("resize", resize);

  const registry = new Map(); // entity -> {priority}
  function priorityOf(ent) {
    const name = ent.name || "";
    if (name.startsWith("METEOR")) return 90;
    if (name.includes("Simulated sonde") || name.includes("simulated sonde")) return 85;
    if (name.startsWith("SIM")) return 40;
    if (name.includes("radiosonde") || name.includes("Radiosonde")) return 60;
    return 50; // weather cities
  }
  function scan() {
    for (const ent of viewer.entities.values) {
      if (!ent.label || registry.has(ent) || ent.name === "__selection_ring") continue;
      const text = ent.label.text && ent.label.text.getValue
        ? ent.label.text.getValue(Cesium.JulianDate.now()) : ent.label.text;
      if (!text) continue;
      registry.set(ent, { priority: priorityOf(ent) });
      ent.label.show = false; // canvas takes over
    }
  }
  scan();
  setInterval(scan, 1000);


  /* Unified 24-grid stroke icons (icon-design style: 1.5px stroke at 24,
     round caps/joins), drawn on canvas in place of emoji prefixes so
     labels look the same on every platform. */
  const ICON_PATHS = {
    balloon: "M12 3a6 6 0 1 1 0 12 6 6 0 0 1 0-12ZM8.6 13.8 10.4 18M15.4 13.8 13.6 18M10 18h4v3h-4z",
    satellite: "M12 8l4 4-4 4-4-4zM9.5 9.5 4 4M6.5 3.5 3.5 6.5M8 3l1.5 1.5M3 8l1.5 1.5M14.5 14.5 20 20M17.5 20.5l3-3M16 21l-1.5-1.5M21 16l-1.5 1.5",
    plane: "M21 3 10.5 13.5M21 3l-6.8 18-3.7-7.5L3 9.8z",
    cloud: "M7 18h10.2a3.8 3.8 0 0 0 .6-7.5A5.5 5.5 0 0 0 7.1 8.7 4.2 4.2 0 0 0 7 18Z",
    building: "M12 3v3M9 21V9l3-3 3 3v12M6 21h12M12 12v.01M12 16v.01"
  };
  function iconKindOf(text) {
    if (text.startsWith("🎈")) return "balloon";
    if (text.startsWith("🛰")) return "satellite";
    if (text.startsWith("✈")) return "plane";
    if (text.includes("°C")) return "cloud";
    if (text.includes("Burj")) return "building";
    return null;
  }
  function drawIcon(kind, x, y, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5 * 24 / size * 0.62;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(new Path2D(ICON_PATHS[kind]));
    ctx.restore();
  }
  const scratch = new Cesium.Cartesian3();
  const camScratch = new Cesium.Cartesian3();
  viewer.scene.postRender.addEventListener(() => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    const now = Cesium.JulianDate.now();
    const camPos = viewer.camera.positionWC;
    const items = [];
    for (const [ent, meta] of registry) {
      // Satellites are rebuilt every 30 s; prune destroyed entities or
      // their labels pile up along the orbit (Neon spotted this).
      if (!viewer.entities.contains(ent)) { registry.delete(ent); continue; }
      if (ent.show === false || !ent.position) continue;
      const pos = ent.position.getValue ? ent.position.getValue(now, scratch) : ent.position;
      if (!pos) continue;
      // Horizon occlusion: hide surface labels on the far side of the Earth.
      const normal = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(pos, camScratch);
      const toCam = Cesium.Cartesian3.subtract(camPos, pos, new Cesium.Cartesian3());
      const alt = Cesium.Cartographic.fromCartesian(pos).height || 0;
      if (Cesium.Cartesian3.dot(normal, toCam) < -alt * 0.5) continue;
      const win = Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, pos);
      if (!win || win.x < -80 || win.y < -40 || win.x > window.innerWidth + 80 || win.y > window.innerHeight + 40) continue;
      const text = ent.label.text.getValue ? ent.label.text.getValue(now) : ent.label.text;
      if (!text) continue;
      // Landmark labels (Burj) only make sense regionally.
      if (String(text).includes("Burj") &&
          viewer.camera.positionCartographic.height > 400000) continue;
      const selected = window.__rwgSelected === ent;
      /* Small embedded previews crowd fast: keep satellite/sonde/station
         labels, drop weather-city and SIM-plane labels unless selected. */
      if ((EMBEDDED || window.innerWidth < 1100 || window.innerHeight < 700) &&
          meta.priority < 60 && !selected) continue;
      /* Feedback (@mia-li6257/@mig661640): at the zoomed-out home view,
         station/weather/SIM labels pile up. Keep only satellites and the
         simulated sonde there; the rest return as you zoom in. */
      if (viewer.camera.positionCartographic.height > 6000000 &&
          meta.priority < 85 && !selected) continue;
      const rawText = String(text);
      items.push({ ent, x: win.x, y: win.y, kind: iconKindOf(rawText),
                   text: rawText.replace(/^[🎈🛰✈]\s*/u, ""),
                   priority: selected ? 100 : meta.priority, selected });
    }
    items.sort((a, b) => b.priority - a.priority);
    ctx.font = "600 12px 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textBaseline = "middle";
    const drawn = [];
    window.__rwgLabels = drawn;
    for (const it of items) {
      const w = Math.ceil(ctx.measureText(it.text).width) + 14 + (it.kind ? 19 : 0);
      const h = 20;
      /* GEV main-site label placement: plate beside the marker, never on
         top of it. Try right, left, above, below (offsets sized for the
         60-76 px 3D icons, whose origin is bottom-centre so the body
         rises above the anchor), first spot that collides with nothing
         already drawn wins; a leader line ties plate back to anchor. */
      const off = Math.round(26 * iconScaleFactor()) + 4;
      const spots = [
        { x: it.x + off, y: it.y - 18 * iconScaleFactor() - h / 2 },
        { x: it.x - off - w, y: it.y - 18 * iconScaleFactor() - h / 2 },
        { x: it.x - w / 2, y: it.y - Math.round(84 * iconScaleFactor()) - h },
        { x: it.x - w / 2, y: it.y + 14 }
      ];
      let rect = null;
      for (const sp of spots) {
        const r = { x: Math.round(sp.x), y: Math.round(sp.y), w, h };
        if (r.x < 2 || r.y < 2 || r.x + w > window.innerWidth - 2 ||
            r.y + h > window.innerHeight - 2) continue;
        const hit = drawn.some((d) =>
          r.x < d.x + d.w + 3 && r.x + r.w + 3 > d.x &&
          r.y < d.y + d.h + 3 && r.y + r.h + 3 > d.y);
        if (!hit) { rect = r; break; }
      }
      if (!rect) {
        if (it.priority < 85) continue; // declutter, keep satellites/sonde
        rect = { x: Math.round(spots[0].x), y: Math.round(spots[0].y), w, h };
      }
      rect.ent = it.ent || null;
      drawn.push(rect);
      const { x, y } = rect;
      // Leader line from anchor to the plate edge nearest it.
      let lx, ly;
      if (rect.y + h < it.y - 4) { lx = x + w / 2; ly = y + h; }
      else if (rect.y > it.y + 4) { lx = x + w / 2; ly = y; }
      else { lx = x >= it.x ? x : x + w; ly = y + h / 2; }
      ctx.beginPath();
      ctx.moveTo(it.x, it.y - 10);
      ctx.lineTo(lx, ly);
      ctx.strokeStyle = "rgba(160,180,220,0.45)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, 6); else ctx.rect(x, y, w, h);
      ctx.fillStyle = it.selected ? "#f59e0b" : "rgba(8,22,34,0.85)";
      ctx.fill();
      ctx.strokeStyle = it.selected ? "#fde68a" : "rgba(255,255,255,0.28)";
      ctx.lineWidth = it.selected ? 2 : 1;
      ctx.stroke();
      const kindColor = { satellite: "#ff7b72", balloon: "#f59e0b",
        cloud: "#7dd3fc", plane: "#a5b4fc", building: "#fcd9a0" }[it.kind];
      if (kindColor && !it.selected) {
        ctx.fillStyle = kindColor;
        ctx.fillRect(x + 1, y + 4, 3, h - 8);
      }
      if (it.kind) drawIcon(it.kind, x + 6, y + 3, 14,
        it.selected ? "#1a1200" : (kindColor || "#7dd3fc"));
      ctx.fillStyle = it.selected ? "#1a1200" : "#ffffff";
      ctx.fillText(it.text, x + 7 + (it.kind ? 19 : 0), y + h / 2 + 0.5);
    }
  });
})();

// ---------- Dubai 3D buildings: pre-baked OSM footprints, auto on drill-down ----------
let buildingsPrimitive = null;
let roofsPrimitive = null;
let buildingsLoading = false;
let sceneMode = "day";
let buildingRows = null;
const BUILDINGS_SHOW_BELOW_M = 45000;
const BUILDING_LOW = Cesium.Color.fromCssColorString("#5b6b82");
const BUILDING_HIGH = Cesium.Color.fromCssColorString("#e8edf3");
const BUILDING_WARM = Cesium.Color.fromCssColorString("#fcd9a0");
function buildingColor(h) {
  const t = Math.max(0, Math.min(1, Math.log10(Math.max(h, 3) / 3) / Math.log10(300 / 3)));
  const c = Cesium.Color.lerp(BUILDING_LOW, BUILDING_HIGH, t, new Cesium.Color());
  if (h >= 300) Cesium.Color.lerp(c, BUILDING_WARM, 0.65, c);
  return c;
}
async function loadBuildings() {
  if (buildingsPrimitive || buildingsLoading) return;
  buildingsLoading = true;
  try {
    const rows = buildingRows || await (await fetch("dubai-buildings.json")).json();
    buildingRows = rows;
    const nightColor = (h) => {
      if (sceneMode === "day") {
        const t = Math.max(0, Math.min(1, Math.log10(Math.max(h, 3) / 3) / Math.log10(300 / 3)));
        const c = Cesium.Color.lerp(
          Cesium.Color.fromCssColorString("#cbb99b"),
          Cesium.Color.fromCssColorString("#f4efe6"), t, new Cesium.Color());
        if (h >= 300) Cesium.Color.lerp(c, Cesium.Color.fromCssColorString("#e8c98a"), 0.5, c);
        return c;
      }
      const t = Math.max(0, Math.min(1, Math.log10(Math.max(h, 3) / 3) / Math.log10(300 / 3)));
      const c = Cesium.Color.lerp(
        Cesium.Color.fromCssColorString("#16283f"),
        Cesium.Color.fromCssColorString("#2e6ea6"), t, new Cesium.Color());
      if (h >= 180) Cesium.Color.lerp(c, Cesium.Color.fromCssColorString("#38bdf8"), 0.35, c);
      return c;
    };
    const instances = rows.map(([h, flat]) => new Cesium.GeometryInstance({
      geometry: new Cesium.PolygonGeometry({
        polygonHierarchy: new Cesium.PolygonHierarchy(Cesium.Cartesian3.fromDegreesArray(flat)),
        extrudedHeight: h, closeBottom: false,
        vertexFormat: Cesium.VertexFormat.POSITION_NORMAL_AND_ST }),
      attributes: { color: Cesium.ColorGeometryInstanceAttribute.fromColor(nightColor(h).withAlpha(sceneMode === "day" ? 1 : 0.88)) }
    }));
    let appearance;
    if (sceneMode !== "day") {
      const dubaiCenter = Cesium.Cartesian3.fromDegrees(55.2708, 25.2048, 0);
      const enuFrame = Cesium.Transforms.eastNorthUpToFixedFrame(dubaiCenter);
      const basis = (col) => { const v = Cesium.Matrix4.getColumn(enuFrame, col, new Cesium.Cartesian4());
        return new Cesium.Cartesian3(v.x, v.y, v.z); };
      const mat = new Cesium.Material({ fabric: { type: "DubaiNightFacade" + Date.now(), uniforms: {
        u_center: dubaiCenter, u_east: basis(0), u_north: basis(1), u_up: basis(2),
        u_floorHeight: 3.6, u_bayWidth: 2.8, u_maxGradHeight: 220.0 }, source: `
        float hash21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
        czm_material czm_getMaterial(czm_materialInput materialInput){
          czm_material m=czm_getDefaultMaterial(materialInput);
          vec3 posEC=-materialInput.positionToEyeEC; float camDist=length(posEC);
          vec3 posWC=(czm_inverseView*vec4(posEC,1.0)).xyz;
          vec3 normalWC=normalize(czm_inverseViewRotation*materialInput.normalEC);
          vec3 rel=posWC-u_center;
          vec3 enuPos=vec3(dot(rel,u_east),dot(rel,u_north),dot(rel,u_up));
          vec3 enuNormal=normalize(vec3(dot(normalWC,u_east),dot(normalWC,u_north),dot(normalWC,u_up)));
          float isRoof=smoothstep(0.75,0.92,enuNormal.z);
          float hNorm=clamp(enuPos.z/u_maxGradHeight,0.0,1.0);
          vec3 wallColor=mix(vec3(0.031,0.075,0.133),vec3(0.118,0.275,0.451),pow(hNorm,0.85)*0.5);
          vec3 viewDirEC=normalize(materialInput.positionToEyeEC);
          float fresnel=pow(1.0-clamp(abs(dot(materialInput.normalEC,viewDirEC)),0.0,1.0),2.6);
          wallColor+=vec3(0.18,0.48,0.78)*fresnel*0.32;
          vec2 hn=enuNormal.xy; float hLen=length(hn);
          vec2 tangent=hLen>0.001?vec2(-hn.y,hn.x)/hLen:vec2(1.0,0.0);
          float u=dot(enuPos.xy,tangent); float v=enuPos.z;
          vec2 gridCoord=vec2(u/u_bayWidth,v/u_floorHeight);
          vec2 cellId=floor(gridCoord); vec2 cellUV=fract(gridCoord);
          vec2 fw=fwidth(gridCoord); float pixelFreq=max(fw.x,fw.y);
          float detailFactor=1.0-smoothstep(0.40,1.25,pixelFreq);
          vec2 aa=max(fw*1.15,vec2(0.025));
          float wx=smoothstep(0.18-aa.x,0.18+aa.x,cellUV.x)*(1.0-smoothstep(0.82-aa.x,0.82+aa.x,cellUV.x));
          float wy=smoothstep(0.28-aa.y,0.28+aa.y,cellUV.y)*(1.0-smoothstep(0.76-aa.y,0.76+aa.y,cellUV.y));
          float windowMask=mix(0.28,wx*wy,detailFactor);
          float roomRand=hash21(cellId+floor(enuNormal.xy*10.0));
          float floorRand=hash21(vec2(cellId.y,floor(u/28.0)));
          float litProb=mix(0.38,0.72,step(0.65,floorRand));
          float isLit=step(1.0-litProb,roomRand);
          float aboveBase=smoothstep(2.5,5.5,v);
          vec3 warmLight=mix(vec3(1.0,0.68,0.24),vec3(1.0,0.86,0.52),hash21(cellId*1.7));
          vec3 winColor=mix(warmLight,vec3(0.62,0.86,1.0),step(0.82,hash21(cellId*3.1)));
          float distFade=1.0-0.55*smoothstep(2500.0,12000.0,camDist);
          vec3 litFacade=wallColor+winColor*(0.9*windowMask*isLit*(1.0-isRoof)*aboveBase*distFade*1.15);
          vec3 roofColor=vec3(0.055,0.115,0.195)+vec3(0.08,0.20,0.35)*fresnel*0.25;
          m.diffuse=mix(litFacade,roofColor,isRoof); m.alpha=1.0; return m;
        }` } });
      appearance = new Cesium.MaterialAppearance({ material: mat, translucent: false, closed: true, flat: true });
      const bloom = viewer.scene.postProcessStages.bloom;
      bloom.enabled = false; bloom.uniforms.contrast = 118; bloom.uniforms.brightness = -0.15;
      bloom.uniforms.delta = 1.0; bloom.uniforms.sigma = 2.2; bloom.uniforms.stepSize = 1.5;
    } else {
      viewer.scene.postProcessStages.bloom.enabled = false;
      appearance = new Cesium.PerInstanceColorAppearance({ flat: false, translucent: false });
    }
    buildingsPrimitive = viewer.scene.primitives.add(new Cesium.Primitive({
      geometryInstances: instances, appearance, asynchronous: true
    }));
    const outlines = rows.filter(([h]) => sceneMode !== "day" && h >= 25).map(([h, flat]) =>
      new Cesium.GeometryInstance({
        geometry: new Cesium.PolygonOutlineGeometry({
          polygonHierarchy: new Cesium.PolygonHierarchy(Cesium.Cartesian3.fromDegreesArray(flat)),
          height: h + 0.3 }),
        attributes: { color: Cesium.ColorGeometryInstanceAttribute.fromColor(
          Cesium.Color.fromCssColorString(h >= 120 ? "#FFD27D" : "#D99B43").withAlpha(0.85)) }
      }));
    roofsPrimitive = viewer.scene.primitives.add(new Cesium.Primitive({
      geometryInstances: outlines,
      appearance: new Cesium.PerInstanceColorAppearance({ flat: true, translucent: true }),
      asynchronous: true
    }));
    buildingsPrimitive.show = $("toggle-buildings").checked &&
      viewer.camera.positionCartographic.height < BUILDINGS_SHOW_BELOW_M;
  } catch (e) { console.error('Dubai buildings failed:', e); }
  buildingsLoading = false;
}
function updateBuildingsVisibility() {
  const h = viewer.camera.positionCartographic.height;
  const c = viewer.camera.positionCartographic;
  const nearDubai = Math.abs(Cesium.Math.toDegrees(c.latitude) - 25.2) < 1.2 &&
                    Math.abs(Cesium.Math.toDegrees(c.longitude) - 55.28) < 1.2;
  if (h < BUILDINGS_SHOW_BELOW_M * 1.6 && nearDubai) loadBuildings();
  const showB = $("toggle-buildings").checked && h < BUILDINGS_SHOW_BELOW_M && nearDubai;
  /* Shadow pass only while the city is on screen; globe view stays cheap. */
  viewer.shadows = false;
  if (buildingsPrimitive) buildingsPrimitive.show = showB;
  if (roofsPrimitive) roofsPrimitive.show = showB;
  /* Dim/desaturate the satellite base while buildings are up so the lit
     city reads against it; restore the globe lift otherwise. */
  if (esriLayer) {
    const night = sceneMode !== "day";
    esriLayer.brightness = night ? (showB ? 0.22 : 0.45) : (showB ? 0.75 : 1.12);
    esriLayer.contrast = night ? 1.35 : (showB ? 1.15 : 1.05);
    esriLayer.saturation = night ? 0.28 : (showB ? 0.45 : 1.15);
    esriLayer.gamma = night ? 0.72 : 1.0;
    viewer.shadows = showB && sceneMode === "day";
    viewer.scene.globe.enableLighting = showB && sceneMode === "day";
  }
}
viewer.camera.changed.addEventListener(updateBuildingsVisibility);
viewer.camera.percentageChanged = 0.05;
$("toggle-buildings").addEventListener("change", updateBuildingsVisibility);

// ---------- Fly-to Dubai + Burj Khalifa landmark model ----------
$("fly-dubai").addEventListener("click", () => {
  if (simPlaying) { cancelAnimationFrame(simTimer); simPlaying = false; }
  collapseSheetOnMobile();
  loadBuildings();
  /* Compose on the Burj as target (lookAt), heading 35 so the afternoon
     sun rakes across facades; release the transform after arrival. */
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(55.240, 25.165, 2600),
    orientation: { heading: Cesium.Math.toRadians(35),
      pitch: Cesium.Math.toRadians(-28), roll: 0 },
    duration: 4.5
  });
  updateBuildingsVisibility();
});
const burjParts = [];
(function addBurjKhalifa() {
  // Procedural trefoil spire (828 m): three-lobed footprint, spiral taper
  // mimicking the real setbacks. OSM data has no full-height model.
  const lon = 55.2744, lat = 25.1972;
  const SEGMENTS = 27, TOP = 700;
  for (let i = 0; i < SEGMENTS; i++) {
    const base = (TOP / SEGMENTS) * i;
    const top = (TOP / SEGMENTS) * (i + 1);
    const t = i / SEGMENTS;
    const radius = 98 * Math.pow(1 - t, 0.58) + 7;
    const rot = t * Cesium.Math.toRadians(50);
    const pts = [];
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * Math.PI * 2;
      const r = radius * (0.70 + 0.30 * Math.cos(3 * (a - rot)));
      pts.push(lon + (r * Math.sin(a)) / (111320 * Math.cos(Cesium.Math.toRadians(lat))),
               lat + (r * Math.cos(a)) / 110540);
    }
    burjParts.push(viewer.entities.add({
      name: "Burj Khalifa",
      polygon: {
        hierarchy: Cesium.Cartesian3.fromDegreesArray(pts),
        height: base,
        extrudedHeight: top,
        material: Cesium.Color.fromCssColorString("#d6dde6"),
        outline: false
      },
      description: "World's tallest building, 828 m. Procedural landmark model; surrounding buildings are OpenStreetMap footprints extruded by height."
    }));
  }
  viewer.entities.add({
    name: "Burj Khalifa",
    position: Cesium.Cartesian3.fromDegrees(lon, lat, (TOP + 828) / 2),
    cylinder: {
      length: 828 - TOP,
      topRadius: 0.6,
      bottomRadius: 9,
      material: Cesium.Color.fromCssColorString("#ffe7b3")
    }
  });
  viewer.entities.add({
    name: "Burj Khalifa",
    position: Cesium.Cartesian3.fromDegrees(lon, lat, 845),
    point: { pixelSize: 6, color: Cesium.Color.fromCssColorString("#ef4444"),
             outlineColor: Cesium.Color.WHITE, outlineWidth: 1.5 },
    label: { text: "Burj Khalifa · 828 m", font: "600 12px 'JetBrains Mono', monospace",
             showBackground: true, backgroundColor: Cesium.Color.fromCssColorString("rgba(8,22,34,0.85)"),
             fillColor: Cesium.Color.WHITE, pixelOffset: new Cesium.Cartesian2(0, -18) },
    description: "World's tallest building, 828 m. Procedural landmark model; surrounding buildings are OpenStreetMap footprints extruded by height."
  });
})();

// ---------- Small 3D models for target points (procedural GLB, generated in-repo) ----------
function modelSpec(uri, minimumPixelSize) {
  // Base scale makes the ~30 m models kilometre-sized markers; minimumPixelSize
  // keeps them readable at globe scale. maximumScale stays modest: a huge cap
  // overflowed Cesium's render arrays on mobile (RangeError, 2026-12-13).
  return {
    uri,
    scale: 500,
    minimumPixelSize,
    maximumScale: 40,
    runAnimations: false
  };
}

/* ---------- Guided tour (batch C): scripted camera path + captions,
   doubles as the 90-second demo video route. Click again to stop. ---------- */
let tourTimers = [];
let tourOn = false;
let tourSteps = [], tourIdx = 0, tourTimer = null;
function tourCaption(text) {
  const el = $("tour-caption");
  document.body.classList.toggle("tour-on", !!text);
  el.hidden = !text;
  if (!text) { el.textContent = ""; return; }
  el.innerHTML = "";
  const span = document.createElement("span");
  span.textContent = text + "  (" + (tourIdx + 1) + "/" + tourSteps.length + ")";
  const next = document.createElement("button");
  next.type = "button"; next.textContent = "Next \u2192"; next.className = "tour-btn";
  next.addEventListener("click", () => tourGo(tourIdx + 1));
  const close = document.createElement("button");
  close.type = "button"; close.textContent = "\u2715"; close.className = "tour-btn";
  close.setAttribute("aria-label", "Exit tour");
  close.addEventListener("click", stopTour);
  const btns = document.createElement("span");
  btns.style.cssText = "white-space:nowrap;display:inline-flex;gap:6px";
  btns.append(next, close);
  el.append(span, btns);
}
function tourGo(i) {
  clearTimeout(tourTimer);
  if (!tourOn || i >= tourSteps.length) { stopTour(); return; }
  tourIdx = i;
  const [, caption, fn] = tourSteps[i];
  tourCaption(caption); fn();
  const nextDelay = i + 1 < tourSteps.length
    ? tourSteps[i + 1][0] - tourSteps[i][0] : 6000;
  tourTimer = setTimeout(() => tourGo(i + 1), nextDelay);
}
function stopTour() {
  clearTimeout(tourTimer);
  tourTimers.forEach(clearTimeout);
  tourTimers = [];
  tourOn = false;
  tourCaption("");
  $("tour-play").textContent = "Take the tour";
}
$("tour-play").addEventListener("click", () => {
  if (tourOn) { stopTour(); return; }
  tourOn = true;
  $("tour-play").textContent = "Stop tour";
  const lat = Number($("obs-lat").value) || 25.205;
  const lon = Number($("obs-lon").value) || 55.271;
  const steps = [
    [0, "Satellite clouds, live weather and radiosonde stations on one globe.",
      () => resetView()],
    [7000, "Weather points update live from Open-Meteo; balloons launch before 00 / 12 UTC.",
      () => viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(55, 8, 3800000),
        orientation: { heading: 0, pitch: Cesium.Math.toRadians(-55), roll: 0 }, duration: 3 })],
    [15000, "The next Meteor-M pass you can receive at 137.9 MHz, with its radio footprint.",
      () => { const d = document.querySelector("#pass-list .pass"); if (d) d.click(); }],
    [24000, "A simulated radiosonde flight: ascent, burst near 28 km, parachute descent.",
      () => { if (!simPlaying) $("sim-play").click(); }],
    [38000, "Dubai in 3D: 18,787 OpenStreetMap buildings, lit for the night.",
      () => { const nb = document.querySelector('[data-scene="night"]');
              if (nb) nb.click(); $("fly-dubai").click(); }],
    [50000, "Public data only. No keys, no private reception data. Radio Weather Globe.",
      () => resetView()],
    [58000, "", () => stopTour()]
  ];
  tourSteps = steps.filter((s) => s[1]);
  collapseSheetOnMobile();
  tourGo(0);
});

// First-screen story chips: one tap to the three things a visitor should try.
$("chip-tour").addEventListener("click", () => $("tour-play").click());
$("chip-pass").addEventListener("click", () => {
  const d = document.querySelector("#pass-list .pass");
  if (d) d.click();
  $("pass-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
});
$("chip-dubai").addEventListener("click", () => $("fly-dubai").click());

/* Scene modes: day / night city / rain / snow (weather fx overlay). */
const fxCanvas = document.createElement("canvas");
fxCanvas.id = "weather-fx";
document.body.appendChild(fxCanvas);
const fxCtx = fxCanvas.getContext("2d");
let fxParts = [], fxRaf = null;
function fxResize() { fxCanvas.width = innerWidth; fxCanvas.height = innerHeight; }
addEventListener("resize", fxResize); fxResize();
function fxStart(mode) {
  cancelAnimationFrame(fxRaf); fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
  if (mode !== "rain" && mode !== "snow") return;
  const n = mode === "rain" ? 220 : 260;
  fxParts = Array.from({ length: n }, () => ({
    x: Math.random() * fxCanvas.width, y: Math.random() * fxCanvas.height,
    s: 0.6 + Math.random() * 1.6, v: mode === "rain" ? 14 + Math.random() * 10 : 1 + Math.random() * 2.2,
    drift: Math.random() * Math.PI * 2 }));
  const tick = () => {
    fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    if (mode === "rain") {
      fxCtx.strokeStyle = "rgba(160,210,255,0.45)"; fxCtx.lineWidth = 1;
      fxCtx.beginPath();
      for (const p of fxParts) {
        fxCtx.moveTo(p.x, p.y); fxCtx.lineTo(p.x - 3, p.y + 14 * p.s);
        p.y += p.v; p.x -= 2;
        if (p.y > fxCanvas.height) { p.y = -20; p.x = Math.random() * fxCanvas.width; }
      }
      fxCtx.stroke();
    } else {
      fxCtx.fillStyle = "rgba(255,255,255,0.85)";
      for (const p of fxParts) {
        p.drift += 0.01;
        fxCtx.beginPath();
        fxCtx.arc(p.x + Math.sin(p.drift) * 18, p.y, p.s * 1.8, 0, Math.PI * 2);
        fxCtx.fill();
        p.y += p.v;
        if (p.y > fxCanvas.height) { p.y = -6; p.x = Math.random() * fxCanvas.width; }
      }
    }
    fxRaf = requestAnimationFrame(tick);
  };
  tick();
}
document.querySelectorAll("[data-scene]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const v = btn.dataset.scene;
    if (v === "rain" || v === "snow") {
      const on = !btn.classList.contains("active");
      document.querySelectorAll("[data-scene]").forEach((b) => {
        if (b.dataset.scene === "rain" || b.dataset.scene === "snow")
          b.classList.toggle("active", b === btn && on);
      });
      fxStart(on ? v : "none");
      return;
    }
    sceneMode = v; document.body.classList.remove("sweep"); void document.body.offsetWidth; document.body.classList.add("sweep");
    document.querySelectorAll("[data-scene]").forEach((b) => {
      if (b.dataset.scene === "day" || b.dataset.scene === "night")
        b.classList.toggle("active", b === btn);
    });
    if (buildingsPrimitive) {
      viewer.scene.primitives.remove(buildingsPrimitive);
      if (roofsPrimitive) viewer.scene.primitives.remove(roofsPrimitive);
      buildingsPrimitive = null; roofsPrimitive = null;
      loadBuildings().then(updateBuildingsVisibility);
    }
    updateBuildingsVisibility();
    burjParts.forEach((e) => {
      e.polygon.material = sceneMode === "day"
        ? Cesium.Color.fromCssColorString("#e9e2d4")
        : Cesium.Color.fromCssColorString("#7cc7ee").withAlpha(0.82);
    });
  });
});
burjParts.forEach((e) => {
  e.polygon.material = Cesium.Color.fromCssColorString("#e9e2d4");
});

/* Review fix: on narrow screens start with panels hidden so the globe shows.
   Same for embedded previews and short viewports, where the four corner
   panels would cover most of the globe. */
if (EMBEDDED || window.innerWidth < 1100 || window.innerHeight < 700) $("panel-toggle").click();

/* Bigger tile cache so replays/recordings reuse fetched tiles. */
viewer.scene.globe.tileCacheSize = 1000;

$("fly-receiver").addEventListener("click", () => { collapseSheetOnMobile(); flyToObserver(); });

/* Shareable receiver link + remember last location (browser only). */
(function(){
  const q=new URLSearchParams(location.search);
  const la=parseFloat(q.get("lat")), lo=parseFloat(q.get("lon"));
  const saved=JSON.parse(localStorage.getItem("rwg-observer")||"null");
  if(isFinite(la)&&isFinite(lo)){$("obs-lat").value=la;$("obs-lon").value=lo;}
  else if(saved){$("obs-lat").value=saved.lat;$("obs-lon").value=saved.lon;}
  if(isFinite(la)||saved){renderPasses();drawSatellites();}
  $("obs-apply").addEventListener("click",()=>{
    const lat=$("obs-lat").value, lon=$("obs-lon").value;
    localStorage.setItem("rwg-observer",JSON.stringify({lat,lon}));
    history.replaceState(null,"","?lat="+lat+"&lon="+lon);
  });
})();
