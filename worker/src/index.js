const JSON_HEADERS = {
  "content-type": "application/json; charset=UTF-8",
  "cache-control": "no-store",
};

const HTML_SECURITY_HEADERS = {
  "content-type": "text/html; charset=UTF-8",
  "cache-control": "no-store",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow",
};

const SESSION_COOKIE = "gw_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
const PBKDF2_ITERATIONS = 100000;
const PBKDF2_BITS = 256;

/* =========================================================
   Small utilities
   ========================================================= */

function clean(value, max = 120) {
  return String(value ?? "").trim().slice(0, max);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

function validEmail(email) {
  return !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validPhone(phone) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

function normalizeEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

/**
 * Normalize Nigerian phone numbers to a stable local format so that
 * "+234 805 123 4567", "2348051234567" and "08051234567" are one identity.
 */
function normalizePhone(phone) {
  let digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("234") && digits.length >= 13) {
    digits = "0" + digits.slice(3);
  }
  return digits;
}

function bytesToHex(bytes) {
  return [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function randomHex(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(String(text))
  );
  return bytesToHex(new Uint8Array(digest));
}

/** Constant-time string comparison. */
function safeEqual(a, b) {
  const s = String(a ?? "");
  const t = String(b ?? "");
  let diff = s.length ^ t.length;
  const max = Math.max(s.length, t.length);
  for (let i = 0; i < max; i++) {
    diff |= (s.charCodeAt(i) || 0) ^ (t.charCodeAt(i) || 0);
  }
  return diff === 0;
}

async function hashPassword(password, saltHex) {
  const salt = hexToBytes(saltHex);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(password)),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    key,
    PBKDF2_BITS
  );
  return bytesToHex(new Uint8Array(bits));
}

async function verifyPassword(password, saltHex, expectedHashHex) {
  const actual = await hashPassword(password, saltHex);
  return safeEqual(actual, expectedHashHex);
}

function generateGWorldId() {
  const year = String(new Date().getUTCFullYear()).slice(-2);
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  const number = (buffer[0] % 900000) + 100000;
  return `GW-${year}-${number}`;
}

async function createUniqueId(db) {
  for (let i = 0; i < 8; i++) {
    const gworldId = generateGWorldId();
    const existing = await db
      .prepare("SELECT id FROM members WHERE gworld_id = ?1 LIMIT 1")
      .bind(gworldId)
      .first();
    if (!existing) return gworldId;
  }
  throw new Error("Could not create a unique G WORLD ID");
}

function isUniqueViolation(error) {
  return /UNIQUE constraint failed|SQLITE_CONSTRAINT/i.test(String(error?.message ?? error ?? ""));
}

/* =========================================================
   CORS (allowlist — never reflect arbitrary origins)
   ========================================================= */

function allowedOrigin(env) {
  const list = String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean);
  return list;
}

function corsHeaders(request, env) {
  const list = allowedOrigin(env);
  const origin = request.headers.get("Origin");
  const allow = origin && list.includes(origin) ? origin : "";
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  if (allow) {
    headers["Access-Control-Allow-Origin"] = allow;
    headers["Access-Control-Allow-Credentials"] = "true";
  }
  return headers;
}

function json(data, status, request, env, sessionToken, clearCookie = false) {
  const headers = { ...JSON_HEADERS, ...corsHeaders(request, env) };
  if (sessionToken) headers["set-cookie"] = sessionCookie(sessionToken, request);
  if (clearCookie) headers["set-cookie"] = clearSessionCookie(request);
  return new Response(JSON.stringify(data), {
    status,
    headers,
  });
}


/* =========================================================
   Learning workspace helpers
   ========================================================= */

const LEARNING_RECORD_LIMIT = 200000;
const LEARNING_OBJECT_KEYS = [
  "lessonAnswers", "lessonQuiz", "videoCompleted", "videoProjectCompleted", "aiLessonQuiz",
  "aiPractice", "labSteps", "labChecks", "labReflections", "careerWork",
  "careerRoutineDone", "careerRoutineWork",
];
const LEARNING_MAX_KEYS = 4000;

function parseLearningRecord(payload) {
  try {
    const parsed = JSON.parse(payload || "{}");
    return normaliseLearningRecord(parsed) || normaliseLearningRecord({});
  } catch {
    return normaliseLearningRecord({});
  }
}

/** Server-side shape check: the workspace sends one small, flat learning record. */
export function normaliseLearningRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = {
    completed: Array.isArray(value.completed)
      ? value.completed.filter(item => typeof item === "string").slice(0, LEARNING_MAX_KEYS)
      : [],
    quizBest: clampLearningNumber(value.quizBest, 0, 100),
    weeklyHours: clampLearningNumber(value.weeklyHours, 0, 80),
    notes: typeof value.notes === "string" ? value.notes.slice(0, 4000) : "",
    certificateName: typeof value.certificateName === "string" ? value.certificateName.slice(0, 90).trim() : "",
  };
  for (const key of LEARNING_OBJECT_KEYS) {
    const source = value[key];
    const target = {};
    if (source && typeof source === "object" && !Array.isArray(source)) {
      for (const [entryKey, entryValue] of Object.entries(source).slice(0, LEARNING_MAX_KEYS)) {
        if (typeof entryKey !== "string" || entryKey.length > 160) continue;
        if (entryValue === null || ["string", "number", "boolean"].includes(typeof entryValue)) {
          target[entryKey] = typeof entryValue === "string" ? entryValue.slice(0, 8000) : entryValue;
        }
      }
    }
    record[key] = target;
  }
  return record;
}

function clampLearningNumber(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(max, Math.max(min, Math.round(number)));
}

/* =========================================================
   Sessions
   ========================================================= */

