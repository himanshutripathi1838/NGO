const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const types = ["Agridoot", "NGO (Partner)", "FPO", "CRP", "Farmer"],
  fmt = (n) =>
    Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 }),
  money = (n) => "₹" + fmt(n),
  today = () => new Date().toLocaleDateString("en-CA"),
  brandLogo = () =>
    '<span class="brand-lockup"><img class="brand-logo" src="agridoot-mark.png" alt="Agridoot logo"><span>AgriDoot</span></span>';
const summaryCards = (farmer, s, crop, season) => [
  farmer
    ? [
        "clock",
        "Pending harvest",
        fmt(s.missing),
        s.missing ? "Crop entries awaiting output" : "All harvests are updated",
      ]
    : [
        "users",
        "Farmers",
        fmt(s.farmers),
        crop || season
          ? "With records matching filters"
          : "Registered in this network",
      ],
  [
    "land",
    "Cultivated area",
    fmt(s.area) + " <small>acres</small>",
    season ? "Selected season" : "Across seasons · not landholding",
  ],
  ["wallet", "Input expense", money(s.input), "Total of itemized expenses"],
  [
    "leaf",
    crop ? esc(crop) + " output" : "Harvest output",
    crop ? fmt(s.output) + " <small>qtl</small>" : "Select crop",
    crop
      ? s.missing + " records awaiting harvest"
      : "Compare one crop at a time",
  ],
];
const defaultCrops = [
  "Wheat",
  "Rice",
  "Mustard",
  "Soybean",
  "Maize",
  "Gram",
  "Cotton",
  "Sugarcane",
  "Bajra",
  "Potato",
  "Pulses",
  "Groundnut",
  "Barley",
];
const defaultSeasons = [
  "Rabi 2026",
  "Kharif 2026",
  "Zaid 2026",
  "Rabi 2025",
  "Kharif 2025",
  "Zaid 2025",
];
const roleDesign = [
  {
    kicker: "NETWORK COMMAND CENTER",
    title: "The whole network, in one view.",
    subtitle:
      "Monitor every NGO and follow performance from organization to farmer.",
    hero: "See the system move together.",
    heroText:
      "Compare NGOs, review network reach and open any branch for full visibility.",
    badge: "SUPER ADMIN",
  },
  {
    kicker: "PROGRAM OVERVIEW",
    title: "Turn field activity into impact.",
    subtitle: "Guide your FPO network and see where farmers need support.",
    hero: "Your programs. Their progress.",
    heroText:
      "Compare FPO reach, cultivation, expenses and harvest outcomes in one place.",
    badge: "NGO / PARTNER ADMIN",
  },
  {
    kicker: "OPERATIONS HUB",
    title: "Keep every field team aligned.",
    subtitle: "Track your CRPs and farmers from one place.",
    hero: "Field operations, made visible.",
    heroText:
      "Review your CRP teams and the farmers who report directly to your FPO.",
    badge: "FPO · CEO",
  },
  {
    kicker: "FIELD WORKSPACE",
    title: "Your farmers, close at hand.",
    subtitle: "Manage assigned farmers and keep every crop record current.",
    hero: "Today’s fieldwork, organized.",
    heroText:
      "Open a farmer, update the season and keep input and harvest data complete.",
    badge: "CRP FIELD TEAM",
  },
  {
    kicker: "MY FARM DIARY",
    title: "My season. My progress.",
    subtitle: "Keep your crops, costs and harvest history together.",
    hero: "A simple record of your farm.",
    heroText:
      "Add each crop separately and return after harvest to record the output.",
    badge: "FARMER",
  },
];
const icons = {
  leaf: "M12 21V10m0 5C3 16 2 8 3 3c7 0 10 4 9 12Zm0-4c1-6 5-8 10-8 0 7-3 10-10 10",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  users:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 1 0 0-8 4 4 0 0 0 0 8m8-7a4 4 0 0 1 0 8m5 9v-2a4 4 0 0 0-3-4",
  user: "M20 21a8 8 0 0 0-16 0M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  clock: "M12 8v4l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  chart: "M4 20V10m7 10V4m7 16v-7M2 22h20",
  land: "M3 8l9-5 9 5v12H3zM3 12h18M8 12v8m8-8v8",
  wallet: "M3 5h16v4H3zm0 4v11h18V9zm13 4h5v4h-5z",
  plus: "M12 5v14M5 12h14",
  download: "M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4",
};
const icon = (n) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[n] || icons.grid}"/></svg>`;
const passwordBox = (name, autocomplete, placeholder = "", min = 1) =>
  `<div class="password-control"><input name="${name}" type="password" required minlength="${min}" maxlength="128" autocomplete="${autocomplete}" placeholder="${placeholder}"><button class="toggle-password" type="button" aria-label="Show password" title="Show password"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z"/></svg></button></div>`;
