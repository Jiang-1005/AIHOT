// The default 全部 list (no search) is the browse floor, not a 7-day window.
// Unscored rows stay: browsedCondition keeps p.score IS NULL. A search uses listedCondition and
// still reaches every listed item, including scores under the floor.
import { SELECTION } from "@aihot/industry/selection";

export function defaultPoolNote(floor = SELECTION.browseFloor): string {
  return `默认列表显示评分不低于 ${floor} 的内容；未评分的也会列出。使用搜索可查找全部已收录条目。`;
}
