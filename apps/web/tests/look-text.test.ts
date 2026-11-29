// Text in the chosen looks: headlines break between words (未成年|人, 健康|第|一 are rejoined) and look names fit the sidebar picker.
import assert from "node:assert/strict";
import { test } from "node:test";
import { titleWords } from "../app/lib/title-words.ts";

const seg = new Intl.Segmenter("zh", { granularity: "word" });
const kept = (t: string) => titleWords(t, seg).filter((w) => w.keep).map((w) => w.text);

test("a one-character piece joins its neighbour, so no headline breaks inside a word", () => {
  assert.ok(kept("警惕未成年人AI过度依赖").includes("未成年人"));
  assert.ok(kept("健康第一").some((w) => w.includes("第一")) && !kept("健康第一").includes("第"));
});

test("the pieces put back together are the headline, and no kept group is longer than six characters", () => {
  for (const t of ["警惕未成年人AI过度依赖", "路透调查中国推动AI原生一代：北京新英才学校自建AI课程与课堂模型", "我和你", "AI 时代的作文课"]) {
    const words = titleWords(t, seg);
    assert.equal(words.map((w) => w.text).join(""), t);
    assert.ok(words.every((w) => !w.keep || w.text.length <= 6), JSON.stringify(words));
  }
});

test("every look's name fits the sidebar picker: 外观： plus at most four characters", async () => {
  const { SITE_STYLES, shortLabel } = await import("../app/lib/site-styles.ts");
  for (const s of SITE_STYLES) assert.ok(`外观：${shortLabel(s)}`.length <= 7, s.id);
});

test("the default 全部 note names the browse floor and does not call the list the last 7 days", async () => {
  const { defaultPoolNote } = await import("../app/features/feed/pool-note.ts");
  const { SELECTION } = await import("@aihot/industry/selection");
  const note = defaultPoolNote();
  assert.equal(note, `默认列表显示评分不低于 ${SELECTION.browseFloor} 的内容；未评分的也会列出。使用搜索可查找全部已收录条目。`);
  assert.equal(note.includes("近 7 天"), false);
  assert.equal(note.includes("近7天"), false);
});

test("an empty today does not call an older lead 今日头版", async () => {
  const { leadKicker } = await import("../app/lib/format.ts");
  assert.equal(leadKicker("2026-11-29", 0, "2026-11-27T01:52:16.230Z"), "11月27日");
  assert.equal(leadKicker("2026-11-29", 0, "2026-11-26T07:29:48.000Z"), "11月26日");
  assert.equal(leadKicker("2026-11-29", 4, "2026-11-29T02:00:00.000Z"), "今日头版");
  assert.equal(leadKicker("2026-11-29", 4, "2026-11-27T01:00:00.000Z"), "11月27日");
});
