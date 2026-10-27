import assert from "node:assert/strict";
import test from "node:test";
import { buildApp } from "../src/app.js";

test("API rechaza orígenes ajenos y permite el origen nativo exacto", async () => {
  const app = await buildApp({ logger: false });
  try {
    const native = await app.inject({
      url: "/health",
      headers: { origin: "capacitor://app.vitamate.mx" },
    });
    assert.equal(native.statusCode, 200);
    assert.equal(
      native.headers["access-control-allow-origin"],
      "capacitor://app.vitamate.mx",
    );
    const denied = await app.inject({
      url: "/health",
      headers: { origin: "https://app.vitamate.mx.evil.example" },
    });
    assert.equal(denied.statusCode, 403);
    assert.equal(denied.json().code, "CORS_ORIGIN_DENIED");
    assert.equal(denied.headers["x-content-type-options"], "nosniff");
  } finally {
    await app.close();
  }
});

test("facturación y coach exigen sesión antes de acceder a proveedores", async () => {
  const app = await buildApp({ logger: false });
  try {
    for (const url of ["/v1/billing/status", "/v1/coach/history"]) {
      const response = await app.inject({ url });
      assert.equal(response.statusCode, 401, url);
    }
    const malformed = await app.inject({
      method: "POST",
      url: "/v1/auth/register",
      payload: { email: "invalid" },
      remoteAddress: "192.0.2.2",
    });
    assert.equal(malformed.statusCode, 400);
    assert.equal(malformed.json().message, "Revisa los datos enviados.");
  } finally {
    await app.close();
  }
});

test("cambiar el correo no evita el límite global de solicitudes de códigos", async () => {
  const app = await buildApp({ logger: false });
  try {
    for (let i = 0; i < 20; i++) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/auth/register",
        payload: { email: `invalid-${i}` },
        remoteAddress: "192.0.2.3",
      });
      assert.equal(response.statusCode, 400);
    }
    const blocked = await app.inject({
      method: "POST",
      url: "/v1/auth/request-password-reset",
      payload: { email: "another@example.com" },
      remoteAddress: "192.0.2.3",
    });
    assert.equal(blocked.statusCode, 429);
  } finally {
    await app.close();
  }
});
