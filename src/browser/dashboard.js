function networkCountCards(scopeId) {
  let scope = node(scopeId),
    linked = descendants(scopeId).filter((n) => n.id !== scopeId),
    roles = [1, 2, 3, 4].filter((role) => role > scope.role),
    cards = roles.map((role) => {
      let members = linked.filter((n) => n.role === role),
        label = types[role] + (role === 4 ? "s" : " accounts");
      return `<button type="button" class="network-count-card" data-count-role="${role}" aria-label="View ${fmt(members.length)} ${label}"><strong>${fmt(members.length)}</strong><span>${label}</span><em>View details →</em></button>`;
    });
  let pending = linked.filter((n) => !n.activated);
  cards.push(
    `<button type="button" class="network-count-card pending-count" data-count-pending="true" aria-label="View ${fmt(pending.length)} pending activations"><strong>${fmt(pending.length)}</strong><span>pending activation</span><em>View details →</em></button>`,
  );
  return `<div class="network-counts">${cards.join("")}</div>`;
}
function openNetworkCountDetails(role) {
  let scope = node(current),
    linked = descendants(current).filter((n) => n.id !== current),
    pending = role === "pending",
    members = pending
      ? linked.filter((n) => !n.activated)
      : linked.filter((n) => n.role === Number(role)),
    label = pending
      ? "Pending activations"
      : types[Number(role)] + (Number(role) === 4 ? "s" : " accounts"),
    subtitle = pending
      ? "Accounts that have not completed activation yet."
      : "All linked " +
        label.toLowerCase() +
        " visible in your authorized network.";
  let rows =
    members
      .map((member) => {
        let memberStats = stats(member.id),
          status = !member.active
            ? "Inactive"
            : member.activated
              ? "Active"
              : "Pending activation";
        return `<button type="button" class="network-member-row" data-count-go="${member.id}"><span class="network-member-initial">${esc(member.name.slice(0, 2).toUpperCase())}</span><span class="network-member-main"><strong>${esc(member.name)}</strong><small>${esc(member.code)} · ${types[member.role]}</small></span><span class="network-member-meta"><b class="network-status ${status.toLowerCase().replaceAll(" ", "-")}">${status}</b><small>${fmt(memberStats.farmers)} farmers · ${records(member.id, false).length} crop records</small></span><span class="network-member-arrow" aria-hidden="true">→</span></button>`;
      })
      .join("") ||
    '<div class="network-count-empty">No linked accounts in this category yet.</div>';
  let d = dialog(
    label,
    `${fmt(members.length)} ${label.toLowerCase()} found. ${subtitle}`,
    `<div class="network-count-list wide">${rows}</div>`,
    null,
  );
  d.classList.add("network-count-dialog");
  d.addEventListener(
    "close",
    () => d.classList.remove("network-count-dialog"),
    { once: true },
  );
  d.querySelectorAll("[data-count-go]").forEach(
    (button) =>
      (button.onclick = () => {
        current = button.dataset.countGo;
        query = "";
        d.close();
        render();
      }),
  );
}

function breadcrumbs() {
  let list = [],
    n = node(current);
  while (n) {
    list.unshift(n);
    n = node(n.parent);
  }
  return list
    .map((n) => `<button data-go="${n.id}">${esc(n.name)}</button>`)
    .join("<span>›</span>");
}
function canEditFarmer(n) {
  return (
    state.user.id === n.id ||
    (state.user.role === 3 && n.parent === state.user.id)
  );
}

