const gisTabs = {
  summary: "Overview",
  plots:"Plots", alerts:"Alerts", import:"Import CSV",
  location: "Locations",
  hierarchy: "Hierarchy",
};
const gisLocationLevels = ["States", "Districts", "Villages", "Farmers"];
let gisScreen;

function newGisScreen() {
  return {
    user: state.user.id,
    tab: "summary",
    demo: state.gisDemoAvailable === true,
    farmer: state.user.role===4?state.user.id:null,
    plot:null,
    trail: [],
    search: "",
    page: 0,
    data: null,
    request: 0,
  };
}

function gisEndpoint(screen) {
  if(screen.farmer)return "gis/farmers/"+encodeURIComponent(screen.farmer);
  const depth = screen.trail.length;
  const last = depth ? encodeURIComponent(screen.trail[depth - 1].id) : "";
  if(["plots","alerts"].includes(screen.tab))return "gis/"+screen.tab;
  if (screen.tab === "summary") return "gis/summary";
  if (screen.tab === "hierarchy")
    return "gis/hierarchy/children" + (depth ? "/" + last : "");
  if (!depth) return "gis/location/states";
  return (
    "gis/location/" +
    gisLocationLevels[depth - 1].toLowerCase() +
    "/" +
    last +
    "/" +
    gisLocationLevels[depth].toLowerCase()
  );
}

function gisHealth(score) {
  return score == null ? "Awaiting reading" : fmt(score) + " / 100";
}

function gisOverview(data) {
  const metrics = [
    [
      "Farmers",
      fmt(data.farmers),
      fmt(data.mappedFarmers) + " with mapped plots",
    ],
    ["Mapped area", fmt(data.areaAcres) + " acres", fmt(data.plots) + " plots"],
    [
      "Average health",
      gisHealth(data.weightedHealth),
      "Weighted by scored acres",
    ],
    [
      "Plots with alerts",
      fmt(data.alertPlots),
      "Low health or no recent activity",
    ],
  ];
  if (state.user.role <= 1)
    metrics.push(["FPOs", fmt(data.fpos), "In your branch"]);
  if (state.user.role <= 2)
    metrics.push(["CRPs", fmt(data.crps), "In your branch"]);
  return (
    '<div class="gis-metrics">' +
    metrics
      .map(
        ([label, value, note]) =>
          `<article><span>${label}</span><strong>${value}</strong><small>${note}</small></article>`,
      )
      .join("") +
    "</div>"
  );
}

