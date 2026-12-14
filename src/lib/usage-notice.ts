export const USAGE_NOTICE_KEY = 'hitmachut_usage_notice_v2';
export const USAGE_PROMPT_KEY = 'hitmachut_usage_prompt_visit_v1';
export const USAGE_VISIT_IDLE_MS = 30*60_000;
export type UsagePromptVisit = { identity:string; lastActivityAt:number; prompted:boolean };
type PromptState = { identity:string; enabled:boolean; privacySignal:boolean };
export function touchUsagePrompt(previous:UsagePromptVisit|null, identity:string, now=Date.now()):UsagePromptVisit {
  if (!previous || previous.identity!==identity || typeof previous.prompted!=='boolean' || !Number.isFinite(previous.lastActivityAt) || previous.lastActivityAt>now || now-previous.lastActivityAt>=USAGE_VISIT_IDLE_MS) {
    return {identity,lastActivityAt:now,prompted:false};
  }
  return {...previous,lastActivityAt:now};
}
export function usageNoticeDecision(state:PromptState, noticeSeen:boolean, previous:UsagePromptVisit|null, now=Date.now()) {
  const visit=touchUsagePrompt(previous,state.identity,now);
  const show=!noticeSeen || (!state.enabled && !state.privacySignal && !visit.prompted);
  return { show, visit:show?{...visit,prompted:true}:visit };
}
