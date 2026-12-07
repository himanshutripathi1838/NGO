const demoFarmIndices = [
  {
    id: "NDVI",
    group: "Crop health",
    name: "General Health · NDVI",
    range: [-1, 1],
    colors: [
      "#e5cfa8",
      "#bfc78c",
      "#90ae6f",
      "#5d8e50",
      "#326c42",
      "#214f42",
      "#103932",
      "#081d24",
    ],
  },
  {
    id: "MSAVI2",
    group: "Crop health",
    name: "Sowing · MSAVI2",
    range: [-1, 1],
    colors: ["#e6d8b9", "#c9c58a", "#95b676", "#659b61", "#347b50", "#155b41"],
  },
  {
    id: "NDRE",
    group: "Crop health",
    name: "Harvesting · NDRE",
    range: [-1, 1],
    colors: ["#edd0a2", "#cebb69", "#9ca75f", "#658e52", "#3d7049", "#1d5140"],
  },
  {
    id: "NDWI",
    group: "Irrigation",
    name: "Soil Moisture · NDWI",
    range: [-1, 1],
    colors: ["#e5ca93", "#b3c9a0", "#80baba", "#4a9cbb", "#256e9c", "#164969"],
  },
  {
    id: "NDMI",
    group: "Irrigation",
    name: "Crop Moisture · NDMI",
    range: [-1, 1],
    colors: ["#e6d4a9", "#a3cbb8", "#69b9ba", "#3694a7", "#216b88", "#12485f"],
  },
  {
    id: "SOC_VIS",
    group: "Soil health",
    name: "Soil Organic Carbon · SOC_VIS",
    range: [0, 1],
    colors: ["#e7d9c0", "#c8b08c", "#ae8b65", "#896445", "#67452f", "#442d23"],
  },
  {
    id: "VV_VH",
    group: "Radar",
    name: "Crop Growth · VV/VH Ratio",
    range: [0, 10],
    colors: ["#d6e0ac", "#a1c792", "#6cac91", "#3d8c92", "#276b80", "#20495f"],
  },
  {
    id: "RVI",
    group: "Radar",
    name: "Vegetation Index · RVI",
    range: [0, 1],
    colors: ["#e3d69c", "#b6c27d", "#83ae67", "#54955d", "#2f7454", "#19533f"],
  },
];

// Synthetic, reproducible pixel values. They never enter imported GIS records.
function demoFarmRaster(plot, layer, readingIndex) {
  const width = 24,
    height = 16,
    values = [];
  const seed = [...(plot.id + layer.id)].reduce(
    (s, c) => s + c.charCodeAt(0),
    0,
  );
  const reading = plot.readings[readingIndex];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const wave =
        Math.sin((x + (seed % 19)) * 0.27 + readingIndex * 0.9) * 0.19 +
        Math.cos((y - (seed % 13)) * 0.38 - readingIndex * 0.6) * 0.17;
      const patch = Math.sin((x + y + seed) * 0.72) * 0.07;
      values.push(
        Math.max(0.01, Math.min(0.99, reading.score / 100 + wave + patch)),
      );
    }
  }
  return { width, height, values };
}

