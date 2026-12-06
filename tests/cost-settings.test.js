const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "src", "main", "settings.js"), "utf8");

function loadSettings(saved) {
  const files = new Map();
  const settingsPath = path.join(__dirname, "fake-user-data", "settings.json");
  if (saved) files.set(settingsPath, JSON.stringify(saved));
  const fakeFs = {
    existsSync: (name) => files.has(name),
    readFileSync: (name) => {
      if (!files.has(name)) throw new Error("missing file");
      return files.get(name);
    },
    writeFileSync: (name, value) => files.set(name, value),
    copyFileSync: (from, to) => files.set(to, files.get(from)),
    mkdirSync: () => {},
  };
  const module = { exports: {} };
  vm.runInNewContext(source, {
    module,
    __dirname: path.join(__dirname, "..", "src", "main"),
    require: (name) => {
      if (name === "fs") return fakeFs;
      if (name === "path") return path;
      if (name === "electron") return {
        app: { getPath: () => path.dirname(settingsPath) },
        safeStorage: { isEncryptionAvailable: () => false },
        nativeTheme: { shouldUseDarkColors: false },
      };
      throw new Error(`Unexpected module: ${name}`);
    },
  });
  return { settings: module.exports.load(), persisted: JSON.parse(files.get(settingsPath)) };
}

test("new installations start without paid background wake", () => {
  const { settings } = loadSettings();
  assert.equal(settings.wakeWord, "off");
  assert.equal(settings.autoSleepSec, 45);
  assert.equal(settings.realtimeModel, "gpt-realtime-2.1-mini");
  assert.equal(settings.correctionModel, "gpt-6-luna");
  assert.equal(settings.memoryModel, "gpt-6-luna");
});

test("existing Auto users without offline wake stop paid background checks", () => {
  const { settings, persisted } = loadSettings({ settingsVersion: 5, wakeWord: "auto", realtimeModel: "gpt-realtime-2.1", memoryModel: "gpt-5.5" });
  assert.equal(settings.wakeWord, "off");
  assert.equal(persisted.wakeWord, "off");
  assert.equal(settings.realtimeModel, "gpt-realtime-2.1-mini");
  assert.equal(settings.memoryModel, "gpt-6-luna");
});

test("existing configured offline wake stays available", () => {
  const { settings } = loadSettings({ settingsVersion: 5, wakeWord: "auto", picovoicePpn: "wake.ppn", encPvKey: "encrypted" });
  assert.equal(settings.wakeWord, "picovoice");
});

test("explicit cloud wake remains the user's choice", () => {
  const { settings } = loadSettings({ settingsVersion: 5, wakeWord: "openai" });
  assert.equal(settings.wakeWord, "openai");
});
