import {importGisFiles} from "./lib/gis/import.mjs";
import { readGis } from "./lib/gis/read.mjs";
import { gisFarmerScope, gisScopePath } from "./lib/gis/access.mjs";
import { demoGisTable, hasDemoGis, saveDemoGis, readDemoGis, createFarmerDemo } from "./lib/gis/demo.mjs";
import { otpTable, memberEmailRequired, memberEmailVerification } from "./lib/member-email.mjs";
import { accountDetails } from "./lib/account-details.mjs";
import { memberRole } from "./lib/member-role.mjs";
import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url)),
  derive = promisify(scrypt);
const token = () => randomBytes(32).toString("base64url"),
  digest = (s) => createHash("sha256").update(s).digest("hex");
const roles = ["Agridoot", "NGO", "FPO", "CRP", "Farmer"];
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
  if (nullable && (v === "" || v === null || v === undefined)) return null;
  if (v === "" || v === null || v === undefined || typeof v === "boolean")
    fail(400, `${label} is required.`);
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1e10)
    fail(400, `${label} must be between 0 and 10 billion.`);
  return Math.round(n * 100) / 100;
}
const strongScrypt = { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 },
  legacyScrypt = { N: 16384, r: 8, p: 1 };
async function hashPassword(p) {
  if (typeof p !== "string" || p.length < 6 || p.length > 128)
    fail(400, "Use a password of 6–128 characters.");
  let salt = randomBytes(16).toString("hex");
  return (
    "s2$" +
    salt +
    "$" +
    (await derive(p, salt, 64, strongScrypt)).toString("hex")
  );
}
async function verify(p, h) {
  if (typeof p !== "string" || p.length > 128 || typeof h !== "string")
    return false;
  let strong = h.startsWith("s2$"),
    parts = strong ? h.split("$") : h.split(":"),
    salt = strong ? parts[1] : parts[0],
    encoded = strong ? parts[2] : parts[1];
  if (!salt || !/^[0-9a-f]{128}$/i.test(encoded || "")) return false;
  let key = await derive(p, salt, 64, strong ? strongScrypt : legacyScrypt);
  return timingSafeEqual(key, Buffer.from(encoded, "hex"));
}