function sessionCookie(token, request) {
  const secure = String(request?.url || "").startsWith("https:") ? "; Secure" : "";
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secure}`;
}

function clearSessionCookie(request) {
  const secure = String(request?.url || "").startsWith("https:") ? "; Secure" : "";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

function extractToken(request) {
  const auth = request.headers.get("Authorization") || "";
  if (auth.startsWith("Bearer ")) return auth.slice(7).trim();
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
  try { return match ? decodeURIComponent(match[1]) : ""; }
  catch { return ""; } // Malformed cookies are invalid sessions, not Worker errors.
}

async function createSession(env, memberId, admin = false) {
  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000).toISOString();
  await env.DB.prepare(
    "INSERT INTO sessions (member_id, token_hash, admin, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5)"
  )
    .bind(memberId, tokenHash, admin ? 1 : 0, now.toISOString(), expiresAt)
    .run();
  return { token, expiresAt };
}

async function destroySession(env, request) {
  const token = extractToken(request);
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(tokenHash).run();
}

/**
 * Authenticates the request from the Bearer token or session cookie.
 * Returns { member, admin } on success or { error, status } on failure.
 */
async function requireAuth(request, env) {
  if (!env.DB) {
    return { error: "Database is not connected yet.", status: 503 };
  }
  const token = extractToken(request);
  if (!token) {
    return { error: "Please sign in to continue.", status: 401 };
  }
  const tokenHash = await sha256Hex(token);
  const session = await env.DB.prepare(
    `SELECT s.id AS session_id, s.admin AS is_admin, s.expires_at,
            m.id AS member_id, m.gworld_id, m.full_name, m.phone, m.email,
            m.status, m.created_at
       FROM sessions s
       JOIN members m ON m.id = s.member_id
      WHERE s.token_hash = ?1
      LIMIT 1`
  )
    .bind(tokenHash)
    .first();

  if (!session) {
    return { error: "Your session is invalid or has ended.", status: 401 };
  }
  const expiresAt = new Date(session.expires_at).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    await env.DB.prepare("DELETE FROM sessions WHERE id = ?1").bind(session.session_id).run();
    return { error: "Your session has expired.", status: 401 };
  }

  const member = {
    name: session.full_name,
    phone: session.phone,
    email: session.email,
    gworldId: session.gworld_id,
    status: session.status,
    createdAt: session.created_at,
  };
  return { member, memberId: session.member_id, admin: !!session.is_admin };
}

async function requireAdmin(request, env) {
  const auth = await requireAuth(request, env);
  if (auth.error) return auth;
  if (!auth.admin) return { error: "Administrator access required.", status: 403 };
  return auth;
}

/** Server-authoritative access check: at least one APPROVED payment. */
async function hasActiveAccess(env, memberId) {
  const row = await env.DB.prepare(
    "SELECT 1 AS ok FROM payments WHERE member_id = ?1 AND status = 'APPROVED' LIMIT 1"
  )
    .bind(memberId)
    .first();
  return !!row;
}

/* =========================================================
   Settings (admin-editable operational values)
   ========================================================= */

const SETTINGS_DEFAULTS = {
  payment_amount: "3000",
  payment_provider: "OPay",
  payment_account_number: "8051598490",
  payment_account_name: "Ogundeji Elijah Olusola",
};

const MANAGED_CONTENT_TYPES = new Set([
  "course", "lesson", "video", "question", "project",
  "jamb_information", "jamb_news", "jamb_syllabus", "jamb_combination",
  "jamb_cbt", "information",
]);
const PUBLIC_CONTENT_TYPES = new Set([
  "jamb_information", "jamb_news", "jamb_syllabus", "jamb_combination", "information",
]);

function contentSlug(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120)
    .replace(/-+$/g, "");
}

/**
 * Resolution order: settings table (admin-edited) > env vars > built-in
 * defaults — so admins can change payment details without code changes.
 */
async function getSettings(env) {
  const merged = { ...SETTINGS_DEFAULTS };
  if (env.PAYMENT_AMOUNT) merged.payment_amount = String(env.PAYMENT_AMOUNT);
  if (env.DB) {
    const { results } = await env.DB.prepare("SELECT key, value FROM settings").all();
    for (const row of results || []) {
      if (Object.prototype.hasOwnProperty.call(merged, row.key)) {
        merged[row.key] = String(row.value);
      }
    }
  }
  return {
    payment: {
      amount: Number(merged.payment_amount) || 3000,
      provider: merged.payment_provider,
      accountNumber: merged.payment_account_number,
      accountName: merged.payment_account_name,
    },
  };
}

function memberPayload(member, extra = {}) {
  return {
    ok: true,
    member: {
      name: member.name,
      phone: member.phone,
      email: member.email,
      gworldId: member.gworldId,
      status: member.status,
      createdAt: member.createdAt,
    },
    ...extra,
  };
}

/* =========================================================
   Verification page (QR target)
   ========================================================= */

function verifyPage(member) {
  return `<!doctype html>
  <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <meta name="robots" content="noindex, nofollow">
      <title>G WORLD Member Verification</title>
      <style>
        body{margin:0;background:#050b18;color:#fff;font-family:Arial,sans-serif;display:flex;justify-content:center;align-items:center;min-height:100vh;padding:24px}
        .card{max-width:460px;width:100%;background:#0c1830;border:1px solid #1d4560;border-radius:20px;padding:30px;box-sizing:border-box}
        .brand{font-size:24px;font-weight:700;letter-spacing:2px}
        .tag{color:#7ee6c5;font-size:13px;margin-top:6px}
        .verified{margin-top:30px;color:#69e6a8;font-weight:700}
        h1{font-size:27px;margin:10px 0 25px}
        .row{border-top:1px solid #20344e;padding:15px 0}
        .label{font-size:11px;color:#8292a8;letter-spacing:1px}
        .value{font-size:17px;margin-top:6px}
        .note{margin-top:25px;color:#9eacc0;font-size:13px;line-height:1.6}
      </style>
    </head>
    <body>
      <div class="card">
        <div class="brand">G WORLD</div>
        <div class="tag">Discover What You Need to Know.</div>
        <div class="verified">✓ VERIFIED G WORLD MEMBER</div>
        <h1>Membership Verification</h1>
        <div class="row">
          <div class="label">NAME</div>
          <div class="value">${escapeHtml(clean(member.full_name, 80))}</div>
        </div>
        <div class="row">
          <div class="label">G WORLD ID</div>
          <div class="value">${escapeHtml(clean(member.gworld_id, 40))}</div>
        </div>
        <div class="row">
          <div class="label">STATUS</div>
          <div class="value">${escapeHtml(clean(member.status, 40))}</div>
        </div>
        <div class="note">
          This page confirms that the G WORLD membership record exists.
          Phone numbers and email addresses are not displayed.
        </div>
      </div>
    </body>
  </html>`;
}

function verifyNotFoundPage() {
  return `<!doctype html>
  <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <meta name="robots" content="noindex, nofollow">
      <title>G WORLD Verification</title>
      <style>
        body{margin:0;background:#050b18;color:#fff;font-family:Arial,sans-serif;display:flex;justify-content:center;align-items:center;min-height:100vh;padding:24px}
        .card{max-width:460px;width:100%;background:#0c1830;border:1px solid #1d4560;border-radius:20px;padding:30px;box-sizing:border-box}
        .brand{font-size:24px;font-weight:700;letter-spacing:2px;color:#fff}
        .tag{color:#7ee6c5;font-size:13px;margin-top:6px}
        h1{font-size:25px;margin:35px 0 10px}
        p{color:#b8c4d6;line-height:1.6}
        .status{display:inline-block;margin-top:12px;padding:8px 12px;border-radius:20px;background:#3b2024;color:#ff9a9a;font-size:13px}
      </style>
    </head>
    <body>
      <div class="card">
        <div class="brand">G WORLD</div>
        <div class="tag">Discover What You Need to Know.</div>
        <h1>Member Not Found</h1>
        <p>We could not find a G WORLD membership record for this ID.</p>
        <div class="status">NOT VERIFIED</div>
      </div>
    </body>
  </html>`;
}

/* =========================================================
   Router
   ========================================================= */

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    const url = new URL(request.url);

    /* ---------- Public: member verification (QR target) ---------- */
    if (url.pathname.startsWith("/verify/") && request.method === "GET") {
      let gworldId;
      try { gworldId = decodeURIComponent(url.pathname.slice("/verify/".length)).trim(); }
      catch { return new Response("Invalid G WORLD ID.", { status: 400, headers: HTML_SECURITY_HEADERS }); }

      if (!gworldId) {
        return new Response("Invalid G WORLD ID.", {
          status: 400,
          headers: { "x-content-type-options": "nosniff" },
        });
      }
      if (!env.DB) {
        return new Response("Verification service unavailable.", {
          status: 503,
          headers: { "x-content-type-options": "nosniff" },
        });
      }

      try {
        const member = await env.DB
          .prepare(
            "SELECT gworld_id, full_name, status FROM members WHERE gworld_id = ?1 LIMIT 1"
          )
          .bind(gworldId)
          .first();

        if (!member) {
          return new Response(verifyNotFoundPage(), {
            status: 404,
            headers: HTML_SECURITY_HEADERS,
          });
        }

        return new Response(verifyPage(member), {
          status: 200,
          headers: HTML_SECURITY_HEADERS,
        });
      } catch (error) {
        console.error("Verification error", error);
        return new Response("Verification service unavailable.", {
          status: 500,
          headers: { "x-content-type-options": "nosniff" },
        });
      }
    }

    /* ---------- Public: health ---------- */
    if (url.pathname === "/api/health" && request.method === "GET") {
      return json(
        {
          ok: true,
          service: "G WORLD API",
          phase: 1,
          environment: env.ENVIRONMENT || "unknown",
        },
        200,
        request,
        env
      );
    }

    /* Readiness checks authentication tables without returning member data. */
    if (url.pathname === "/api/ready" && request.method === "GET") {
      if (!env.DB) return json({ ok: false, error: "Account service is not ready." }, 503, request, env);
      try {
        const checks = {
          members: "id, gworld_id, full_name, phone, email, password_hash, password_salt, status, created_at, updated_at",
          sessions: "id, member_id, token_hash, admin, created_at, expires_at",
          admin_users: "member_id, password_hash, password_salt, role",
          member_profiles: "member_id",
          audit_events: "member_id, event_type, metadata_json",
          payments: "member_id, status, request_key, reviewed_by",
          support_messages: "member_id, category, message, status, created_at",
          settings: "key, value, updated_at",
          managed_content: "content_type, slug, title, summary, body, status, updated_at",
          learner_records: "member_id, payload, updated_at",
          learner_certificates: "member_id, pathway, certificate_id, issued_at",
        };
        for (const [table, columns] of Object.entries(checks)) {
          await env.DB.prepare(`SELECT ${columns} FROM ${table} LIMIT 0`).all();
        }
        return json({ ok: true, service: "G WORLD account service" }, 200, request, env);
      } catch {
        return json({ ok: false, error: "Account service is not ready." }, 503, request, env);
      }
    }

    /* Public aggregate totals only. No identities or fabricated instructor count. */
    if (url.pathname === "/api/stats" && request.method === "GET") {
      if (!env.DB) return json({ ok: false, error: "Statistics unavailable." }, 503, request, env);
      const count = async sql => {
        try {
          const row = await env.DB.prepare(sql).first();
          return Number.isSafeInteger(row?.total) && row.total >= 0 ? row.total : null;
        } catch { return null; } // Legacy/missing tables are unknown, not zero.
      };
      const [students, achievements] = await Promise.all([
        count("SELECT COUNT(*) AS total FROM members m WHERE NOT EXISTS (SELECT 1 FROM admin_users a WHERE a.member_id = m.id)"),
        count("SELECT COUNT(*) AS total FROM course_enrollments WHERE status = 'COMPLETED' AND completed_at IS NOT NULL"),
      ]);
      return json({ ok: true, metrics: { achievements, students, instructors: null } }, 200, request, env);
    }

    /* ---------- Public: registration ---------- */
    if (url.pathname === "/api/register" && request.method === "POST") {
      if (!env.DB) return json({ ok: false, error: "Database is not connected yet." }, 503, request, env);

      let body;
      try {
        body = await request.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return json({ ok: false, error: "Invalid request." }, 400, request, env);
        }
      } catch {
        return json({ ok: false, error: "Invalid request." }, 400, request, env);
      }

      const name = clean(body.name, 80);
      const phone = normalizePhone(clean(body.phone, 30));
      const email = normalizeEmail(clean(body.email, 120));
      const password = String(body.password ?? "");

      if (name.length < 2) {
        return json({ ok: false, field: "name", error: "Please enter your full name." }, 400, request, env);
      }
      if (!validPhone(phone)) {
        return json({ ok: false, field: "phone", error: "Please enter a valid phone number." }, 400, request, env);
      }
      if (!validEmail(email)) {
        return json({ ok: false, field: "email", error: "Please enter a valid email or leave it blank." }, 400, request, env);
      }
      if (password.length < 8 || password.length > 128) {
        return json(
          { ok: false, field: "password", error: "Please choose a password of at least 8 characters." },
          400,
          request,
          env
        );
      }

      try {
        const existingPhone = await env.DB
          .prepare("SELECT id FROM members WHERE phone = ?1 LIMIT 1")
          .bind(phone)
          .first();
        if (existingPhone) {
          return json(
            { ok: false, error: "This phone number already has a G WORLD profile.", code: "PHONE_EXISTS" },
            409,
            request,
            env
          );
        }

        if (email) {
          const existingEmail = await env.DB
            .prepare("SELECT id FROM members WHERE lower(email) = ?1 LIMIT 1")
            .bind(email)
            .first();
          if (existingEmail) {
            return json(
              { ok: false, error: "This email already has a G WORLD profile.", code: "EMAIL_EXISTS" },
              409,
              request,
              env
            );
          }
        }

        const gworldId = await createUniqueId(env.DB);
        const createdAt = new Date().toISOString();
        const saltHex = randomHex(16);
        const passwordHash = await hashPassword(password, saltHex);

        // Atomic: member + profile + audit row succeed or fail together.
        // The dependent rows resolve the new member id via subquery on gworld_id.
        const results = await env.DB.batch([
          env.DB
            .prepare(
              `INSERT INTO members (gworld_id, full_name, phone, email, password_hash, password_salt, status, created_at, updated_at)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'IN TRAINING', ?7, ?7)`
            )
            .bind(gworldId, name, phone, email || null, passwordHash, saltHex, createdAt),
          env.DB
            .prepare(
              "INSERT INTO member_profiles (member_id) SELECT id FROM members WHERE gworld_id = ?1"
            )
            .bind(gworldId),
          env.DB
            .prepare(
              `INSERT INTO audit_events (member_id, event_type, metadata_json)
               SELECT id, 'MEMBER_REGISTERED', ?2 FROM members WHERE gworld_id = ?1`
            )
            .bind(gworldId, JSON.stringify({ source: "phase1_registration" })),
        ]);

        const memberId = results?.[0]?.meta?.last_row_id;

        const session = await createSession(env, memberId, false);

        return json(
          {
            ok: true,
            member: {
              name,
              phone,
              email,
              gworldId,
              status: "IN TRAINING",
              createdAt,
            },
            token: session.token,
            access: false,
          },
          201,
          request,
          env,
          session.token
        );
      } catch (error) {
        console.error("Registration error", error);
        if (isUniqueViolation(error)) {
          return json(
            { ok: false, error: "Those details already belong to a G WORLD profile.", code: "DUPLICATE" },
            409,
            request,
            env
          );
        }
        return json(
          { ok: false, error: "We could not complete your registration. Please try again." },
          500,
          request,
          env
        );
      }
    }

    /* ---------- Public: member login (email or phone + password) ---------- */
    if (url.pathname === "/api/member-login" && request.method === "POST") {
      if (!env.DB) {
        return json({ ok: false, error: "Database is not connected yet." }, 503, request, env);
      }

      let body;
      try {
        body = await request.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return json({ ok: false, error: "Invalid request." }, 400, request, env);
        }
      } catch {
        return json({ ok: false, error: "Invalid request." }, 400, request, env);
      }

      // Keep the original email payload compatible with existing clients.
      const identifier = clean(body.identifier ?? body.email, 120);
      const isEmail = identifier.includes("@");
      const identity = isEmail ? normalizeEmail(identifier) : normalizePhone(identifier);
      const password = String(body.password ?? "");

      if (!identifier || (isEmail
        ? !validEmail(identity)
        : !/^[+\d\s().-]+$/.test(identifier) || !validPhone(identity))) {
        return json({ ok: false, field: "identifier", error: "Please enter your registered email or phone number." }, 400, request, env);
      }
      if (!password) {
        return json({ ok: false, field: "password", error: "Please enter your password." }, 400, request, env);
      }

      try {
        const member = await env.DB
          .prepare(
            `SELECT id, gworld_id, full_name, phone, email, status, created_at,
                    password_hash, password_salt
               FROM members
              WHERE ${isEmail ? "lower(email)" : "phone"} = ?1
              LIMIT 1`
          )
          .bind(identity)
          .first();

        const valid =
          member &&
          member.password_hash &&
          member.password_salt &&
          (await verifyPassword(password, member.password_salt, member.password_hash));

        if (!valid) {
          return json(
            { ok: false, error: "We could not find a G WORLD account with those details." },
            401,
            request,
            env
          );
        }

        const adminRow = await env.DB
          .prepare("SELECT 1 AS ok FROM admin_users WHERE member_id = ?1 LIMIT 1")
          .bind(member.id)
          .first();

        const session = await createSession(env, member.id, false);
        const access = await hasActiveAccess(env, member.id);

        return json(
          {
            ok: true,
            member: {
              name: member.full_name,
              phone: member.phone,
              email: member.email,
              gworldId: member.gworld_id,
              status: member.status,
              createdAt: member.created_at,
            },
            token: session.token,
            isAdmin: !!adminRow,
            access,
          },
          200,
          request,
          env,
          session.token
        );
      } catch (error) {
        console.error("Member login error", error);
        return json(
          { ok: false, error: "We could not access your G WORLD account. Please try again." },
          500,
          request,
          env
        );
      }
    }

    /* ---------- Auth: logout ---------- */
    if (url.pathname === "/api/auth/logout" && request.method === "POST") {
      if (env.DB) await destroySession(env, request);
      return json({ ok: true }, 200, request, env, "", true);
    }

    /* ---------- Auth: current member ---------- */
    if (url.pathname === "/api/me" && request.method === "GET") {
      const auth = await requireAuth(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);
      const access = await hasActiveAccess(env, auth.memberId);
      return json(memberPayload(auth.member, { access, isAdmin: auth.admin }), 200, request, env);
    }

    /* ---------- Learning workspace: record + certificates ---------- */

    /* The learning record is one JSON document per member: module completion, quiz
       results, saved answers, laboratory notes, career notes and name preferences. */
    if (url.pathname === "/api/learning/state" && request.method === "GET") {
      const auth = await requireAuth(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);
      try {
        const row = await env.DB.prepare(
          "SELECT payload, updated_at FROM learner_records WHERE member_id = ?1 LIMIT 1"
        )
          .bind(auth.memberId)
          .first();
        return json(
          { ok: true, record: parseLearningRecord(row?.payload), updatedAt: row?.updated_at || null },
          200,
          request,
          env
        );
      } catch (error) {
        console.error("Learning record read error", error);
        return json({ ok: false, error: "Your learning record is not available yet." }, 503, request, env);
      }
    }

    if (url.pathname === "/api/learning/state" && request.method === "PUT") {
      const auth = await requireAuth(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);

      let body;
      try {
        body = await request.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return json({ ok: false, error: "Invalid request." }, 400, request, env);
        }
      } catch {
        return json({ ok: false, error: "Invalid request." }, 400, request, env);
      }

      const record = normaliseLearningRecord(body.record);
      if (!record) {
        return json({ ok: false, error: "Invalid learning record." }, 400, request, env);
      }
      const payload = JSON.stringify(record);
      if (payload.length > LEARNING_RECORD_LIMIT) {
        return json({ ok: false, error: "This learning record is too large to save." }, 413, request, env);
      }

      try {
        await env.DB.prepare(
          `INSERT INTO learner_records (member_id, payload, updated_at)
           VALUES (?1, ?2, ?3)
           ON CONFLICT(member_id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`
        )
          .bind(auth.memberId, payload, new Date().toISOString())
          .run();
        return json({ ok: true, savedAt: new Date().toISOString() }, 200, request, env);
      } catch (error) {
        console.error("Learning record write error", error);
        return json({ ok: false, error: "Your learning record could not be saved." }, 503, request, env);
      }
    }

    if (url.pathname === "/api/learning/certificates" && request.method === "GET") {
      const auth = await requireAuth(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);
      try {
        const { results } = await env.DB.prepare(
          `SELECT pathway, pathway_name, learner_name, certificate_id, issued_at
             FROM learner_certificates
            WHERE member_id = ?1
            ORDER BY issued_at DESC, id DESC`
        )
          .bind(auth.memberId)
          .all();
        return json(
          {
            ok: true,
            certificates: (results || []).map(row => ({
              pathway: row.pathway,
              pathwayName: row.pathway_name,
              name: row.learner_name,
              certificate_id: row.certificate_id,
              issued_at: row.issued_at,
            })),
          },
          200,
          request,
          env
        );
      } catch (error) {
        console.error("Certificate read error", error);
        return json({ ok: false, error: "Certificates are not available yet." }, 503, request, env);
      }
    }

    /* Completion currently lives in client-editable progress data, so it is not
       sufficient evidence for an independently verifiable certificate. */
    if (url.pathname === "/api/learning/certificate" && request.method === "POST") {
      const auth = await requireAuth(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);
      return json({
        ok: false,
        error: "Certificate issuance is paused until pathway completion can be verified by the G WORLD service.",
      }, 503, request, env);
    }

    /* ---------- Auth: support message ---------- */
    if (url.pathname === "/api/support" && request.method === "POST") {
      const auth = await requireAuth(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);

      let body;
      try {
        body = await request.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return json({ ok: false, error: "Invalid request." }, 400, request, env);
        }
      } catch {
        return json({ ok: false, error: "Invalid request." }, 400, request, env);
      }

      const category = clean(body.category, 40) || "general";
      const message = clean(body.message, 2000);
      if (!message) {
        return json({ ok: false, error: "Please enter your message." }, 400, request, env);
      }

      try {
        await env.DB.prepare(
          "INSERT INTO support_messages (member_id, category, message) VALUES (?1, ?2, ?3)"
        )
          .bind(auth.memberId, category, message)
          .run();
        return json({ ok: true }, 201, request, env);
      } catch (error) {
        console.error("Support error", error);
        return json({ ok: false, error: "We could not send your message. Please try again." }, 500, request, env);
      }
    }

    /* ---------- Auth: payment submission ---------- */
    if (url.pathname === "/api/payment/submit" && request.method === "POST") {
      const auth = await requireAuth(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);

      let body;
      try {
        body = await request.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return json({ ok: false, error: "Invalid request." }, 400, request, env);
        }
      } catch {
        return json({ ok: false, error: "Invalid request." }, 400, request, env);
      }

      // Amount is server-authoritative (settings table > env > default);
      // the client value is display-only.
      let settings;
      try {
        settings = await getSettings(env);
      } catch (error) {
        console.error("Payment settings read error", error);
        return json({ ok: false, error: "Payment settings are not available." }, 503, request, env);
      }
      const amount = settings.payment.amount;
      const courseTitle = clean(body.course, 120) || "G WORLD Learning Access";
      const requestKey = clean(body.idempotencyKey, 80) || randomHex(16);
      if (!/^[a-zA-Z0-9._-]{16,80}$/.test(requestKey)) {
        return json({ ok: false, error: "Invalid payment request key." }, 400, request, env);
      }

      try {
        const existing = await env.DB.prepare(
          `SELECT id, amount, status, course_title
             FROM payments
            WHERE member_id = ?1 AND request_key = ?2
            LIMIT 1`
        ).bind(auth.memberId, requestKey).first();
        if (existing) {
          return json({
            ok: true,
            payment: {
              id: existing.id,
              amount: existing.amount,
              status: existing.status,
              courseTitle: existing.course_title,
            },
            reused: true,
          }, 200, request, env);
        }

        const result = await env.DB.prepare(
          `INSERT INTO payments (member_id, amount, provider, course_title, request_key, status)
           VALUES (?1, ?2, ?3, ?4, ?5, 'PENDING')`
        )
          .bind(auth.memberId, amount, settings.payment.provider, courseTitle, requestKey)
          .run();

        return json(
          {
            ok: true,
            payment: {
              id: result.meta?.last_row_id,
              amount,
              status: "PENDING",
              courseTitle,
            },
          },
          201,
          request,
          env
        );
      } catch (error) {
        if (isUniqueViolation(error)) {
          try {
            const existing = await env.DB.prepare(
              `SELECT id, amount, status, course_title
                 FROM payments
                WHERE member_id = ?1 AND request_key = ?2
                LIMIT 1`
            ).bind(auth.memberId, requestKey).first();
            if (existing) {
              return json({
                ok: true,
                payment: {
                  id: existing.id,
                  amount: existing.amount,
                  status: existing.status,
                  courseTitle: existing.course_title,
                },
                reused: true,
              }, 200, request, env);
            }
          } catch (readError) {
            console.error("Payment idempotency lookup error", readError);
          }
        }
        console.error("Payment submit error", error);
        return json({ ok: false, error: "We could not record your payment. Please try again." }, 500, request, env);
      }
    }

    /* ---------- Auth: payment status ---------- */
    if (url.pathname === "/api/payment/status" && request.method === "GET") {
      const auth = await requireAuth(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);

      const payment = await env.DB.prepare(
        `SELECT id, amount, status, course_title, submitted_at, reviewed_at
           FROM payments
          WHERE member_id = ?1
          ORDER BY submitted_at DESC, id DESC
          LIMIT 1`
      )
        .bind(auth.memberId)
        .first();

      const access = await hasActiveAccess(env, auth.memberId);
      const status = payment ? String(payment.status).toLowerCase() : "none";

      return json({ ok: true, status, access, payment: payment || null }, 200, request, env);
    }

    /* ---------- Admin: code verification (elevates the session) ---------- */
    if (url.pathname === "/api/admin/verify" && request.method === "POST") {
      const auth = await requireAuth(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);

      let body;
      try {
        body = await request.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return json({ ok: false, error: "Invalid request." }, 400, request, env);
        }
      } catch {
        return json({ ok: false, error: "Invalid request." }, 400, request, env);
      }

      const code = String(body.code ?? "");

      try {
        // 1) Preferred: per-admin hashed code in admin_users.
        const adminRow = await env.DB.prepare(
          `SELECT au.password_hash, au.password_salt
             FROM admin_users au
             JOIN members m ON m.id = au.member_id
            WHERE m.id = ?1
            LIMIT 1`
        )
          .bind(auth.memberId)
          .first();

        let granted = false;
        if (adminRow) {
          granted = await verifyPassword(code, adminRow.password_salt, adminRow.password_hash);
        } else if (env.ADMIN_ACCESS_CODE) {
          // 2) Bootstrap fallback: shared code configured in Worker secrets.
          granted = safeEqual(code, env.ADMIN_ACCESS_CODE);
        }

        if (!granted) {
          return json({ ok: false, error: "Administrator verification failed." }, 403, request, env);
        }

        const session = await createSession(env, auth.memberId, true);
        return json(
          { ok: true, admin: { authenticated: true }, token: session.token },
          200,
          request,
          env,
          session.token
        );
      } catch (error) {
        console.error("Admin verify error", error);
        return json({ ok: false, error: "Administrator verification failed." }, 500, request, env);
      }
    }

    /* ---------- Admin: payment review queue ---------- */
    if (url.pathname === "/api/admin/payments" && request.method === "GET") {
      const auth = await requireAdmin(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);

      try {
        const { results } = await env.DB.prepare(
          `SELECT p.id, p.amount, p.status, p.course_title, p.submitted_at,
                  m.full_name, m.gworld_id, m.phone
             FROM payments p
             JOIN members m ON m.id = p.member_id
            ORDER BY p.submitted_at DESC, p.id DESC
            LIMIT 50`
        ).all();
        return json({ ok: true, payments: results || [] }, 200, request, env);
      } catch (error) {
        console.error("Admin payments read error", error);
        return json({ ok: false, error: "Payments are not available." }, 503, request, env);
      }
    }

    /* ---------- Admin: approve / reject a payment ---------- */
    if (url.pathname === "/api/admin/payment/review" && request.method === "POST") {
      const auth = await requireAdmin(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);

      let body;
      try {
        body = await request.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return json({ ok: false, error: "Invalid request." }, 400, request, env);
        }
      } catch {
        return json({ ok: false, error: "Invalid request." }, 400, request, env);
      }

      const action = clean(body.action, 20);
      const paymentId = Number(body.paymentId);
      if (!["approve", "reject"].includes(action) || !Number.isInteger(paymentId)) {
        return json({ ok: false, error: "Invalid review request." }, 400, request, env);
      }

      const status = action === "approve" ? "APPROVED" : "REJECTED";
      try {
        const result = await env.DB.prepare(
          `UPDATE payments
              SET status = ?1, reviewed_at = ?2, reviewed_by = ?3
            WHERE id = ?4 AND status = 'PENDING'`
        )
          .bind(status, new Date().toISOString(), auth.memberId, paymentId)
          .run();
        if (!result.meta?.changes) {
          return json({ ok: false, error: "Payment not found or already reviewed." }, 404, request, env);
        }
        return json({ ok: true, status }, 200, request, env);
      } catch (error) {
        console.error("Payment review error", error);
        return json({ ok: false, error: "The payment could not be reviewed." }, 503, request, env);
      }
    }

    /* ---------- Admin: support inbox ---------- */
    if (url.pathname === "/api/admin/support" && request.method === "GET") {
      const auth = await requireAdmin(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);

      try {
        const { results } = await env.DB.prepare(
          `SELECT sm.id, sm.category, sm.message, sm.status, sm.created_at,
                  m.full_name, m.gworld_id
             FROM support_messages sm
             LEFT JOIN members m ON m.id = sm.member_id
            ORDER BY sm.created_at DESC, sm.id DESC
            LIMIT 100`
        ).all();
        return json({ ok: true, messages: results || [] }, 200, request, env);
      } catch (error) {
        console.error("Admin support read error", error);
        return json({ ok: false, error: "Support messages are not available." }, 503, request, env);
      }
    }

    if (url.pathname === "/api/admin/support/review" && request.method === "POST") {
      const auth = await requireAdmin(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ ok: false, error: "Invalid request." }, 400, request, env);
      }
      const messageId = Number(body?.messageId);
      if (!Number.isInteger(messageId) || messageId < 1) {
        return json({ ok: false, error: "A valid support message is required." }, 400, request, env);
      }
      try {
        const result = await env.DB.prepare(
          "UPDATE support_messages SET status = 'RESOLVED' WHERE id = ?1 AND status = 'OPEN'"
        ).bind(messageId).run();
        if (!result.meta?.changes) {
          return json({ ok: false, error: "Message not found or already resolved." }, 404, request, env);
        }
        return json({ ok: true, status: "RESOLVED" }, 200, request, env);
      } catch (error) {
        console.error("Support review error", error);
        return json({ ok: false, error: "The support message could not be updated." }, 503, request, env);
      }
    }

    if (url.pathname === "/api/admin/members" && request.method === "GET") {
      const auth = await requireAdmin(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);
      try {
        const { results } = await env.DB.prepare(
          `SELECT m.id, m.full_name, m.gworld_id, m.phone, m.email, m.status, m.created_at,
                  EXISTS(SELECT 1 FROM payments p WHERE p.member_id = m.id AND p.status = 'APPROVED') AS has_access
             FROM members m
            WHERE NOT EXISTS (SELECT 1 FROM admin_users a WHERE a.member_id = m.id)
            ORDER BY m.created_at DESC, m.id DESC
            LIMIT 100`
        ).all();
        return json({
          ok: true,
          members: (results || []).map(member => ({ ...member, access: !!member.has_access })),
        }, 200, request, env);
      } catch (error) {
        console.error("Admin members read error", error);
        return json({ ok: false, error: "Member records are not available." }, 503, request, env);
      }
    }

    if (url.pathname === "/api/admin/certificates" && request.method === "GET") {
      const auth = await requireAdmin(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);
      try {
        const { results } = await env.DB.prepare(
          `SELECT c.id, c.pathway, c.pathway_name, c.learner_name, c.certificate_id,
                  c.issued_at, m.full_name, m.gworld_id
             FROM learner_certificates c
             JOIN members m ON m.id = c.member_id
            ORDER BY c.issued_at DESC, c.id DESC
            LIMIT 100`
        ).all();
        return json({ ok: true, certificates: results || [], issuanceEnabled: false }, 200, request, env);
      } catch (error) {
        console.error("Admin certificates read error", error);
        return json({ ok: false, error: "Certificate records are not available." }, 503, request, env);
      }
    }

    if (url.pathname === "/api/admin/monitoring" && request.method === "GET") {
      const auth = await requireAdmin(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);
      try {
        const metrics = await env.DB.prepare(
          `SELECT
             (SELECT COUNT(*) FROM members) AS members,
             (SELECT COUNT(*) FROM sessions WHERE julianday(expires_at) > julianday('now')) AS active_sessions,
             (SELECT COUNT(*) FROM sessions WHERE julianday(expires_at) <= julianday('now') OR julianday(expires_at) IS NULL) AS expired_sessions,
             (SELECT COUNT(*) FROM payments WHERE status = 'PENDING') AS pending_payments,
             (SELECT COUNT(*) FROM support_messages WHERE status = 'OPEN') AS open_support,
             (SELECT COUNT(*) FROM managed_content WHERE status = 'PENDING') AS pending_content`
        ).first();
        return json({ ok: true, metrics }, 200, request, env);
      } catch (error) {
        console.error("Admin monitoring read error", error);
        return json({ ok: false, error: "System metrics are not available." }, 503, request, env);
      }
    }

    if (url.pathname === "/api/admin/cleanup" && request.method === "GET") {
      const auth = await requireAdmin(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);
      try {
        const result = await env.DB.prepare(
          "SELECT COUNT(*) AS expired_sessions FROM sessions WHERE julianday(expires_at) <= julianday('now') OR julianday(expires_at) IS NULL"
        ).first();
        return json({ ok: true, expiredSessions: Number(result?.expired_sessions || 0) }, 200, request, env);
      } catch (error) {
        console.error("Admin cleanup preview error", error);
        return json({ ok: false, error: "Cleanup preview is not available." }, 503, request, env);
      }
    }

    if (url.pathname === "/api/admin/cleanup" && request.method === "POST") {
      const auth = await requireAdmin(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ ok: false, error: "Invalid request." }, 400, request, env);
      }
      if (body?.action !== "delete-expired-sessions") {
        return json({ ok: false, error: "Unsupported cleanup action." }, 400, request, env);
      }
      try {
        const result = await env.DB.prepare(
          "DELETE FROM sessions WHERE julianday(expires_at) <= julianday('now') OR julianday(expires_at) IS NULL"
        ).run();
        return json({ ok: true, removed: Number(result.meta?.changes || 0) }, 200, request, env);
      } catch (error) {
        console.error("Admin cleanup error", error);
        return json({ ok: false, error: "Expired sessions could not be removed." }, 503, request, env);
      }
    }

    if (url.pathname === "/api/admin/content" && request.method === "GET") {
      const auth = await requireAdmin(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);
      const scope = url.searchParams.get("scope");
      const typesByScope = {
        learning: ["course", "lesson", "video", "question", "project"],
        jamb: ["jamb_information", "jamb_news", "jamb_syllabus", "jamb_combination", "jamb_cbt"],
        information: ["information"],
      };
      if (scope && !Object.hasOwn(typesByScope, scope)) {
        return json({ ok: false, error: "Invalid content scope." }, 400, request, env);
      }
      const types = scope ? typesByScope[scope] : [...MANAGED_CONTENT_TYPES];
      const placeholders = types.map((_, index) => `?${index + 1}`).join(", ");
      try {
        const { results } = await env.DB.prepare(
          `SELECT id, content_type, slug, title, summary, body, status, created_at, updated_at
             FROM managed_content
            WHERE content_type IN (${placeholders})
            ORDER BY updated_at DESC, id DESC
            LIMIT 200`
        ).bind(...types).all();
        return json({ ok: true, items: results || [] }, 200, request, env);
      } catch (error) {
        console.error("Admin content read error", error);
        return json({ ok: false, error: "Managed content is not available." }, 503, request, env);
      }
    }

    if (url.pathname === "/api/admin/content" && request.method === "POST") {
      const auth = await requireAdmin(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ ok: false, error: "Invalid request." }, 400, request, env);
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return json({ ok: false, error: "Invalid request." }, 400, request, env);
      }
      const contentType = clean(body.contentType, 40).toLowerCase();
      const title = clean(body.title, 160);
      const summary = clean(body.summary, 1000);
      const text = String(body.body ?? "").trim();
      const status = clean(body.status || "DRAFT", 20).toUpperCase();
      const slug = contentSlug(body.slug || title);
      const id = body.id === undefined || body.id === null || body.id === "" ? null : Number(body.id);
      if (!MANAGED_CONTENT_TYPES.has(contentType) || title.length < 2 || !slug
        || text.length > 20000 || !["DRAFT", "PENDING", "PUBLISHED", "ARCHIVED"].includes(status)
        || (id !== null && (!Number.isInteger(id) || id < 1))) {
        return json({ ok: false, error: "Enter a valid content type, title, body, and status." }, 400, request, env);
      }
      try {
        if (id === null) {
          const result = await env.DB.prepare(
            `INSERT INTO managed_content
               (content_type, slug, title, summary, body, status, created_by, updated_by)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)`
          ).bind(contentType, slug, title, summary, text, status, auth.memberId).run();
          return json({ ok: true, id: result.meta?.last_row_id, status }, 201, request, env);
        }
        const result = await env.DB.prepare(
          `UPDATE managed_content
              SET slug = ?1, title = ?2, summary = ?3, body = ?4, status = ?5,
                  updated_by = ?6, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?7 AND content_type = ?8`
        ).bind(slug, title, summary, text, status, auth.memberId, id, contentType).run();
        if (!result.meta?.changes) {
          return json({ ok: false, error: "Content item not found." }, 404, request, env);
        }
        return json({ ok: true, id, status }, 200, request, env);
      } catch (error) {
        console.error("Admin content save error", error);
        if (isUniqueViolation(error)) {
          return json({ ok: false, error: "That content slug is already in use for this type." }, 409, request, env);
        }
        return json({ ok: false, error: "The content item could not be saved." }, 503, request, env);
      }
    }

    if (url.pathname === "/api/content" && request.method === "GET") {
      const contentType = clean(url.searchParams.get("type"), 40).toLowerCase();
      if (!PUBLIC_CONTENT_TYPES.has(contentType)) {
        return json({ ok: false, error: "Invalid content type." }, 400, request, env);
      }
      try {
        const { results } = await env.DB.prepare(
          `SELECT content_type, slug, title, summary, body, updated_at
             FROM managed_content
            WHERE content_type = ?1 AND status = 'PUBLISHED'
            ORDER BY updated_at DESC, id DESC
            LIMIT 100`
        ).bind(contentType).all();
        return json({ ok: true, items: results || [] }, 200, request, env);
      } catch (error) {
        console.error("Published content read error", error);
        return json({ ok: false, error: "Published content is not available." }, 503, request, env);
      }
    }

    /* ---------- Public: settings (payment details are intentionally public) ---------- */
    if (url.pathname === "/api/settings" && request.method === "GET") {
      try {
        const settings = await getSettings(env);
        return json({ ok: true, ...settings }, 200, request, env);
      } catch (error) {
        console.error("Settings read error", error);
        return json({ ok: false, error: "Payment settings are not available." }, 503, request, env);
      }
    }

    /* ---------- Admin: update settings ---------- */
    if (url.pathname === "/api/admin/settings" && request.method === "POST") {
      const auth = await requireAdmin(request, env);
      if (auth.error) return json({ ok: false, error: auth.error }, auth.status, request, env);

      let body;
      try {
        body = await request.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return json({ ok: false, error: "Invalid request." }, 400, request, env);
        }
      } catch {
        return json({ ok: false, error: "Invalid request." }, 400, request, env);
      }

      const amount = Number(body.paymentAmount);
      if (!Number.isInteger(amount) || amount < 100 || amount > 10000000) {
        return json({ ok: false, error: "Please enter a valid payment amount." }, 400, request, env);
      }

      const rows = {
        payment_amount: String(amount),
        payment_provider: clean(body.paymentProvider, 60) || "OPay",
        payment_account_number: clean(body.paymentAccountNumber, 30),
        payment_account_name: clean(body.paymentAccountName, 120),
      };
      if (!rows.payment_account_number || !rows.payment_account_name) {
        return json({ ok: false, error: "Account number and account name are required." }, 400, request, env);
      }

      try {
        await env.DB.batch(
          Object.entries(rows).map(([key, value]) =>
            env.DB
              .prepare(
                `INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = CURRENT_TIMESTAMP`
              )
              .bind(key, value)
          )
        );
        const settings = await getSettings(env);
        return json({ ok: true, ...settings }, 200, request, env);
      } catch (error) {
        console.error("Settings error", error);
        return json({ ok: false, error: "We could not save the settings." }, 500, request, env);
      }
    }

    return json({ ok: false, error: "Not found." }, 404, request, env);
  },
};

/* =========================================================
   Exported for unit tests (node --test)
   ========================================================= */
export {
  clean,
  escapeHtml,
  validEmail,
  validPhone,
  normalizeEmail,
  normalizePhone,
  generateGWorldId,
  safeEqual,
  hashPassword,
  verifyPassword,
};
