import {withGisTransaction} from "./database.mjs";
import {CsvAgridootSource} from "./sources/csv.mjs";
import {loadPortalBranches,syncSource} from "./sync.mjs";

export async function importGisFiles(all, files) {
 const branches=await loadPortalBranches(all);
 try {
  return await withGisTransaction(client=>syncSource(new CsvAgridootSource(files),branches,client));
 } catch(error) {
  if(error.status)throw error;
  if(/^(22|23)/.test(error.code)||error.code==="XX000")
   throw Object.assign(new Error("Invalid CSV value, geometry or conflicting record. No rows were saved."),{status:400});
  throw Object.assign(new Error("GIS import failed. Check database availability and try again."),{status:503});
 }
}
