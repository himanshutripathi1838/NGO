import {test} from 'node:test';
import pg from 'pg';
import {checkGisReads} from './gis-reads.mjs';

test('GIS metrics, geographic drill-down and branch isolation on the seeded database',
  {skip:!process.env.GIS_TEST_DATABASE_URL}, async()=>{
    const pool=new pg.Pool({connectionString:process.env.GIS_TEST_DATABASE_URL});
    try {await checkGisReads(async(sql,args)=>(await pool.query(sql,args)).rows)}
    finally {await pool.end()}
  });
