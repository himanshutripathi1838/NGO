function profilePage(u) {
  return `<section class="profile-page"><div class="profile-page-head"><div><div class="crumbs"><button data-nav="overview">Overview</button><span>›</span><strong>My profile</strong></div><span class="profile-kicker">ACCOUNT &amp; SECURITY SETTINGS</span><h1>My Profile</h1><p>View your account details and change your password.</p></div><div class="profile-status-pill"><span class="pulse-dot"></span><span>Active ${types[u.role]} Account</span></div></div><div class="profile-page-grid"><aside class="profile-identity-card"><div class="profile-avatar-wrap"><span class="profile-page-avatar">${esc(u.name.slice(0, 2).toUpperCase())}</span><span class="profile-verified-badge" title="Verified Account">✓</span></div><h2>${esc(u.name)}</h2><span class="profile-role-tag">${types[u.role]} Workspace</span><p class="profile-tagline">Linked Agricultural Partner</p><div class="profile-info-list"><div class="profile-info-item"><span class="info-label">Referral Code / Alternate Login ID</span><div class="info-code-box"><code>${esc(u.code)}</code></div><small>Use with your password to log in anytime</small></div><div class="profile-info-item"><span class="info-label">Protected Phone ID</span><strong class="info-phone">${esc(u.phone)}</strong></div></div></aside><section class="profile-details-column"><article class="profile-card profile-details-card"><div class="profile-card-head"><div class="head-icon">👤</div><div class="head-text"><h2>Personal &amp; Organization Details</h2><p>Your name is visible across your linked agricultural network.</p></div></div><form id="profilePageForm"><div class="profile-fields"><label>Full name / Organization name *<div class="input-editable-wrap"><input name="name" id="profileNameInput" required minlength="2" maxlength="100" autocomplete="name" value="${esc(u.name)}" readonly aria-readonly="true"><span class="view-mode-tag" id="profileNameTag">Read-only</span></div><small id="profileNameHint">Click "Edit Details" to change your name.</small></label><label>Login mobile number<div class="locked-field-wrap"><input name="phone" readonly aria-readonly="true" inputmode="numeric" value="${esc(u.phone)}"><span class="locked-badge" title="Protected ID">🔒 Protected</span></div><small>Primary login ID. Protected against unauthorized modification.</small></label></div><div id="profilePageError" class="form-error" role="alert"></div><div class="profile-page-actions" id="profileViewActions"><button class="edit-pill-btn" type="button" id="editProfileBtn">Edit name</button></div><div class="profile-page-actions" id="profileEditActions" style="display:none"><button class="secondary" type="button" id="cancelEditProfile">Cancel</button><button class="primary" type="submit">Save name</button></div></form></article><article class="profile-card profile-security-card"><div class="profile-card-head"><div class="head-icon">🛡️</div><div><h2>Change password</h2></div></div><div class="security-action-box"><div class="security-info"><strong>Password security</strong><p>Changing your password signs out other active sessions.</p></div><button class="primary" type="button" data-action="password">Change password ➔</button></div></article></section></div></section>`;
}

function profileForm() {
  let u = state.user,
    d = dialog(
      "My profile",
      "Manage your account name and login mobile number.",
      `<div class="profile-summary wide"><span class="profile-avatar">${esc(u.name.slice(0, 2).toUpperCase())}</span><div><strong>${esc(u.name)}</strong><span>${types[u.role]} · ${esc(u.code)}</span></div><i>Active account</i></div><label>Name *<input name="name" required minlength="2" maxlength="100" autocomplete="name" value="${esc(u.name)}"><small>Use your full name or organization name.</small></label><label>Mobile number *<input name="phone" required inputmode="numeric" pattern="[0-9]{10}" maxlength="10" autocomplete="username" value="${esc(u.phone)}"><small>This number is your login ID.</small></label><label class="wide">Confirm with current password *<div class="profile-password"><input name="password" required type="password" autocomplete="current-password" placeholder="Enter your current password"><button type="button" id="toggleProfilePassword" aria-label="Show password">Show</button></div><small>Your password is required before account details can change.</small></label>`,
      (data) => api("profile", "PATCH", { ...data, version: u.version }),
    );
  d.classList.add("profile-dialog");
  d.addEventListener("close", () => d.classList.remove("profile-dialog"), {
    once: true,
  });
  $("#toggleProfilePassword").onclick = (e) => {
    let input = e.currentTarget.previousElementSibling,
      show = input.type === "password";
    input.type = show ? "text" : "password";
    e.currentTarget.textContent = show ? "Hide" : "Show";
    e.currentTarget.setAttribute(
      "aria-label",
      show ? "Hide password" : "Show password",
    );
  };
}
function passwordForm() {
  let d = dialog(
    "Change password",
    "Use at least 6 characters. Other signed-in sessions will be signed out.",
    `<label class="wide">Current password${passwordBox("current", "current-password", "Enter current password")}</label><label>New password${passwordBox("password", "new-password", "At least 6 characters", 6)}</label><label>Confirm new password${passwordBox("confirm", "new-password", "Re-enter new password", 6)}</label>`,
    async (data) => {
      if (data.password !== data.confirm)
        throw Error("Passwords do not match.");
      let r = await api("password", "POST", data);
      state.csrf = r.csrf;
    },
  );
  bindPasswordToggles(d);
}
