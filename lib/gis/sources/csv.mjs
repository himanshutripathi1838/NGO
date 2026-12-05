import {parse} from "csv-parse/sync";
export const columns={
 farmers:["agridoot_farmer_id","portal_farmer_id","state","district","village"],
 plots:["plot_id","agridoot_farmer_id","state","district","village","area_acre","boundary_wkt"],
 seasons:["id","plot_id","crop_name","season","sowing_date","expected_harvest_date"],
 activities:["id","plot_id","kind","activity_date","notes"],
 health:["plot_id","observed_on","score"]
};
export function invalid(message){return Object.assign(new Error(message),{status:400})}
export class CsvAgridootSource {
 constructor(files){this.files=files}
 read(name){
  const input=this.files?.[name];
  if(input===undefined && !["farmers","plots"].includes(name))return [];
  if(typeof input!=="string")throw invalid("Missing "+name+".csv");
  let rows;
  try {
   rows=parse(input,{bom:true,skip_empty_lines:true,trim:true,columns:header=>{
    if(header.length!==columns[name].length||columns[name].some(k=>!header.includes(k)))throw Error();
    return header;
   }});
  }catch{throw invalid("Invalid "+name+".csv. Check its headers, quotes and column count.")}
  if(!rows.length && ["farmers","plots"].includes(name))throw invalid(name+".csv must contain records.");
  return rows;
 }
 fetchFarmers(){return this.read("farmers")}
 fetchPlots(){return this.read("plots")}
 fetchSeasons(){return this.read("seasons")}
 fetchActivities(){return this.read("activities")}
 fetchHealth(){return this.read("health")}
}
