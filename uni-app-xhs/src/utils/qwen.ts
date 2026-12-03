import type { ShareDraft } from "../types";

export async function generateShareDraft(
  _params: { source: string; campaign: string },
): Promise<ShareDraft> {
  await new Promise((resolve) => setTimeout(resolve, 350));

  return {
    title: "记录一次练车体验",
    body:
      "今天想简单记录一下自己的练车过程。课程安排、教练指导和练习感受，都建议根据当天的真实情况补充完整，再决定是否发布。",
    tags: ["深圳学车", "练车记录", "学车日常"],
    materialType: "image",
    style: "real_experience",
    cta: "",
  };
}
