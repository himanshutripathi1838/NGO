import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readGis} from '../lib/gis/read.mjs';

// Run against an isolated database initialized with 001-foundation.sql and seed.sql.
export async function checkGisReads(query) {
  const portal = new DatabaseSync(':memory:');
  portal.exec('CREATE TABLE accounts(id TEXT PRIMARY KEY,parent_id TEXT,role INTEGER,name TEXT,village TEXT)');
  const insert=portal.prepare('INSERT INTO accounts(id,parent_id,role,name) VALUES(?,?,?,?)');
  for(const [id,parent,role] of [
    ['root',null,0],['A','root',1],['B','root',1],['F','A',2],['C','F',3],
    ['demo-farmer-1','C',4],['demo-farmer-2','C',4],['demo-farmer-10','F',4],
    ['F2','B',2],['demo-farmer-3','F2',4],['unmapped','F',4]
  ]) insert.run(id,parent,role,id);
  const read=(path,viewer)=>readGis('/api/gis/'+path,(sql,...args)=>portal.prepare(sql).all(...args),viewer,query);
  try {
    const summary=await read('summary','A');
    assert.equal(summary.farmers,4);assert.equal(summary.mappedFarmers,3);assert.equal(summary.plots,4);
    assert.equal(summary.fpos,1);assert.equal(summary.crps,1);
    const [expected]=await query(`SELECT sum(p.area_acre)::float8 area,
      (sum(p.area_acre*h.score)/sum(p.area_acre) FILTER(WHERE h.score IS NOT NULL))::float8 health
      FROM gis.farm_plot p LEFT JOIN gis.latest_health h ON p.id=h.plot_id
      WHERE p.farmer_id IN ('demo-farmer-1','demo-farmer-2','demo-farmer-10')`,[]);
    assert.equal(summary.areaAcres,expected.area);assert.equal(summary.weightedHealth,expected.health);
    const groups=(await read('hierarchy/children/F','A')).items;
    assert.deepEqual(groups.map(i=>[i.id,i.farmers,i.plots]),[['C',2,2],['demo-farmer-10',1,2],['unmapped',1,0]]);
    assert.equal((await read('summary','demo-farmer-1')).weightedHealth,null);
    assert.deepEqual((await read('location/states','C')).items.map(i=>i.id),['mp']);
    assert.deepEqual((await read('location/states/mp/districts','A')).items.map(i=>i.id),['rewa','satna']);
    assert.equal((await read('location/districts/satna/villages','A')).items[0].id,'v1');
    assert.deepEqual((await read('location/villages/v1/farmers','A')).items.map(i=>i.id),['demo-farmer-1']);
    await assert.rejects(read('hierarchy/children/F2','A'),{status:403});
    await assert.rejects(read('location/states/up/districts','C'),{status:403});
    assert.deepEqual((await read('location/states','unmapped')).items,[]);
    const register=await read('plots','C'),alerts=await read('alerts','C');
    assert.ok(register.items.every(r=>['demo-farmer-1','demo-farmer-2'].includes(r.farmerId)));
    assert.equal(register.items.length,2);
    assert.deepEqual(alerts.items.map(r=>r.id),register.items.filter(r=>r.lowHealth||r.inactive).map(r=>r.id));
    const detail=await read('farmers/demo-farmer-10','A');
    assert.equal(detail.plots.length,2);
    assert.equal(detail.plots[0].geometry.type,'MultiPolygon');
    assert.equal(detail.plots[0].readings.length,3);
    assert.equal(detail.plots[0].seasons.length,1);
    assert.equal(detail.plots[0].activities.length,1);
    assert.equal((await read('farmers/demo-farmer-1','C')).plots[0].readings.length,0);
    assert.deepEqual((await read('farmers/unmapped','unmapped')).plots,[]);
    await assert.rejects(read('farmers/demo-farmer-10','C'),{status:403});
    await assert.rejects(read('farmers/demo-farmer-1','B'),{status:403});
    assert.equal((await read('summary','root')).plots,5);
  } finally {portal.close()}
}
