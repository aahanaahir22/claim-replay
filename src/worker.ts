import {runReview, type Bounds, type Snapshot} from './engine.ts';
const context = self as unknown as DedicatedWorkerGlobalScope;
context.addEventListener('message', ({data}: MessageEvent<{
  token:number; report:string; before:Snapshot; active:Snapshot; bounds:Bounds; overrides:Record<number,string>
}>) => {
  const start = performance.now();
  try {
    const claims = runReview(data.report,data.before,data.active,data.bounds,data.overrides);
    context.postMessage({token:data.token, claims, ms: performance.now()-start});
  } catch(error) {
    context.postMessage({token:data.token,error:error instanceof Error?error.message:'Unable to run the review.'});
  }
});
