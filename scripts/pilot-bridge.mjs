import { setTimeout, clearTimeout } from "node:timers";
import process from "node:process";
import assert from "node:assert/strict";

let sequence = 0;
/** @param {number} width */
export function bridge(width) {
  assert.ok(process.connected, "Requires the disposable Gateway test runner");
  /** @param {import("playwright").Route} route @param {string} endpoint */
  return async function reply(route, endpoint) {
    const request = route.request();
    const response = await exchange(
      width,
      request.method(),
      endpoint,
      request.postDataJSON(),
    );
    return route.fulfill({ status: response.status, json: response.body });
  };
}
/** @param {number} width @param {string} method @param {string} endpoint @param {unknown} body */
async function exchange(width, method, endpoint, body) {
  assert.ok(process.connected, "Requires the disposable Gateway test runner");
  const id = ++sequence;
  /** @type {Promise<{status:number,body:unknown}>} */
  const pending = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      process.off("message", receive);
      reject(new Error("No Gateway reply"));
    }, 6000);
    /** @param {{id:number,status:number,body:unknown}} message */
    function receive(message) {
      if (message.id !== id) return;
      clearTimeout(timer);
      process.off("message", receive);
      resolve(message);
    }
    process.on("message", receive);
    process.send?.({
      id,
      width,
      method,
      endpoint,
      body,
    });
  });
  return pending;
}

/** @param {number} width @param {number} index @param {Record<string,string[]>} preferences */
export async function checkpoint(width, index, preferences) {
  const { status, body } = await exchange(width, "CHECKPOINT", "/me/profile", {
    index,
    preferences,
  });
  assert.equal(status, 200);
  assert.ok(body && typeof body === "object");
  return body;
}
