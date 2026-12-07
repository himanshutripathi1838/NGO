function reportDonut(
  title,
  total,
  subtitle,
  items,
  format = (value) => fmt(value),
) {
  let colors = [
      "#07873f",
      "#8fbd62",
      "#f0b83f",
      "#43a0c2",
      "#3f8453",
      "#bad474",
      "#efce74",
      "#6eb49b",
    ],
    prepared = items.map((item, index) => ({
      ...item,
      color: colors[index % colors.length],
    })),
    sum = prepared.reduce((s, item) => s + item.value, 0),
    at = 0,
    gradient = sum
      ? prepared
          .filter((item) => item.value > 0)
          .map((item) => {
            let share = (item.value / sum) * 100,
              gap = Math.min(1.2, share / 4),
              begin = at + gap / 2,
              end = at + share - gap / 2;
            at += share;
            return item.color + " " + begin + "% " + end + "%";
          })
          .join(",")
      : "#dfe9e1 0 100%",
    top = prepared
      .slice()
      .sort((a, b) => b.value - a.value)
      .slice(0, 6),
    centerTotal = sum,
    centerSubtitle =
      title === "Cropwise Farmers" ? "farmer-crop entries" : subtitle;
  return `<article class="glance-card" aria-label="${esc(title)}"><div class="glance-title"><div><span class="glance-overline">LIVE BREAKDOWN</span><h2>${esc(title)}</h2></div><span class="glance-menu" aria-hidden="true">•••</span></div><div class="glance-donut-wrap"><div class="glance-donut" style="background:conic-gradient(${gradient})"><div><strong>${format(centerTotal)}</strong><small>${esc(centerSubtitle)}</small></div></div></div><div class="glance-legend">${
    top.length
      ? top
          .map((item) => {
            let share = sum ? Math.round((item.value / sum) * 100) : 0;
            return `<div><i style="background:${item.color}"></i><span>${esc(item.name)}</span><b>${format(item.value)}</b><small>${share}%</small></div>`;
          })
          .join("")
      : "<p>No linked data yet.</p>"
  }</div></article>`;
}
function reportPage(u) {
  let list = records(u.id),
    all = records(u.id, false),
    scopeStats = stats(u.id),
    totalArea = list.reduce(
      (s, c) => s + c.area * (c.area_unit === "hectare" ? 2.47105381 : 1),
      0,
    ),
    totalInput = list.reduce(
      (s, c) => s + c.inputs.reduce((a, i) => a + i.amount, 0),
      0,
    ),
    totalOutput = list
      .filter((c) => c.output !== null)
      .reduce((s, c) => s + c.output / (c.output_unit === "kg" ? 100 : 1), 0),
    groups = new Map();
  for (let c of list) {
    let g = groups.get(c.crop) || {
      crop: c.crop,
      records: 0,
      farmers: new Set(),
      area: 0,
      input: 0,
      output: 0,
    };
    g.records++;
    g.farmers.add(c.farmer_id);
    g.area += c.area * (c.area_unit === "hectare" ? 2.47105381 : 1);
    g.input += c.inputs.reduce((a, i) => a + i.amount, 0);
    if (c.output !== null)
      g.output += c.output / (c.output_unit === "kg" ? 100 : 1);
    groups.set(c.crop, g);
  }
  let rows = [...groups.values()].sort((a, b) => b.area - a.area),
    branches = kids(u.id),
    branchName = u.role < 4 ? types[u.role + 1] : "Crop",
    farmerItems = branches.map((n) => ({
      name: n.name,
      value: stats(n.id).farmers,
    })),
    expenseItems = branches.map((n) => ({
      name: n.name,
      value: stats(n.id).input,
    }));
  if (u.role === 4) {
    farmerItems = rows.map((g) => ({ name: g.crop, value: g.records }));
    expenseItems = rows.map((g) => ({ name: g.crop, value: g.input }));
  }
  let cropItems = rows.map((g) => ({ name: g.crop, value: g.farmers.size })),
    crops = [...new Set([...state.crops.map((c) => c.crop), ...defaultCrops])]
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b)),
    seasons = [
      ...new Set([
        ...state.crops
          .filter((c) => c.season && c.year)
          .map((c) => `${c.season} ${c.year}`),
        ...defaultSeasons,
      ]),
    ].filter((s) => s && !["Kharif", "Rabi", "Zaid"].includes(s.trim())),
    period = new Date().toLocaleDateString("en-IN", {
      month: "long",
      year: "numeric",
    });
  return `<section class="report-page"><div class="report-head"><div><div class="crumbs"><button data-nav="overview">Overview</button><span>›</span><strong>Reports</strong></div><span class="report-kicker">LIVE NETWORK REPORT</span><h1>Reports and insights</h1><p>Review your permitted network data on screen. Download is optional.</p></div>${u.role === 0 ? "" : `<button class="primary" data-action="export">${icon("download")}Export CSV</button>`}</div><div class="report-filterbar"><div class="report-filterbar-left"><div class="report-filter-item"><span class="report-filter-lbl">Season</span>${customSelect(
    "reportSeason",
    season,
    "All seasons",
    seasons.map((v) => ({ value: v, label: v })),
  )}</div><div class="report-filter-item"><span class="report-filter-lbl">Crop</span>${customSelect(
    "reportCrop",
    crop,
    "All crops",
    crops.map((v) => ({ value: v, label: v })),
  )}</div></div><span>${list.length} crop records in this view</span></div><div class="glance-heading"><h2>${u.role === 4 ? "My farm" : "Community"} at a glance</h2><span>▣ ${period}</span></div><div class="glance-grid">${
    u.role === 4
      ? reportDonut(
          "My crop records",
          list.length,
          "records by crop",
          farmerItems,
        ) +
        reportDonut(
          "Cultivated area",
          totalArea,
          "acres by crop",
          rows.map((g) => ({ name: g.crop, value: g.area })),
        ) +
        reportDonut(
          "Total Expense",
          totalInput,
          "expenses by crop",
          expenseItems,
          money,
        )
      : reportDonut(
          "Total Farmers",
          scopeStats.farmers,
          "farmers connected",
          farmerItems,
        ) +
        reportDonut(
          "Cropwise Farmers",
          rows.length,
          "crop varieties",
          cropItems,
        ) +
        reportDonut(
          u.role === 2
            ? "Expense by CRP and direct farmer"
            : "Total " + branchName + "s Expense",
          totalInput,
          "total expenses",
          expenseItems,
          money,
        )
  }</div><div class="report-metrics"><article><small>Farmers represented</small><strong>${fmt(scopeStats.farmers)}</strong><span>Unique farmers in the selected view</span></article><article><small>Cultivated area</small><strong>${fmt(totalArea)} <i>acres</i></strong><span></span></article><article><small>Input expense</small><strong>${money(totalInput)}</strong><span>Sum of itemized crop expenses</span></article><article><small>Harvest output</small><strong>${fmt(totalOutput)} <i>qtl</i></strong><span>Output</span></article></div><article class="report-card report-table-card"><div class="report-card-head"><div><h2>Crop performance breakdown</h2><p>Area, expense and harvest totals by crop.</p></div><span class="report-scope">${types[u.role]} access · ${all.length} available records</span></div><div class="table-wrap"><table><thead><tr><th>Crop</th><th>Farmers</th><th>Records</th><th>Area</th><th>Input expense</th><th>Output</th></tr></thead><tbody>${rows.map((g) => `<tr><td><strong>${esc(g.crop)}</strong></td><td>${g.farmers.size}</td><td>${g.records}</td><td>${fmt(g.area)} acres</td><td>${money(g.input)}</td><td>${fmt(g.output)} qtl</td></tr>`).join("")}</tbody></table></div>${!rows.length ? '<div class="report-empty">Add crop records to build this report.</div>' : ""}</article></section>`;
}

function exportData() {
  const safe = (s) =>
    '"' +
    String(s ?? "")
      .replace(/^[\s]*[=+@-]/, "'")
      .replace(/"/g, '""') +
    '"';
  let rows = [
    [
      "Farmer",
      "Mobile",
      "Code",
      "Crop",
      "Season",
      "Year",
      "Area",
      "Area unit",
      "Input INR",
      "Output",
      "Output unit",
    ],
    ...records(current).map((c) => {
      let n = node(c.farmer_id);
      return [
        n.name,
        n.phone,
        n.code,
        c.crop,
        c.season,
        c.year,
        c.area,
        c.area_unit,
        c.inputs.reduce((s, i) => s + i.amount, 0),
        c.output,
        c.output_unit,
      ];
    }),
  ];
  let blob = new Blob(
      ["\uFEFF" + rows.map((r) => r.map(safe).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    ),
    url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "agridoot-report.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Report exported for the selected network and filters.");
}
