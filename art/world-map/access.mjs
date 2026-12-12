export function evaluateAccess(node, progress = {}) {
  if (node.availability !== 'available') return {allowed:false,code:'unreleased',reasons:['尚未开放']};
  const r=node.requirements??{},reasons=[];
  if (r.minLevel!=null && (!Number.isFinite(progress.level)||progress.level<r.minLevel)) reasons.push('角色等级需达到 Lv.'+r.minLevel);
  const completed=new Set(progress.story??[]);
  for(const id of r.story??[])if(!completed.has(id))reasons.push('前置主线未完成：'+id);
  if(r.normalClear&&!new Set(progress.normalClears??[]).has(r.normalClear))reasons.push('需先通关同副本普通难度');
  return {allowed:reasons.length===0,code:reasons.length?'requirements':'available',reasons};
}
