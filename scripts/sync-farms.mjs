// Scheduled CLI. The feed is an operator-supplied JSON bundle of CSV strings.
import {readFile} from "node:fs/promises";
import {createClient} from "@libsql/client";
import {importGisFiles} from "../lib/gis/import.mjs";
import {closeGisPool} from "../lib/gis/database.mjs";

const portal=createClient({url:process.env.TURSO_DATABASE_URL,authToken:process.env.TURSO_AUTH_TOKEN});
try {
 let files;
 if(process.argv[2]) files=JSON.parse(await readFile(process.argv[2],"utf8"));
 else {
  const url=new URL(process.env.GIS_FEED_URL);
  if(url.protocol!=="https:")throw Error("GIS_FEED_URL must use HTTPS.");
  const headers=process.env.GIS_FEED_TOKEN?{Authorization:"Bearer "+process.env.GIS_FEED_TOKEN}:{};
  const response=await fetch(url,{headers,redirect:"error",signal:AbortSignal.timeout(60000)});
  if(!response.ok)throw Error("GIS feed unavailable: HTTP "+response.status);
  files=await response.json();
 }
 const counts=await importGisFiles(async(sql)=>(await portal.execute(sql)).rows,files);
 console.log("GIS sync complete",counts);
} finally {portal.close();await closeGisPool()}
