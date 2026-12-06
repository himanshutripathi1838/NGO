const villageField =
  '<label>Village name *<input name="village" required maxlength="100"></label><label class="wide" data-demo-field><span><input type="checkbox" name="demoGis" value="yes" checked> Add demo GIS plots and health</span><small>3 sample plots with crops, activities and health readings.</small></label>';
function addMember() {
  const contactFields =
    '<label>Contact person name *<input name="contactName" autocomplete="name" required maxlength="100"></label><label>Email address *<input name="email" type="email" autocomplete="email" required maxlength="254"></label>' +
    (state.memberEmailRequired === false ? '' : '<div class="wide"><button type="button" class="secondary" data-email-code>Send email code</button><p role="status" data-email-status></p><label>Email verification code *<input name="otp" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"></label><input type="hidden" name="challenge"></div>');
  const isFpo = state.user.role === 2;
  const choice = isFpo
    ? '<label>Account type *<select name="accountType" required><option value="">Choose account type</option><option value="crp">CRP</option><option value="farmer">Farmer (direct to FPO)</option></select></label>'
    : "";
  const fields = isFpo
    ? ""
    : state.user.role === 3
      ? villageField
      : contactFields;
  const form = dialog(
    isFpo ? "Add account" : "Add " + types[state.user.role + 1],
    "This account will be linked to " + state.user.name + ".",
    choice +
      '<label>Name / organization *<input name="name" required minlength="2" maxlength="100"><small>The same name may be used with a different mobile number.</small></label><label>Mobile number *<input name="phone" required inputmode="numeric" pattern="[0-9]{10}" maxlength="10"><small>Every account must have a unique 10-digit login mobile number.</small></label>' +
      fields,
    (data) => api("members", "POST", data),
    "Create account",
  );
  const entry = form.querySelector("form");
  entry.addEventListener("input", (event) => {
    if (
      ["email", "phone", "accountType"].includes(event.target.name) &&
      entry.elements.challenge
    ) {
      entry.elements.challenge.value = "";
      entry.elements.otp.value = "";
      entry.querySelector("[data-email-status]").textContent = "";
    }
  });
  entry.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-email-code]");
    if (!button) return;
    for (const key of ["name", "phone", "contactName", "email"]) {
      if (!entry.elements[key].reportValidity()) return;
    }
    button.disabled = true;
    const data = Object.fromEntries(new FormData(entry));
    const status = entry.querySelector("[data-email-status]");
    try {
      const result = await api("members/email-code", "POST", data);
      if (
        button.isConnected &&
        entry.elements.email.value === data.email &&
        entry.elements.phone.value === data.phone
      ) {
        entry.elements.challenge.value = result.challenge;
        entry.elements.otp.value = "";
        entry.elements.otp.focus();
        status.textContent =
          "Code sent to " + data.email + ". Valid for 10 minutes.";
        button.textContent = "Resend email code";
      }
    } catch (err) {
      status.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  });
  if (isFpo) {
    const select = form.querySelector('[name="accountType"]');
    select.onchange = () => {
      const grid = form.querySelector(".form-grid");
      grid.querySelector("[data-email-code]")?.parentElement.remove();
      grid.querySelector("[data-demo-field]")?.remove();
      grid
        .querySelectorAll(
          '[name="contactName"],[name="email"],[name="village"]',
        )
        .forEach((input) => input.closest("label").remove());
      if (select.value)
        grid.insertAdjacentHTML(
          "beforeend",
          select.value === "farmer" ? villageField : contactFields,
        );
    };
  }
}
function showInvitation(result) {
  let url =
    location.origin +
    "/#activate=" +
    result.activationToken +
    "&code=" +
    encodeURIComponent(result.member.code);
  let d = $("#dialog");
  d.innerHTML = `<h2>Account ready to activate</h2><p>${esc(result.member.name)} · ${esc(result.member.code)}</p><div class="invitation"><label>Private activation link<div class="copy-input-row"><input id="inviteurl" readonly value="${esc(url)}"><button type="button" class="copy-field-btn" id="copyUrlBtn">📋 Copy Link</button></div></label><label>Referral code<div class="copy-input-row"><input id="invitecode" readonly value="${esc(result.member.code)}"><button type="button" class="copy-field-btn" id="copyCodeBtn">📋 Copy Code</button></div></label><p>Valid for 48 hours and one use. Share privately with this member. They will set their own password, then may use this referral code or their mobile number to log in.</p></div><div class="actions"><button class="primary" id="doneinvite">Done</button></div>`;
  if (!d.open) {
    if (typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
  }
  $("#copyUrlBtn").onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast("Activation link copied to clipboard.");
      let b = $("#copyUrlBtn");
      if (b) {
        b.textContent = "✓ Copied!";
        setTimeout(() => (b.textContent = "📋 Copy Link"), 2000);
      }
    } catch {
      $("#inviteurl").select();
      toast("Select and copy the activation link.");
    }
  };
  $("#copyCodeBtn").onclick = async () => {
    try {
      await navigator.clipboard.writeText(result.member.code);
      toast("Referral code copied to clipboard.");
      let b = $("#copyCodeBtn");
      if (b) {
        b.textContent = "✓ Copied!";
        setTimeout(() => (b.textContent = "📋 Copy Code"), 2000);
      }
    } catch {
      $("#invitecode").select();
      toast("Select and copy the referral code.");
    }
  };
  $("#doneinvite").onclick = () => d.close();
}
async function deleteMember(id) {
  let n = node(id);
  if (!n) return;
  let branch = descendants(id),
    farmers = branch.filter((x) => x.role === 4).length;
  if (
    !confirm(
      `Permanently delete ${n.name} and its complete linked branch?\n\n${branch.length} account(s), ${farmers} farmer(s), crop records and login access will be removed. This cannot be undone.`,
    )
  )
    return;
  try {
    let result = await api(`members/${id}`, "DELETE", {});
    query = "";
    crop = "";
    season = "";
    current = state.user.id;
    await refresh();
    toast(`${result.deleted.account} and its linked data were deleted.`);
  } catch (e) {
    message(e);
  }
}
function manage(id) {
  let n = node(id),
    d = $("#dialog");
  d.innerHTML = `<h2>${esc(n.name)}</h2><p>${esc(n.code)} · ${esc(n.phone)}</p>${n.contactName ? `<p>Contact person: ${esc(n.contactName)}<br>Email: ${esc(n.email)}</p>` : ""}${n.village ? `<p>Village: ${esc(n.village)}</p>` : ""}<div class="manage-options"><p>Issuing a new activation link signs this account out and replaces its password access until it activates again.</p><button class="secondary" id="reinvite">Issue new activation link</button><p>Deactivating blocks this account and its entire branch from signing in. Historical records stay in reports.</p><button class="secondary" id="toggleactive">${n.active ? "Deactivate account" : "Reactivate account"}</button></div><div id="formerror" class="form-error" role="alert"></div><button class="primary" id="closemanage">Done</button>`;
  d.showModal();
  $("#closemanage").onclick = () => d.close();
  $("#reinvite").onclick = async (e) => {
    if (!confirm("Replace this account’s activation and sign it out?")) return;
    e.target.disabled = true;
    try {
      let result = await api(`members/${id}/invite`, "POST", {});
      await refresh();
      showInvitation(result);
    } catch (err) {
      $("#formerror").textContent = err.message;
      e.target.disabled = false;
    }
  };
  $("#toggleactive").onclick = async (e) => {
    if (
      n.active &&
      !confirm("Deactivate this account and block logins for its branch?")
    )
      return;
    e.target.disabled = true;
    try {
      await api(`members/${id}/status`, "POST", { active: !n.active });
      d.close();
      await refresh();
      toast("Account status updated.");
    } catch (err) {
      $("#formerror").textContent = err.message;
      e.target.disabled = false;
    }
  };
}
