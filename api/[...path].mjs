import {importGisFiles} from "../lib/gis/import.mjs";
import { readGis } from "../lib/gis/read.mjs";
import { gisFarmerScope, gisScopePath } from "../lib/gis/access.mjs";
import { demoGisTable, hasDemoGis, saveDemoGis, readDemoGis, createFarmerDemo } from "../lib/gis/demo.mjs";
import { otpTable, memberEmailRequired, memberEmailVerification } from "../lib/member-email.mjs";
import { accountDetails } from "../lib/account-details.mjs";
import { memberRole } from "../lib/member-role.mjs";
import { createClient } from "@libsql/client";
import {
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt),
  roles = ["Agridoot", "NGO", "FPO", "CRP", "Farmer"];
const strongScrypt = { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
let db;
function database() {
  const url = process.env.TURSO_DATABASE_URL,
    authToken = process.env.TURSO_AUTH_TOKEN;
  if (!url || (!url.startsWith("libsql://") && !url.startsWith("file:")))
    fail(503, "Database configuration is missing or invalid.");
  if (url.startsWith("libsql://") && !authToken)
    fail(503, "Database authentication is missing.");
  return (db ??= createClient({ url, authToken }));
}
const token = () => randomBytes(32).toString("base64url"),
  digest = (s) => createHash("sha256").update(s).digest("hex");
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
function text(v, label, min = 1, max = 100) {
  if (typeof v !== "string" || v.trim().length < min || v.trim().length > max)
    fail(400, `${label}: ${min}–${max} characters required.`);
  return v.trim();
}
function phone(v) {
  v = text(v, "Mobile number", 10, 10);
  if (!/^\d{10}$/.test(v)) fail(400, "Enter a 10-digit mobile number.");
  return v;
}
function loginId(v) {
  let value = text(v, "Login ID", 2, 100);
  if (/^\d+$/.test(value)) return phone(value);
  value = value.toUpperCase();
  if (!/^(AGRIDOOT|NGO|FPO|CRP|FARMER)-[A-Z0-9-]{4,90}$/.test(value))
    fail(400, "Enter a 10-digit mobile number or a valid referral code.");
  return value;
}
function amount(v, label, nullable = false) {
  if (nullable && (v === "" || v == null)) return null;
  if (v === "" || v == null || typeof v === "boolean")
    fail(400, `${label} is required.`);
  let n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1e10)
    fail(400, `${label} must be between 0 and 10 billion.`);
  return Math.round(n * 100) / 100;
}
async function hashPassword(p) {
  if (typeof p !== "string" || p.length < 6 || p.length > 128)
    fail(400, "Use a password of 6–128 characters.");
  let salt = randomBytes(16).toString("hex");
  return `s2$${salt}$${(await derive(p, salt, 64, strongScrypt)).toString("hex")}`;
}
async function verify(p, h) {
  if (typeof p !== "string" || p.length > 128 || typeof h !== "string")
    return false;
  let strong = h.startsWith("s2$"),
    parts = strong ? h.split("$") : h.split(":"),
    salt = strong ? parts[1] : parts[0],
    encoded = strong ? parts[2] : parts[1];
  if (!salt || !/^[0-9a-f]{128}$/i.test(encoded || "")) return false;
  let key = await derive(
    p,
    salt,
    64,
    strong ? strongScrypt : { N: 16384, r: 8, p: 1 },
  );
  return timingSafeEqual(key, Buffer.from(encoded, "hex"));
}
const rows = (r) =>
  r.rows.map((x) =>
    Object.fromEntries(
      Object.entries(x).map(([k, v]) => [
        k,
        typeof v === "bigint" ? Number(v) : v,
      ]),
    ),
  );
