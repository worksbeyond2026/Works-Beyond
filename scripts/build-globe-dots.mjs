// Generates public/media/globe-dots.json: [lon, lat] pairs on land, on an even-area grid.
// Source: Natural Earth 110m land (world-atlas, public domain).
import { readFileSync, writeFileSync } from "node:fs";
import { feature } from "topojson-client";
import { geoContains } from "d3-geo";

const topo = JSON.parse(readFileSync(new URL("../node_modules/world-atlas/land-110m.json", import.meta.url)));
const land = feature(topo, topo.objects.land);
const STEP = 1.9; // degrees between rows
const out = [];
for (let lat = -58; lat <= 78; lat += STEP) {
  const n = Math.round((360 / STEP) * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i < n; i++) {
    const lon = -180 + (i / n) * 360;
    if (geoContains(land, [lon, lat])) out.push([Math.round(lon * 10) / 10, Math.round(lat * 10) / 10]);
  }
}
writeFileSync(new URL("../public/media/globe-dots.json", import.meta.url), JSON.stringify(out));
console.log("land dots:", out.length);
