import assert from 'node:assert/strict';
import {MockAgridootSource} from '../lib/gis/sources/mock.mjs';
import {syncSource} from '../lib/gis/sync.mjs';

export async function checkGisSync(db){
 const source=new MockAgridootSource();
 const b={id:"portal-1",name:"GIS import demo",ngo:"demo-ng",ngo_name:"Demo NGO",fpo:"demo-fp",fpo_name:"Demo FPO",crp:null,crp_name:null};
 const branches=new Map([[b.id,b]]);
 for(let i=0;i<2;i++)await syncSource(source,branches,db);
 const rows=async(sql)=>(await db.query(sql)).rows;
 assert.equal((await rows("SELECT * FROM gis.plot_summary WHERE farmer_id='portal-1'")).length,1);
 assert.equal((await rows("SELECT * FROM gis.health_reading WHERE plot_id='plot-demo'")).length,1);
 source.files.health=source.files.health.replace(/35$/,'77');
 await syncSource(source,branches,db);
 assert.equal(Number((await rows("SELECT score FROM gis.plot_summary WHERE plot_id='plot-demo'"))[0].score),77);
 source.files.health=source.files.health.replace(/77$/,'120');
 await db.query('SAVEPOINT invalid_import');
 await assert.rejects(syncSource(source,branches,db));
 await db.query('ROLLBACK TO SAVEPOINT invalid_import');
 assert.equal(Number((await rows("SELECT score FROM gis.health_reading WHERE plot_id='plot-demo'"))[0].score),77);
 await assert.rejects(syncSource(source,new Map(),db),/Unknown portal farmer/);
}
