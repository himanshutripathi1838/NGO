import {gisThresholds} from './thresholds.mjs';
import {gisFarmerScope} from './access.mjs';

export const demoGisTable = 'CREATE TABLE IF NOT EXISTS gis_demo (farmer_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, data TEXT NOT NULL)';
const branchSql = 'WITH RECURSIVE branch AS (SELECT id,parent_id,role,name,village FROM accounts WHERE id=? UNION ALL SELECT a.id,a.parent_id,a.role,a.name,a.village FROM accounts a JOIN branch b ON a.parent_id=b.id) SELECT * FROM branch';

export async function hasDemoGis(all, viewer) {
  const branch = await all(branchSql, viewer);
  const ids = new Set(branch.map(n => n.id));
  return (await all('SELECT farmer_id FROM gis_demo')).some(d => ids.has(d.farmer_id));
}

export function saveDemoGis(run, farmer) {
  const date = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  const plots = [78, 55, 32].map((score, i) => {
    const x = 80.82 + i * .004, y = 24.57;
    return {
      id: 'DEMO-' + farmer.id + '-' + (i + 1), areaAcres: i + 1,
      village: farmer.village || 'Demo village', district: 'Demo Satna', state: 'Demo Madhya Pradesh',
      geometry: {type: 'Polygon', coordinates: [[[x,y],[x+.0015,y],[x+.0015,y+.001],[x,y+.001],[x,y]]]},
      seasons: [{name: ['Wheat','Mustard','Gram'][i], season: 'rabi', sown: date(-30), harvest: date(90)}],
      activities: [{kind: 'irrigation', date: date(i === 2 ? -20 : -3), notes: 'Synthetic demo activity'}],
      readings: [{date: date(-14), score: score-8},{date: date(-7), score: score-3},{date: date(0), score}]
    };
  });
  return run('INSERT INTO gis_demo(farmer_id,data) VALUES(?,?) ON CONFLICT(farmer_id) DO NOTHING', farmer.id, JSON.stringify(plots));
}

export async function createFarmerDemo(all, run, viewer, farmerId) {
  await gisFarmerScope(all, viewer, farmerId);
  const [farmer] = await all('SELECT id,village FROM accounts WHERE id=? AND role=4', farmerId);
  await saveDemoGis(run, farmer);
  return {ok:true};
}

export async function readDemoGis(path, all, viewer) {
  const branch = await all(branchSql, viewer);
  const allowed = new Map(branch.filter(n => n.role === 4).map(n => [n.id, n]));
  const thresholds = gisThresholds();
  const stored = await all('SELECT farmer_id,data FROM gis_demo');
  const plots = stored.filter(r => allowed.has(r.farmer_id)).flatMap(r => JSON.parse(r.data).map(p => ({
    ...p, farmerId: r.farmer_id, name: allowed.get(r.farmer_id).name,
    inactive: !p.activities.some(a => {
      const days = (Date.now() - Date.parse(a.date)) / 86400000;
      return days >= 0 && days < thresholds.inactivityDays;
    })
  })));
  const totals = rows => {
    const area = rows.reduce((s,p) => s+p.areaAcres, 0);
    return {mappedFarmers: new Set(rows.map(p => p.farmerId)).size, plots: rows.length, areaAcres: area,
      weightedHealth: area ? rows.reduce((s,p) => s+p.areaAcres*p.readings.at(-1).score,0)/area : null,
      alertPlots: rows.filter(p => p.inactive || p.readings.at(-1).score < thresholds.low).length};
  };
  const forbidden = () => {throw Object.assign(Error('Outside your demo GIS scope.'), {status:403})};
  const detail = path.match(/^\/api\/gis\/farmers\/([^/]+)$/);
  if (detail) {
    if (!allowed.has(detail[1])) forbidden();
    return {demo:true, profile:allowed.get(detail[1]), plots:plots.filter(p => p.farmerId === detail[1]), thresholds};
  }
  if (path === '/api/gis/summary') return {demo:true, ...totals(plots), farmers:allowed.size,
    fpos:branch.filter(n => n.role===2).length, crps:branch.filter(n => n.role===3).length};
  if (['/api/gis/plots','/api/gis/alerts'].includes(path)) {
    const items = plots.map(p => ({id:p.id, farmerId:p.farmerId, name:p.name, village:p.village,
      district:p.district,state:p.state,acres:p.areaAcres,score:p.readings.at(-1).score,date:p.readings.at(-1).date,
      lowHealth:p.readings.at(-1).score < thresholds.low,inactive:p.inactive,crops:p.seasons.map(s=>s.name)}));
    return {demo:true,thresholds,items:path.endsWith('/alerts') ? items.filter(p=>p.lowHealth||p.inactive) : items};
  }
  const hierarchy = path.match(/^\/api\/gis\/hierarchy\/children(?:\/([^/]+))?$/);
  if (hierarchy) {
    const root = hierarchy[1] || viewer;
    if (!branch.some(n=>n.id===root)) forbidden();
    function descendants(id) {return [id,...branch.filter(n=>n.parent_id===id).flatMap(n=>descendants(n.id))]}
    return {demo:true,items:branch.filter(n=>n.parent_id===root).map(n=>{
      const ids = new Set(descendants(n.id));
      return {id:n.id,name:n.name,role:n.role,childCount:branch.filter(a=>a.parent_id===n.id).length,
        farmers:branch.filter(a=>a.role===4&&ids.has(a.id)).length,...totals(plots.filter(p=>ids.has(p.farmerId)))};
    })};
  }
  const location = path.match(/^\/api\/gis\/location\/(states|districts|villages)(?:\/([^/]+)\/(districts|villages|farmers))?$/);
  if (location) {
    const [,parent,id,level] = location;
    const keys = {states:'state',districts:'district',villages:'village',farmers:'farmerId'};
    const rows = id ? plots.filter(p=>p[keys[parent]]===decodeURIComponent(id)) : plots;
    if (id && !rows.length) forbidden();
    const key = keys[level||parent];
    return {demo:true,items:[...new Set(rows.map(p=>p[key]))].map(id=>({
      id,name:key==='farmerId'?allowed.get(id).name:id,...totals(rows.filter(p=>p[key]===id))
    }))};
  }
}
