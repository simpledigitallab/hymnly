import test from "node:test";
import assert from "node:assert/strict";
import { registerUpdates } from "../src/updates.mjs";

class EventTargetStub {
  listeners = new Map();
  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  emit(type) {
    for (const listener of this.listeners.get(type) || []) listener();
  }
}

function setup({ controlled = true, dirty = false, online = true } = {}) {
  const sw = new EventTargetStub();
  const page = new EventTargetStub();
  const document = new EventTargetStub();
  document.visibilityState = "visible";
  sw.controller = controlled ? {} : null;
  const messages = [];
  let checks = 0;
  let reloads = 0;
  const registration = { update: async () => { checks += 1; } };
  sw.register = async (path, options) => {
    assert.equal(path, "./sw.js");
    assert.equal(options.updateViaCache, "none");
    return registration;
  };
  const state = { dirty, online };
  const start = () => registerUpdates({
    serviceWorker: sw,
    page,
    document,
    isOnline: () => state.online,
    hasUnsavedWork: () => state.dirty,
    showMessage: (message, canReload) => messages.push({ message, canReload }),
    reload: () => { reloads += 1; },
  });
  return { sw, page, document, state, messages, start, checks: () => checks, reloads: () => reloads };
}

test("checks for updates online on launch, reconnect, and returning to the app", async () => {
  const app = setup();
  await app.start();
  assert.equal(app.checks(), 1);
  app.page.emit("online");
  app.document.emit("visibilitychange");
  assert.equal(app.checks(), 3);
  app.state.online = false;
  app.page.emit("online");
  assert.equal(app.checks(), 3);
});

test("first installation does not reload, but a later controller change reloads once", async () => {
  const app = setup({ controlled: false });
  await app.start();
  app.sw.emit("controllerchange");
  assert.equal(app.reloads(), 0);
  app.sw.emit("controllerchange");
  app.sw.emit("controllerchange");
  assert.equal(app.reloads(), 1);
});

test("an update preserves unsaved work and offers a reload", async () => {
  const app = setup({ dirty: true });
  await app.start();
  app.sw.emit("controllerchange");
  assert.equal(app.reloads(), 0);
  assert.equal(app.messages.length, 1);
  assert.equal(app.messages[0].canReload, true);
  assert.match(app.messages[0].message, /Save your changes/);
});

test("update check failures are surfaced", async () => {
  const app = setup();
  app.sw.register = async () => ({ update: async () => { throw new Error("offline"); } });
  await app.start();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.match(app.messages[0].message, /Could not check/);
});
