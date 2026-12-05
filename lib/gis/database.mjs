import pg from 'pg';

let pool;
function getPool() {
  const connectionString = process.env.GIS_DATABASE_URL;
  if (!connectionString && !process.env.GIS_DB_HOST) {
    throw Object.assign(new Error('GIS database is not configured.'), {status: 503});
  }
  pool ??= new pg.Pool({
    ...(connectionString ? {connectionString} : {
      host: process.env.GIS_DB_HOST, database: 'agridoot_gis',
      user: 'agridoot', password: process.env.GIS_DB_PASSWORD
    }),
    max: 4, connectionTimeoutMillis: 5000, statement_timeout: 15000
  });
  return pool;
}
export async function queryGis(sql,args) {
  const pool=getPool();
  try {
    return (await pool.query(sql, args)).rows;
  } catch {
    throw Object.assign(new Error('GIS data is temporarily unavailable.'), {status: 503});
  }
}

export async function withGisTransaction(work) {
 const client=await getPool().connect();
 try {
  await client.query("BEGIN");
  const result=await work(client);
  await client.query("COMMIT");
  return result;
 } catch(error) {
  await client.query("ROLLBACK");
  throw error;
 } finally {client.release()}
}
export async function closeGisPool(){await pool?.end();pool=undefined}