function render() {
  closeFarmMap();
  if (!state) return;
  let u = state.user,
    n = node(current),
    design = roleDesign[u.role],
    s = stats(current),
    farmer = n.role === 4,
    compactOverview = u.role === 0 && view === "overview" && current === u.id,
    child = types[n.role + 1],
    r = kids(current).filter((n) =>
      (n.name + " " + n.code).toLowerCase().includes(query.toLowerCase()),
    ),
    all = descendants(current),
    allCrops = [
      ...new Set([...state.crops.map((c) => c.crop), ...defaultCrops]),
    ]
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b)),
    seasons = [
      ...new Set([
        ...state.crops
          .filter((c) => c.season && c.year)
          .map((c) => `${c.season} ${c.year}`),
        ...defaultSeasons,
      ]),
    ].filter((s) => s && !["Kharif", "Rabi", "Zaid"].includes(s.trim()));
  document.body.className = `role-${u.role}`;
  $("#app").innerHTML =
    `<aside class="sidebar"><div class="brand">${brandLogo()}</div><div class="tagline">ROOTED IN PROGRESS</div><div class="role-stamp">${esc(design.badge)}</div><div class="workspace"><small>YOUR WORKSPACE</small><strong>${esc(u.name)}</strong><small style="display:block;margin-top:8px">${esc(u.code)}</small></div><div class="navlabel">${u.role === 4 ? "MY FARM" : "WORKSPACE"}</div><nav class="nav"><button data-nav="overview" class="${view === "overview" ? "active" : ""}">${icon("grid")}${u.role === 4 ? "Farm summary" : "Overview"}</button><button data-nav="network" class="${view === "network" ? "active" : ""}"><span class="network-menu-icon" aria-hidden="true"></span>${u.role === 4 ? "Crop history" : u.role === 3 ? "My farmers" : u.role === 2 ? "Field teams" : "My network"}</button><button data-nav="gis" class="${view === "gis" ? "active" : ""}">${icon("land")}Farm Health</button><button data-nav="reports" class="${view === "reports" ? "active" : ""}">${icon("chart")}Reports</button>${u.role === 0 ? "" : `<button data-action="export">${icon("download")}Export CSV</button>`}<button data-action="profile" class="${view === "profile" ? "active" : ""}">${icon("user")}My profile</button></nav><div class="sidebar-bottom"><div class="network-note"><strong>${esc(design.hero)}</strong></div><div class="user"><span class="avatar">${esc(u.name.slice(0, 2).toUpperCase())}</span><div>${esc(u.name)}<small>${types[u.role]} workspace</small></div></div></aside><main class="main"><header class="topbar"><div class="topbar-left"><b class="mobile-brand"><span class="brand-lockup"><img src="agridoot-mark.png" alt="Agridoot"><span>AgriDoot</span></span></b><span class="top-role">${esc(design.badge)}</span><span>/ ${view === "overview" ? "Overview" : view === "profile" ? "My profile" : view === "reports" ? "Reports" : view === "gis" ? "Farm Health" : "Network"}</span></div><div class="header-actions"><span id="sync" class="sync">Saved to database</span><button class="secondary" data-action="refresh">Refresh</button><button class="secondary" data-action="logout">Sign out</button></div></header><div class="mobile-tools"><button data-nav="overview">Overview</button><button data-nav="network"><span class="network-menu-icon" aria-hidden="true"></span>${u.role === 4 ? "Crops" : "Network"}</button><button data-action="profile" class="${view === "profile" ? "active" : ""}">Profile</button><button data-nav="gis">Farm Health</button><button data-nav="reports">Reports</button>${u.role === 0 ? "" : `<button data-action="export">Export</button>`}</div><div class="content"><div class="crumbs">${breadcrumbs()}</div><section class="role-intro"><div><small>${esc(design.kicker)}</small><h1>${current === u.id ? esc(design.title) : esc(n.name)}</h1><p>${current === u.id ? esc(design.subtitle) : `A clear picture of ${esc(n.name)} and the people growing with you.`}</p></div>${n.id === u.id && !farmer ? `<button class="primary" data-action="add">${icon("plus")}Add ${n.role === 2 ? "account" : child}</button>` : farmer && canEditFarmer(n) ? `<button class="primary" type="button" id="addCropRecord" data-action="crop" aria-controls="dialog" onclick="openCropRecordForm()">${icon("plus")}Add crop record</button>` : ""}</section>${view === "overview" ? `<section class="hero role-hero"><div><small>${esc(design.kicker)}</small><h2>${esc(design.hero)}</h2><p>${esc(design.heroText)}</p></div><div class="role-visual" aria-hidden="true"><i></i><i></i><i></i></div></section>` : ""}${(u.role === 1 || u.role === 2) && current === u.id ? `<section class="code-lookup"><div><small>INDIVIDUAL ${u.role === 1 ? "FPO" : "CRP"} VIEW</small><h2>View data using the ${u.role === 1 ? "FPO" : "CRP"} referral code</h2><p>Enter the code of a ${u.role === 1 ? "linked FPO to view its CRPs, farmers" : "linked CRP to view its farmers"}, crops, cultivated area, input expenses and harvest output.</p></div><form id="codeLookup"><label for="memberCode">${u.role === 1 ? "FPO" : "CRP"} referral code</label><div><input id="memberCode" autocomplete="off" placeholder="Example: ${u.role === 1 ? "FPO" : "CRP"}-A28D91C4" required><button class="primary" type="submit">Open ${u.role === 1 ? "FPO" : "CRP"} →</button></div><p id="memberCodeError" class="form-error" role="alert"></p></form></section>` : ""}${
      !farmer
        ? `<div class="network-counts">${[1, 2, 3, 4]
            .filter((t) => t > n.role)
            .map(
              (t) =>
                `<span><strong>${all.filter((a) => a.role === t).length}</strong> ${types[t]}${t === 4 ? "s" : " accounts"}</span>`,
            )
            .join(
              "",
            )}<span>${all.filter((a) => !a.activated).length} pending activation</span></div>`
        : ""
    }<div class="filters"><div class="filters-left">${customSelect(
      "season",
      season,
      "All seasons",
      seasons.map((v) => ({ value: v, label: v })),
    )} ${customSelect(
      "crop",
      crop,
      "All crops",
      allCrops.map((v) => ({ value: v, label: v })),
    )}</div><span class="scope-label">Only your linked network · refreshes every 20 seconds</span></div><section class="stats">${summaryCards(
      farmer,
      s,
      crop,
      season,
    )
      .map(
        ([ic, t, v, sub], i) =>
          `<article class="stat stat-${i + 1}"><div class="stat-top">${t}<span class="icon-box">${icon(ic)}</span></div><strong>${v}</strong><small>${sub}</small></article>`,
      )
      .join(
        "",
      )}</section>${view === "overview" && !compactOverview ? charts(r) : ""}${compactOverview ? "" : `<section class="panel records-panel"><div class="table-head"><div><h2>${farmer ? "My crop diary" : n.role === 2 ? "Your CRPs and direct farmers" : "Your " + child + "s"}</h2><p>${farmer ? "Keep a separate record for every crop and season." : "Open a member to explore their linked records."}</p></div>${!farmer ? `<input id="search" class="search" aria-label="Search name or referral code" placeholder="Search name or referral code…" value="${esc(query)}">` : ""}</div><div id="table">${farmer ? cropTable(n) : memberTable(r)}</div></section>`}<footer><span>© 2026 Agridoot · Growing a connected future</span><span>${esc(design.badge)} · secure role access</span></footer></div></main>`;
  if (view === "profile") $(".content").innerHTML = profilePage(u);
  if (view === "reports") $(".content").innerHTML = reportPage(u);
  if (view === "gis") mountGis();
  bind();
}

