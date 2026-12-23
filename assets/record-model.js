/* Read-only document progress, using the same conditional route as the submitter. */
(function(g){'use strict';
function activeRoute(def,ctx,nextStep){const route=def?.route||[];if(!route.length)return[];const first={step:1,...route[0]},out=[first];let step=first.step;for(let i=0;i<route.length;i++){const next=nextStep(def,ctx,step);if(!next)break;out.push(next);step=next.step;}return out;}
function rejectEvent(record){return [...(record.chain||[])].reverse().find(x=>x.action==='reject')||null;}
const api={activeRoute,rejectEvent};g.D0507RecordModel=api;if(typeof module!=='undefined')module.exports=api;
if(g.D0507){g.D0507.recordRoute=(def,record)=>{if(!def)return[];const fk=g.FormKit?new g.FormKit(def,{readonly:true,data:{...(record.data||{})}}):null;return activeRoute(def,fk?fk.ctx():{...record.data,...record.computed},g.D0507.nextStep);};}
})(typeof window==='undefined'?globalThis:window);