async function q(sql, ...args) {
  return rows(await database().execute({ sql, args }))[0];
}
async function all(sql, ...args) {
  return rows(await database().execute({ sql, args }));
}
async function run(sql, ...args) {
  let r = await database().execute({ sql, args });
  return { changes: Number(r.rowsAffected) };
}
let initialized;
function init() {
  return (initialized ??= (async () => {
    await database().batch(
      [
        otpTable,
        demoGisTable,
        "CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,parent_id TEXT REFERENCES accounts(id),role INTEGER NOT NULL CHECK(role BETWEEN 0 AND 4),name TEXT NOT NULL,phone TEXT NOT NULL UNIQUE,code TEXT NOT NULL UNIQUE,password_hash TEXT,active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),version INTEGER NOT NULL DEFAULT 1,created_at INTEGER NOT NULL)",
        "CREATE UNIQUE INDEX IF NOT EXISTS one_root ON accounts(role) WHERE role=0",
        "CREATE INDEX IF NOT EXISTS account_parent ON accounts(parent_id)",
        "CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES accounts(id),csrf TEXT NOT NULL,expires INTEGER NOT NULL)",
        "CREATE INDEX IF NOT EXISTS session_account ON sessions(account_id)",
        "CREATE TABLE IF NOT EXISTS invitations(hash TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES accounts(id),expires INTEGER NOT NULL)",
        "CREATE TABLE IF NOT EXISTS crops(id TEXT PRIMARY KEY,farmer_id TEXT NOT NULL REFERENCES accounts(id),crop TEXT NOT NULL,season TEXT NOT NULL,year INTEGER NOT NULL,area REAL NOT NULL CHECK(area>0),area_unit TEXT NOT NULL CHECK(area_unit IN('acre','hectare')),output REAL CHECK(output>=0),output_unit TEXT NOT NULL CHECK(output_unit IN('quintal','kg')),version INTEGER NOT NULL DEFAULT 1,updated_at INTEGER NOT NULL,updated_by TEXT NOT NULL REFERENCES accounts(id))",
        "CREATE INDEX IF NOT EXISTS crop_farmer ON crops(farmer_id)",
        "CREATE TABLE IF NOT EXISTS inputs(id TEXT PRIMARY KEY,crop_id TEXT NOT NULL REFERENCES crops(id) ON DELETE CASCADE,item TEXT NOT NULL,quantity REAL,unit TEXT,amount_paise INTEGER NOT NULL CHECK(amount_paise>=0),date TEXT NOT NULL)",
        "CREATE INDEX IF NOT EXISTS input_crop ON inputs(crop_id)",
        "CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT,actor_id TEXT REFERENCES accounts(id),action TEXT NOT NULL,record_id TEXT NOT NULL,details TEXT NOT NULL DEFAULT '{}',at INTEGER NOT NULL)",
        "CREATE TABLE IF NOT EXISTS rate_limits(key TEXT PRIMARY KEY,count INTEGER NOT NULL,until INTEGER NOT NULL)",
      ],
      "write",
    );
    const columns = await all("PRAGMA table_info(accounts)");
    for (const name of ["contact_name", "email", "village"]) {
      if (columns.some((column) => column.name === name)) continue;
      try {
        await run("ALTER TABLE accounts ADD COLUMN " + name + " TEXT");
      } catch (error) {
        if (
          !(await all("PRAGMA table_info(accounts)")).some(
            (column) => column.name === name,
          )
        )
          throw error;
      }
    }
  })());
}
const publicAccount = (a) => ({
  id: a.id,
  parent: a.parent_id,
  role: a.role,
  name: a.name,
  phone: a.phone,
  ...(a.role === 4
    ? { village: a.village }
    : a.role > 0
      ? { contactName: a.contact_name, email: a.email }
      : {}),
  code: a.code,
  active: !!a.active,
  activated: !!a.password_hash,
  version: a.version,
});
async function account(id) {
  return q("SELECT * FROM accounts WHERE id=?", id);
}
async function subtree(id) {
  return all(
    "WITH RECURSIVE tree(id) AS (SELECT id FROM accounts WHERE id=? UNION ALL SELECT a.id FROM accounts a JOIN tree t ON a.parent_id=t.id) SELECT a.* FROM accounts a JOIN tree t ON a.id=t.id ORDER BY a.created_at,a.name",
    id,
  );
}
async function enabled(id) {
  let a = await account(id);
  while (a) {
    if (!a.active) return false;
    a = a.parent_id ? await account(a.parent_id) : null;
  }
  return true;
}
async function audit(actor, action, id, details = {}) {
  await run(
    "INSERT INTO audit(actor_id,action,record_id,details,at) VALUES(?,?,?,?,?)",
    actor,
    action,
    id,
    JSON.stringify(details),
    Date.now(),
  );
}
async function invitation(id) {
  await run("DELETE FROM invitations WHERE account_id=?", id);
  let raw = token();
  await run(
    "INSERT INTO invitations VALUES(?,?,?)",
    digest(raw),
    id,
    Date.now() + 48 * 3600e3,
  );
  return raw;
}
async function createAccount(data, parent, role, passwordHash = null) {
  let id = randomUUID(),
    name = text(data.name, "Name", 2),
    number = phone(data.phone);
  if (await q("SELECT id FROM accounts WHERE phone=?", number))
    fail(409, "This mobile number already has an account.");
  const { contactName, email, village } = accountDetails(role, data);
  let code =
    roles[role].toUpperCase() +
    "-" +
    randomBytes(6).toString("hex").toUpperCase();
  await run(
    "INSERT INTO accounts(id,parent_id,role,name,phone,code,password_hash,contact_name,email,village,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    id,
    parent,
    role,
    name,
    number,
    code,
    passwordHash,
    contactName,
    email,
    village,
    Date.now(),
  );
  return account(id);
}
async function body(req) {
  let d = req.body;
  if (typeof d === "string")
    try {
      d = JSON.parse(d);
    } catch {
      fail(400, "Invalid request body.");
    }
  if (!d || typeof d !== "object" || Array.isArray(d))
    fail(400, "Invalid request body.");
  return d;
}
function cookies(req) {
  return Object.fromEntries(
    (req.headers.cookie || "").split(";").map((s) => s.trim().split("=")),
  );
}
async function auth(req) {
  let raw = cookies(req).agridoot_session,
    s = raw
      ? await q(
          "SELECT * FROM sessions WHERE hash=? AND expires>?",
          digest(raw),
          Date.now(),
        )
      : null;
  if (!s) fail(401, "Please sign in.");
  let a = await account(s.account_id);
  if (!a || !(await enabled(a.id)))
    fail(401, "This account or its organization is inactive.");
  return { a, s };
}
async function session(res, id) {
  let raw = token(),
    csrf = token();
  await run("DELETE FROM sessions WHERE expires<?", Date.now());
  await run(
    "INSERT INTO sessions VALUES(?,?,?,?)",
    digest(raw),
    id,
    csrf,
    Date.now() + 8 * 3600e3,
  );
  res.setHeader(
    "Set-Cookie",
    `agridoot_session=${raw}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`,
  );
  return csrf;
}
async function limit(key, max = 12) {
  let now = Date.now();
  await run("DELETE FROM rate_limits WHERE until<?", now);
  await run(
    "INSERT INTO rate_limits(key,count,until) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN until<? THEN 1 ELSE count+1 END,until=CASE WHEN until<? THEN excluded.until ELSE until END",
    key,
    now + 15 * 60e3,
    now,
    now,
  );
  let r = await q("SELECT count FROM rate_limits WHERE key=?", key);
  if (r.count > max)
    fail(429, "Too many attempts. Please try again in 15 minutes.");
}
function validCrop(d) {
  let crop = text(d.crop, "Crop", 2, 60),
    season = text(d.season, "Season");
  if (!["Rabi", "Kharif", "Zaid"].includes(season))
    fail(400, "Choose a valid season.");
  let year = Number(d.year);
  if (!Number.isInteger(year) || year < 2000 || year > 2100)
    fail(400, "Year must be 2000–2100.");
  let area = amount(d.area, "Area");
  if (area <= 0) fail(400, "Area must be greater than zero.");
  if (
    !["acre", "hectare"].includes(d.area_unit) ||
    !["kg", "quintal"].includes(d.output_unit)
  )
    fail(400, "Choose valid units.");
  let output = amount(d.output, "Output", true);
  if (!Array.isArray(d.inputs) || d.inputs.length > 100)
    fail(400, "Use up to 100 input items.");
  let inputs = d.inputs.map((i) => {
    let item = text(i.item, "Input item", 1, 80),
      cost = amount(i.amount, "Expense"),
      quantity = amount(i.quantity, "Quantity", true),
      unit = typeof i.unit === "string" ? i.unit.trim().slice(0, 20) : "",
      date = text(i.date, "Date", 10, 10);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      fail(400, "Enter a valid input date.");
    return { item, amount_paise: Math.round(cost * 100), quantity, unit, date };
  });
  return {
    crop,
    season,
    year,
    area,
    area_unit: d.area_unit,
    output,
    output_unit: d.output_unit,
    inputs,
  };
}
async function getCrop(id) {
  let c = await q("SELECT * FROM crops WHERE id=?", id);
  if (c)
    c.inputs = (
      await all("SELECT * FROM inputs WHERE crop_id=? ORDER BY date,id", id)
    ).map((i) => ({ ...i, amount: i.amount_paise / 100 }));
  return c;
}
function send(res, status, data) {
  res.status(status).setHeader("Cache-Control", "no-store").json(data);
}

