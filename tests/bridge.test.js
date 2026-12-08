/**
 * The highlight bridge on the extension side, and the native host that carries
 * it. Word spans come from the shared engine's `wordAt`. This file does not
 * time a word itself.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { highlightSpan, preparedText } from "../src/common/bridge-protocol.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function engineCall(operation, input) {
  const context = vm.createContext({ console });
  context.globalThis = context;
  vm.runInContext(readFileSync(resolve(ROOT, "src/engine/reading-engine.js"), "utf8"), context, {
    filename: "reading-engine.js",
  });
  return JSON.parse(context.__readAloudEngine.host.call(operation, JSON.stringify(input)));
}

test("wordAt returns the engine track's word at that synthesis time", () => {
  const text = "The mill keeps its wheel.";
  const timed = engineCall("timings", { text, duration: 2, globalStart: 0 });
  assert.equal(timed.ok, true);
  assert.equal(timed.track.clock, "synthesis");
  const first = engineCall("wordAt", { track: timed.track, time: 0 });
  assert.equal(first.word.text, "The");
  assert.equal(first.word.start, 0);
  assert.equal(first.word.end, 3);
  const last = timed.track.words[timed.track.words.length - 1];
  const spoken = engineCall("wordAt", { track: timed.track, time: last.t0 });
  assert.equal(spoken.word.start, last.start);
  assert.equal(spoken.word.end, last.end);
  assert.equal(spoken.word.text, last.text);
  assert.equal(engineCall("wordAt", { track: timed.track, time: -1 }).word, null);
});

test("a prepare answer keeps the document string and a highlight span is engine indexes", () => {
  const page = preparedText({ ok: true, text: "The mill keeps its wheel.", title: "Tide", scope: "selection" });
  assert.deepEqual(page, { text: "The mill keeps its wheel.", title: "Tide", scope: "selection" });
  assert.equal(preparedText({ ok: false, text: "The mill" }), null);
  assert.equal(preparedText({ ok: true, text: "" }), null);
  assert.deepEqual(highlightSpan({ start: 4, end: 8, sentenceStart: 0, sentenceEnd: 24 }), {
    start: 4,
    end: 8,
    sentenceStart: 0,
    sentenceEnd: 24,
  });
  assert.equal(highlightSpan({ start: 4, end: 4 }), null);
});

test("the app embeds the same native host the tests run", () => {
  const script = readFileSync(resolve(ROOT, "mac/Support/chrome-native-host.py"), "utf8");
  const swift = readFileSync(resolve(ROOT, "mac/Sources/ReadAloudApp/ChromeNativeHostScript.swift"), "utf8");
  const embedded = swift.match(/static let source = #"""\n([\s\S]*)\n"""#/);
  assert.ok(embedded, "host script marker missing");
  assert.equal(`${embedded[1]}\n`, script.endsWith("\n") ? script : `${script}\n`);
});

function frame(payload) {
  const body = Buffer.from(JSON.stringify(payload));
  const out = Buffer.alloc(4 + body.length);
  out.writeUInt32LE(body.length, 0);
  body.copy(out, 4);
  return out;
}

function readFrame(socket) {
  return new Promise((resolvePromise, reject) => {
    const chunks = [];
    let size = null;
    const onData = (chunk) => {
      chunks.push(chunk);
      const buf = Buffer.concat(chunks);
      if (size == null) {
        if (buf.length < 4) return;
        size = buf.readUInt32LE(0);
      }
      if (buf.length < 4 + size) return;
      socket.off("data", onData);
      resolvePromise(JSON.parse(buf.subarray(4, 4 + size).toString("utf8")));
    };
    socket.on("data", onData);
    setTimeout(() => reject(new Error("native host frame timed out")), 3000);
  });
}

test("the native host relays a frame to the app and back", async () => {
  const dir = mkdtempSync(join(tmpdir(), "read-aloud-bridge-"));
  const sockPath = join(dir, "bridge.sock");
  let appSocket = null;
  const server = net.createServer((socket) => {
    appSocket = socket;
  });
  await new Promise((resolvePromise) => server.listen(sockPath, resolvePromise));
  const host = spawn("python3", [resolve(ROOT, "mac/Support/chrome-native-host.py")], {
    env: { ...process.env, READ_ALOUD_BRIDGE_SOCK: sockPath },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const stderr = [];
  host.stderr.on("data", (chunk) => stderr.push(chunk));
  const fromHost = readFrame(host.stdout);
  await new Promise((resolvePromise, reject) => {
    const deadline = setTimeout(() => reject(new Error("host did not connect")), 3000);
    const wait = () => {
      if (appSocket) {
        clearTimeout(deadline);
        resolvePromise();
        return;
      }
      setTimeout(wait, 20);
    };
    wait();
  });
  const seen = readFrame(appSocket);
  host.stdin.write(frame({ v: 1, id: "7", type: "ping" }));
  assert.deepEqual(await seen, { v: 1, id: "7", type: "ping" });
  appSocket.write(frame({ v: 1, id: "7", type: "prepared", ok: true, text: "The mill" }));
  assert.deepEqual(await fromHost, { v: 1, id: "7", type: "prepared", ok: true, text: "The mill" });
  host.kill();
  server.close();
  rmSync(dir, { recursive: true, force: true });
  assert.equal(Buffer.concat(stderr).toString(), "");
});
