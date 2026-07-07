import assert from "node:assert/strict";
import test from "node:test";

import { joinLocalPath, nextBlankDesignFileName } from "./design-project-files.mjs";

test("nextBlankDesignFileName creates the first blank fig file name", () => {
  assert.equal(nextBlankDesignFileName([]), "未命名设计.fig");
});

test("nextBlankDesignFileName skips existing blank fig file names", () => {
  assert.equal(
    nextBlankDesignFileName(["未命名设计.fig", "未命名设计 2.fig"]),
    "未命名设计 3.fig",
  );
});

test("nextBlankDesignFileName compares existing names case-insensitively", () => {
  assert.equal(nextBlankDesignFileName(["未命名设计.FIG"]), "未命名设计 2.fig");
});

test("joinLocalPath preserves windows separators", () => {
  assert.equal(joinLocalPath("C:\\设计模板\\", "未命名设计.fig"), "C:\\设计模板\\未命名设计.fig");
});

test("joinLocalPath uses slash for unix paths", () => {
  assert.equal(joinLocalPath("/Users/me/设计模板/", "未命名设计.fig"), "/Users/me/设计模板/未命名设计.fig");
});
