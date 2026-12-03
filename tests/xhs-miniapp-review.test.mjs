import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const sourceFiles = [
  "uni-app-xhs/src/activityConfig.ts",
  "uni-app-xhs/src/pages/index/index.vue",
  "uni-app-xhs/src/static/mock-assets/activity-poster.svg",
  "uni-app-xhs/src/utils/localState.ts",
  "uni-app-xhs/src/utils/publishers.ts",
  "uni-app-xhs/src/utils/qwen.ts",
];

const source = sourceFiles
  .map((file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8"))
  .join("\n");

test("Xiaohongshu miniapp removes incentivized publishing and client-side model secrets", () => {
  for (const riskyText of ["发布后领奖", "领取奖励", "分享奖励", "现场核销", "VITE_DASHSCOPE_API_KEY", "dashscope.aliyuncs.com"]) {
    assert.doesNotMatch(source, new RegExp(riskyText), riskyText);
  }
});

test("Xiaohongshu miniapp labels AI-assisted content and gates the official publisher", () => {
  assert.match(source, /AI 辅助整理/);
  assert.match(source, /确认符合我的真实体验/);
  assert.match(source, /v-if="canPublish"[\s\S]*post-note-button|post-note-button[\s\S]*v-if="canPublish"/);
  assert.match(source, /contentComplete/);
  assert.doesNotMatch(source, /【请填写|【请根据/);
});

test("Xiaohongshu miniapp securely loads the short-lived H5 handoff", () => {
  assert.match(source, /getQueryValue\(normalizedQuery, 'handoffId'\)/);
  assert.match(source, /\.netlify\/functions\/share-handoff/);
  assert.match(source, /uni\.request\(/);
  assert.match(source, /handoffIdPattern/);
  assert.match(source, /expiresAt <= Date\.now\(\)/);
  assert.match(source, /isSafeImageUrl/);
});

test("the result page keeps image saving separate and publishes without an extra miniapp page", () => {
  assert.match(source, /@click="downloadCurrentAsset">保存图片/);
  assert.match(source, /uni\.saveImageToPhotosAlbum\(/);
  assert.match(source, /<text>确认内容并发布<\/text>/);
  assert.match(source, /class="publish-card"[\s\S]*post-note-button/);
  assert.doesNotMatch(source, /v-if="step === 'intro'"/);
  assert.doesNotMatch(source, /handleMpXhsCopyAndPublish/);
});
