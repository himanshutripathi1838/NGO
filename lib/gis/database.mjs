import pg from 'pg';

let pool;
export async function queryGis(sql, args) {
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
  try {
    return (await pool.query(sql, args)).rows;
  } catch {
    throw Object.assign(new Error('GIS data is temporarily unavailable.'), {status: 503});
  }
}
