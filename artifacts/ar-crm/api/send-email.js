// Vercel serverless function: sends an email (with optional CC) as the connected Gmail account.
import { createClient } from "@supabase/supabase-js";

const EMAIL_RE = /^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/;
const NAMED_EMAIL_RE = /^[^<>\r\n]+<\s*[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+\s*>$/;

function hasControlChars(str) {
  return /[\r\n\0]/.test(str);
}

function validateAddressList(raw) {
  const parts = String(raw)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0 || parts.length > 50) return null;
  for (const part of parts) {
    if (hasControlChars(part)) return null;
    if (!EMAIL_RE.test(part) && !NAMED_EMAIL_RE.test(part)) return null;
  }
  return parts.join(", ");
}

function encodeSubject(subject) {
  // Encode non-ASCII subjects per RFC 2047 to prevent header parsing issues.
  if (/^[\x20-\x7E]*$/.test(subject)) return subject;
  return `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
}

async function isAuthorized(req) {
  if (process.env.REQUIRE_AUTH !== "true") return true;
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return false;

  if (process.env.API_AUTH_TOKEN && token === process.env.API_AUTH_TOKEN) {
    return true;
  }

  const supaUrl = process.env.SUPABASE_URL;
  const supaKey = process.env.SUPABASE_SERVICE_KEY;
  if (supaUrl && supaKey) {
    const supabase = createClient(supaUrl, supaKey);
    const { data, error } = await supabase.auth.getUser(token);
    if (!error && data?.user) return true;
  }
  return false;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!(await isAuthorized(req))) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { to, cc, subject, body } = req.body || {};
  if (
    typeof to !== "string" ||
    typeof subject !== "string" ||
    typeof body !== "string" ||
    !to.trim() ||
    !subject.trim() ||
    !body.trim()
  ) {
    return res.status(400).json({ error: "Missing or invalid to, subject, or body" });
  }

  if (to.length > 1000 || (cc && String(cc).length > 1000) || subject.length > 300 || body.length > 50000) {
    return res.status(400).json({ error: "Input exceeds maximum allowed length" });
  }

  if (hasControlChars(subject)) {
    return res.status(400).json({ error: "Invalid characters in subject" });
  }

  const cleanTo = validateAddressList(to);
  if (!cleanTo) {
    return res.status(400).json({ error: "Invalid recipient email address" });
  }

  let cleanCc = "";
  if (cc !== undefined && cc !== null && String(cc).trim() !== "") {
    if (typeof cc !== "string") {
      return res.status(400).json({ error: "Invalid cc field" });
    }
    cleanCc = validateAddressList(cc);
    if (!cleanCc) {
      return res.status(400).json({ error: "Invalid CC email address" });
    }
  }

  const CLIENT_ID = process.env.GMAIL_CLIENT_ID;
  const CLIENT_SECRET = process.env.GMAIL_CLIENT_SECRET;
  const REFRESH_TOKEN = process.env.GMAIL_REFRESH_TOKEN;
  if (!CLIENT_ID || !CLIENT_SECRET || !REFRESH_TOKEN) {
    return res.status(500).json({ error: "Server not configured" });
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        refresh_token: REFRESH_TOKEN,
        grant_type: "refresh_token",
      }),
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) {
      console.error("Gmail OAuth token refresh failed:", tokenData?.error || tokenRes.status);
      return res.status(500).json({ error: "Failed to authenticate with email provider" });
    }

    const headerLines = [`To: ${cleanTo}`];
    if (cleanCc) headerLines.push(`Cc: ${cleanCc}`);
    headerLines.push(`Subject: ${encodeSubject(subject.trim())}`);
    headerLines.push("Content-Type: text/plain; charset=UTF-8");
    headerLines.push("MIME-Version: 1.0");
    headerLines.push("");
    headerLines.push(body);

    const raw = Buffer.from(headerLines.join("\r\n"))
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    const sendRes = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ raw }),
      }
    );
    const sendData = await sendRes.json();
    if (!sendRes.ok) {
      console.error("Gmail send failed:", sendRes.status, sendData?.error?.message || sendData);
      return res.status(502).json({ error: "Failed to send email" });
    }

    return res.status(200).json({ ok: true, id: sendData.id, threadId: sendData.threadId });
  } catch (e) {
    console.error("Unexpected error in send-email:", e);
    return res.status(500).json({ error: "Unexpected server error" });
  }
}