function demoFarmImage(raster, layer, geometry, bounds) {
  const canvas = document.createElement("canvas");
  canvas.width = raster.width * 12;
  canvas.height = raster.height * 12;
  const ctx = canvas.getContext("2d");
  const polygons =
    geometry.type === "MultiPolygon"
      ? geometry.coordinates
      : [geometry.coordinates];
  ctx.beginPath();
  for (const polygon of polygons)
    for (const ring of polygon) {
      ring.forEach(([lng, lat], i) => {
        const x =
          ((lng - bounds.getWest()) / (bounds.getEast() - bounds.getWest())) *
          canvas.width;
        const y =
          ((bounds.getNorth() - lat) /
            (bounds.getNorth() - bounds.getSouth())) *
          canvas.height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
    }
  ctx.clip("evenodd");
  raster.values.forEach((value, i) => {
    ctx.fillStyle =
      layer.colors[
        Math.min(
          layer.colors.length - 1,
          Math.floor(value * layer.colors.length),
        )
      ];
    ctx.fillRect(
      (i % raster.width) * 12,
      Math.floor(i / raster.width) * 12,
      12,
      12,
    );
  });
  return canvas.toDataURL("image/png");
}

function mountDemoFarmMap(body, screen, plots, index) {
  const plot = plots[index];
  const settings = (screen.analysis ??= {
    layer: "NDVI",
    dates: {},
    opacity: 85,
    expanded: false,
  });
  if (!plot.readings.length) return;
  const dateIndex = settings.dates[plot.id] ?? plot.readings.length - 1;
  const groups = [...new Set(demoFarmIndices.map((l) => l.group))];
  const wrapper = document.createElement("section");
  wrapper.className = "demo-farm";
  wrapper.innerHTML = `<header class="demo-farm-header"><div><small>DEMO FARM · PLOT ${index + 1}</small><h3>${esc(plot.seasons[0]?.name || "Farm plot")}</h3><p>${fmt(plot.areaAcres)} acres · ${esc(plot.village)}</p></div><span>Sample analysis</span></header>
    <div class="demo-farm-toolbar"><label>Analysis layer<select data-analysis-layer>${groups
      .map(
        (group) =>
          `<optgroup label="${group}">${demoFarmIndices
            .filter((l) => l.group === group)
            .map(
              (l) =>
                `<option value="${l.id}" ${l.id === settings.layer ? "selected" : ""}>${l.name}</option>`,
            )
            .join("")}</optgroup>`,
      )
      .join(
        "",
      )}</select></label><button type="button" class="primary" data-analysis-button aria-expanded="${settings.expanded}">Analysis</button></div>
    <div class="demo-map-stage"><div class="farm-map demo-farm-map" aria-label="Demo farm with synthetic analysis tiles"></div><div class="demo-map-caption">Sample index tiles · satellite basemap</div><button class="demo-fit" type="button" aria-label="Fit selected farm">Fit farm</button></div>
    <div class="demo-farm-controls"><label>Observation date<select data-analysis-date>${plot.readings.map((r, i) => `<option value="${i}" ${i === dateIndex ? "selected" : ""}>${esc(r.date)}</option>`).join("")}</select></label><label>Layer opacity <output>${settings.opacity}%</output><input type="range" min="0" max="100" value="${settings.opacity}" data-analysis-opacity></label></div>
    <div class="demo-analysis-scale" aria-live="polite"></div><div class="demo-analysis-detail" ${settings.expanded ? "" : "hidden"}></div>
    <p class="demo-analysis-note">Demo values and boundaries are simulated. Satellite imagery is a background reference.</p>`;
  body.querySelector(".farm-map").replaceWith(wrapper);
  const map = (farmMap = L.map(wrapper.querySelector(".farm-map"), {
    maxZoom: 20,
    zoomSnap: 0.25,
    scrollWheelZoom: false,
  }));
  L.control.scale({ imperial: false }).addTo(map);
  const basemap = L.tileLayer(
    "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    {
      maxNativeZoom: 19,
      maxZoom: 20,
      attribution:
        "Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community",
    },
  ).addTo(map);
  basemap.on("tileerror", () => {
    wrapper.querySelector(".demo-map-caption").textContent =
      "Sample index tiles · basemap unavailable";
  });
  let bounds;
  plots.forEach((p, i) => {
    const boundary = L.geoJSON(p.geometry, {
      style: {
        color: i === index ? "#fff" : "#bfd8a6",
        weight: i === index ? 3 : 1,
        fillOpacity: 0,
      },
    }).addTo(map);
    if (i === index) bounds = boundary.getBounds();
    boundary.on("click", () => {
      if (i !== index) {
        screen.plot = p.id;
        renderFarmPlots(body, screen);
      }
    });
  });
  const fit = () => map.fitBounds(bounds, { padding: [30, 30], maxZoom: 20 });
  fit();
  wrapper.querySelector(".demo-fit").onclick = fit;
  let overlay;
  function draw() {
    const layer = demoFarmIndices.find((l) => l.id === settings.layer);
    const readingIndex = settings.dates[plot.id] ?? plot.readings.length - 1;
    const raster = demoFarmRaster(plot, layer, readingIndex);
    if (overlay) map.removeLayer(overlay);
    overlay = L.imageOverlay(
      demoFarmImage(raster, layer, plot.geometry, bounds),
      bounds,
      { opacity: settings.opacity / 100, interactive: false },
    ).addTo(map);
    const low = raster.values.filter((v) => v < 0.4).length;
    const high = raster.values.filter((v) => v >= 0.7).length;
    const counts = [low, raster.values.length - low - high, high];
    const label = ["Low", "Normal", "High"];
    const pct = (count) => Math.round((count / raster.values.length) * 100);
    const value = (n) =>
      (layer.range[0] + n * (layer.range[1] - layer.range[0])).toFixed(2);
    wrapper.querySelector(".demo-analysis-scale").innerHTML =
      `<div><strong>${layer.id} analysis scale</strong><span>${esc(plot.readings[readingIndex].date)}</span></div><div class="demo-scale-ramp" style="background:linear-gradient(90deg,${layer.colors.join(",")})"></div><div class="demo-scale-labels"><span>Low · ${value(0)}</span><span>Normal · ${value(0.5)}</span><span>High · ${value(1)}</span></div>`;
    wrapper.querySelector(".demo-analysis-detail").innerHTML =
      `<h4>Sample zone distribution</h4><div class="demo-zone-cards">${counts.map((count, i) => `<article><span>${label[i]}</span><strong>${pct(count)}%</strong><small>${fmt((plot.areaAcres * count) / raster.values.length)} acres · ${count} cells</small></article>`).join("")}</div><p>Demo mean ${layer.id} <b>${value(raster.values.reduce((s, v) => s + v, 0) / raster.values.length)}</b></p>`;
  }
  wrapper.querySelector("[data-analysis-layer]").onchange = (e) => {
    settings.layer = e.target.value;
    draw();
  };
  wrapper.querySelector("[data-analysis-date]").onchange = (e) => {
    settings.dates[plot.id] = Number(e.target.value);
    draw();
  };
  wrapper.querySelector("[data-analysis-opacity]").oninput = (e) => {
    settings.opacity = Number(e.target.value);
    overlay.setOpacity(settings.opacity / 100);
    wrapper.querySelector("output").textContent = settings.opacity + "%";
  };
  wrapper.querySelector("[data-analysis-button]").onclick = (e) => {
    settings.expanded = !settings.expanded;
    e.currentTarget.setAttribute("aria-expanded", String(settings.expanded));
    wrapper.querySelector(".demo-analysis-detail").hidden = !settings.expanded;
  };
  draw();
}
