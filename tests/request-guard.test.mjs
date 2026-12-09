import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { verifyTurnstile } from "../src/lib/request-guard.ts";

let calls;
let reply;
globalThis.fetch = async (url, init) => {
  calls.push({ url, body: Object.fromEntries(init.body) });
  return new Response(JSON.stringify(reply), { status: 200 });
};

beforeEach(() => {
  calls = [];
  reply = { success: true, hostname: "www.cognaitive.in", action: "contact" };
  process.env.TURNSTILE_SECRET_KEY = "test-secret";
  process.env.VERCEL_ENV = "production";
});

test("sends secret, token and remote ip to siteverify", async () => {
  assert.equal(await verifyTurnstile("tok", "1.2.3.4", "contact"), true);
  assert.equal(calls[0].url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
  assert.deepEqual(calls[0].body, { secret: "test-secret", response: "tok", remoteip: "1.2.3.4" });
});

test("fails closed without a secret or token", async () => {
  delete process.env.TURNSTILE_SECRET_KEY;
  assert.equal(await verifyTurnstile("tok", "1.2.3.4", "contact"), false);
  process.env.TURNSTILE_SECRET_KEY = "test-secret";
  assert.equal(await verifyTurnstile("", "1.2.3.4", "contact"), false);
  assert.equal(calls.length, 0);
});

test("rejects success=false", async () => {
  reply = { success: false, "error-codes": ["invalid-input-response"] };
  assert.equal(await verifyTurnstile("tok", "1.2.3.4", "contact"), false);
});

test("production rejects foreign hostname and wrong or missing action", async () => {
  reply.hostname = "evil.example";
  assert.equal(await verifyTurnstile("tok", "1.2.3.4", "contact"), false);
  reply.hostname = "cognaitive.in";
  assert.equal(await verifyTurnstile("tok", "1.2.3.4", "contact"), true);
  assert.equal(await verifyTurnstile("tok", "1.2.3.4", "apply"), false);
  delete reply.action;
  assert.equal(await verifyTurnstile("tok", "1.2.3.4", "contact"), false);
});

test("outside production accepts Cloudflare test-key responses", async () => {
  delete process.env.VERCEL_ENV;
  reply = { success: true, hostname: "example.com", action: "" };
  assert.equal(await verifyTurnstile("tok", "unknown", "contact"), true);
  assert.equal(calls[0].body.remoteip, undefined);
});
