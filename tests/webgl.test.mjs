import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { canCreateWebGLContext } from "../src/lib/webgl.ts";

const realDocument = globalThis.document;

beforeEach(() => {
  delete globalThis.document;
});

afterEach(() => {
  if (realDocument === undefined) delete globalThis.document;
  else globalThis.document = realDocument;
});

test("canCreateWebGLContext is false without document", () => {
  assert.equal(canCreateWebGLContext(), false);
});

test("canCreateWebGLContext is false when getContext returns null", () => {
  globalThis.document = {
    createElement() {
      return {
        getContext() {
          return null;
        },
      };
    },
  };
  assert.equal(canCreateWebGLContext(), false);
});

test("canCreateWebGLContext is true when webgl2 context exists", () => {
  let lost = false;
  globalThis.document = {
    createElement() {
      return {
        getContext(type) {
          if (type === "webgl2") {
            return {
              getExtension(name) {
                if (name === "WEBGL_lose_context") return { loseContext: () => { lost = true; } };
                return null;
              },
            };
          }
          return null;
        },
      };
    },
  };
  assert.equal(canCreateWebGLContext(), true);
  assert.equal(lost, true);
});

test("canCreateWebGLContext is false when getContext throws", () => {
  globalThis.document = {
    createElement() {
      return {
        getContext() {
          throw new Error("WebGL blocked");
        },
      };
    },
  };
  assert.equal(canCreateWebGLContext(), false);
});
