import {invalid} from "./sources/csv.mjs";

// Resolve hierarchy in the portal, never from the uploaded organization's name.
export async function loadPortalBranches(all){
 const rows=await all(`SELECT farmer.id,farmer.name,ngo.id AS ngo,ngo.name AS ngo_name,
 fpo.id AS fpo,fpo.name AS fpo_name,crp.id AS crp,crp.name AS crp_name
 FROM accounts farmer JOIN accounts parent ON parent.id=farmer.parent_id
 LEFT JOIN accounts crp ON parent.role=3 AND crp.id=parent.id
 JOIN accounts fpo ON fpo.role=2 AND fpo.id=CASE WHEN parent.role=3 THEN parent.parent_id ELSE parent.id END
 JOIN accounts ngo ON ngo.role=1 AND ngo.id=fpo.parent_id WHERE farmer.role=4`);
 return new Map(rows.map(r=>[r.id,r]));
}

function unique(rows,key,label){
 const ids=new Set();
 for(const row of rows){
  const id=key(row);if(!id||ids.has(id))throw invalid("Missing or duplicate "+label);
  ids.add(id);
 }
 return ids;
}

// Caller supplies a single transaction; the materialized views change with the import.
export async function syncSource(source,branches,db){
 const [farmers,plots,seasons,activities,health]=await Promise.all([
  source.fetchFarmers(),source.fetchPlots(),source.fetchSeasons(),source.fetchActivities(),source.fetchHealth()
 ]);
 const farmersByApp=new Map();
 unique(farmers,r=>r.agridoot_farmer_id,"AgriDoot farmer ID");
 unique(farmers,r=>r.portal_farmer_id,"portal farmer ID");
 const plotIds=unique(plots,r=>r.plot_id,"plot ID");
 unique(seasons,r=>r.id,"crop season ID");unique(activities,r=>r.id,"activity ID");
 unique(health,r=>JSON.stringify([r.plot_id,r.observed_on]),"plot observation");
 for(const r of [...seasons,...activities,...health])if(!plotIds.has(r.plot_id))throw invalid("Unknown plot in upload: "+r.plot_id);
 await db.query("SELECT pg_advisory_xact_lock(48220716)");
 const villages=new Map();
 async function location(r){
  if(!r.state||!r.district||!r.village)throw invalid("State, district and village are required.");
  const key=JSON.stringify([r.state,r.district,r.village]);
  if(villages.has(key))return villages.get(key);
  let parent=null;
  for(const [table,name,fk] of [["state",r.state,null],["district",r.district,"state_id"],["village",r.village,"district_id"]]){
   const id=JSON.stringify([table,parent,name]);
   const result=await db.query(`INSERT INTO gis.${table}(id,name${fk?","+fk:""}) VALUES($1,$2${fk?",$3":""})
    ON CONFLICT(${fk?fk+",":""}name) DO UPDATE SET name=excluded.name RETURNING id`,fk?[id,name,parent]:[id,name]);
   parent=result.rows[0].id;
  }
  villages.set(key,parent);return parent;
 }
 for(const r of farmers){
  const b=branches.get(r.portal_farmer_id);
  if(!b)throw invalid("Unknown portal farmer: "+r.portal_farmer_id);
  const village=await location(r);
  await db.query("INSERT INTO gis.ngo VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET name=excluded.name",[b.ngo,b.ngo_name]);
  await db.query("INSERT INTO gis.fpo VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET ngo_id=excluded.ngo_id,name=excluded.name",[b.fpo,b.ngo,b.fpo_name]);
  if(b.crp)await db.query("INSERT INTO gis.crp VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET fpo_id=excluded.fpo_id,name=excluded.name",[b.crp,b.fpo,b.crp_name]);
  const saved=await db.query(`INSERT INTO gis.farmer VALUES($1,$2,$3,$4,$5,$6,$7)
   ON CONFLICT(portal_farmer_id) DO UPDATE SET agridoot_farmer_id=excluded.agridoot_farmer_id,
   village_id=excluded.village_id,name=excluded.name,ngo_id=excluded.ngo_id,fpo_id=excluded.fpo_id,crp_id=excluded.crp_id
   WHERE gis.farmer.agridoot_farmer_id IS NULL OR gis.farmer.agridoot_farmer_id=excluded.agridoot_farmer_id RETURNING portal_farmer_id`,
   [b.id,r.agridoot_farmer_id,b.name,village,b.ngo,b.fpo,b.crp]);
  if(!saved.rows.length)throw invalid("Existing farmer mapping conflicts with upload.");
  farmersByApp.set(r.agridoot_farmer_id,b.id);
 }
 for(const r of plots){
  const owner=farmersByApp.get(r.agridoot_farmer_id);
  if(!owner||!Number.isFinite(Number(r.area_acre))||Number(r.area_acre)<=0)throw invalid("Invalid farmer or area for "+r.plot_id);
  const saved=await db.query(`INSERT INTO gis.farm_plot VALUES($1,$2,$3,$4,ST_Multi(ST_GeomFromText($5,4326)))
   ON CONFLICT(id) DO UPDATE SET village_id=excluded.village_id,area_acre=excluded.area_acre,boundary=excluded.boundary
   WHERE gis.farm_plot.farmer_id=excluded.farmer_id RETURNING id`,[r.plot_id,owner,await location(r),r.area_acre,r.boundary_wkt]);
  if(!saved.rows.length)throw invalid("Plot belongs to a different farmer: "+r.plot_id);
 }
 for(const [table,rows,fields] of [
  ["crop_season",seasons,["crop_name","season","sowing_date","expected_harvest_date"]],
  ["activity",activities,["kind","activity_date","notes"]]
 ]){
  for(const r of rows){
   const args=[r.id,r.plot_id,...fields.map(k=>r[k]||null)];
   const saved=await db.query(`INSERT INTO gis.${table}(id,plot_id,${fields.join(",")}) VALUES(${args.map((_,i)=>"$"+(i+1)).join(",")})
    ON CONFLICT(id) DO UPDATE SET ${fields.map(k=>k+"=excluded."+k).join(",")}
    WHERE gis.${table}.plot_id=excluded.plot_id RETURNING id`,args);
   if(!saved.rows.length)throw invalid("Existing record belongs to a different plot: "+r.id);
  }
 }
 for(const r of health)await db.query("INSERT INTO gis.health_reading VALUES($1,$2,$3) ON CONFLICT(plot_id,observed_on) DO UPDATE SET score=excluded.score",[r.plot_id,r.observed_on,r.score]);
 await db.query("REFRESH MATERIALIZED VIEW gis.plot_summary");
 await db.query("REFRESH MATERIALIZED VIEW gis.scope_summary");
 return {farmers:farmers.length,plots:plots.length,seasons:seasons.length,activities:activities.length,health:health.length};
}
