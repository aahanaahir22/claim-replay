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