export function createApp({
  dbPath = join(ROOT, "data", "agridoot.sqlite"),
  port = 5180,
  host = "127.0.0.1",
  clock = () => Date.now(),
} = {}) {
  if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`PRAGMA foreign_keys=ON; ${otpTable}; ${demoGisTable}; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,parent_id TEXT REFERENCES accounts(id),role INTEGER NOT NULL CHECK(role BETWEEN 0 AND 4),name TEXT NOT NULL,phone TEXT NOT NULL UNIQUE,code TEXT NOT NULL UNIQUE,password_hash TEXT,active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),version INTEGER NOT NULL DEFAULT 1,created_at INTEGER NOT NULL);
 CREATE UNIQUE INDEX IF NOT EXISTS one_root ON accounts(role) WHERE role=0;
 CREATE INDEX IF NOT EXISTS account_parent ON accounts(parent_id);
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES accounts(id),csrf TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS session_account ON sessions(account_id);
 CREATE TABLE IF NOT EXISTS invitations(hash TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES accounts(id),expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS crops(id TEXT PRIMARY KEY,farmer_id TEXT NOT NULL REFERENCES accounts(id),crop TEXT NOT NULL,season TEXT NOT NULL,year INTEGER NOT NULL,area REAL NOT NULL CHECK(area>0),area_unit TEXT NOT NULL CHECK(area_unit IN('acre','hectare')),output REAL CHECK(output>=0),output_unit TEXT NOT NULL CHECK(output_unit IN('quintal','kg')),version INTEGER NOT NULL DEFAULT 1,updated_at INTEGER NOT NULL,updated_by TEXT NOT NULL REFERENCES accounts(id));
 CREATE INDEX IF NOT EXISTS crop_farmer ON crops(farmer_id);
 CREATE TABLE IF NOT EXISTS inputs(id TEXT PRIMARY KEY,crop_id TEXT NOT NULL REFERENCES crops(id) ON DELETE CASCADE,item TEXT NOT NULL,quantity REAL,unit TEXT,amount_paise INTEGER NOT NULL CHECK(amount_paise>=0),date TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS input_crop ON inputs(crop_id);
 CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT,actor_id TEXT REFERENCES accounts(id),action TEXT NOT NULL,record_id TEXT NOT NULL,details TEXT NOT NULL,at INTEGER NOT NULL);
 PRAGMA user_version=1;`);
  const q = (sql, ...args) => db.prepare(sql).get(...args),
    all = (sql, ...args) => db.prepare(sql).all(...args),
    run = (sql, ...args) => db.prepare(sql).run(...args);
  const tx = (fn) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      let r = fn();
      db.exec("COMMIT");
      return r;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  tx(() => {
    const columns = all("PRAGMA table_info(accounts)").map(
      (column) => column.name,
    );
    for (const name of ["contact_name", "email", "village"]) {
      if (!columns.includes(name))
        db.exec("ALTER TABLE accounts ADD COLUMN " + name + " TEXT");
    }
  });
  const audit = (a, action, id, details = {}) =>
    run(
      "INSERT INTO audit(actor_id,action,record_id,details,at) VALUES(?,?,?,?,?)",
      a,
      action,
      id,
      JSON.stringify(details),
      clock(),
    );
  const account = (id) => q("SELECT * FROM accounts WHERE id=?", id);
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
  const subtree = (id) =>
    all(
      "WITH RECURSIVE tree(id) AS (SELECT id FROM accounts WHERE id=? UNION ALL SELECT a.id FROM accounts a JOIN tree t ON a.parent_id=t.id) SELECT a.* FROM accounts a JOIN tree t ON a.id=t.id ORDER BY a.created_at,a.name",
      id,
    );
  const within = (a, id) => subtree(a.id).some((n) => n.id === id);
  const enabled = (id) => {
    let a = account(id);
    while (a) {
      if (!a.active) return false;
      a = a.parent_id ? account(a.parent_id) : null;
    }
    return true;
  };
  const rates = new Map();
  function limit(key, max = 12) {
    let now = clock(),
      r = rates.get(key);
    if (!r || r.until < now) r = { count: 0, until: now + 15 * 60e3 };
    r.count++;
    rates.set(key, r);
    if (rates.size > 5000)
      for (let [k, v] of rates) if (v.until < now) rates.delete(k);
    if (r.count > max)
      fail(429, "Too many attempts. Please try again in 15 minutes.");
  }
  function invitation(id) {
    run("DELETE FROM invitations WHERE account_id=?", id);
    let raw = token();
    run(
      "INSERT INTO invitations VALUES(?,?,?)",
      digest(raw),
      id,
      clock() + 48 * 3600e3,
    );
    return raw;
  }
  function createAccount(data, parent, role, passwordHash = null) {
    let id = randomUUID(),
      name = text(data.name, "Name", 2),
      number = phone(data.phone);
    if (q("SELECT id FROM accounts WHERE phone=?", number))
      fail(409, "This mobile number already has an account.");
    const { contactName, email, village } = accountDetails(role, data);
    let code =
      roles[role].toUpperCase() +
      "-" +
      randomBytes(6).toString("hex").toUpperCase();
    run(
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
      clock(),
    );
    return account(id);
  }
  function session(res, id) {
    let raw = token(),
      csrf = token();
    run("DELETE FROM sessions WHERE expires<?", clock());
    run(
      "INSERT INTO sessions VALUES(?,?,?,?)",
      digest(raw),
      id,
      csrf,
      clock() + 8 * 3600e3,
    );
    res.setHeader(
      "Set-Cookie",
      `agridoot_session=${raw}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800`,
    );
    return csrf;
  }
  function auth(req) {
    let raw = (req.headers.cookie || "")
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("agridoot_session="))
      ?.slice(17);
    let s = raw
      ? q(
          "SELECT * FROM sessions WHERE hash=? AND expires>?",
          digest(raw),
          clock(),
        )
      : null;
    if (!s) fail(401, "Please sign in.");
    let a = account(s.account_id);
    if (!a || !enabled(a.id))
      fail(401, "This account or its organization is inactive.");
    return { a, s };
  }
  async function body(req, maxBytes=65536) {
    let chunks = [],
      size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > maxBytes) fail(413, "Request is too large.");
      chunks.push(c);
    }
    try {
      let d = JSON.parse(Buffer.concat(chunks).toString());
      if (!d || typeof d !== "object" || Array.isArray(d)) throw Error();
      return d;
    } catch {
      fail(400, "Invalid request body.");
    }
  }
  const json = (res, status, data) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
  };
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
        unit = typeof i.unit === "string" ? i.unit.trim().slice(0, 20) : "";
      let date = text(i.date, "Date", 10, 10);
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date
      )
        fail(400, "Enter a valid input date.");
      return {
        item,
        amount_paise: Math.round(cost * 100),
        quantity,
        unit,
        date,
      };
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
  function getCrop(id) {
    let c = q("SELECT * FROM crops WHERE id=?", id);
    if (c)
      c.inputs = all(
        "SELECT * FROM inputs WHERE crop_id=? ORDER BY date,id",
        id,
      ).map((i) => ({ ...i, amount: i.amount_paise / 100 }));
    return c;
  }
  const server = http.createServer(async (req, res) => {
    try {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
      res.setHeader("X-DNS-Prefetch-Control", "off");
      res.setHeader(
        "Permissions-Policy",
        "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
      );
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: https://services.arcgisonline.com; connect-src 'self' data: https://services.arcgisonline.com; object-src 'none'; media-src 'none'; worker-src 'self'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      );
      const origin = `http://127.0.0.1:${server.address()?.port}`,
        local = `http://localhost:${server.address()?.port}`;
      if (![origin.slice(7), local.slice(7)].includes(req.headers.host))
        fail(403, "Unrecognized host. Use the local Agridoot URL.");
      const url = new URL(req.url, origin),
        path = url.pathname,
        write = ["POST", "PATCH", "DELETE", "PUT"].includes(req.method);
      if (write) {
        if (![origin, local].includes(req.headers.origin))
          fail(403, "Invalid request origin.");
        if (!(req.headers["content-type"] || "").startsWith("application/json"))
          fail(415, "JSON required.");
      }
      if (path === "/api/status" && req.method === "GET")
        return json(res, 200, {
          setupRequired: !q("SELECT id FROM accounts WHERE role=0"),
        });
      if (path === "/api/setup" && req.method === "POST") {
        limit("setup:" + req.socket.remoteAddress, 5);
        if (q("SELECT id FROM accounts WHERE role=0"))
          fail(409, "Setup is already complete.");
        let d = await body(req),
          h = await hashPassword(d.password);
        let a = tx(() => {
          if (q("SELECT id FROM accounts WHERE role=0"))
            fail(409, "Setup is already complete.");
          let a = createAccount(d, null, 0, h);
          audit(a.id, "setup", a.id);
          return a;
        });
        return json(res, 201, {
          user: publicAccount(a),
          csrf: session(res, a.id),
        });
      }
      if (path === "/api/login" && req.method === "POST") {
        limit("login:" + req.socket.remoteAddress, 30);
        let d = await body(req),
          identifier = loginId(d.login ?? d.phone);
        limit("login-id:" + digest(identifier), 10);
        let a = q(
          "SELECT * FROM accounts WHERE phone=? OR code=?",
          identifier,
          identifier,
        );
        let valid = await verify(
          d.password,
          a?.password_hash ||
            "00000000000000000000000000000000:" + "00".repeat(64),
        );
        if (!a || !valid || !enabled(a.id))
          fail(
            401,
            "Mobile number / referral code or password is incorrect, or account is inactive.",
          );
        if (!a.password_hash.startsWith("s2$")) {
          let upgraded = await hashPassword(d.password);
          run("UPDATE accounts SET password_hash=? WHERE id=?", upgraded, a.id);
        }
        audit(a.id, "login", a.id);
        return json(res, 200, {
          user: publicAccount(a),
          csrf: session(res, a.id),
        });
      }
      if (path === "/api/activate" && req.method === "POST") {
        limit("activate:" + req.socket.remoteAddress);
        let d = await body(req),
          h = await hashPassword(d.password),
          key = digest(text(d.token, "Activation token", 40, 100));
        let a = tx(() => {
          let inv = q(
            "SELECT * FROM invitations WHERE hash=? AND expires>?",
            key,
            clock(),
          );
          if (!inv || !enabled(inv.account_id))
            fail(400, "Activation link is invalid, expired or inactive.");
          run(
            "UPDATE accounts SET password_hash=? WHERE id=?",
            h,
            inv.account_id,
          );
          run("DELETE FROM invitations WHERE account_id=?", inv.account_id);
          run("DELETE FROM sessions WHERE account_id=?", inv.account_id);
          audit(inv.account_id, "activated", inv.account_id);
          return account(inv.account_id);
        });
        return json(res, 200, {
          user: publicAccount(a),
          csrf: session(res, a.id),
        });
      }
      if (path === "/api/register" && req.method === "POST") {
        limit("register:" + req.socket.remoteAddress, 10);
        let d = await body(req),
          h = await hashPassword(d.password);
        let a = tx(() => {
          let parent = q(
            "SELECT * FROM accounts WHERE code=? AND role=3",
            text(d.referral, "CRP referral code").toUpperCase(),
          );
          if (!parent || !enabled(parent.id))
            fail(400, "CRP referral code is invalid or inactive.");
          let a = createAccount(d, parent.id, 4, h);
          audit(a.id, "registered", a.id);
          return a;
        });
        return json(res, 201, {
          user: publicAccount(a),
          csrf: session(res, a.id),
        });
      }
      if (path.startsWith("/api/")) {
        const { a, s } = auth(req);
        if (write && req.headers["x-csrf-token"] !== s.csrf)
          fail(403, "Session verification failed. Reload and try again.");
        if (path === "/api/logout" && req.method === "POST") {
          run("DELETE FROM sessions WHERE hash=?", s.hash);
          res.setHeader(
            "Set-Cookie",
            "agridoot_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
          );
          return json(res, 200, { ok: true });
        }
        if(path==="/api/gis/import" && req.method==="POST"){
          if(a.role!==0)fail(403,"Only the Super Admin can import GIS data.");
          const {files}=await body(req,1024*1024);
          return json(res,200,await importGisFiles(all,files));
        }
        const demoCreate = path.match(/^\/api\/gis-demo\/farmers\/([^/]+)$/);
        if (req.method === "POST" && demoCreate) {
          return json(res, 200, await createFarmerDemo(all, run, a.id, demoCreate[1]));
        }
        if (req.method === "GET" && path.startsWith("/api/gis-demo/")) {
          const result = await readDemoGis(path.replace("/api/gis-demo/", "/api/gis/"), all, a.id);
          if (result !== undefined) return json(res, 200, result);
        }
        const gisScope = gisScopePath.exec(path);
        if (gisScope && req.method === "GET") {
          const scope = await gisFarmerScope(all, a.id, gisScope[1]);
          return json(res, 200, scope);
        }
        if (req.method === "GET" && path.startsWith("/api/gis/")) {
          const result = await readGis(path, all, a.id);
          if (result !== undefined) return json(res, 200, result);
        }
        if (path === "/api/state" && req.method === "GET") {
          let members = subtree(a.id),
            ids = new Set(members.map((m) => m.id));
          let crops = all(
            "WITH RECURSIVE tree(id) AS (SELECT id FROM accounts WHERE id=? UNION ALL SELECT a.id FROM accounts a JOIN tree t ON a.parent_id=t.id) SELECT c.id FROM crops c JOIN tree t ON c.farmer_id=t.id ORDER BY c.year DESC,c.updated_at DESC",
            a.id,
          ).map((c) => getCrop(c.id));
          let logs = all(
            "SELECT actor_id,action,record_id,at FROM audit WHERE actor_id IN (WITH RECURSIVE tree(id) AS (SELECT id FROM accounts WHERE id=? UNION ALL SELECT a.id FROM accounts a JOIN tree t ON a.parent_id=t.id) SELECT id FROM tree) ORDER BY id DESC LIMIT 15",
            a.id,
          );
          return json(res, 200, {
            user: publicAccount(a),
            csrf: s.csrf,
          gisDemoAvailable: await hasDemoGis(all, a.id),
          memberEmailRequired: memberEmailRequired(clock()),
            nodes: members.map(publicAccount),
            crops,
            logs,
            updatedAt: clock(),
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
            now: clock(),
          });
          if (requestCode) return json(res, 200, sent);
          let result = tx(() => {
            let child = createAccount(d, a.id, role);
            if (role === 4 && d.demoGis === "yes") saveDemoGis(run, publicAccount(child));
            let raw = invitation(child.id);
            audit(a.id, "member_added", child.id);
            return { member: publicAccount(child), activationToken: raw };
          });
          return json(res, 201, result);
        }
        let deleteMatch = path.match(/^\/api\/members\/([^/]+)$/);
        if (deleteMatch && req.method === "DELETE") {
          let child = account(deleteMatch[1]);
          if (!child || child.parent_id !== a.id)
            fail(403, "Only the direct parent can delete this account.");
          let branch = subtree(child.id),
            ids = branch.map((n) => n.id),
            summary = {
              account: child.name,
              role: roles[child.role],
              members: branch.length,
            };
          tx(() => {
            for (let id of ids)
              run("DELETE FROM sessions WHERE account_id=?", id);
            for (let id of ids)
              run("DELETE FROM invitations WHERE account_id=?", id);
            for (let id of ids) run("DELETE FROM crops WHERE farmer_id=?", id);
            for (let id of ids) run("DELETE FROM audit WHERE actor_id=?", id);
            for (let n of [...branch].sort((x, y) => y.role - x.role))
              run("DELETE FROM accounts WHERE id=?", n.id);
            audit(a.id, "member_deleted", child.id, summary);
          });
          return json(res, 200, { ok: true, deleted: summary });
        }
        let match = path.match(/^\/api\/members\/([^/]+)\/(status|invite)$/);
        if (match && req.method === "POST") {
          let child = account(match[1]);
          if (!child || child.parent_id !== a.id)
            fail(403, "Only the direct parent can manage this account.");
          let d = await body(req);
          if (match[2] === "invite") {
            return json(
              res,
              200,
              tx(() => {
                run("DELETE FROM sessions WHERE account_id=?", child.id);
                run(
                  "UPDATE accounts SET password_hash=NULL WHERE id=?",
                  child.id,
                );
                let raw = invitation(child.id);
                audit(a.id, "activation_reissued", child.id);
                return {
                  activationToken: raw,
                  member: publicAccount(account(child.id)),
                };
              }),
            );
          }
          if (typeof d.active !== "boolean")
            fail(400, "Active must be true or false.");
          tx(() => {
            run(
              "UPDATE accounts SET active=?,version=version+1 WHERE id=?",
              d.active ? 1 : 0,
              child.id,
            );
            if (!d.active)
              for (let n of subtree(child.id))
                run("DELETE FROM sessions WHERE account_id=?", n.id);
            audit(
              a.id,
              d.active ? "member_enabled" : "member_disabled",
              child.id,
            );
          });
          return json(res, 200, { ok: true });
        }
        if (path === "/api/profile" && req.method === "PATCH") {
          limit("profile:" + a.id, 12);
          let d = await body(req),
            name = text(d.name, "Name", 2),
            number = phone(d.phone);
          if (number !== a.phone)
            fail(
              403,
              "Login mobile number cannot be changed from the profile page.",
            );
          if (!Number.isInteger(d.version))
            fail(400, "Profile version is required.");
          tx(() => {
            let r = run(
              "UPDATE accounts SET name=?,version=version+1 WHERE id=? AND version=?",
              name,
              a.id,
              d.version,
            );
            if (!r.changes)
              fail(409, "Profile changed. Refresh before editing.");
            audit(a.id, "profile_updated", a.id);
          });
          return json(res, 200, { ok: true });
        }
        if (path === "/api/password" && req.method === "POST") {
          let d = await body(req);
          limit("password:" + a.id, 8);
          if (!(await verify(d.current, a.password_hash)))
            fail(403, "Current password is incorrect.");
          let h = await hashPassword(d.password);
          tx(() => {
            run("UPDATE accounts SET password_hash=? WHERE id=?", h, a.id);
            run("DELETE FROM sessions WHERE account_id=?", a.id);
            audit(a.id, "password_changed", a.id);
          });
          return json(res, 200, { csrf: session(res, a.id) });
        }
        match = path.match(/^\/api\/crops(?:\/([^/]+))?$/);
        if (match && ["POST", "PATCH"].includes(req.method)) {
          let d = await body(req),
            existing = match[1] ? getCrop(match[1]) : null;
          if (req.method === "PATCH" && !existing)
            fail(404, "Crop record not found.");
          let farmer = account(existing?.farmer_id || d.farmer_id || a.id);
          if (
            !farmer ||
            farmer.role !== 4 ||
            !(a.id === farmer.id || (a.role === 3 && farmer.parent_id === a.id))
          )
            fail(403, "Only the farmer or assigned CRP can edit this record.");
          if (!enabled(farmer.id)) fail(403, "Farmer account is inactive.");
          let clean = validCrop(d),
            id = existing?.id || randomUUID();
          tx(() => {
            if (existing) {
              let r = run(
                "UPDATE crops SET crop=?,season=?,year=?,area=?,area_unit=?,output=?,output_unit=?,version=version+1,updated_at=?,updated_by=? WHERE id=? AND version=?",
                clean.crop,
                clean.season,
                clean.year,
                clean.area,
                clean.area_unit,
                clean.output,
                clean.output_unit,
                clock(),
                a.id,
                id,
                Number(d.version),
              );
              if (!r.changes)
                fail(
                  409,
                  "This record was edited by someone else. Reload before saving.",
                );
              run("DELETE FROM inputs WHERE crop_id=?", id);
            } else
              run(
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
                clock(),
                a.id,
              );
            for (let i of clean.inputs)
              run(
                "INSERT INTO inputs VALUES(?,?,?,?,?,?,?)",
                randomUUID(),
                id,
                i.item,
                i.quantity,
                i.unit,
                i.amount_paise,
                i.date,
              );
            audit(a.id, existing ? "crop_updated" : "crop_added", id, {
              before: existing,
              after: clean,
            });
          });
          return json(res, existing ? 200 : 201, { record: getCrop(id) });
        }
        if (match && req.method === "GET" && match[1]) {
          let c = getCrop(match[1]);
          if (!c || !within(a, c.farmer_id))
            fail(404, "Crop record not found.");
          return json(res, 200, { record: c });
        }
        fail(404, "Endpoint not found.");
      }
      if (req.method !== "GET" && req.method !== "HEAD")
        fail(405, "Method not allowed.");
      const files = {
        "/": "index.html",
        "/index.html": "index.html",
        "/vendor/mapcn/farm-map.js": "vendor/mapcn/farm-map.js",
        "/vendor/mapcn/farm-map.css": "vendor/mapcn/farm-map.css",
        "/vendor/mapcn/worker.js": "vendor/mapcn/worker.js",
        "/vendor/exceljs/exceljs.min.js": "vendor/exceljs/exceljs.min.js",
        "/app.js": "app.js",
        "/style.css": "style.css",
        "/agridoot-mark.png": "agridoot-mark.png",
        "/favicon.png": "favicon.png",
        "/network-menu.png": "network-menu.png",
      };
      let file = files[path];
      if (!file) fail(404, "Page not found.");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader(
        "Content-Type",
        file.endsWith(".js")
          ? "text/javascript; charset=utf-8"
          : file.endsWith(".css")
            ? "text/css; charset=utf-8"
            : file.endsWith(".png")
              ? "image/png"
              : "text/html; charset=utf-8",
      );
      res.end(
        req.method === "HEAD"
          ? undefined
          : readFileSync(join(ROOT, "dist", file)),
      );
    } catch (e) {
      if (!res.headersSent)
        json(res, e.status || 500, {
          error: e.status
            ? e.message
            : "Something went wrong. Please try again.",
        });
      else res.end();
      if (!e.status) console.error("Request failed:", e.code || e.name);
    }
  });
  return {
    server,
    db,
    listen: () =>
      new Promise((resolve) =>
        server.listen(port, host, () => resolve(server.address())),
      ),
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          db.close();
          resolve();
        });
        server.closeIdleConnections();
      }),
  };
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  let app = createApp({
    port: Number(process.env.PORT || 5180),
    dbPath: process.env.AGRIDOOT_DB || join(ROOT, "data", "agridoot.sqlite"),
  });
  await app.listen();
  console.log(`Agridoot ready: http://127.0.0.1:${app.server.address().port}`);
  console.log(
    "Database saved locally. First run: create your Agridoot administrator account.",
  );
  for (let signal of ["SIGINT", "SIGTERM"])
    process.on(signal, async () => {
      await app.close();
      process.exit(0);
    });
}