function gisRows(root) {
  const s = gisScreen,
    hierarchy = s.tab === "hierarchy";
  const items = s.data.items;
  const matches = items
    .map((row, index) => ({ row, index }))
    .filter(({ row }) =>
      row.name.toLowerCase().includes(s.search.trim().toLowerCase()),
    );
  const pages = Math.max(1, Math.ceil(matches.length / 20));
  s.page = Math.min(s.page, pages - 1);
  const columns = [
    hierarchy ? "Account" : gisLocationLevels[s.trail.length],
    ...(hierarchy ? ["Children"] : []),
    "Farmers",
    "Area",
    "Health",
    "Alert plots",
  ];
  bindGisExport(root,s.tab,columns,matches.map(({row})=>[row.name,...(hierarchy?[row.childCount]:[]),hierarchy?row.farmers:row.mappedFarmers,row.areaAcres,row.weightedHealth,row.alertPlots]));
  const rows = matches
    .slice(s.page * 20, s.page * 20 + 20)
    .map(({ row, index }) => {
      const leaf = hierarchy ? row.role === 4 : s.trail.length === 3;
      const canOpen = !leaf || !!node(row.id);
      const title = canOpen
        ? `<button class="gis-link" data-gis-row="${index}">${esc(row.name)} →</button>`
        : esc(row.name);
      const values = [
        ...(hierarchy ? [row.childCount] : []),
        hierarchy ? row.farmers : row.mappedFarmers,
        fmt(row.areaAcres) + " acres",
        gisHealth(row.weightedHealth),
        row.alertPlots,
      ];
      return `<tr><th scope="row">${title}${hierarchy ? `<small>${esc(types[row.role])}</small>` : ""}</th>${values.map((v, i) => `<td data-label="${columns[i + 1]}">${v}</td>`).join("")}</tr>`;
    });
  root.querySelector(".gis-results").innerHTML = rows.length
    ? `<table class="gis-table"><thead><tr>${columns.map((c) => `<th scope="col">${c}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>` +
      (pages > 1
        ? `<div class="gis-pager"><button data-gis-page="-1" ${s.page === 0 ? "disabled" : ""}>Previous</button><span>Page ${s.page + 1} of ${pages}</span><button data-gis-page="1" ${s.page === pages - 1 ? "disabled" : ""}>Next</button></div>`
        : "")
    : `<p>${s.search ? "No matching names." : hierarchy ? "No child accounts in this branch." : "No mapped plots in this location."}</p>`;
}

async function loadGis(silent = false) {
  const root = $(".gis-screen"),
    s = gisScreen;
  if (!root || !s) return;
  if(s.tab==="import" && !s.farmer){
    if(!silent && !root.querySelector(".gis-body form"))mountGisImport(root.querySelector(".gis-body"));
    return;
  }
  const ticket = ++s.request;
  if (!silent)
    root.querySelector(".gis-body").innerHTML =
      '<p role="status">Loading GIS data…</p>';
  try {
    const endpoint = gisEndpoint(s);
    const data = await api(s.demo ? endpoint.replace("gis/", "gis-demo/") : endpoint);
    if (ticket !== s.request || !root.isConnected) return;
    if (silent && s.data && JSON.stringify(s.data) === JSON.stringify(data))
      return;
    s.data = data;
    const body = root.querySelector(".gis-body");
    if(s.farmer){renderFarmPlots(body,s);return}
    if(["plots","alerts"].includes(s.tab)){plotRegister(body,s);return}
    if (s.tab === "summary") {
      body.innerHTML = gisOverview(data);
      return;
    }
    if (!silent || !body.querySelector(".gis-results")) {
      const title =
        s.tab === "location"
          ? gisLocationLevels[s.trail.length]
          : "Linked accounts";
      body.innerHTML = `<div class="gis-list-head"><h2>${title}</h2><div>${gisExportButtons}</div><input type="search" aria-label="Search by name" placeholder="Search by name" value="${esc(s.search)}"></div><div class="gis-results"></div>`;
      body.querySelector("input").oninput = (e) => {
        s.search = e.target.value;
        s.page = 0;
        gisRows(root);
      };
    }
    gisRows(root);
  } catch (e) {
    if (ticket !== s.request || !root.isConnected) return;
    s.data = null;
    root.querySelector(".gis-body").innerHTML =
      `<p role="alert">${esc(e.message)}</p><button class="secondary" data-gis-retry>Try again</button>`;
  }
}

function mountGis() {
  closeFarmMap();
  if (!gisScreen || gisScreen.user !== state.user.id)
    gisScreen = newGisScreen();
  const s = gisScreen;
  const content = $(".content");
  content.innerHTML = `<section class="gis-screen"><header class="gis-heading"><h1>Farm Health</h1><p>${esc(state.user.name)} · ${esc(types[state.user.role])}</p></header>
    <nav aria-label="GIS views" class="gis-tabs">${Object.entries(gisTabs)
      .filter(([k]) => (k !== "hierarchy" || state.user.role < 4) && (k!=="import" || state.user.role===0))
      .map(
        ([k, v]) =>
          `<button data-gis-tab="${k}" aria-pressed="${(!s.farmer && s.tab === k)}">${v}</button>`,
      )
      .join("")}</nav>
    ${s.trail.length ? `<nav class="gis-trail" aria-label="GIS path"><button data-gis-depth="0">${gisTabs[s.tab]}</button>${s.trail.map((n, i) => `<span>›</span>${i === s.trail.length - 1 ? `<b>${esc(n.name)}</b>` : `<button data-gis-depth="${i + 1}">${esc(n.name)}</button>`}`).join("")}</nav>` : ""}
    ${s.farmer && state.user.role!==4?'<button class="gis-link" data-farm-back>← Back to list</button>':state.user.role===4&&!s.farmer?'<button class="gis-link" data-own-farms>My plots →</button>':''}
    <button class="secondary" data-demo-toggle>${s.demo ? "Show imported GIS data" : "Show demo GIS data"}</button>
    ${s.demo ? '<p role="status">Demo data · Sample boundaries, crops and health scores.</p>' : ""}
    <div class="gis-body"></div></section>`;
  const root = content.firstElementChild;
  root.onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if(b.hasAttribute("data-create-demo")){
      b.disabled=true;
      try{
        await api("gis-demo/farmers/"+encodeURIComponent(b.dataset.createDemo),"POST",{});
        state.gisDemoAvailable=true;
        s.demo=true;s.data=null;s.farmer=b.dataset.createDemo;s.plot=null;
        mountGis();
      }catch(error){toast(error.message);b.disabled=false}
      return;
    }
    if(b.hasAttribute("data-demo-toggle")){s.demo=!s.demo;s.data=null;s.trail=[];s.plot=null;s.page=0;mountGis();return}
    if (b.hasAttribute("data-gis-retry")) {
      loadGis();
      return;
    }
    if (b.dataset.gisPage) {
      s.page += Number(b.dataset.gisPage);
      gisRows(root);
      return;
    }
    if(b.hasAttribute("data-farm-back")){s.farmer=null;s.plot=null;s.data=null;mountGis();return}
    if(b.hasAttribute("data-own-farms")){s.farmer=state.user.id;s.plot=null;s.data=null;mountGis();return}
    if (b.dataset.gisTab) {
      s.farmer=null;s.plot=null;
      s.filters={};
      s.tab = b.dataset.gisTab;
      s.trail = [];
    } else if (b.dataset.gisDepth !== undefined) {
      s.farmer=null;s.plot=null;
      s.trail = s.trail.slice(0, Number(b.dataset.gisDepth));
    } else if (b.dataset.gisRow !== undefined) {
      const row = s.data.items[Number(b.dataset.gisRow)];
      if (s.tab === "hierarchy" ? row.role === 4 : s.trail.length === 3) {
        s.farmer=row.id;s.plot=null;s.data=null;mountGis();
        return;
      }
      s.trail.push({ id: row.id, name: row.name });
    } else return;
    s.search = "";
    s.page = 0;
    s.data = null;
    mountGis();
  };
  loadGis();
}
