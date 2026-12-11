import './styles.css';
type Score = {matched:number; total:number; falseVerified:number; correctAbstentions:number};
const target=document.getElementById('evaluation-summary')!;
try{
  const response=await fetch('./data/evaluation.json');
  if(!response.ok)throw new Error('Evaluation unavailable');
  const data=await response.json() as {scoring:Record<'tally'|'literal'|'replay',Score>};
  const {tally,literal,replay}=data.scoring;
  target.textContent='On '+replay.total+' labeled checks, row-count comparison matched '+tally.matched+
    ', the literal phrase baseline matched '+literal.matched+', and Claim Replay matched '+replay.matched+
    '. Claim Replay recorded '+replay.falseVerified+' false verified outcomes and '+replay.correctAbstentions+' expected abstentions.';
}catch{target.textContent='The summary could not load. Open the raw evaluation results below.'}

const competition=document.getElementById('competition-summary')!;
try {
  const response=await fetch('./data/competition-evaluation.json');
  if(!response.ok) throw new Error('Evaluation unavailable');
  const report=await response.json() as {
    scoring:Record<'tally'|'literal'|'prior'|'upgraded'|'afterClarification',Score & {answered:number}>
  };
  const {tally,literal,prior,upgraded,afterClarification}=report.scoring;
  competition.textContent='On '+upgraded.total+' challenge claims, totals-only matched '+tally.matched+
    ', the literal baseline '+literal.matched+', and the initial release '+prior.matched+
    '. This release matched '+upgraded.matched+', answered '+upgraded.answered+' before clarification and '+
    afterClarification.answered+' after clarification, and recorded '+afterClarification.falseVerified+' false verifications.';
} catch {
  competition.textContent='The competition summary could not load. Open the case-level results below.';
}