function bindPasswordToggles(root = document) {
  root.querySelectorAll(".toggle-password").forEach(
    (button) =>
      (button.onclick = () => {
        let input = button.previousElementSibling,
          show = input.type === "password";
        input.type = show ? "text" : "password";
        button.classList.toggle("showing", show);
        button.setAttribute(
          "aria-label",
          show ? "Hide password" : "Show password",
        );
        button.title = show ? "Hide password" : "Show password";
      }),
  );
}
let state = null,
  current = null,
  view = "overview",
  metric = "farmers",
  crop = "",
  season = "",
  query = "",
  syncing = false;
let activationParams = new URLSearchParams(location.hash.slice(1)),
  activation = activationParams.get("activate"),
  activationCode = activationParams.get("code")?.toUpperCase() || "";
if (activation) history.replaceState(null, "", location.pathname);
async function api(path, method = "GET", data) {
  let r = await fetch("/api/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(state?.csrf ? { "X-CSRF-Token": state.csrf } : {}),
    },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  });
  let d = await r.json();
  if (!r.ok) {
    if (r.status === 401 && state) {
      state = null;
      current = null;
      login("login");
    }
    throw Object.assign(new Error(d.error || "Request failed"), {
      status: r.status,
    });
  }
  return d;
}
function toast(s) {
  $("#toast").textContent = s;
  $("#toast").style.display = "block";
  setTimeout(() => ($("#toast").style.display = "none"), 5000);
}
function message(e) {
  toast(e.message || "Unable to complete this action.");
}
const node = (id) => state.nodes.find((n) => n.id === id),
  kids = (id) => state.nodes.filter((n) => n.parent === id);
function descendants(id) {
  return [node(id), ...kids(id).flatMap((n) => descendants(n.id))].filter(
    Boolean,
  );
}
function records(id, filter = true) {
  let ids = new Set(descendants(id).map((n) => n.id));
  return state.crops.filter(
    (c) =>
      ids.has(c.farmer_id) &&
      (!filter ||
        ((!crop || c.crop.toLowerCase() === crop.toLowerCase()) &&
          (!season ||
            `${c.season} ${c.year}`.trim() === season ||
            c.season === season))),
  );
}
function stats(id) {
  let list = records(id),
    people = descendants(id).filter((n) => n.role === 4),
    harvested = list.filter((c) => c.output !== null);
  return {
    farmers:
      crop || season
        ? new Set(list.map((c) => c.farmer_id)).size
        : people.length,
    area: list.reduce(
      (s, c) => s + c.area * (c.area_unit === "hectare" ? 2.47105381 : 1),
      0,
    ),
    input: list.reduce(
      (s, c) => s + c.inputs.reduce((a, i) => a + i.amount, 0),
      0,
    ),
    output: harvested.reduce(
      (s, c) => s + c.output / (c.output_unit === "kg" ? 100 : 1),
      0,
    ),
    harvested: harvested.length,
    missing: list.length - harvested.length,
  };
}

function stateSignature(value) {
  let { updatedAt, ...stable } = value || {};
  return JSON.stringify(stable);
}
async function refresh(renderNow = true, silent = false) {
  if (syncing) return;
  syncing = true;
  try {
    let next = await api("state"),
      changed = !state || stateSignature(next) !== stateSignature(state);
    state = next;
    if (!current || !node(current)) current = state.user.id;
    if (renderNow && changed) {
      if (silent) document.documentElement.classList.add("background-sync");
      render();
      if (silent)
        requestAnimationFrame(() =>
          document.documentElement.classList.remove("background-sync"),
        );
    }
    return changed;
  } finally {
    syncing = false;
  }
}

