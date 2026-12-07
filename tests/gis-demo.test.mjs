import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {demoGisTable, saveDemoGis, readDemoGis, hasDemoGis, createFarmerDemo} from '../lib/gis/demo.mjs';

test('demo GIS persists per farmer, supports drill-down, and isolates branches', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys=ON; CREATE TABLE accounts(id TEXT PRIMARY KEY,parent_id TEXT,role INTEGER,name TEXT,village TEXT);' + demoGisTable);
    const run = (sql,...args) => db.prepare(sql).run(...args);
    const all = async (sql,...args) => db.prepare(sql).all(...args);
    for (const row of [['ngo',null,1,'NGO',null],['fpo','ngo',2,'FPO',null],['farmer','fpo',4,'Farmer','Rampur'],['other',null,1,'Other NGO',null]]) {
      run('INSERT INTO accounts VALUES(?,?,?,?,?)',...row);
    }
    await assert.rejects(createFarmerDemo(all,run,'other','farmer'),{status:403});
    await createFarmerDemo(all,run,'farmer','farmer');
    const saved = (await all('SELECT data FROM gis_demo'))[0].data;
    saveDemoGis(run, {id:'farmer',village:'Rampur'});
    assert.equal((await all('SELECT data FROM gis_demo'))[0].data,saved);
    assert.equal(await hasDemoGis(all,'ngo'),true);
    assert.equal(await hasDemoGis(all,'other'),false);
    const summary = await readDemoGis('/api/gis/summary',all,'ngo');
    assert.equal(summary.plots,3);
    assert.equal(summary.areaAcres,6);
    assert.equal(summary.alertPlots,1);
    assert.equal((await readDemoGis('/api/gis/summary',all,'other')).plots,0);
    await assert.rejects(readDemoGis('/api/gis/farmers/farmer',all,'other'),{status:403});
    const detail = await readDemoGis('/api/gis/farmers/farmer',all,'farmer');
    assert.equal(detail.plots[0].readings.length,3);
    assert.equal(detail.plots[0].geometry.type,'Polygon');
    const states = await readDemoGis('/api/gis/location/states',all,'ngo');
    const districts = await readDemoGis('/api/gis/location/states/'+states.items[0].id+'/districts',all,'ngo');
    assert.equal(districts.items[0].plots,3);
    assert.equal((await readDemoGis('/api/gis/hierarchy/children',all,'ngo')).items[0].plots,3);
    run('DELETE FROM accounts WHERE id=?','farmer');
    assert.equal((await all('SELECT * FROM gis_demo')).length,0);
  } finally {db.close()}
});