export default async function handler(req, res) {
  try {
    await init();
    let path =
      "/api/" + ([req.query?.path].flat().filter(Boolean).join("/") || "");
    let write = ["POST", "PATCH", "DELETE", "PUT"].includes(req.method);
    if (
      write &&
      !String(req.headers["content-type"] || "").startsWith("application/json")
    )
      fail(415, "JSON required.");
    if (path === "/api/status" && req.method === "GET")
      return send(res, 200, {
        setupRequired: !(await q("SELECT id FROM accounts WHERE role=0")),
      });
    if (path === "/api/setup" && req.method === "POST") {
      await limit("setup", 5);
      if (await q("SELECT id FROM accounts WHERE role=0"))
        fail(409, "Setup is already complete.");
      let d = await body(req),
        h = await hashPassword(d.password),
        a = await createAccount(d, null, 0, h);
      await audit(a.id, "setup", a.id);
      return send(res, 201, {
        user: publicAccount(a),
        csrf: await session(res, a.id),
      });
    }
    if (path === "/api/login" && req.method === "POST") {
      let d = await body(req),
        identifier = loginId(d.login ?? d.phone);
      await limit("login:" + digest(identifier), 10);
      let a = await q(
        "SELECT * FROM accounts WHERE phone=? OR code=?",
        identifier,
        identifier,
      );
      if (
        !a ||
        !(await verify(d.password, a.password_hash || "")) ||
        !(await enabled(a.id))
      )
        fail(
          401,
          "Mobile number / referral code or password is incorrect, or account is inactive.",
        );
      await audit(a.id, "login", a.id);
      return send(res, 200, {
        user: publicAccount(a),
        csrf: await session(res, a.id),
      });
    }
    if (path === "/api/activate" && req.method === "POST") {
      let d = await body(req),
        h = await hashPassword(d.password),
        key = digest(text(d.token, "Activation token", 40, 100)),
        inv = await q(
          "SELECT * FROM invitations WHERE hash=? AND expires>?",
          key,
          Date.now(),
        );
      if (!inv || !(await enabled(inv.account_id)))
        fail(400, "Activation link is invalid, expired or inactive.");
      await run(
        "UPDATE accounts SET password_hash=? WHERE id=?",
        h,
        inv.account_id,
      );
      await run("DELETE FROM invitations WHERE account_id=?", inv.account_id);
      await run("DELETE FROM sessions WHERE account_id=?", inv.account_id);
      let a = await account(inv.account_id);
      await audit(a.id, "activated", a.id);
      return send(res, 200, {
        user: publicAccount(a),
        csrf: await session(res, a.id),
      });
    }
    if (path === "/api/register" && req.method === "POST") {
      let d = await body(req),
        h = await hashPassword(d.password),
        parent = await q(
          "SELECT * FROM accounts WHERE code=? AND role=3",
          text(d.referral, "CRP referral code").toUpperCase(),
        );
      if (!parent || !(await enabled(parent.id)))
        fail(400, "CRP referral code is invalid or inactive.");
      let a = await createAccount(d, parent.id, 4, h);
      await audit(a.id, "registered", a.id);
      return send(res, 201, {
        user: publicAccount(a),
        csrf: await session(res, a.id),
      });
    }
    if (!path.startsWith("/api/")) fail(404, "Endpoint not found.");
    let { a, s } = await auth(req);
    if (write && req.headers["x-csrf-token"] !== s.csrf)
      fail(403, "Session verification failed. Reload and try again.");
    if (path === "/api/logout" && req.method === "POST") {
      await run("DELETE FROM sessions WHERE hash=?", s.hash);
      res.setHeader(
        "Set-Cookie",
        "agridoot_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0",
      );
      return send(res, 200, { ok: true });
    }
    if(path==="/api/gis/import" && req.method==="POST"){
      if(a.role!==0)fail(403,"Only the Super Admin can import GIS data.");
      const {files}=await body(req);
      return send(res,200,await importGisFiles(all,files));
    }
    const demoCreate = path.match(/^\/api\/gis-demo\/farmers\/([^/]+)$/);
        if (req.method === "POST" && demoCreate) {
          return send(res, 200, await createFarmerDemo(all, run, a.id, demoCreate[1]));
        }
        if (req.method === "GET" && path.startsWith("/api/gis-demo/")) {
          const result = await readDemoGis(path.replace("/api/gis-demo/", "/api/gis/"), all, a.id);
          if (result !== undefined) return send(res, 200, result);
        }
        const gisScope = gisScopePath.exec(path);
    if (gisScope && req.method === "GET") {
      const scope = await gisFarmerScope(all, a.id, gisScope[1]);
      return send(res, 200, scope);
    }
    if (req.method === "GET" && path.startsWith("/api/gis/")) {
      const result = await readGis(path, all, a.id);
      if (result !== undefined) return send(res, 200, result);
    }
    if (path === "/api/state" && req.method === "GET") {
      let members = await subtree(a.id),
        cropIds = await all(
          "WITH RECURSIVE tree(id) AS (SELECT id FROM accounts WHERE id=? UNION ALL SELECT x.id FROM accounts x JOIN tree t ON x.parent_id=t.id) SELECT c.id FROM crops c JOIN tree t ON c.farmer_id=t.id ORDER BY c.year DESC,c.updated_at DESC",
          a.id,
        ),
        crops = [];
      for (let c of cropIds) crops.push(await getCrop(c.id));
      let logs = await all(
        "SELECT actor_id,action,record_id,at FROM audit WHERE actor_id IN (WITH RECURSIVE tree(id) AS (SELECT id FROM accounts WHERE id=? UNION ALL SELECT x.id FROM accounts x JOIN tree t ON x.parent_id=t.id) SELECT id FROM tree) ORDER BY id DESC LIMIT 15",
        a.id,
      );
      return send(res, 200, {
        user: publicAccount(a),
        csrf: s.csrf,
          gisDemoAvailable: await hasDemoGis(all, a.id),
          memberEmailRequired: memberEmailRequired(Date.now()),
        nodes: members.map(publicAccount),
        crops,
        logs,
        updatedAt: Date.now(),
      });
    }
    if (
      (path === "/api/members" || path === "/api/members/email-code") &&
      req.method === "POST"
    ) {
      if (a.role >= 4) fail(403, "Farmers cannot add accounts.");
      const d = await body(req),
        role = memberRole(a.role, d.accountType),
        requestCode = path.endsWith("/email-code");
      text(d.name, "Name", 2);
      const number = phone(d.phone);
      if (await q("SELECT id FROM accounts WHERE phone=?", number))
        fail(409, "This mobile number already has an account.");
      const { email } = accountDetails(role, d);
      const sent = await memberEmailVerification({
        requestCode,
        data: d,
        parent: a.id,
        role,
        email,
        run,
        limit,
        now: Date.now(),
      });
      if (requestCode) return send(res, 200, sent);
      let child = await createAccount(d, a.id, role),
        raw = await invitation(child.id);
      if (role === 4 && d.demoGis === "yes") await saveDemoGis(run, publicAccount(child));
      await audit(a.id, "member_added", child.id);
      return send(res, 201, {
        member: publicAccount(child),
        activationToken: raw,
      });
    }
    let m = path.match(/^\/api\/members\/([^/]+)$/);
    if (m && req.method === "DELETE") {
      let child = await account(m[1]);
      if (!child || child.parent_id !== a.id)
        fail(403, "Only the direct parent can delete this account.");
      let branch = await subtree(child.id),
        ids = branch.map((n) => n.id),
        summary = {
          account: child.name,
          role: roles[child.role],
          members: branch.length,
        };
      for (let id of ids) {
        await run("DELETE FROM sessions WHERE account_id=?", id);
        await run("DELETE FROM invitations WHERE account_id=?", id);
        await run("DELETE FROM crops WHERE farmer_id=?", id);
        await run("DELETE FROM audit WHERE actor_id=?", id);
      }
      for (let n of [...branch].sort((x, y) => y.role - x.role))
        await run("DELETE FROM accounts WHERE id=?", n.id);
      await audit(a.id, "member_deleted", child.id, summary);
      return send(res, 200, { ok: true, deleted: summary });
    }
    m = path.match(/^\/api\/members\/([^/]+)\/(status|invite)$/);
    if (m && req.method === "POST") {
      let child = await account(m[1]);
      if (!child || child.parent_id !== a.id)
        fail(403, "Only the direct parent can manage this account.");
      let d = await body(req);
      if (m[2] === "invite") {
        await run("DELETE FROM sessions WHERE account_id=?", child.id);
        await run(
          "UPDATE accounts SET password_hash=NULL WHERE id=?",
          child.id,
        );
        let raw = await invitation(child.id);
        await audit(a.id, "activation_reissued", child.id);
        return send(res, 200, {
          activationToken: raw,
          member: publicAccount(await account(child.id)),
        });
      }
      if (typeof d.active !== "boolean")
        fail(400, "Active must be true or false.");
      await run(
        "UPDATE accounts SET active=?,version=version+1 WHERE id=?",
        d.active ? 1 : 0,
        child.id,
      );
      if (!d.active)
        for (let n of await subtree(child.id))
          await run("DELETE FROM sessions WHERE account_id=?", n.id);
      await audit(
        a.id,
        d.active ? "member_enabled" : "member_disabled",
        child.id,
      );
      return send(res, 200, { ok: true });
    }
    if (path === "/api/profile" && req.method === "PATCH") {
      let d = await body(req),
        name = text(d.name, "Name", 2),
        number = phone(d.phone);
      if (number !== a.phone)
        fail(
          403,
          "Login mobile number cannot be changed from the profile page.",
        );
      let r = await run(
        "UPDATE accounts SET name=?,version=version+1 WHERE id=? AND version=?",
        name,
        a.id,
        Number(d.version),
      );
      if (!r.changes) fail(409, "Profile changed. Refresh before editing.");
      await audit(a.id, "profile_updated", a.id);
      return send(res, 200, { ok: true });
    }
    if (path === "/api/password" && req.method === "POST") {
      let d = await body(req);
      if (!(await verify(d.current, a.password_hash)))
        fail(403, "Current password is incorrect.");
      let h = await hashPassword(d.password);
      await run("UPDATE accounts SET password_hash=? WHERE id=?", h, a.id);
      await run("DELETE FROM sessions WHERE account_id=?", a.id);
      await audit(a.id, "password_changed", a.id);
      return send(res, 200, { csrf: await session(res, a.id) });
    }
    m = path.match(/^\/api\/crops(?:\/([^/]+))?$/);
    if (m && ["POST", "PATCH"].includes(req.method)) {
      let d = await body(req),
        existing = m[1] ? await getCrop(m[1]) : null;
      if (req.method === "PATCH" && !existing)
        fail(404, "Crop record not found.");
      let farmer = await account(existing?.farmer_id || d.farmer_id || a.id);
      if (
        !farmer ||
        farmer.role !== 4 ||
        !(a.id === farmer.id || (a.role === 3 && farmer.parent_id === a.id))
      )
        fail(403, "Only the farmer or assigned CRP can edit this record.");
      let clean = validCrop(d),
        id = existing?.id || randomUUID();
      if (existing) {
        let r = await run(
          "UPDATE crops SET crop=?,season=?,year=?,area=?,area_unit=?,output=?,output_unit=?,version=version+1,updated_at=?,updated_by=? WHERE id=? AND version=?",
          clean.crop,
          clean.season,
          clean.year,
          clean.area,
          clean.area_unit,
          clean.output,
          clean.output_unit,
          Date.now(),
          a.id,
          id,
          Number(d.version),
        );
        if (!r.changes)
          fail(
            409,
            "This record was edited by someone else. Reload before saving.",
          );
        await run("DELETE FROM inputs WHERE crop_id=?", id);
      } else
        await run(
          "INSERT INTO crops(id,farmer_id,crop,season,year,area,area_unit,output,output_unit,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
          id,
          farmer.id,
          clean.crop,
          clean.season,
          clean.year,
          clean.area,
          clean.area_unit,
          clean.output,
          clean.output_unit,
          Date.now(),
          a.id,
        );
      for (let i of clean.inputs)
        await run(
          "INSERT INTO inputs VALUES(?,?,?,?,?,?,?)",
          randomUUID(),
          id,
          i.item,
          i.quantity,
          i.unit,
          i.amount_paise,
          i.date,
        );
      await audit(a.id, existing ? "crop_updated" : "crop_added", id);
      return send(res, existing ? 200 : 201, { record: await getCrop(id) });
    }
    if (m && req.method === "GET" && m[1]) {
      let c = await getCrop(m[1]);
      if (!c || !(await subtree(a.id)).some((n) => n.id === c.farmer_id))
        fail(404, "Crop record not found.");
      return send(res, 200, { record: c });
    }
    fail(404, "Endpoint not found.");
  } catch (e) {
    console.error(e);
    return send(res, e.status || 500, {
      error: e.status ? e.message : "Something went wrong. Please try again.",
    });
  }
}