function customSelect(id, currentVal, defaultLabel, options) {
  let selected = options.find((o) => o.value === currentVal),
    labelText = selected ? selected.label : defaultLabel;
  return `<div class="custom-select-wrap" id="${id}Wrap" data-select-id="${id}"><button type="button" class="filter-select-btn" id="${id}Btn" aria-haspopup="listbox" aria-expanded="false"><span class="btn-selected-text">${esc(labelText)}</span><svg class="chevron-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="custom-select-menu" id="${id}Menu" role="listbox"><div class="select-option ${!currentVal ? "selected" : ""}" role="option" data-value="" aria-selected="${!currentVal}"><span>${esc(defaultLabel)}</span>${!currentVal ? '<span class="check-icon">✓</span>' : ""}</div>${options.map((opt) => `<div class="select-option ${opt.value === currentVal ? "selected" : ""}" role="option" data-value="${esc(opt.value)}" aria-selected="${opt.value === currentVal}"><span>${esc(opt.label)}</span>${opt.value === currentVal ? '<span class="check-icon">✓</span>' : ""}</div>`).join("")}</div><select id="${id}" style="display:none;" aria-hidden="true"><option value="">${esc(defaultLabel)}</option>${options.map((opt) => `<option value="${esc(opt.value)}" ${opt.value === currentVal ? "selected" : ""}>${esc(opt.label)}</option>`).join("")}</select></div>`;
}
function bindCustomSelects() {
  document.querySelectorAll(".custom-select-wrap").forEach((wrap) => {
    let id = wrap.dataset.selectId,
      btn = wrap.querySelector(".filter-select-btn"),
      hiddenSelect = wrap.querySelector("select");
    if (!btn) return;
    btn.onclick = (e) => {
      e.stopPropagation();
      let isOpen = wrap.classList.contains("is-open");
      document.querySelectorAll(".custom-select-wrap.is-open").forEach((w) => {
        if (w !== wrap) {
          w.classList.remove("is-open");
          w.querySelector(".filter-select-btn")?.setAttribute(
            "aria-expanded",
            "false",
          );
        }
      });
      wrap.classList.toggle("is-open", !isOpen);
      btn.setAttribute("aria-expanded", !isOpen ? "true" : "false");
    };
    wrap.querySelectorAll(".select-option").forEach((opt) => {
      opt.onclick = (e) => {
        e.stopPropagation();
        let val = opt.dataset.value;
        wrap.classList.remove("is-open");
        btn.setAttribute("aria-expanded", "false");
        if (id === "season" || id === "reportSeason") season = val;
        else if (id === "crop" || id === "reportCrop") crop = val;
        if (hiddenSelect) hiddenSelect.value = val;
        render();
      };
    });
  });
  if (typeof window !== "undefined" && !window._customSelectBound) {
    window._customSelectBound = true;
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".custom-select-wrap")) {
        document
          .querySelectorAll(".custom-select-wrap.is-open")
          .forEach((w) => {
            w.classList.remove("is-open");
            w.querySelector(".filter-select-btn")?.setAttribute(
              "aria-expanded",
              "false",
            );
          });
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        document
          .querySelectorAll(".custom-select-wrap.is-open")
          .forEach((w) => {
            w.classList.remove("is-open");
            w.querySelector(".filter-select-btn")?.setAttribute(
              "aria-expanded",
              "false",
            );
          });
      }
    });
  }
}

function dialog(title, subtitle, fields, submit, saveLabel = "Save changes") {
  let d = $("#dialog");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "dialog";
    document.body.append(d);
  }
  d.innerHTML = `<h2>${esc(title)}</h2><p>${esc(subtitle)}</p><form id="entry"><div class="form-grid">${fields}</div><div class="form-error" id="formerror" role="alert"></div><div class="actions"><button class="secondary" type="button" id="cancel">Cancel</button>${submit ? `<button class="primary" type="submit">${saveLabel}</button>` : ""}</div></form>`;
  if (!d.open) {
    if (typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
  }
  $("#cancel").onclick = () => d.close();
  $("#entry").onsubmit = async (e) => {
    e.preventDefault();
    let b = e.target.querySelector("[type=submit]");
    b.disabled = true;
    $("#formerror").textContent = "";
    try {
      let result = await submit(Object.fromEntries(new FormData(e.target)));
      d.close();
      await refresh();
      if (result?.activationToken) showInvitation(result);
      else toast("Saved to database. Linked reports updated.");
    } catch (err) {
      $("#formerror").textContent = err.message;
      b.disabled = false;
    }
  };
  return d;
}