function farmerCharts() {
  let groups = Object.create(null);
  for (let c of records(current)) {
    let g = (groups[c.crop] ??= {
      name: c.crop,
      records: 0,
      area: 0,
      input: 0,
      output: 0,
    });
    g.records++;
    g.area += c.area * (c.area_unit === "hectare" ? 2.47105381 : 1);
    g.input += c.inputs.reduce((sum, input) => sum + input.amount, 0);
    if (c.output !== null)
      g.output += c.output / (c.output_unit === "kg" ? 100 : 1);
    groups[c.crop] = g;
  }
  let items = Object.values(groups).sort((a, b) => b.area - a.area),
    key = metric === "farmers" ? "records" : metric,
    labels = {
      records: "Crop records",
      area: "Cultivated area in acres",
      input: "Input expense in rupees",
      output: "Harvest output in quintals",
    },
    vals = items.map((item) => item[key]),
    max = Math.max(...vals, 1),
    valueFormat = key === "input" ? money : fmt,
    bars = items
      .map(
        (item, index) =>
          '<div class="bar-group"><strong>' +
          valueFormat(vals[index]) +
          '</strong><span class="bar farmer-chart-bar" style="height:' +
          Math.max(2, (vals[index] / max) * 80) +
          '%" aria-label="' +
          esc(item.name) +
          ": " +
          valueFormat(vals[index]) +
          '"></span></div>',
      )
      .join(""),
    legend = items
      .map(
        (item) =>
          "<div><span>" +
          esc(item.name) +
          "</span><b>" +
          fmt(item.records) +
          " record" +
          (item.records === 1 ? "" : "s") +
          '</b><progress value="' +
          item.records +
          '" max="' +
          Math.max(...items.map((row) => row.records), 1) +
          '"></progress></div>',
      )
      .join("");
  return (
    '<section class="charts"><article class="panel"><div class="panel-head"><div><h2>My crop performance</h2><p>' +
    labels[key] +
    ' · your own crop records</p></div><div class="tabs">' +
    ["farmers", "area", "input", "output"]
      .map(
        (tab) =>
          '<button data-metric="' +
          tab +
          '" class="' +
          (tab === metric ? "selected" : "") +
          '">' +
          (tab === "farmers"
            ? "Records"
            : tab[0].toUpperCase() + tab.slice(1)) +
          "</button>",
      )
      .join("") +
    "</div></div>" +
    (items.length
      ? '<div class="bar-scroll"><div class="plot" style="min-width:' +
        Math.max(300, items.length * 95) +
        'px">' +
        bars +
        '</div><div class="chart-labels" style="min-width:' +
        Math.max(300, items.length * 95) +
        'px">' +
        items.map((item) => "<span>" + esc(item.name) + "</span>").join("") +
        "</div></div>"
      : '<div class="empty">Your crop diary starts here.<br>Add a crop record to see your progress.</div>') +
    '<div class="chart-foot">' +
    icon("chart") +
    ' Values follow your crop and season filters.</div></article><article class="panel"><h2>My crop diary</h2><p>Crop records by crop</p>' +
    (items.length
      ? '<div class="crop-breakdown">' + legend + "</div>"
      : '<div class="empty">No crop records yet.<br>Add your first crop record to begin.</div>') +
    '<div class="insight">Each crop and season stays as a separate farm record.</div></article></section>'
  );
}
function charts(r) {
  if (node(current)?.role === 4) return farmerCharts();
  let vals = r.map((n) => stats(n.id)[metric]),
    max = Math.max(...vals.filter((v) => v !== null), 1),
    groups = Object.create(null);
  for (let c of records(current)) {
    groups[c.crop] ??= new Set();
    groups[c.crop].add(c.farmer_id);
  }
  let grouped = Object.entries(groups);
  return `<section class="charts"><article class="panel"><div class="panel-head"><div><h2>${node(current).role === 2 ? "CRP and direct farmer" : types[node(current).role + 1]} performance</h2><p>${metric === "input" ? "Expense in rupees" : metric === "area" ? "Cultivated area in acres" : metric === "output" ? "Harvest in quintals" : "Unique farmers"} · click a bar for details</p></div><div class="tabs">${["farmers", "area", "input", "output"].map((k) => `<button data-metric="${k}" class="${k === metric ? "selected" : ""}">${k[0].toUpperCase() + k.slice(1)}</button>`).join("")}</div></div>${metric === "output" && !crop ? '<div class="empty">Select a crop above to compare harvest output.</div>' : r.length ? `<div class="bar-scroll"><div class="plot" style="min-width:${Math.max(300, r.length * 95)}px">${r.map((n, i) => `<div class="bar-group"><strong>${metric === "input" ? money(vals[i]) : fmt(vals[i])}</strong><button class="bar" style="height:${Math.max(2, (vals[i] / max) * 80)}%" data-go="${n.id}" aria-label="Open ${esc(n.name)}: ${fmt(vals[i])}"></button></div>`).join("")}</div><div class="chart-labels" style="min-width:${Math.max(300, r.length * 95)}px">${r.map((n) => `<span>${esc(n.name)}</span>`).join("")}</div></div>` : '<div class="empty">Your network starts here.<br>Add your first member to see their progress.</div>'}<div class="chart-foot">${icon("chart")} Values follow your crop and season filters.</div></article><article class="panel"><h2>What’s growing?</h2><p>Farmers by crop</p>${grouped.length ? `<div class="crop-breakdown">${grouped.map(([c, ids]) => `<div><span>${esc(c)}</span><b>${ids.size} farmers</b><progress value="${ids.size}" max="${Math.max(...grouped.map(([, s]) => s.size))}"></progress></div>`).join("")}</div>` : '<div class="empty">No crop records yet.<br>Farmer entries will appear here.</div>'}<div class="insight">A farmer can grow multiple crops. Each crop counts its own unique farmers.</div></article></section>`;
}
function memberTable(r) {
  let manage = node(current).id === state.user.id;
  return `<div class="table-wrap"><table><thead><tr><th>Name / referral code</th><th>Farmers</th><th>Area</th><th>Input expense</th><th>Status</th><th>Actions</th></tr></thead><tbody>${r
    .map((n) => {
      let s = stats(n.id);
      return `<tr><td><div class="name-cell"><span class="initial">${esc(n.name.slice(0, 2).toUpperCase())}</span><div><strong>${esc(n.name)}</strong><small>${esc(n.code)}</small></div></div></td><td>${s.farmers}</td><td>${fmt(s.area)} acres</td><td>${money(s.input)}</td><td><span class="badge ${!n.active ? "inactive" : ""}">${!n.active ? "Inactive" : n.activated ? "Active" : "Pending activation"}</span></td><td><div class="row-actions"><button class="view-btn" data-go="${n.id}">View →</button>${manage ? `<button class="view-btn" data-manage="${n.id}">Manage</button><button class="delete-btn" data-delete="${n.id}">Delete</button>` : ""}</div></td></tr>`;
    })
    .join(
      "",
    )}</tbody></table></div>${!r.length ? '<div class="empty">No matching members. Add a member or change your search.</div>' : ""}<div class="table-footer"><span>${r.length} members</span><span>Connected to ${esc(node(current).name)}</span></div>`;
}
function cropTable(n) {
  let list = records(n.id);
  return `<div class="table-wrap"><table><thead><tr><th>Crop / season</th><th>Area</th><th>Input expense</th><th>Output</th><th>Actions</th></tr></thead><tbody>${list.map((c) => `<tr><td><strong>${esc(c.crop)}</strong><br><small>${esc(c.season)} ${c.year}</small></td><td>${fmt(c.area)} ${c.area_unit}</td><td>${money(c.inputs.reduce((s, i) => s + i.amount, 0))}</td><td>${c.output === null ? "Awaiting harvest" : fmt(c.output) + " " + c.output_unit}</td><td><button class="view-btn" data-record="${c.id}">${canEditFarmer(n) ? "Edit / details" : "Details"}</button></td></tr>`).join("")}</tbody></table></div>${!list.length ? '<div class="empty">No crop records for these filters. Add a crop record to begin.</div>' : ""}`;
}
function bind() {
  bindCustomSelects();
  document.querySelectorAll("[data-go]").forEach(
    (b) =>
      (b.onclick = () => {
        current = b.dataset.go;
        query = "";
        render();
      }),
  );
  document.querySelectorAll("[data-nav]").forEach(
    (b) =>
      (b.onclick = () => {
        if (b.dataset.nav === "gis" && view !== "gis") gisScreen = newGisScreen();
        view = b.dataset.nav;
        render();
      }),
  );
  document.querySelectorAll("[data-metric]").forEach(
    (b) =>
      (b.onclick = () => {
        metric = b.dataset.metric;
        render();
      }),
  );
  document
    .querySelectorAll("[data-action]")
    .forEach((b) => (b.onclick = () => action(b.dataset.action)));
  $("#addCropRecord")?.addEventListener("click", (event) => {
    event.preventDefault();
    openCropRecordForm();
  });
  document
    .querySelectorAll("[data-record]")
    .forEach((b) => (b.onclick = () => cropForm(b.dataset.record)));
  document
    .querySelectorAll("[data-manage]")
    .forEach((b) => (b.onclick = () => manage(b.dataset.manage)));
  document
    .querySelectorAll("[data-delete]")
    .forEach((b) => (b.onclick = () => deleteMember(b.dataset.delete)));
  $("#crop")?.addEventListener("change", (e) => {
    crop = e.target.value;
    render();
  });
  $("#season")?.addEventListener("change", (e) => {
    season = e.target.value;
    render();
  });
  $("#search")?.addEventListener("input", (e) => {
    query = e.target.value;
    $("#table").innerHTML = memberTable(
      kids(current).filter((n) =>
        (n.name + " " + n.code).toLowerCase().includes(query.toLowerCase()),
      ),
    );
    document.querySelectorAll("#table [data-go]").forEach(
      (b) =>
        (b.onclick = () => {
          current = b.dataset.go;
          query = "";
          render();
        }),
    );
    document
      .querySelectorAll("#table [data-manage]")
      .forEach((b) => (b.onclick = () => manage(b.dataset.manage)));
    document
      .querySelectorAll("#table [data-delete]")
      .forEach((b) => (b.onclick = () => deleteMember(b.dataset.delete)));
  });
  $("#reportCrop")?.addEventListener("change", (e) => {
    crop = e.target.value;
    render();
  });
  $("#reportSeason")?.addEventListener("change", (e) => {
    season = e.target.value;
    render();
  });
  $("#profilePageForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    let button = e.target.querySelector("[type=submit]");
    button.disabled = true;
    $("#profilePageError").textContent = "";
    try {
      await api("profile", "PATCH", {
        ...Object.fromEntries(new FormData(e.target)),
        version: state.user.version,
      });
      await refresh();
      view = "profile";
      render();
      toast("Profile updated successfully.");
    } catch (err) {
      $("#profilePageError").textContent = err.message;
      button.disabled = false;
    }
  });
  let pInput = $("#profileNameInput"),
    pView = $("#profileViewActions"),
    pEdit = $("#profileEditActions"),
    pTag = $("#profileNameTag"),
    pHint = $("#profileNameHint"),
    pBtn = $("#editProfileBtn");
  const setProfileEditing = (on) => {
    if (!pInput) return;
    pInput.readOnly = !on;
    pInput.classList.toggle("is-editing", on);
    if (pTag) pTag.style.display = on ? "none" : "";
    if (pHint)
      pHint.textContent = on
        ? 'Enter your updated name and click "Save Changes".'
        : 'Click "Edit Details" to change your name.';
    if (pView) pView.style.display = on ? "none" : "flex";
    if (pEdit) pEdit.style.display = on ? "flex" : "none";
    if (pBtn) pBtn.style.display = on ? "none" : "inline-flex";
    if (on) {
      pInput.focus();
      pInput.select();
    } else {
      pInput.value = state.user.name;
      $("#profilePageError").textContent = "";
    }
  };
  $("#editProfileBtn")?.addEventListener("click", () =>
    setProfileEditing(true),
  );
  $("#editProfileBtnBottom")?.addEventListener("click", () =>
    setProfileEditing(true),
  );
  $("#cancelEditProfile")?.addEventListener("click", () =>
    setProfileEditing(false),
  );
  $("#codeLookup")?.addEventListener("submit", (e) => {
    e.preventDefault();
    let code = $("#memberCode").value.trim().toUpperCase(),
      childRole = state.user.role + 1,
      match = kids(state.user.id).find(
        (n) => n.role === childRole && n.code.toUpperCase() === code,
      );
    if (!match) {
      $("#memberCodeError").textContent =
        `This ${types[childRole]} code is not linked to your ${types[state.user.role]}. Check the code and try again.`;
      return;
    }
    current = match.id;
    query = "";
    crop = "";
    season = "";
    view = "overview";
    render();
  });
}
async function action(key) {
  try {
    if (key === "logout") {
      await api("logout", "POST", {});
      state = null;
      current = null;
      login();
      return;
    }
    if (key === "refresh") {
      const changed = await refresh();
      if (!changed && view === "gis") await loadGis();
      else toast("Latest records loaded.");
      return;
    }
    if (key === "export") {
      exportData();
      return;
    }
    if (key === "add") return addMember();
    if (key === "crop") return cropForm();
    if (key === "profile") {
      view = "profile";
      current = state.user.id;
      render();
      return;
    }
    if (key === "password") return passwordForm();
  } catch (e) {
    message(e);
  }
}
