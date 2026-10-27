import assert from "node:assert/strict";
import test from "node:test";
import { parseConfig } from "../src/config.js";

test("los campos opcionales vacíos de la plantilla no impiden iniciar", () => {
  const config = parseConfig({
    SUPABASE_URL: "",
    PROFECO_QQP_SOURCE_URL: "",
    ADMIN_BOOTSTRAP_TOKEN: "  ",
    AI_API_KEY: "",
    PORT: "",
  });
  assert.equal(config.PORT, 3001);
  assert.equal(config.SUPABASE_URL, undefined);
  assert.equal(config.PROFECO_QQP_SOURCE_URL, undefined);
  assert.equal(config.ADMIN_BOOTSTRAP_TOKEN, undefined);
});

test("sigue rechazando URLs y tokens no vacíos que sean inválidos", () => {
  assert.throws(() => parseConfig({ SUPABASE_URL: "not-a-url" }));
  assert.throws(() => parseConfig({ ADMIN_BOOTSTRAP_TOKEN: "short" }));
});
