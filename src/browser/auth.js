function authFields(mode) {
  let fields = "";
  if (["setup", "register"].includes(mode))
    fields +=
      '<label>Full name / organization name<input name="name" required minlength="2" maxlength="100" autocomplete="name"></label>';
  if (mode === "login")
    fields +=
      '<label>Mobile number or referral code<input name="login" required maxlength="100" autocomplete="username" placeholder="10-digit number or NGO-…"></label>';
  else if (mode !== "activate")
    fields +=
      '<label>Mobile number<input name="phone" required inputmode="numeric" pattern="[0-9]{10}" maxlength="10" autocomplete="username" placeholder="10-digit mobile number"></label>';
  if (mode === "register")
    fields +=
      villageField +
      '<label>CRP referral code<input name="referral" required placeholder="CRP-…" autocomplete="off"></label>';
  fields += `<label>${mode === "login" ? "Password" : "Create password"}${passwordBox("password", mode === "login" ? "current-password" : "new-password", mode === "login" ? "Enter your password" : "At least 6 characters", mode === "login" ? 1 : 6)}</label>`;
  if (mode !== "login")
    fields += `<label>Confirm password${passwordBox("confirm", "new-password", "Re-enter your password", 6)}</label>`;
  return fields;
}
function switchAuth(newMode) {
  let card = $(".auth-card");
  if (!card) {
    login(newMode);
    return;
  }
  let toRegister = newMode === "register";
  card.classList.add(toRegister ? "flip-out-left" : "flip-out-right");
  setTimeout(() => {
    login(newMode, toRegister ? "flip-in-right" : "flip-in-left");
  }, 270);
}
function login(mode = "login", anim = "") {
  const titles = {
      login: "Sign in",
      setup: "Let’s set up Agridoot.",
      register: "Farmer registration",
      activate: "Activate your account.",
    },
    activationCard =
      mode === "activate" && activationCode
        ? `<div class="login-explainer activation-code"><strong>Your referral code</strong><b>${esc(activationCode)}</b><span>Save this code. After activation, you can use it with your password to log in.</span></div>`
        : "",
    authWave = `<div class="auth-wave-divider" aria-hidden="true"><svg viewBox="0 0 148 1000" preserveAspectRatio="none"><defs><linearGradient id="authWaveBaseGrad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#032616" stop-opacity="0.95" /><stop offset="40%" stop-color="#054b2b" stop-opacity="0.88" /><stop offset="75%" stop-color="#033820" stop-opacity="0.92" /><stop offset="100%" stop-color="#021c10" stop-opacity="0.96" /></linearGradient><linearGradient id="authWaveLimeGrad" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="rgba(180, 234, 71, 0.55)" /><stop offset="35%" stop-color="rgba(52, 211, 153, 0.75)" /><stop offset="65%" stop-color="rgba(180, 234, 71, 0.7)" /><stop offset="100%" stop-color="rgba(16, 185, 129, 0.5)" /></linearGradient><linearGradient id="authWaveMintGrad" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="rgba(52, 211, 153, 0.85)" /><stop offset="50%" stop-color="rgba(180, 234, 71, 0.9)" /><stop offset="100%" stop-color="rgba(16, 185, 129, 0.75)" /></linearGradient></defs><path d="M 0,0 L 48,0 C 98,70 138,120 128,200 C 114,280 44,310 36,400 C 30,490 142,530 134,630 C 126,720 34,740 34,820 C 34,890 114,910 106,960 C 96,990 66,995 50,1000 L 0,1000 Z" fill="rgba(180, 234, 71, 0.18)" /><path d="M 0,0 L 40,0 C 84,70 120,120 112,200 C 100,280 38,310 30,400 C 24,490 124,530 118,630 C 110,720 28,740 28,820 C 28,890 98,910 92,960 C 84,990 56,995 42,1000 L 0,1000 Z" fill="rgba(16, 185, 129, 0.28)" /><path d="M 0,0 L 32,0 C 70,70 102,120 94,200 C 84,280 32,310 24,400 C 20,490 104,530 98,630 C 92,720 22,740 22,820 C 22,890 82,910 76,960 C 70,990 46,995 34,1000 L 0,1000 Z" fill="rgba(5, 150, 105, 0.38)" /><path d="M 32,0 C 70,70 102,120 94,200 C 84,280 32,310 24,400 C 20,490 104,530 98,630 C 92,720 22,740 22,820 C 22,890 82,910 76,960 C 70,990 46,995 34,1000" fill="none" stroke="url(#authWaveLimeGrad)" stroke-width="2.2" stroke-linecap="round" /><path d="M 0,0 L 24,0 C 56,70 82,120 76,200 C 68,280 25,310 18,400 C 15,490 84,530 78,630 C 74,720 16,740 16,820 C 16,890 66,910 60,960 C 54,990 36,995 26,1000 L 0,1000 Z" fill="url(#authWaveBaseGrad)" /><path d="M 24,0 C 56,70 82,120 76,200 C 68,280 25,310 18,400 C 15,490 84,530 78,630 C 74,720 16,740 16,820 C 16,890 66,910 60,960 C 54,990 36,995 26,1000" fill="none" stroke="rgba(255, 255, 255, 0.85)" stroke-width="2" stroke-linecap="round" /><path d="M 18,0 C 42,70 62,120 56,200 C 50,280 18,310 14,400 C 11,490 64,530 58,630 C 56,720 12,740 12,820 C 12,890 50,910 44,960 C 40,990 26,995 18,1000" fill="none" stroke="rgba(180, 234, 71, 0.85)" stroke-width="2" stroke-linecap="round" stroke-dasharray="7 5" /><path d="M 12,0 C 28,70 42,120 38,200 C 34,280 12,310 9,400 C 7,490 44,530 40,630 C 38,720 8,740 8,820 C 8,890 34,910 30,960 C 26,990 16,995 12,1000" fill="none" stroke="url(#authWaveMintGrad)" stroke-width="2.2" stroke-linecap="round" /><path d="M 7,0 C 16,70 24,120 22,200 C 20,280 7,310 5,400 C 4,490 26,530 22,630 C 22,720 5,740 5,820 C 5,890 20,910 16,960 C 14,990 9,995 6,1000" fill="none" stroke="rgba(255, 255, 255, 0.65)" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="4 4" /></svg></div>`;
  $("#app").innerHTML =
    `<main class="auth-layout"><section class="auth-brand"><div class="brand">${brandLogo()}</div><div class="auth-brand-content"><div class="brand-badge"><span class="badge-dot"></span> SMART AGRI PLATFORM</div><h1 class="auth-hero-title">Every farmer.<br><span class="auth-hero-line2"><span>One connected </span><span class="hero-word-roller"><span class="hero-word-track" id="authWordRoller"><span class="roller-word word-future">future.</span><span class="roller-word word-community">community.</span><span class="roller-word word-ecosystem">ecosystem.</span><span class="roller-word word-tomorrow">tomorrow.</span></span></span></span></h1><p>From the first seed to the final harvest, keep your people, crops and progress connected.</p></div><div class="auth-bottom"><span>© 2026 AgriDoot Enterprise</span></div></section><section class="auth-form">${authWave}<div class="auth-card ${anim}"><span class="eyebrow">AGRIDOOT SECURE PORTAL</span><h2>${titles[mode]}</h2><p>${mode === "setup" ? "Create the first Agridoot administrator account on this computer." : mode === "activate" ? "Your parent organization has invited you. Set your own password to continue." : mode === "register" ? "Only farmers register here using their assigned CRP referral code." : ""}</p>${activationCard}<form id="authform">${authFields(mode)}<div id="autherror" class="form-error" role="alert"></div><button class="primary" type="submit">${mode === "login" ? "Sign in and open dashboard" : mode === "setup" ? "Create Agridoot administrator" : mode === "activate" ? "Activate account" : "Create farmer account"} ➔</button></form>${mode === "login" ? '<div class="farmer-register"><button class="text-button" id="register">Register as Farmer with CRP code ➔</button></div><p class="auth-help">Forgot your password? Ask your direct parent administrator for a new activation link.</p>' : mode === "register" ? '<button class="text-button" id="backlogin">← Back to login for all roles</button>' : ""}</div></section></main>`;
  if (window._heroRollerInterval) clearInterval(window._heroRollerInterval);
  let heroWordIndex = 0;
  window._heroRollerInterval = setInterval(() => {
    let track = $("#authWordRoller");
    if (!track) {
      clearInterval(window._heroRollerInterval);
      return;
    }
    heroWordIndex = (heroWordIndex + 1) % 4;
    track.style.transform = `translateY(-${heroWordIndex * 25}%)`;
  }, 2000);
  bindPasswordToggles();
  $("#register")?.addEventListener("click", () => switchAuth("register"));
  $("#backlogin")?.addEventListener("click", () => switchAuth("login"));
  $("#authform").onsubmit = async (e) => {
    e.preventDefault();
    let f = e.target,
      d = Object.fromEntries(new FormData(f)),
      b = f.querySelector("button[type=submit]");
    $("#autherror").textContent = "";
    if (mode !== "login" && d.password !== d.confirm) {
      $("#autherror").textContent = "Passwords do not match.";
      return;
    }
    delete d.confirm;
    if (mode === "activate") d.token = activation;
    b.disabled = true;
    b.textContent = "Please wait…";
    try {
      state = await api(
        mode === "activate"
          ? "activate"
          : mode === "setup"
            ? "setup"
            : mode === "register"
              ? "register"
              : "login",
        "POST",
        d,
      );
      activation = null;
      activationCode = "";
      current = null;
      crop = "";
      season = "";
      query = "";
      await refresh();
    } catch (err) {
      $("#autherror").textContent = err.message;
      b.disabled = false;
      b.textContent = "Try again";
    }
  };
}
