function inputRow(i = {}) {
  return `<div class="input-row"><label>Item *<input data-field="item" required maxlength="80" value="${esc(i.item)}" placeholder="Seeds, fertilizer…"></label><label>Quantity<input data-field="quantity" type="number" min="0" step="0.01" value="${i.quantity ?? ""}"></label><label>Unit<input data-field="unit" maxlength="20" value="${esc(i.unit)}" placeholder="kg / bag"></label><label>Expense (₹) *<input data-field="amount" type="number" required min="0" step="0.01" value="${i.amount ?? ""}"></label><label>Date *<input data-field="date" type="date" required value="${esc(i.date || today())}"></label><button type="button" class="remove-input" aria-label="Remove input item">×</button></div>`;
}
function cropForm(id) {
  let c = state.crops.find((c) => c.id === id),
    n = node(c?.farmer_id || current),
    editable = canEditFarmer(n);
  if (!editable) {
    dialog(
      c.crop + " · " + c.season + " " + c.year,
      "Crop record details",
      `<div class="wide"><p>Area: ${fmt(c.area)} ${c.area_unit}</p><p>Output: ${c.output === null ? "Awaiting harvest" : fmt(c.output) + " " + c.output_unit}</p><h3>Inputs</h3>${c.inputs.length ? c.inputs.map((i) => `<p>${esc(i.item)} · ${i.quantity === null ? "" : fmt(i.quantity) + " " + esc(i.unit) + " · "}${money(i.amount)} · ${esc(i.date)}</p>`).join("") : "<p>No expenses recorded.</p>"}<p>Updated ${new Date(c.updated_at).toLocaleString()}</p></div>`,
      null,
    );
    return;
  }
  c ??= {
    crop: "",
    season: "Rabi",
    year: new Date().getFullYear(),
    record_date: today(),
    area: "",
    area_unit: "acre",
    output: null,
    output_unit: "quintal",
    inputs: [],
  };
  let fields = `<label>Crop name *<input name="crop" list="cropnames" required minlength="2" maxlength="60" value="${esc(c.crop)}"><datalist id="cropnames">${defaultCrops.map((n) => "<option>" + n + "</option>").join("")}</datalist></label><label>Season *<select name="season">${["Rabi", "Kharif", "Zaid"].map((s) => `<option ${s === c.season ? "selected" : ""}>${s}</option>`).join("")}</select></label><label class="crop-date-field">Crop date *<input name="record_date" required type="date" value="${esc(c.record_date || String(c.year) + "-01-01")}"><small>Used to organize your crop record by year.</small></label><div class="measure-field"><label>Area *<input name="area" type="number" required min="0.01" max="10000000000" step="0.01" value="${c.area}"></label><label class="measure-unit">Area unit<select name="area_unit"><option ${c.area_unit === "acre" ? "selected" : ""}>acre</option><option ${c.area_unit === "hectare" ? "selected" : ""}>hectare</option></select></label></div><div class="measure-field"><label>Harvest output<input name="output" type="number" min="0" max="10000000000" step="0.01" value="${c.output ?? ""}" placeholder="Leave blank until harvested"></label><label class="measure-unit">Output unit<select name="output_unit"><option ${c.output_unit === "quintal" ? "selected" : ""}>quintal</option><option ${c.output_unit === "kg" ? "selected" : ""}>kg</option></select></label></div><div class="wide"><h3>Input expenses</h3><p>Record individual items. Total expense is calculated automatically.</p><div id="inputrows">${c.inputs.map(inputRow).join("")}</div><button class="secondary" id="addinput" type="button">+ Add input item</button><p id="inputtotal" class="input-total"></p></div>`;
  let d = dialog(
    id ? "Edit crop record" : "Add crop record",
    "Farmer: " + n.name + " · Keep each crop and season as a separate record.",
    fields,
    async (data) => {
      let inputs = [...document.querySelectorAll(".input-row")].map((row) =>
        Object.fromEntries(
          [...row.querySelectorAll("[data-field]")].map((el) => [
            el.dataset.field,
            el.value,
          ]),
        ),
      );
      await api("crops" + (id ? "/" + id : ""), id ? "PATCH" : "POST", {
        ...data,
        year: Number(data.record_date.slice(0, 4)),
        farmer_id: n.id,
        version: c.version,
        inputs,
      });
    },
  );
  d.classList.add("crop-dialog");
  d.addEventListener("close", () => d.classList.remove("crop-dialog"), {
    once: true,
  });
  const total = () => {
    $("#inputtotal").textContent =
      "Total input expense: " +
      money(
        [...document.querySelectorAll("[data-field=amount]")].reduce(
          (s, el) => s + (Number(el.value) || 0),
          0,
        ),
      );
  };
  const bindRows = () => {
    document.querySelectorAll(".remove-input").forEach(
      (b) =>
        (b.onclick = () => {
          b.closest(".input-row").remove();
          total();
        }),
    );
    document
      .querySelectorAll("[data-field=amount]")
      .forEach((el) => (el.oninput = total));
    total();
  };
  $("#addinput").onclick = () => {
    $("#inputrows").insertAdjacentHTML("beforeend", inputRow());
    bindRows();
  };
  bindRows();
}
