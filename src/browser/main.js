const skeletonScreen = () =>
  `<div class="startup-loader" aria-busy="true" aria-label="Loading Agridoot"><div class="startup-loader-card">${brandLogo()}<span class="startup-loader-spinner" aria-hidden="true"></span><p>Loading secure portal</p></div></div>`;
async function boot() {
  try {
    let status = await api("status");
    if (status.setupRequired) return login("setup");
    if (activation) return login("activate");
    try {
      await refresh();
    } catch (e) {
      if (e.status === 401) login();
      else throw e;
    }
  } catch (e) {
    $("#app").innerHTML =
      `<div class="startup-error"><h1>Unable to connect</h1><p>${esc(e.message)}</p><p>Start the Agridoot server, then refresh this page.</p><button class="primary" id="retry">Retry</button></div>`;
    $("#retry").onclick = () => {
      if ($("#app")) $("#app").innerHTML = skeletonScreen();
      boot();
    };
  }
}
setInterval(async () => {
  if (
    state &&
    !document.hidden &&
    !$("#dialog").open &&
    !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)
  ) {
    try {
      const changed = await refresh(true, true);
      if (!changed && view === "gis") await loadGis(true);
    } catch (e) {
      let s = $("#sync");
      if (s) s.textContent = "Connection interrupted · retrying";
    }
  }
}, 20000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && state && !$("#dialog").open) refresh().catch(message);
});
function syncHarvestCard() {
  let card = $(".stat-4");
  if (!card || !state) return;
  let s = stats(current),
    signature = [current, crop, season, s.output, s.harvested, s.missing].join(
      "|",
    );
  if (card.dataset.harvestSignature === signature) return;
  card.dataset.harvestSignature = signature;
  let label = card.querySelector(".stat-top"),
    value = card.querySelector("strong"),
    detail = card.querySelector("small");
  if (label?.firstChild)
    label.firstChild.nodeValue = crop ? crop + " output" : "Harvest output";
  if (value) value.innerHTML = fmt(s.output) + " <small>qtl</small>";
  if (detail)
    detail.textContent = s.harvested
      ? `${s.harvested} harvested record${s.harvested === 1 ? "" : "s"}${s.missing ? " · " + s.missing + " awaiting harvest" : ""}`
      : "No harvest output recorded yet";
}
new MutationObserver(() => setTimeout(syncHarvestCard, 0)).observe($("#app"), {
  childList: true,
  subtree: true,
});
// The crop CTA is rendered dynamically. Handle it at document level so it still
// opens its form after any dashboard refresh or re-render.
function openCropRecordForm() {
  if (!state) return;
  try {
    cropForm();
  } catch (error) {
    message(error);
  }
}
document.addEventListener(
  "click",
  (event) => {
    let button = event.target.closest('[data-action="crop"]');
    if (!button || !state || !current) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openCropRecordForm();
  },
  true,
);
function installMobileDrawer() {
  let topbar = $(".topbar"),
    tools = $(".mobile-tools");
  if (!topbar || !tools || $("#mobileNavToggle")) return;
  tools
    .querySelectorAll("[data-nav]")
    .forEach((button) =>
      button.classList.toggle("active", button.dataset.nav === view),
    );
  tools
    .querySelector('[data-action="profile"]')
    ?.classList.toggle("active", view === "profile");
  let toggle = document.createElement("button"),
    scrim = $("#mobileNavScrim");
  toggle.id = "mobileNavToggle";
  toggle.type = "button";
  toggle.className = "mobile-nav-toggle";
  toggle.setAttribute("aria-label", "Open navigation menu");
  toggle.setAttribute("aria-expanded", "false");
  toggle.innerHTML = "<i></i><i></i><i></i>";
  topbar.querySelector(".header-actions")?.before(toggle);
  if (!scrim) {
    scrim = document.createElement("button");
    scrim.id = "mobileNavScrim";
    scrim.type = "button";
    scrim.tabIndex = -1;
    scrim.setAttribute("aria-label", "Close navigation menu");
    document.body.append(scrim);
  }
  let drawerHead = document.createElement("div");
  drawerHead.className = "mobile-drawer-head";
  drawerHead.innerHTML =
    '<span>Menu</span><button type="button" aria-label="Close navigation menu">×</button>';
  tools.prepend(drawerHead);
  const close = () => {
    tools.classList.remove("is-open");
    scrim.classList.remove("is-visible");
    document.body.classList.remove("nav-open");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open navigation menu");
  };
  toggle.onclick = () => {
    let open = !tools.classList.contains("is-open");
    tools.classList.toggle("is-open", open);
    scrim.classList.toggle("is-visible", open);
    document.body.classList.toggle("nav-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute(
      "aria-label",
      open ? "Close navigation menu" : "Open navigation menu",
    );
  };
  drawerHead.querySelector("button").onclick = close;
  scrim.onclick = close;
  tools.addEventListener("click", close, true);
}
new MutationObserver(() => setTimeout(installMobileDrawer, 0)).observe(
  $("#app"),
  { childList: true, subtree: true },
);
function enhanceNetworkCounts() {
  let counts = $(".network-counts");
  if (!counts || counts.querySelector("[data-count-role]")) return;
  counts.outerHTML = networkCountCards(current);
  document
    .querySelectorAll("[data-count-role]")
    .forEach(
      (button) =>
        (button.onclick = () =>
          openNetworkCountDetails(button.dataset.countRole)),
    );
  $("[data-count-pending]")?.addEventListener("click", () =>
    openNetworkCountDetails("pending"),
  );
}
new MutationObserver(() => setTimeout(enhanceNetworkCounts, 0)).observe(
  $("#app"),
  { childList: true, subtree: true },
);
document.addEventListener("keydown", (event) => {
  if (
    event.key === "Escape" &&
    $(".mobile-tools")?.classList.contains("is-open")
  )
    $("#mobileNavToggle")?.click();
});
boot();
