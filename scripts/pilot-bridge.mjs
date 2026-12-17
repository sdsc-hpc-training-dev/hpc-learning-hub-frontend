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
        method: request.method(),
        endpoint,
        body: /** @type {unknown} */ (request.postDataJSON()),
      });
    });
    const response = await pending;
    return route.fulfill({ status: response.status, json: response.body });
  };
}
