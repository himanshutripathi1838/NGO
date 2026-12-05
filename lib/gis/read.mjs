import {gisThresholds} from './thresholds.mjs';
import {farmerDetail} from './farmer.mjs';
import {queryGis} from './database.mjs';
import {gisFarmerScope} from './access.mjs';

const forbidden = () => Object.assign(new Error('Outside your GIS scope.'), {status:403});

// Branch membership and names come from the current portal session's live tree.
const branchSql = `WITH RECURSIVE branch(id,parent_id,role,name) AS (
  SELECT id,parent_id,role,name FROM accounts WHERE id=?
  UNION ALL SELECT a.id,a.parent_id,a.role,a.name FROM accounts a JOIN branch b ON a.parent_id=b.id
) SELECT * FROM branch ORDER BY name,id`;

// One record per plot avoids multiplying its area by activities or historical readings.
function scopedPlots() {
  const {low,inactivityDays}=gisThresholds();
  return `WITH scoped AS (
  SELECT p.*, (p.score<${low}) IS TRUE AS low_health,
    NOT EXISTS (SELECT 1 FROM gis.activity a WHERE a.plot_id=p.plot_id
      AND a.activity_date>CURRENT_DATE-${inactivityDays} AND a.activity_date<=CURRENT_DATE) AS inactive
  FROM gis.plot_summary p WHERE p.farmer_id=ANY($1::text[])
)`;
}
const metrics = `count(DISTINCT farmer_id)::int AS "mappedFarmers",count(*)::int AS plots,
  coalesce(sum(area_acre),0)::float8 AS "areaAcres",
  (sum(score*area_acre)/nullif(sum(area_acre) FILTER(WHERE score IS NOT NULL),0))::float8 AS "weightedHealth",
  count(*) FILTER(WHERE low_health OR inactive)::int AS "alertPlots"`;

const levels = {
  states: ['state','state_id'],
  districts: ['district','district_id','state_id'],
  villages: ['village','village_id','district_id'],
  farmers: ['farmer','farmer_id','village_id']
};

async function locations(all, viewerId, level, parent, query) {
  const {farmerIds} = await gisFarmerScope(all, viewerId);
  const [table,column,parentColumn] = levels[level];
  const args = parent ? [farmerIds,parent] : [farmerIds];
  const key = level==='farmers' ? 'portal_farmer_id' : 'id';
  const rows = await query(`${scopedPlots()}
    SELECT s.${column} AS id, l.name, ${metrics}
    FROM scoped s JOIN gis.${table} l ON l.${key}=s.${column}
    ${parentColumn ? 'WHERE s.'+parentColumn+'=$2' : ''}
    GROUP BY s.${column},l.name ORDER BY l.name,s.${column}`,args);
  if(parent && !rows.length) throw forbidden();
  return {items: rows};
}

export async function readGis(path, all, viewerId, query=queryGis) {
  if(path==='/api/gis/plots'||path==='/api/gis/alerts'){
    const {farmerIds}=await gisFarmerScope(all,viewerId);
    const items=await query(`${scopedPlots()} SELECT p.plot_id AS id,p.farmer_id AS "farmerId",f.name,
      v.name AS village,d.name AS district,s.name AS state,p.area_acre::float8 AS acres,
      p.score::float8 AS score,p.observed_on::text AS date,p.low_health AS "lowHealth",p.inactive,
      ARRAY(SELECT DISTINCT crop_name FROM gis.crop_season c WHERE c.plot_id=p.plot_id ORDER BY crop_name) AS crops
      FROM scoped p JOIN gis.farmer f ON f.portal_farmer_id=p.farmer_id
      JOIN gis.village v ON v.id=p.village_id JOIN gis.district d ON d.id=p.district_id
      JOIN gis.state s ON s.id=p.state_id
      ${path.endsWith('/alerts')?'WHERE p.low_health OR p.inactive':''} ORDER BY f.name,p.plot_id`,[farmerIds]);
    return {items,thresholds:gisThresholds()};
  }
  const detail=path.match(/^\/api\/gis\/farmers\/([^/]+)$/);
  if(detail)return farmerDetail(all,viewerId,detail[1],query);
  const loc=path.match(/^\/api\/gis\/location\/(?:states$|states\/([^/]+)\/districts$|districts\/([^/]+)\/villages$|villages\/([^/]+)\/farmers$)/);
  if(loc){
    const [,state,district,village]=loc;
    return locations(all,viewerId,village?'farmers':district?'villages':state?'districts':'states',village||district||state,query);
  }
  const children=path.match(/^\/api\/gis\/hierarchy\/children(?:\/([^/]+))?$/);
  if(!children && path!=='/api/gis/summary')return undefined;
  const branch=await all(branchSql,viewerId);
  const root=children?.[1]??viewerId;
  if(!branch.some(n=>n.id===root))throw forbidden();
  const byParent=new Map();
  for(const node of branch){
    if(!byParent.has(node.parent_id))byParent.set(node.parent_id,[]);
    byParent.get(node.parent_id).push(node);
  }
  if(!children){
    const farmers=branch.filter(n=>n.role===4);
    const [totals]=await query(`${scopedPlots()} SELECT ${metrics} FROM scoped`,[farmers.map(n=>n.id)]);
    return {...totals,farmers:farmers.length,fpos:branch.filter(n=>n.role===2).length,crps:branch.filter(n=>n.role===3).length};
  }

  const items=byParent.get(root)??[];
  const farmerIds=[],groupIds=[];
  function collect(node,group){
    if(node.role===4){farmerIds.push(node.id);groupIds.push(group);return 1}
    return (byParent.get(node.id)??[]).reduce((count,n)=>count+collect(n,group),0);
  }
  const groups=items.map(n=>({id:n.id,name:n.name,role:n.role,childCount:(byParent.get(n.id)??[]).length,farmers:collect(n,n.id)}));
  const totals=await query(`${scopedPlots()}, membership AS (
    SELECT * FROM unnest($1::text[], $2::text[]) AS m(member_id,group_id)
  ) SELECT group_id, ${metrics} FROM scoped JOIN membership ON member_id=farmer_id GROUP BY group_id`,[farmerIds,groupIds]);
  const byGroup=new Map(totals.map(({group_id,...values})=>[group_id,values]));
  return {items:groups.map(g=>({...g,...(byGroup.get(g.id)??{mappedFarmers:0,plots:0,areaAcres:0,weightedHealth:null,alertPlots:0})}))};
}
