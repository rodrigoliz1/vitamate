import assert from "node:assert/strict";
import test from "node:test";
import {
  fetchJsonResponse,
  responseError,
} from "../../app/src/services/http.js";

test("una caída con HTML muestra un mensaje útil y conserva el estado HTTP", () => {
  const error = responseError(503, "<html>Service suspended</html>");
  assert.equal(error.status, 503);
  assert.match(error.message, /no está disponible/);
  assert.doesNotMatch(error.message, /html|Error 503/);
  assert.match(responseError(429, {}).message, /Espera/);
});

test("conserva errores de validación y códigos del backend sin mostrar HTML", () => {
  const error = responseError(409, {
    message: "La compra ya está vinculada.",
    code: "PURCHASE_LINKED",
  });
  assert.equal(error.code, "PURCHASE_LINKED");
  assert.equal(error.message, "La compra ya está vinculada.");
  assert.doesNotMatch(
    responseError(500, { message: "<script>failure</script>" }).message,
    /script/,
  );
});

test("limita la espera aunque el transporte nativo ignore la cancelación", async (t) => {
  t.mock.method(globalThis, "fetch", () => new Promise(() => {}));
  await assert.rejects(
    fetchJsonResponse("https://example.com", {}, 10),
    /tardó demasiado/,
  );
});

test("limita también la lectura de un cuerpo que no termina", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(new ReadableStream({ start() {} })),
  );
  await assert.rejects(
    fetchJsonResponse("https://example.com", {}, 10),
    /tardó demasiado/,
  );
});
