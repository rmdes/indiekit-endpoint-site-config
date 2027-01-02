import { test } from "node:test";
import assert from "node:assert/strict";
import { safeConfigUrl } from "../lib/validators/config-url.js";

test("accepts root-relative paths", () => {
  assert.equal(safeConfigUrl("/about/"), "/about/");
});
test("accepts https absolute urls", () => {
  assert.equal(safeConfigUrl("https://x.example/p"), "https://x.example/p");
});
test("rejects javascript: and data:", () => {
  assert.equal(safeConfigUrl("javascript:alert(1)"), null);
  assert.equal(safeConfigUrl("data:text/html,x"), null);
});
test("rejects localhost and RFC1918", () => {
  assert.equal(safeConfigUrl("http://127.0.0.1/x"), null);
  assert.equal(safeConfigUrl("http://localhost/x"), null);
  assert.equal(safeConfigUrl("http://192.168.1.1/x"), null);
  assert.equal(safeConfigUrl("http://10.0.0.5/x"), null);
  assert.equal(safeConfigUrl("http://172.16.4.4/x"), null);
});
test("rejects non-string and empty", () => {
  assert.equal(safeConfigUrl(undefined), null);
  assert.equal(safeConfigUrl("  "), null);
});

test("safeImageUrl: a full address or a path on this site, as the browser checks it", async () => {
  const { IMAGE_URL_PATTERN, safeImageUrl } = await import("../lib/validators/config-url.js");
  const inBrowser = new RegExp(`^(?:${IMAGE_URL_PATTERN})$`, "v");
  for (const value of ["/media/me.jpg", "https://a.example/me.jpg"]) {
    assert.equal(safeImageUrl(` ${value} `), value);
    assert.ok(inBrowser.test(value), value);
  }
  for (const value of ["//evil.example/x", "/\\evil.example", "me.jpg", "javascript:alert(1)", "/a b", "", undefined]) {
    assert.equal(safeImageUrl(value), "", String(value));
    assert.ok(!inBrowser.test(String(value)), String(value));
  }
});
